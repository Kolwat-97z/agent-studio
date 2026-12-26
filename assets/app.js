// Agent Studio — app logic (vanilla JS, no build step)
import {
  uid, hashPassword, verifyPassword, getDB, saveDB,
  setSession, getSession, clearSession, loadLLM, saveLLM
} from './store.js';
import { renderMarkdown, escapeHtml } from './markdown.js';
import { streamChat, PROVIDERS } from './agent.js';
import { runJS, runHTML } from './sandbox.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => escapeHtml(String(s ?? ''));

const SAMPLE_JS = `// รันโค้ด JavaScript ในแซนด์บ็อกซ์ — console.log จะแสดงทางขวา
const nums = [3, 1, 4, 1, 5, 9, 2, 6];
const sorted = [...nums].sort((a, b) => a - b);

console.log('sorted:', sorted);
console.log('sum:', nums.reduce((a, b) => a + b, 0));

const freq = {};
for (const n of nums) freq[n] = (freq[n] || 0) + 1;
console.log('frequency:', freq);

return sorted.length;`;

const SAMPLE_HTML = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<style>
  body { margin:0; height:100vh; display:grid; place-items:center; background:#0b0d14; color:#e9edf6; font-family: system-ui, sans-serif; }
  h1 { font-size: 34px; background: linear-gradient(90deg,#6d8bff,#a06bff); -webkit-background-clip:text; background-clip:text; color:transparent; }
  p { color:#8d97ad; margin-top: 8px; }
</style>
</head>
<body>
  <div style="text-align:center">
    <h1>Hello from sandbox</h1>
    <p>แก้โค้ดทางซ้าย แล้วกด “รัน”</p>
  </div>
</body>
</html>`;

const VIEW_META = {
  chat: 'แชทเอเจนต์',
  skills: 'สกิล',
  runner: 'รันโค้ด',
  profile: 'โปรไฟล์',
  admin: 'จัดการระบบ'
};

const state = {
  db: null,
  user: null,
  view: 'chat',
  authMode: 'login',
  llm: loadLLM(),
  chat: { currentId: null, skillId: null, sending: false, controller: null },
  runner: { mode: 'js', code: { js: SAMPLE_JS, html: SAMPLE_HTML } },
  adminTab: 'users'
};

/* ============================ helpers ============================ */

function toast(msg, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  while (root.children.length >= 3) root.firstChild.remove();
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity .25s';
    setTimeout(() => el.remove(), 260);
  }, 2800);
}

function onEsc(e) { if (e.key === 'Escape') closeModal(); }

function openModal(html, onMount) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '<div class="modal-backdrop"><div class="modal">' + html + '</div></div>';
  const backdrop = $('.modal-backdrop', root);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
  document.addEventListener('keydown', onEsc);
  if (onMount) onMount($('.modal', root));
}

function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  document.removeEventListener('keydown', onEsc);
}

function formatDate(ts) {
  if (!ts) return '-';
  try { return new Date(ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return '-'; }
}

function providerLabel() {
  return (PROVIDERS[state.llm.provider] && PROVIDERS[state.llm.provider].label) || state.llm.provider;
}

function updateModelBadge() {
  const el = document.getElementById('model-badge');
  if (el) el.textContent = providerLabel() + ' · ' + state.llm.model;
}

/* ============================ auth ============================ */

function renderAuth() {
  const db = state.db;
  const isSetup = db.users.length === 0;
  const allowReg = db.settings.allowRegistration;
  let mode = isSetup ? 'setup' : state.authMode;
  if (mode === 'signup' && !allowReg) mode = 'login';
  const siteName = db.settings.siteName || 'Agent Studio';
  document.title = siteName;

  document.getElementById('app').innerHTML = `
    <div class="auth-wrap">
      <div class="auth-hero">
        <div class="logo-big">⚡</div>
        <h1>${esc(siteName)}</h1>
        <p>เว็บแอปเอเจนต์ AI แบบพร้อมใช้ — สมัครสมาชิก เลือกสกิล แชทกับโมเดล และรันโค้ดได้ในหน้าเดียว</p>
        <ul class="hero-points">
          <li>🔐 ระบบสมาชิก + แอดมินครบ</li>
          <li>🧩 สกิล prompt ปรับแต่งเองได้</li>
          <li>💬 เชื่อมต่อ OpenRouter / OpenAI / Gemini / Anthropic</li>
          <li>▶️ รันโค้ด JavaScript &amp; HTML ในแซนด์บ็อกซ์</li>
        </ul>
      </div>
      <div class="auth-card">
        ${isSetup
          ? `<h2>ตั้งค่าแอดมินคนแรก</h2><p class="hint">ยังไม่มีบัญชีในระบบ — บัญชีนี้จะเป็นแอดมินของเว็บ</p>`
          : `<div class="tabs auth-tabs">
               <button class="tab ${mode === 'login' ? 'active' : ''}" data-mode="login">เข้าสู่ระบบ</button>
               ${allowReg ? `<button class="tab ${mode === 'signup' ? 'active' : ''}" data-mode="signup">สมัครสมาชิก</button>` : ''}
             </div>`}
        <form id="auth-form" autocomplete="on">
          ${mode !== 'login' ? `<label class="field"><span>ชื่อที่แสดง</span><input name="name" required maxlength="40" placeholder="เช่น Somchai"></label>` : ''}
          <label class="field"><span>อีเมล</span><input name="email" type="email" required placeholder="you@example.com" autocomplete="username"></label>
          <label class="field"><span>รหัสผ่าน</span><input name="password" type="password" required minlength="6" placeholder="อย่างน้อย 6 ตัวอักษร" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>
          ${mode !== 'login' ? `<label class="field"><span>ยืนยันรหัสผ่าน</span><input name="password2" type="password" required minlength="6" autocomplete="new-password"></label>` : ''}
          <div class="auth-error" id="auth-error"></div>
          <button class="btn primary block" type="submit">${mode === 'login' ? 'เข้าสู่ระบบ' : mode === 'signup' ? 'สมัครสมาชิก' : 'สร้างบัญชีแอดมิน'}</button>
        </form>
        ${!isSetup && !allowReg ? '<p class="hint center">ขณะนี้ปิดรับสมัครสมาชิกใหม่</p>' : ''}
        ${!isSetup ? '<p class="hint center">โหมดสาธิต: ข้อมูลบัญชีถูกเก็บในเบราว์เซอร์เครื่องนี้</p>' : ''}
      </div>
    </div>`;

  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    state.authMode = b.dataset.mode;
    renderAuth();
  }));

  $('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const errEl = $('#auth-error');
    errEl.textContent = '';
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const password = String(fd.get('password') || '');
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      if (mode === 'login') {
        const user = state.db.users.find((u) => u.email === email);
        if (!user || !(await verifyPassword(password, user))) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
        if (!user.active) throw new Error('บัญชีนี้ถูกระงับการใช้งาน');
        user.lastLoginAt = Date.now();
        saveDB(state.db);
        state.user = user;
        setSession(user.id);
        state.view = 'chat';
        renderApp();
        toast('ยินดีต้อนรับกลับ ' + user.name, 'ok');
      } else {
        const name = String(fd.get('name') || '').trim();
        const password2 = String(fd.get('password2') || '');
        if (name.length < 1) throw new Error('กรุณากรอกชื่อ');
        if (password !== password2) throw new Error('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
        if (state.db.users.some((u) => u.email === email)) throw new Error('อีเมลนี้ถูกใช้งานแล้ว');
        if (mode === 'signup' && !state.db.settings.allowRegistration) throw new Error('ปิดรับสมัครสมาชิกใหม่');
        const { hash, salt } = await hashPassword(password);
        const user = {
          id: uid(), name, email,
          role: mode === 'setup' ? 'admin' : 'member',
          active: true, salt, hash, bio: '',
          avatarEmoji: '🙂', avatarColor: '#6d8bff',
          createdAt: Date.now(), lastLoginAt: Date.now()
        };
        state.db.users.push(user);
        saveDB(state.db);
        state.user = user;
        setSession(user.id);
        state.view = 'chat';
        renderApp();
        toast(mode === 'setup' ? 'สร้างบัญชีแอดมินแล้ว' : 'สมัครสมาชิกสำเร็จ', 'ok');
      }
    } catch (err) {
      errEl.textContent = (err && err.message) || 'เกิดข้อผิดพลาด';
    } finally {
      btn.disabled = false;
    }
  });
}

function logout() {
  if (state.chat.controller) state.chat.controller.abort();
  clearSession();
  state.user = null;
  state.chat.currentId = null;
  state.chat.sending = false;
  state.chat.controller = null;
  state.view = 'chat';
  state.authMode = 'login';
  renderAuth();
}

/* ============================ shell ============================ */

const NAV = [
  { id: 'chat', label: 'แชทเอเจนต์', icon: '💬' },
  { id: 'skills', label: 'สกิล', icon: '🧩' },
  { id: 'runner', label: 'รันโค้ด', icon: '▶️' },
  { id: 'profile', label: 'โปรไฟล์', icon: '👤' }
];

function renderApp() {
  const u = state.user;
  const isAdmin = u.role === 'admin';
  const nav = NAV.concat(isAdmin ? [{ id: 'admin', label: 'จัดการระบบ', icon: '🛡️' }] : []);
  document.getElementById('app').innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <span class="brand-mark">⚡</span>
          <span class="brand-name">${esc(state.db.settings.siteName || 'Agent Studio')}</span>
        </div>
        <nav class="nav">
          ${nav.map((n) => `<button class="nav-item ${state.view === n.id ? 'active' : ''}" data-view="${n.id}"><span class="nav-ico">${n.icon}</span>${n.label}</button>`).join('')}
        </nav>
        <div class="sidebar-foot">
          <div class="user-mini">
            <span class="avatar" style="background:${esc(u.avatarColor)}">${esc(u.avatarEmoji)}</span>
            <div class="user-mini-text">
              <strong>${esc(u.name)}</strong>
              <span>${isAdmin ? 'แอดมิน' : 'สมาชิก'}</span>
            </div>
          </div>
          <button class="btn ghost sm block" id="logout-btn">ออกจากระบบ</button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn only-mobile" id="menu-btn" aria-label="เมนู">☰</button>
          <h2 id="view-title"></h2>
          <div class="topbar-actions">
            <button class="btn ghost sm" id="api-btn">⚙️ ตั้งค่า AI</button>
          </div>
        </header>
        <section class="view" id="view"></section>
      </div>
    </div>`;

  $$('.nav-item').forEach((b) => b.addEventListener('click', () => navigate(b.dataset.view)));
  $('#logout-btn').addEventListener('click', logout);
  $('#api-btn').addEventListener('click', openLLMSettings);
  $('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  renderView();
}

function navigate(id) {
  if (id === 'admin' && state.user.role !== 'admin') return;
  state.view = id;
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === id));
  const sb = document.getElementById('sidebar');
  if (sb) sb.classList.remove('open');
  renderView();
}

function renderView() {
  const title = VIEW_META[state.view] || '';
  const titleEl = document.getElementById('view-title');
  if (titleEl) titleEl.textContent = title;
  document.title = title + ' · ' + (state.db.settings.siteName || 'Agent Studio');
  const view = document.getElementById('view');
  if (!view) return;
  if (state.view === 'chat') renderChat();
  else if (state.view === 'skills') renderSkills();
  else if (state.view === 'runner') renderRunner();
  else if (state.view === 'profile') renderProfile();
  else if (state.view === 'admin') renderAdmin();
}

/* ============================ LLM settings modal ============================ */

function openLLMSettings() {
  const llm = state.llm;
  const prov = PROVIDERS[llm.provider] || PROVIDERS.openrouter;
  openModal(`
    <div class="modal-head"><h3>ตั้งค่าการเชื่อมต่อ AI</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="hint" style="margin-bottom:14px">คีย์ถูกเก็บใน localStorage ของเบราว์เซอร์คุณเท่านั้น และส่งตรงไปยังผู้ให้บริการที่เลือก — ต้องใช้คีย์ของคุณเอง (BYOK)</p>
      <label class="field"><span>ผู้ให้บริการ</span>
        <select id="llm-provider">
          ${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${k === llm.provider ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>โมเดล (พิมพ์เองได้)</span>
        <input id="llm-model" list="llm-models" value="${esc(llm.model)}" placeholder="${esc(prov.defaultModel)}" autocomplete="off">
        <datalist id="llm-models">${prov.models.map((m) => `<option value="${esc(m)}"></option>`).join('')}</datalist>
      </label>
      <label class="field"><span>Base URL (เว้นว่างเพื่อใช้ค่าเริ่มต้น)</span>
        <input id="llm-base" value="${esc(llm.baseUrl)}" placeholder="${esc(prov.base)}" autocomplete="off">
      </label>
      <label class="field"><span>API Key</span>
        <input id="llm-key" type="password" value="${esc(llm.apiKey)}" placeholder="sk-..." autocomplete="off">
      </label>
    </div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>ยกเลิก</button>
      <button class="btn primary" id="llm-save">บันทึก</button>
    </div>`, (m) => {
    const providerSel = $('#llm-provider', m);
    providerSel.addEventListener('change', () => {
      const p = PROVIDERS[providerSel.value];
      const modelInput = $('#llm-model', m);
      const baseInput = $('#llm-base', m);
      const dl = $('#llm-models', m);
      modelInput.placeholder = p.defaultModel;
      baseInput.placeholder = p.base;
      dl.innerHTML = p.models.map((x) => `<option value="${esc(x)}"></option>`).join('');
      modelInput.value = p.defaultModel;
    });
    $$('[data-close]', m).forEach((b) => b.addEventListener('click', closeModal));
    $('#llm-save', m).addEventListener('click', () => {
      const provider = providerSel.value;
      const p = PROVIDERS[provider];
      state.llm = {
        provider,
        model: $('#llm-model', m).value.trim() || p.defaultModel,
        baseUrl: $('#llm-base', m).value.trim(),
        apiKey: $('#llm-key', m).value.trim()
      };
      saveLLM(state.llm);
      closeModal();
      toast('บันทึกการตั้งค่าแล้ว', 'ok');
      updateModelBadge();
      if (state.view === 'profile') renderView();
    });
  });
}

/* ============================ chat ============================ */

function currentChat() {
  if (!state.chat.currentId) return null;
  return state.db.chats.find((c) => c.id === state.chat.currentId && c.userId === state.user.id) || null;
}

function visibleSkills() {
  const u = state.user;
  return state.db.skills
    .filter((s) => s.isGlobal || s.ownerId === u.id || u.role === 'admin')
    .sort((a, b) => (Number(b.isGlobal) - Number(a.isGlobal)) || String(a.name).localeCompare(String(b.name)));
}

function scrollMessages() {
  const box = document.getElementById('messages');
  if (box) box.scrollTop = box.scrollHeight;
}

function focusPrompt() {
  const p = document.getElementById('prompt');
  if (p) p.focus();
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 200) + 'px';
}

function emptyChatHtml() {
  const suggestions = [
    'อธิบายว่า JavaScript closure คืออะไร พร้อมตัวอย่างโค้ด',
    'เขียนฟังก์ชัน debounce ใน JavaScript ให้หน่อย',
    'ช่วยรีวิวโค้ดที่ฉันส่งให้และหาจุดที่ควรแก้',
    'สรุปหลักการ REST API ให้ฟังหน่อย'
  ];
  return `<div class="empty-chat">
    <div class="big-ico">⚡</div>
    <h3>เริ่มคุยกับเอเจนต์</h3>
    <p>เลือกสกิลด้านบน หรือลองคำถามตัวอย่างด้านล่าง — ครั้งแรกต้องตั้งค่า API key ก่อน</p>
    <div class="suggestions">
      ${suggestions.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}
    </div>
  </div>`;
}

function msgHtml(m) {
  if (m.role === 'user') {
    return `<div class="msg user">
      <div class="msg-role">${esc(state.user.avatarEmoji)} ${esc(state.user.name)}</div>
      <div class="msg-body"><p>${esc(m.content).replace(/\n/g, '<br>')}</p></div>
    </div>`;
  }
  return `<div class="msg assistant">
    <div class="msg-role">⚡ เอเจนต์</div>
    <div class="msg-body">${renderMarkdown(m.content)}</div>
  </div>`;
}

function renderMessages() {
  const box = document.getElementById('messages');
  if (!box) return;
  const chat = currentChat();
  const msgs = (chat && chat.messages) || [];
  if (!msgs.length) {
    box.innerHTML = emptyChatHtml();
    $$('[data-suggest]', box).forEach((b) => b.addEventListener('click', () => {
      const p = document.getElementById('prompt');
      if (!p) return;
      p.value = b.dataset.suggest;
      autoGrow(p);
      p.focus();
    }));
    return;
  }
  box.innerHTML = msgs.map(msgHtml).join('');
}

function appendStreamingBubble() {
  const box = document.getElementById('messages');
  if (!box) return;
  box.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'msg assistant streaming';
  div.innerHTML = '<div class="msg-role">⚡ เอเจนต์</div><div class="msg-body" id="streaming-body"><span class="cursor"></span></div>';
  box.appendChild(div);
  scrollMessages();
}

function setSendingUI(sending) {
  state.chat.sending = sending;
  const send = document.getElementById('send-btn');
  const stop = document.getElementById('stop-btn');
  if (send) send.hidden = sending;
  if (stop) stop.hidden = !sending;
}

function renderChat() {
  const view = document.getElementById('view');
  if (!view) return;
  const chats = state.db.chats
    .filter((c) => c.userId === state.user.id)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  if (state.chat.currentId && !chats.some((c) => c.id === state.chat.currentId)) {
    state.chat.currentId = null;
  }
  const skills = visibleSkills();
  const selectedSkill = state.chat.skillId || '';

  view.innerHTML = `
    <div class="chat-layout">
      <aside class="conv-panel">
        <button class="btn primary block" id="new-chat">＋ แชทใหม่</button>
        <div class="conv-list" id="conv-list">
          ${chats.length
            ? chats.map((c) => `<div class="conv-item ${c.id === state.chat.currentId ? 'active' : ''}" data-id="${c.id}">
                <span class="conv-title">${esc(c.title || 'แชทใหม่')}</span>
                <button class="conv-del" data-del="${c.id}" title="ลบแชท">✕</button>
              </div>`).join('')
            : '<p class="hint small">ยังไม่มีประวัติแชท</p>'}
        </div>
      </aside>
      <div class="chat-main">
        <div class="chat-toolbar">
          <label class="inline-field"><span>สกิล</span>
            <select id="skill-select">
              <option value="">— ไม่ใช้สกิล (ผู้ช่วยทั่วไป) —</option>
              ${skills.map((s) => `<option value="${s.id}" ${s.id === selectedSkill ? 'selected' : ''}>${esc(s.icon)} ${esc(s.name)}${s.isGlobal ? '' : ' (ส่วนตัว)'}</option>`).join('')}
            </select>
          </label>
          <span class="model-badge" id="model-badge">${esc(providerLabel())} · ${esc(state.llm.model)}</span>
        </div>
        <div class="messages" id="messages"></div>
        <form class="composer" id="composer">
          <textarea id="prompt" rows="1" placeholder="พิมพ์ข้อความ… (Enter ส่ง, Shift+Enter ขึ้นบรรทัดใหม่)"></textarea>
          <button type="submit" class="btn primary" id="send-btn">ส่ง</button>
          <button type="button" class="btn danger" id="stop-btn" hidden>หยุด</button>
        </form>
      </div>
    </div>`;

  $('#new-chat').addEventListener('click', () => {
    state.chat.currentId = null;
    renderChat();
    focusPrompt();
  });

  $$('.conv-item', view).forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-del]')) return;
      if (state.chat.sending) { toast('รอให้คำตอบเสร็จก่อน', 'warn'); return; }
      state.chat.currentId = el.dataset.id;
      renderChat();
    });
  });

  $$('[data-del]', view).forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = b.dataset.del;
    if (!confirm('ลบแชทนี้?')) return;
    state.db.chats = state.db.chats.filter((c) => c.id !== id);
    saveDB(state.db);
    if (state.chat.currentId === id) state.chat.currentId = null;
    renderChat();
    toast('ลบแชทแล้ว', 'ok');
  }));

  $('#skill-select').addEventListener('change', (e) => {
    state.chat.skillId = e.target.value || null;
    try { localStorage.setItem('agentstudio_skill_v1', state.chat.skillId || ''); } catch { /* ignore */ }
  });

  $('#composer').addEventListener('submit', onSend);

  const prompt = $('#prompt');
  prompt.addEventListener('input', () => autoGrow(prompt));
  prompt.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      onSend(e);
    }
  });

  const messages = $('#messages');
  messages.addEventListener('click', onMessageClick);

  renderMessages();
  if (state.chat.sending) {
    appendStreamingBubble();
    setSendingUI(true);
  } else {
    setSendingUI(false);
  }
  scrollMessages();
}

