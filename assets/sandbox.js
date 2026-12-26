// Sandboxed code execution (iframe with allow-scripts only, opaque origin)
export function runJS(code, { timeout = 6000 } = {}) {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';
    const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const logs = [];
    let settled = false;
    let timer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      iframe.remove();
      resolve({ logs, ...result });
    };

    const onMsg = (ev) => {
      if (ev.source !== iframe.contentWindow) return;
      const d = ev.data;
      if (!d || d.token !== token) return;
      if (d.type === 'log') logs.push({ level: d.level || 'log', text: d.text });
      else if (d.type === 'done') finish({ ok: !!d.ok, error: d.error || null });
    };

    window.addEventListener('message', onMsg);
    timer = setTimeout(() => finish({ ok: false, error: 'หมดเวลา (timeout ' + timeout + 'ms)', timedOut: true }), timeout);

    const codeJson = JSON.stringify(String(code));
    const tokenJson = JSON.stringify(token);
    const srcdoc = `<!doctype html><html><body><script>
      var TOKEN = ${tokenJson};
      function fmt(v) {
        try {
          if (typeof v === 'string') return v;
          if (v instanceof Error) return v.stack || v.message;
          return JSON.stringify(v, null, 2);
        } catch (e) { return String(v); }
      }
      function send(type, payload) {
        var msg = { token: TOKEN, type: type };
        for (var k in payload) msg[k] = payload[k];
        parent.postMessage(msg, '*');
      }
      ['log', 'info', 'warn', 'error'].forEach(function (level) {
        console[level] = function () {
          var args = Array.prototype.slice.call(arguments).map(fmt);
          send('log', { level: level, text: args.join(' ') });
        };
      });
      window.onerror = function (msg, src, line, col, err) {
        send('done', { ok: false, error: (err && err.stack) || (msg + ' @' + line + ':' + col) });
      };
      window.onunhandledrejection = function (e) {
        var r = e && e.reason;
        send('done', { ok: false, error: (r && (r.stack || String(r))) || 'Unhandled rejection' });
      };
      (async function () {
        try {
          var fn = new Function('return (async function () {' + ${codeJson} + '\\n})()');
          var result = await fn();
          if (result !== undefined) console.log('=> ' + fmt(result));
          send('done', { ok: true });
        } catch (e) {
          send('done', { ok: false, error: (e && (e.stack || String(e))) || String(e) });
        }
      })();
    <\/script></body></html>`;

    iframe.srcdoc = srcdoc;
    document.body.appendChild(iframe);
  });
}

export function runHTML(html, container) {
  container.innerHTML = '';
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.srcdoc = String(html || '');
  container.appendChild(iframe);
  return iframe;
}
