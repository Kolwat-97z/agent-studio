// Minimal safe markdown renderer for chat messages (no external deps)
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function inlineFormat(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => {
    const i = codes.length;
    codes.push(c);
    return '\u0000IC' + i + '\u0000';
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/\u0000IC(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
  return s;
}

function codeBlockHtml({ lang, code }) {
  const isRunnable = /^(js|javascript|mjs)$/i.test(lang || '');
  const enc = encodeURIComponent(code);
  return '<div class="codeblock" data-code="' + enc + '">'
    + '<div class="cb-head"><span class="cb-lang">' + escapeHtml(lang || 'text') + '</span>'
    + '<span class="cb-actions">'
    + '<button type="button" class="cb-btn" data-copy>คัดลอก</button>'
    + (isRunnable ? '<button type="button" class="cb-btn run" data-run>▶ รัน</button>' : '')
    + '</span></div>'
    + '<pre><code>' + escapeHtml(code) + '</code></pre>'
    + '</div>';
}

export function renderMarkdown(src) {
  const blocks = [];
  let text = String(src ?? '').replace(/\r\n/g, '\n');

  // complete fenced blocks
  text = text.replace(/```([\w+#.-]*)[ \t]*\n([\s\S]*?)```/g, (m, lang, code) => {
    const i = blocks.length;
    blocks.push({ lang: lang || 'text', code });
    return '\u0000CB' + i + '\u0000';
  });
  // unterminated fence (still streaming)
  text = text.replace(/```([\w+#.-]*)[ \t]*\n([\s\S]*)$/, (m, lang, code) => {
    const i = blocks.length;
    blocks.push({ lang: lang || 'text', code });
    return '\u0000CB' + i + '\u0000';
  });

  const lines = escapeHtml(text).split('\n');
  const out = [];
  let para = [];
  let listType = null;

  const flushPara = () => {
    if (para.length) {
      out.push('<p>' + para.map(inlineFormat).join('<br>') + '</p>');
      para = [];
    }
  };
  const closeList = () => {
    if (listType) {
      out.push(listType === 'ul' ? '</ul>' : '</ol>');
      listType = null;
    }
  };

  for (const line of lines) {
    const cb = line.match(/^\u0000CB(\d+)\u0000$/);
    if (cb) {
      flushPara(); closeList();
      out.push(codeBlockHtml(blocks[+cb[1]]));
      continue;
    }
    if (/^\s*$/.test(line)) {
      flushPara(); closeList();
      continue;
    }
    let m;
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      flushPara(); closeList();
      const lvl = Math.min(m[1].length + 1, 5);
      out.push('<h' + lvl + '>' + inlineFormat(m[2]) + '</h' + lvl + '>');
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushPara(); closeList();
      out.push('<hr>');
      continue;
    }
    if ((m = line.match(/^\s*&gt;\s?(.*)$/))) {
      flushPara(); closeList();
      out.push('<blockquote>' + inlineFormat(m[1]) + '</blockquote>');
      continue;
    }
    if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
      flushPara();
      if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
      out.push('<li>' + inlineFormat(m[1]) + '</li>');
      continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara();
      if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
      out.push('<li>' + inlineFormat(m[1]) + '</li>');
      continue;
    }
    closeList();
    para.push(line);
  }
  flushPara(); closeList();
  return out.join('\n');
}