async function onMessageClick(e) {
  const copyBtn = e.target.closest('[data-copy]');
  if (copyBtn) {
    const block = copyBtn.closest('.codeblock');
    const code = decodeURIComponent((block && block.dataset.code) || '');
    try {
      await navigator.clipboard.writeText(code);
      toast('คัดลอกโค้ดแล้ว', 'ok');
    } catch {
      toast('คัดลอกไม่สำเร็จ', 'err');
    }
    return;
  }
  const runBtn = e.target.closest('[data-run]');
  if (runBtn) {
    const block = runBtn.closest('.codeblock');
    const code = decodeURIComponent((block && block.dataset.code) || '');
    await runInline(block, code);
  }
}

async function runInline(block, code) {
  let out = block.querySelector('.inline-run-output');
  if (!out) {
    out = document.createElement('div');
    out.className = 'inline-run-output';
    block.appendChild(out);
  }
  out.innerHTML = '<div class="run-line muted">กำลังรัน…</div>';
  const res = await runJS(code);
  out.innerHTML = '';
  for (const l of res.logs || []) {
    const d = document.createElement('div');
    d.className = 'run-line ' + (l.level || 'log');
    d.textContent = l.text;
    out.appendChild(d);
  }
  const status = document.createElement('div');
  if (res.ok) {
    status.className = 'run-line ok';
    status.textContent = '✓ รันเสร็จ';
  } else {
    status.className = 'run-line error';
    status.textContent = '✗ ' + (res.error || 'error');
  }
  out.appendChild(status);
  block.scrollIntoView({ block: 'nearest' });
}

