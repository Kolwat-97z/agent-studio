// LLM provider streaming clients (BYOK — key never leaves the browser except to the chosen provider)
export const PROVIDERS = {
  freeai: {
    label: 'FreeAI (ฟรี)',
    base: 'https://www.freeai.com/api/v1',
    defaultModel: 'auto/coding:free',
    models: [
      'auto/coding:free',
      'auto/chat:free',
      'auto/reasoning:free',
      'cheaperinference/nemotron-3.5-lightning-free',
      'cheaperinference/glyph-cluster',
      'cheaperinference/beam-contributor',
      'cheaperinference/flint-v1.1',
      'cheaperinference/toolcall'
    ]
  },
  openrouter: {
    label: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    defaultModel: 'nvidia/nemotron-3.5-lightning:free',
    models: [
      'nvidia/nemotron-3.5-lightning:free',
      'z-ai/glm-5.3:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
      'liquid/lfm-3-1.7b:free',
      'google/gemini-2.5-flash-lite',
      'openai/gpt-4o-mini',
      'deepseek/deepseek-chat',
      'meta-llama/llama-3.3-70b-instruct',
      'mistralai/mistral-nemo'
    ]
  },
  openai: {
    label: 'OpenAI-compatible',
    base: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini']
  },
  gemini: {
    label: 'Google Gemini',
    base: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.0-flash',
    models: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro']
  },
  anthropic: {
    label: 'Anthropic',
    base: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5',
    models: ['claude-sonnet-4-5', 'claude-3-5-haiku-latest', 'claude-opus-4-1']
  }
};

async function readError(res) {
  let text = '';
  try { text = await res.text(); } catch { /* ignore */ }
  try {
    const j = JSON.parse(text);
    const msg = (j && j.error && (j.error.message || j.error)) || (j && j.message) || text;
    return 'HTTP ' + res.status + ': ' + (typeof msg === 'string' ? msg : JSON.stringify(msg));
  } catch {
    return 'HTTP ' + res.status + ': ' + (text.slice(0, 300) || res.statusText || 'request failed');
  }
}

async function* sseLines(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      let line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      yield line;
    }
  }
  if (buf.trim()) yield buf;
}

async function* openaiStream(o) {
  const { provider, apiKey, baseUrl, model, system, messages, signal } = o;
  const base = (baseUrl || (PROVIDERS[provider] && PROVIDERS[provider].base) || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = base + '/chat/completions';
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: system });
  for (const m of messages) msgs.push({ role: m.role, content: m.content });

  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = (typeof location !== 'undefined' && location.origin) || 'https://localhost';
    headers['X-Title'] = 'Agent Studio';
  }
  const res = await fetch(url, {
    method: 'POST', headers, signal,
    body: JSON.stringify({ model, messages: msgs, stream: true })
  });
  if (!res.ok) throw new Error(await readError(res));

  if (!res.body) {
    const j = await res.json();
    const t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (t) yield t;
    return;
  }
  for await (const line of sseLines(res)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    let j;
    try { j = JSON.parse(payload); } catch { continue; }
    if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
    const delta = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
    if (delta) yield delta;
  }
}

async function* geminiStream(o) {
  const { apiKey, baseUrl, model, system, messages, signal } = o;
  const base = (baseUrl || PROVIDERS.gemini.base).replace(/\/+$/, '');
  const url = base + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse&key=' + encodeURIComponent(apiKey);
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const body = { contents };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(await readError(res));

  if (!res.body) {
    const j = await res.json();
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    for (const p of parts) if (p.text) yield p.text;
    return;
  }
  for await (const line of sseLines(res)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    let j;
    try { j = JSON.parse(payload); } catch { continue; }
    if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    for (const p of parts) if (p.text) yield p.text;
  }
}

async function* anthropicStream(o) {
  const { apiKey, baseUrl, model, system, messages, signal } = o;
  const base = (baseUrl || PROVIDERS.anthropic.base).replace(/\/+$/, '');
  const url = base + '/messages';
  const body = {
    model,
    max_tokens: 4096,
    stream: true,
    messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))
  };
  if (system) body.system = system;

  const res = await fetch(url, {
    method: 'POST', signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(await readError(res));

  for await (const line of sseLines(res)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    let j;
    try { j = JSON.parse(payload); } catch { continue; }
    if (j.type === 'error') throw new Error((j.error && j.error.message) || 'Anthropic error');
    if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta' && j.delta.text) {
      yield j.delta.text;
    }
  }
}

export async function* streamChat(opts) {
  if (!opts.apiKey) throw new Error('ยังไม่ได้ตั้งค่า API key');
  if (opts.provider === 'gemini') return yield* geminiStream(opts);
  if (opts.provider === 'anthropic') return yield* anthropicStream(opts);
  return yield* openaiStream(opts);
}