async function onSend(e) {
  if (e) e.preventDefault();
  if (state.chat.sending) return;
  const input = document.getElementById('prompt');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  if (!state.llm.apiKey) {
    toast('กรุณาตั้งค่า API key ก่อนใช้งาน', 'warn');
    openLLMSettings();
    return;
  }
  let chat = currentChat();
  if (!chat) {
    chat = {
      id: uid(), userId: state.user.id, title: text.slice(0, 48),
      skillId: state.chat.skillId || null, messages: [],
      createdAt: Date.now(), updatedAt: Date.now()
    };
    state.db.chats.push(chat);
    state.chat.currentId = chat.id;
  }
  chat.skillId = state.chat.skillId || chat.skillId || null;
  chat.messages.push({ role: 'user', content: text, ts: Date.now() });
  chat.updatedAt = Date.now();
  saveDB(state.db);

  input.value = '';
  renderChat();
  appendStreamingBubble();
  setSendingUI(true);

  state.chat.controller = new AbortController();
  const skill = visibleSkills().find((s) => s.id === (chat.skillId || state.chat.skillId));
  const history = chat.messages.map((m) => ({ role: m.role, content: m.content }));

  let acc = '';
  let aborted = false;
  try {
    let lastPaint = 0;
    for await (const chunk of streamChat({
      provider: state.llm.provider,
      apiKey: state.llm.apiKey,
      baseUrl: state.llm.baseUrl,
      model: state.llm.model,
      system: skill ? skill.prompt : '',
      messages: history,
      signal: state.chat.controller.signal
    })) {
      acc += chunk;
      const now = performance.now();
      if (now - lastPaint > 70) {
        lastPaint = now;
        const bubble = document.getElementById('streaming-body');
        if (bubble) {
          bubble.innerHTML = renderMarkdown(acc) + '<span class="cursor"></span>';
          scrollMessages();
        }
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      aborted = true;
    } else {
      const msg = '⚠️ ' + ((err && err.message) || 'เชื่อมต่อไม่สำเร็จ');
      acc = acc ? acc + '\n\n' + msg : msg;
    }
  } finally {
    state.chat.controller = null;
    if (!acc.trim()) acc = aborted ? '(หยุดการตอบแล้ว)' : '(ไม่มีคำตอบ)';
    chat.messages.push({ role: 'assistant', content: acc, ts: Date.now() });
    chat.updatedAt = Date.now();
    saveDB(state.db);
    setSendingUI(false);
    if (state.view === 'chat') {
      renderMessages();
      scrollMessages();
      focusPrompt();
    }
  }
}

/* ============================ skills ============================ */

function renderSkills() {
  const u = state.user;
  const isAdmin = u.role === 'admin';
  const skills = visibleSkills();
  document.getElementById('view').innerHTML = `
    <div class="page">
      <div class="view-head">
        <p class="hint">สกิลคือชุด system prompt ที่กำหนดบุคลิก/หน้าที่ของเอเจนต์ — เลือกใช้ได้ตอนแชท</p>
        <button class="btn primary" id="add-skill">＋ เพิ่มสกิล</button>
      </div>
      <div class="skills-grid">
        ${skills.length ? skills.map((s) => {
          const canEdit = isAdmin || s.ownerId === u.id;
          const ownerName = s.ownerId === 'system'
            ? 'ระบบ'
            : s.ownerId === u.id
              ? 'คุณ'
              : ((state.db.users.find((x) => x.id === s.ownerId) || {}).name || 'ผู้ใช้อื่น');
          return `<article class="skill-card">
            <div class="skill-top">
              <span class="skill-ico">${esc(s.icon || '🧩')}</span>
              <div class="skill-title">
                <h3>${esc(s.name)}</h3>
                <span class="badge ${s.isGlobal ? 'ok' : ''}">${s.isGlobal ? 'สาธารณะ' : 'ส่วนตัว'} · ${esc(ownerName)}</span>
              </div>
            </div>
            <p class="skill-desc">${esc(s.desc || '')}</p>
            <div class="skill-prompt-preview">${esc(s.prompt || '')}</div>
            <div class="skill-actions">
              <button class="btn sm primary" data-use="${s.id}">ใช้สกิลนี้</button>
              ${canEdit ? `<button class="btn sm ghost" data-edit="${s.id}">แก้ไข</button><button class="btn sm danger" data-del="${s.id}">ลบ</button>` : ''}
            </div>
          </article>`;
        }).join('') : '<p class="hint">ยังไม่มีสกิล — กด “เพิ่มสกิล” เพื่อสร้าง</p>'}
      </div>
    </div>`;

  const view = document.getElementById('view');
  $('#add-skill', view).addEventListener('click', () => openSkillModal(null));

  $$('[data-use]', view).forEach((b) => b.addEventListener('click', () => {
    state.chat.skillId = b.dataset.use;
    try { localStorage.setItem('agentstudio_skill_v1', state.chat.skillId); } catch { /* ignore */ }
    navigate('chat');
    toast('เลือกสกิลแล้ว', 'ok');
  }));

  $$('[data-edit]', view).forEach((b) => b.addEventListener('click', () => {
    const skill = state.db.skills.find((s) => s.id === b.dataset.edit);
    if (skill) openSkillModal(skill);
  }));

  $$('[data-del]', view).forEach((b) => b.addEventListener('click', () => {
    const skill = state.db.skills.find((s) => s.id === b.dataset.del);
    if (!skill) return;
    if (!confirm('ลบสกิล “' + skill.name + '” ?')) return;
    state.db.skills = state.db.skills.filter((s) => s.id !== skill.id);
    saveDB(state.db);
    if (state.chat.skillId === skill.id) {
      state.chat.skillId = null;
      try { localStorage.removeItem('agentstudio_skill_v1'); } catch { /* ignore */ }
    }
    renderView();
    toast('ลบสกิลแล้ว', 'ok');
  }));
}

function openSkillModal(skill) {
  const isAdmin = state.user.role === 'admin';
  const editing = !!skill;
  openModal(`
    <div class="modal-head"><h3>${editing ? 'แก้ไขสกิล' : 'เพิ่มสกิลใหม่'}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <div style="display:grid;grid-template-columns:90px 1fr;gap:12px">
        <label class="field"><span>ไอคอน</span><input id="sk-icon" maxlength="4" value="${esc(skill ? skill.icon : '🧩')}"></label>
        <label class="field"><span>ชื่อสกิล</span><input id="sk-name" maxlength="60" value="${esc(skill ? skill.name : '')}" placeholder="เช่น นักเขียนคอนเทนต์"></label>
      </div>
      <label class="field"><span>คำอธิบายสั้นๆ</span><input id="sk-desc" maxlength="160" value="${esc(skill ? skill.desc : '')}" placeholder="สกิลนี้ช่วยทำอะไร"></label>
      <label class="field"><span>System prompt</span><textarea id="sk-prompt" rows="6" placeholder="คุณคือ...">${esc(skill ? skill.prompt : '')}</textarea></label>
      ${isAdmin ? `<label class="checkbox-field"><input type="checkbox" id="sk-global" ${skill && skill.isGlobal ? 'checked' : ''}><span>สาธารณะ (ทุกคนในเว็บใช้ได้)</span></label>` : ''}
      <div class="auth-error" id="sk-err"></div>
    </div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>ยกเลิก</button>
      <button class="btn primary" id="sk-save">บันทึก</button>
    </div>`, (m) => {
    $$('[data-close]', m).forEach((b) => b.addEventListener('click', closeModal));
    $('#sk-save', m).addEventListener('click', () => {
      const errEl = $('#sk-err', m);
      const name = $('#sk-name', m).value.trim();
      const prompt = $('#sk-prompt', m).value.trim();
      if (!name) { errEl.textContent = 'กรุณากรอกชื่อสกิล'; return; }
      if (!prompt) { errEl.textContent = 'กรุณากรอก system prompt'; return; }
      const data = {
        name,
        icon: $('#sk-icon', m).value.trim() || '🧩',
        desc: $('#sk-desc', m).value.trim(),
        prompt,
        updatedAt: Date.now()
      };
      if (isAdmin) data.isGlobal = $('#sk-global', m).checked;
      if (editing) {
        Object.assign(skill, data);
      } else {
        state.db.skills.push({
          id: uid(), ownerId: state.user.id, isGlobal: false,
          createdAt: Date.now(), ...data
        });
      }
      saveDB(state.db);
      closeModal();
      renderView();
      toast('บันทึกสกิลแล้ว', 'ok');
    });
  });
}

/* ============================ runner ============================ */

function renderRunner() {
  const mode = state.runner.mode;
  document.getElementById('view').innerHTML = `
    <div class="page runner-page">
      <div class="view-head">
        <div class="tabs" style="width:220px">
          <button class="tab ${mode === 'js' ? 'active' : ''}" data-rmode="js">JavaScript</button>
          <button class="tab ${mode === 'html' ? 'active' : ''}" data-rmode="html">HTML</button>
        </div>
        <p class="hint">รันในแซนด์บ็อกซ์ (iframe คนละ origin) — โค้ดไม่สามารถแตะข้อมูลของหน้าเว็บนี้</p>
      </div>
      <div class="runner">
        <div class="runner-pane">
          <div class="runner-head">
            <strong style="font-size:13px">${mode === 'js' ? 'โค้ด JavaScript' : 'โค้ด HTML'}</strong>
            <span class="spacer"></span>
            <button class="btn sm ghost" id="runner-clear">ล้าง</button>
            <button class="btn sm primary" id="runner-run">▶ รัน</button>
          </div>
          <textarea class="runner-code" id="runner-code" spellcheck="false">${esc(state.runner.code[mode])}</textarea>
        </div>
        <div class="runner-pane">
          <div class="runner-head">
            <strong style="font-size:13px">${mode === 'js' ? 'Output' : 'Preview'}</strong>
            <span class="spacer"></span>
            ${mode === 'js' ? '<button class="btn sm ghost" id="runner-clear-out">ล้างผลลัพธ์</button>' : ''}
          </div>
          ${mode === 'js'
            ? '<div class="runner-output" id="runner-output"><span class="hint small">กด “รัน” เพื่อดูผลลัพธ์</span></div>'
            : '<div class="runner-preview" id="runner-preview"></div>'}
        </div>
      </div>
    </div>`;

  const view = document.getElementById('view');
  const codeEl = $('#runner-code', view);
  const saveCode = () => { state.runner.code[mode] = codeEl.value; };

  $$('[data-rmode]', view).forEach((b) => b.addEventListener('click', () => {
    saveCode();
    state.runner.mode = b.dataset.rmode;
    renderRunner();
  }));

  $('#runner-clear', view).addEventListener('click', () => {
    state.runner.code[mode] = mode === 'js' ? SAMPLE_JS : SAMPLE_HTML;
    renderRunner();
  });

  if (mode === 'js') {
    $('#runner-clear-out', view).addEventListener('click', () => {
      $('#runner-output', view).innerHTML = '<span class="hint small">กด “รัน” เพื่อดูผลลัพธ์</span>';
    });
  }

  $('#runner-run', view).addEventListener('click', async () => {
    saveCode();
    if (mode === 'js') {
      const out = $('#runner-output', view);
      out.innerHTML = '<div class="run-line muted">กำลังรัน…</div>';
      const res = await runJS(codeEl.value);
      out.innerHTML = '';
      for (const l of res.logs || []) {
        const d = document.createElement('div');
        d.className = 'run-line ' + (l.level || 'log');
        d.textContent = l.text;
        out.appendChild(d);
      }
      const status = document.createElement('div');
      if (res.ok) {
        status.className = 'run-line ok';
        status.textContent = '✓ รันเสร็จ';
      } else {
        status.className = 'run-line error';
        status.textContent = '✗ ' + (res.error || 'error');
      }
      out.appendChild(status);
    } else {
      runHTML(codeEl.value, $('#runner-preview', view));
    }
  });
}

/* ============================ profile ============================ */

function renderProfile() {
  const u = state.user;
  const emojis = ['🙂', '😎', '🦊', '🐱', '🐼', '🚀', '⚡', '🧠', '👾', '🌙', '🔥', '🛸'];
  const colors = ['#6d8bff', '#a06bff', '#34d399', '#f59e0b', '#f472b6', '#22d3ee', '#f87171', '#94a3b8'];
  let tempEmoji = u.avatarEmoji || '🙂';
  let tempColor = u.avatarColor || '#6d8bff';

  document.getElementById('view').innerHTML = `
    <div class="page">
      <div class="profile-grid">
        <div class="card">
          <h3>ข้อมูลโปรไฟล์</h3>
          <div class="profile-head">
            <span class="avatar-lg" id="pf-avatar" style="background:${esc(tempColor)}">${esc(tempEmoji)}</span>
            <div>
              <strong>${esc(u.name)}</strong>
              <div class="hint">${esc(u.email)} · ${u.role === 'admin' ? 'แอดมิน' : 'สมาชิก'} · เข้าร่วม ${formatDate(u.createdAt)}</div>
            </div>
          </div>
          <label class="field"><span>ชื่อที่แสดง</span><input id="pf-name" maxlength="40" value="${esc(u.name)}"></label>
          <label class="field"><span>ไบโอ</span><textarea id="pf-bio" rows="3" maxlength="200" placeholder="เล่าอะไรเกี่ยวกับคุณสั้นๆ">${esc(u.bio || '')}</textarea></label>
          <div class="field"><span>อวาตาร์</span>
            <div class="emoji-grid" id="pf-emojis">
              ${emojis.map((e) => `<button type="button" class="emoji-opt ${e === tempEmoji ? 'active' : ''}" data-emoji="${e}">${e}</button>`).join('')}
            </div>
          </div>
          <div class="field"><span>สีอวาตาร์</span>
            <div class="swatch-row" id="pf-colors">
              ${colors.map((c) => `<button type="button" class="swatch ${c === tempColor ? 'active' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
            </div>
          </div>
          <button class="btn primary" id="pf-save">บันทึกโปรไฟล์</button>
        </div>
        <div style="display:grid;gap:16px;align-content:start">
          <div class="card">
            <h3>เปลี่ยนรหัสผ่าน</h3>
            <form id="pw-form">
              <label class="field"><span>รหัสผ่านปัจจุบัน</span><input type="password" id="pw-cur" required autocomplete="current-password"></label>
              <label class="field"><span>รหัสผ่านใหม่</span><input type="password" id="pw-new" required minlength="6" autocomplete="new-password"></label>
              <label class="field"><span>ยืนยันรหัสผ่านใหม่</span><input type="password" id="pw-new2" required minlength="6" autocomplete="new-password"></label>
              <div class="auth-error" id="pw-err"></div>
              <button class="btn primary" type="submit">อัปเดตรหัสผ่าน</button>
            </form>
          </div>
          <div class="card">
            <h3>การเชื่อมต่อ AI</h3>
            <p class="hint" style="margin-bottom:12px">ผู้ให้บริการ: ${esc(providerLabel())} · โมเดล: ${esc(state.llm.model)} · ${state.llm.apiKey ? 'มีคีย์แล้ว' : 'ยังไม่มีคีย์'}</p>
            <button class="btn ghost" id="pf-api">ตั้งค่า API</button>
          </div>
        </div>
      </div>
    </div>`;

  const view = document.getElementById('view');
  const avatarEl = $('#pf-avatar', view);

  $$('[data-emoji]', view).forEach((b) => b.addEventListener('click', () => {
    tempEmoji = b.dataset.emoji;
    avatarEl.textContent = tempEmoji;
    $$('[data-emoji]', view).forEach((x) => x.classList.toggle('active', x === b));
  }));

  $$('[data-color]', view).forEach((b) => b.addEventListener('click', () => {
    tempColor = b.dataset.color;
    avatarEl.style.background = tempColor;
    $$('[data-color]', view).forEach((x) => x.classList.toggle('active', x === b));
  }));

  $('#pf-save', view).addEventListener('click', () => {
    const name = $('#pf-name', view).value.trim();
    if (!name) { toast('กรุณากรอกชื่อ', 'warn'); return; }
    u.name = name;
    u.bio = $('#pf-bio', view).value.trim();
    u.avatarEmoji = tempEmoji;
    u.avatarColor = tempColor;
    saveDB(state.db);
    renderApp();
    toast('บันทึกโปรไฟล์แล้ว', 'ok');
  });

  $('#pf-api', view).addEventListener('click', openLLMSettings);

  $('#pw-form', view).addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#pw-err', view);
    errEl.textContent = '';
    const cur = $('#pw-cur', view).value;
    const nw = $('#pw-new', view).value;
    const nw2 = $('#pw-new2', view).value;
    if (!(await verifyPassword(cur, u))) { errEl.textContent = 'รหัสผ่านปัจจุบันไม่ถูกต้อง'; return; }
    if (nw !== nw2) { errEl.textContent = 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน'; return; }
    if (nw.length < 6) { errEl.textContent = 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร'; return; }
    const { hash, salt } = await hashPassword(nw);
    u.hash = hash;
    u.salt = salt;
    saveDB(state.db);
    e.target.reset();
    toast('เปลี่ยนรหัสผ่านแล้ว', 'ok');
  });
}

/* ============================ admin ============================ */

function renderAdmin() {
  if (state.user.role !== 'admin') { navigate('chat'); return; }
  const db = state.db;
  const totalMsgs = db.chats.reduce((a, c) => a + (c.messages ? c.messages.length : 0), 0);
  const stats = {
    users: db.users.length,
    admins: db.users.filter((u) => u.role === 'admin').length,
    chats: db.chats.length,
    messages: totalMsgs,
    skills: db.skills.length
  };

  document.getElementById('view').innerHTML = `
    <div class="page">
      <div class="view-head">
        <div class="tabs" style="width:260px">
          <button class="tab ${state.adminTab === 'users' ? 'active' : ''}" data-atab="users">ผู้ใช้</button>
          <button class="tab ${state.adminTab === 'settings' ? 'active' : ''}" data-atab="settings">ตั้งค่าเว็บ</button>
        </div>
      </div>
      <div class="notice">โหมดสาธิต: บัญชีและสิทธิ์ถูกเก็บใน localStorage ของเบราว์เซอร์เครื่องนี้ — เหมาะกับเดโม/ใช้งานส่วนตัว หากต้องการหลายผู้ใช้จริงให้ต่อ backend เช่น Supabase หรือ Firebase</div>
      <div class="stats">
        <div class="stat-card"><div class="num">${stats.users}</div><div class="lbl">ผู้ใช้ทั้งหมด</div></div>
        <div class="stat-card"><div class="num">${stats.admins}</div><div class="lbl">แอดมิน</div></div>
        <div class="stat-card"><div class="num">${stats.chats}</div><div class="lbl">แชท</div></div>
        <div class="stat-card"><div class="num">${stats.messages}</div><div class="lbl">ข้อความ</div></div>
        <div class="stat-card"><div class="num">${stats.skills}</div><div class="lbl">สกิล</div></div>
      </div>
      ${state.adminTab === 'users' ? `
        <div class="table-wrap">
          <table class="admin-table">
            <thead><tr><th>ผู้ใช้</th><th>อีเมล</th><th>สิทธิ์</th><th>สถานะ</th><th>สมัครเมื่อ</th><th>จัดการ</th></tr></thead>
            <tbody>
              ${db.users.slice().sort((a, b) => a.createdAt - b.createdAt).map((u) => `
                <tr>
                  <td><div class="user-cell"><span class="avatar" style="background:${esc(u.avatarColor)}">${esc(u.avatarEmoji)}</span><span class="name">${esc(u.name)}</span></div></td>
                  <td>${esc(u.email)}</td>
                  <td>${u.role === 'admin' ? '<span class="badge admin">แอดมิน</span>' : '<span class="badge">สมาชิก</span>'}</td>
                  <td>${u.active ? '<span class="badge ok">ใช้งาน</span>' : '<span class="badge warn">ระงับ</span>'}</td>
                  <td>${formatDate(u.createdAt)}</td>
                  <td>
                    <div class="row-actions">
                      ${u.id === state.user.id ? '<span class="hint small">บัญชีคุณ</span>' : `
                        <button class="btn sm ghost" data-act="role" data-id="${u.id}">${u.role === 'admin' ? 'ลดสิทธิ์' : 'ตั้งแอดมิน'}</button>
                        <button class="btn sm ghost" data-act="active" data-id="${u.id}">${u.active ? 'ระงับ' : 'เปิดใช้'}</button>
                        <button class="btn sm ghost" data-act="reset" data-id="${u.id}">ตั้งรหัสผ่าน</button>
                        <button class="btn sm danger" data-act="del" data-id="${u.id}">ลบ</button>`}
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>` : `
        <div class="card settings-form">
          <h3>ตั้งค่าเว็บไซต์</h3>
          <label class="field"><span>ชื่อเว็บ</span><input id="set-name" maxlength="40" value="${esc(db.settings.siteName || 'Agent Studio')}"></label>
          <label class="checkbox-field"><input type="checkbox" id="set-reg" ${db.settings.allowRegistration ? 'checked' : ''}><span>เปิดรับสมัครสมาชิกใหม่</span></label>
          <button class="btn primary" id="set-save">บันทึกการตั้งค่า</button>
        </div>`}
    </div>`;

  const view = document.getElementById('view');
  $$('[data-atab]', view).forEach((b) => b.addEventListener('click', () => {
    state.adminTab = b.dataset.atab;
    renderAdmin();
  }));

  if (state.adminTab === 'users') {
    $$('[data-act]', view).forEach((b) => b.addEventListener('click', async () => {
      const u = db.users.find((x) => x.id === b.dataset.id);
      if (!u) return;
      const act = b.dataset.act;
      if (act === 'role') {
        u.role = u.role === 'admin' ? 'member' : 'admin';
        saveDB(db);
        renderAdmin();
        toast('อัปเดตสิทธิ์แล้ว', 'ok');
      } else if (act === 'active') {
        u.active = !u.active;
        saveDB(db);
        renderAdmin();
        toast(u.active ? 'เปิดใช้งานบัญชีแล้ว' : 'ระงับบัญชีแล้ว', 'ok');
      } else if (act === 'reset') {
        openResetPwModal(u);
      } else if (act === 'del') {
        if (!confirm('ลบผู้ใช้ “' + u.name + '” และข้อมูลที่เกี่ยวข้องทั้งหมด?')) return;
        db.users = db.users.filter((x) => x.id !== u.id);
        db.chats = db.chats.filter((c) => c.userId !== u.id);
        db.skills = db.skills.filter((s) => s.ownerId !== u.id || s.isGlobal);
        saveDB(db);
        renderAdmin();
        toast('ลบผู้ใช้แล้ว', 'ok');
      }
    }));
  } else {
    $('#set-save', view).addEventListener('click', () => {
      db.settings.siteName = $('#set-name', view).value.trim() || 'Agent Studio';
      db.settings.allowRegistration = $('#set-reg', view).checked;
      saveDB(db);
      renderApp();
      navigate('admin');
      toast('บันทึกการตั้งค่าเว็บแล้ว', 'ok');
    });
  }
}

function openResetPwModal(user) {
  openModal(`
    <div class="modal-head"><h3>ตั้งรหัสผ่านใหม่</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="hint" style="margin-bottom:14px">สำหรับ <strong>${esc(user.name)}</strong> (${esc(user.email)})</p>
      <label class="field"><span>รหัสผ่านใหม่</span><input type="password" id="rp-new" minlength="6" placeholder="อย่างน้อย 6 ตัวอักษร" autocomplete="new-password"></label>
      <div class="auth-error" id="rp-err"></div>
    </div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>ยกเลิก</button>
      <button class="btn primary" id="rp-save">บันทึก</button>
    </div>`, (m) => {
    $$('[data-close]', m).forEach((b) => b.addEventListener('click', closeModal));
    $('#rp-save', m).addEventListener('click', async () => {
      const pw = $('#rp-new', m).value;
      if (pw.length < 6) { $('#rp-err', m).textContent = 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'; return; }
      const { hash, salt } = await hashPassword(pw);
      user.hash = hash;
      user.salt = salt;
      saveDB(state.db);
      closeModal();
      toast('ตั้งรหัสผ่านใหม่แล้ว', 'ok');
    });
  });
}

/* ============================ init ============================ */

function init() {
  state.db = getDB();
  try { state.chat.skillId = localStorage.getItem('agentstudio_skill_v1') || null; } catch { /* ignore */ }
  const sess = getSession();
  if (sess) {
    const u = state.db.users.find((x) => x.id === sess.userId);
    if (u && u.active) state.user = u;
    else clearSession();
  }
  if (state.user) {
    state.view = 'chat';
    renderApp();
  } else {
    renderAuth();
  }
}

init();
