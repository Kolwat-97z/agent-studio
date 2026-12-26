// Agent Studio — app logic (vanilla JS, no build step)
import {
  uid, hashPassword, verifyPassword, getDB, saveDB,
  setSession, getSession, clearSession, loadLLM, saveLLM, DEFAULT_FREEAI_KEY,
  createInvite, inviteStatus, validateInvite, consumeInvite
} from './store.js';
import { renderMarkdown, escapeHtml } from './markdown.js';
import { streamChat, PROVIDERS } from './agent.js';
import { runJS, runHTML } from './sandbox.js';
import { TOOLKIT } from './toolkit.js';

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
  body { margin:0; height:100vh; display:grid; place-items:center; background:#0b0d14; color:#f5f5f7; font-family: system-ui, sans-serif; }
  h1 { font-size: 34px; background: linear-gradient(90deg,#e53935,#b71c1c); -webkit-background-clip:text; background-clip:text; color:transparent; }
  p { color:#a4a4b0; margin-top: 8px; }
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
  toolkit: 'เครื่องมือ Pentest',
  invite: 'เชิญเพื่อน',
  skills: 'สกิล',
  runner: 'รันโค้ด',
  profile: 'โปรไฟล์',
  admin: 'จัดการระบบ'
};

const state = {
  db: null,
  user: null,
  view: 'landing',
  authMode: 'signup',
  inviteCode: null,
  llm: loadLLM(),
  chat: {
    currentId: null, skillId: null, sending: false, controller: null,
    autoAgent: (() => { try { return localStorage.getItem('agentstudio_autoagent_v1') === '1'; } catch { return false; } })()
  },
  runner: { mode: 'js', code: { js: SAMPLE_JS, html: SAMPLE_HTML } },
  toolkit: { q: '', cat: 'all' },
  pendingPrompt: null,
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
  document.removeEventListener('keydown', onEsc);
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

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function readInviteParam() {
  try {
    const p = new URLSearchParams(location.search).get('invite');
    return p ? p.trim().toUpperCase() : null;
  } catch { return null; }
}

function inviteLink(code) {
  const base = (location.origin && location.origin !== 'null')
    ? location.origin + location.pathname
    : location.href.split('?')[0].split('#')[0];
  return base + '?invite=' + encodeURIComponent(code);
}

function inviteBannerHtml() {
  if (!state.inviteCode) return '';
  const res = validateInvite(state.db, state.inviteCode);
  if (res.ok) {
    const inviter = res.inviter ? res.inviter.name : 'เพื่อนของคุณ';
    return `<div class="invite-banner ok">
      <span class="invite-banner-ico">🎟️</span>
      <div class="invite-banner-text"><strong>${esc(inviter)}</strong> เชิญคุณเข้าร่วม ${esc(siteName())} — สมัครฟรีผ่านลิงก์นี้</div>
      <button class="btn primary sm" id="invite-accept">สมัครด้วยลิงก์เชิญ</button>
    </div>`;
  }
  return `<div class="invite-banner bad">
    <span class="invite-banner-ico">⚠️</span>
    <div class="invite-banner-text">ลิงก์เชิญใช้ไม่ได้: ${esc(res.reason)}</div>
  </div>`;
}

function announceHtml() {
  const text = (state.db.settings.announcement || '').trim();
  if (!text) return '';
  return `<div class="announce"><span class="announce-ico">📢</span><span>${esc(text)}</span></div>`;
}

function canInvite(u) {
  if (!u) return false;
  if (u.role === 'admin') return true;
  return !!state.db.settings.membersCanInvite;
}

/* ============================ landing + auth ============================ */

function siteName() {
  return state.db.settings.siteName || 'Agent Studio';
}

function scrollLanding(id) {
  const landing = document.getElementById('landing');
  if (!landing) return;
  if (id === 'top') { landing.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderLanding() {
  const db = state.db;
  const allowReg = db.settings.allowRegistration;
  const inviteOk = state.inviteCode && validateInvite(db, state.inviteCode).ok;
  const canSignup = allowReg && (!db.settings.requireInvite || inviteOk);
  const name = siteName();
  const toolCount = TOOLKIT.reduce((a, c) => a + c.tools.length, 0);
  const sample = TOOLKIT[0].tools[0];
  document.title = name;

  const features = [
    { icon: '💬', title: 'แชทสตรีมมิ่ง', desc: 'คุยกับโมเดลแบบ streaming พร้อมประวัติแชท — รองรับ FreeAI, OpenRouter, OpenAI-compatible, Gemini และ Anthropic' },
    { icon: '🧩', title: 'สกิล / persona ของคุณเอง', desc: 'system prompt อิสระ สร้าง แก้ไข เก็บเป็นสกิลส่วนตัวหรือสาธารณะ — เปลี่ยนบุคลิก/หน้าที่ของเอเจนต์ได้ทุกเมื่อ' },
    { icon: '🛠️', title: `Pentest Toolkit (${toolCount}+ tools)`, desc: 'cheat sheet คำสั่งพร้อมคัดลอก — nmap, ffuf, nuclei, sqlmap, impacket, BloodHound, trivy ฯลฯ พร้อมปุ่มให้ AI อธิบายต่อ' },
    { icon: '▶️', title: 'รันโค้ดในแซนด์บ็อกซ์', desc: 'JavaScript console และ HTML preview ใน iframe แยก origin — รันโค้ดจากคำตอบของเอเจนต์ได้ในคลิกเดียว' },
    { icon: '🔗', title: 'ลิงก์เชิญเพื่อน', desc: 'สร้างลิงก์เชิญกำหนดจำนวนครั้ง/วันหมดอายุ แชร์ผ่านลิงก์หรือปุ่มแชร์ แอดมินตั้งโหมด “ต้องมีลิงก์เชิญ” ได้' },
    { icon: '🔐', title: 'สมาชิก + แอดมินครบ', desc: 'สมัคร/ล็อกอิน/โปรไฟล์/เปลี่ยนรหัสผ่าน และหน้าแอดมินจัดการผู้ใช้ ตั้งพร็อพเฉพาะแอดมิน ดูสถิติ และจัดการคำเชิญทั้งหมด' }
  ];

  document.getElementById('app').innerHTML = `
    <div class="landing" id="landing">
      <header class="land-nav">
        <div class="land-nav-inner">
          <button class="brand as-btn" data-scroll="top">
            <span class="brand-mark">⚡</span><span class="brand-name">${esc(name)}</span>
          </button>
          <nav class="land-links">
            <button data-scroll="features">ฟีเจอร์</button>
            <button data-scroll="toolkit">เครื่องมือ</button>
            <button data-scroll="nocensor">ไม่มีการกรอง</button>
            <button data-scroll="faq">คำถาม</button>
          </nav>
          <div class="land-nav-actions">
            <button class="btn ghost sm" id="land-login">เข้าสู่ระบบ</button>
            <button class="btn primary sm" id="land-signup">${canSignup ? 'เริ่มใช้งานฟรี' : 'เข้าสู่ระบบ'}</button>
          </div>
        </div>
      </header>
      ${announceHtml()}
      ${inviteBannerHtml()}

      <section class="land-hero">
        <div class="land-hero-inner">
          <span class="pill">⚡ static · GitHub Pages · BYOK · ไม่มีเซิร์ฟเวอร์</span>
          <h1>เอเจนต์ AI ในเบราว์เซอร์คุณ<br><span class="grad">ไม่มีการกรองจากตัวเว็บ</span></h1>
          <p class="land-lead">${esc(db.settings.tagline || 'แชทกับโมเดลที่คุณเลือก · สร้างสกิล/persona ของคุณเอง · รันโค้ดในแซนด์บ็อกซ์ · มีชุดเครื่องมือ Pentest ครบในเว็บเดียว')}</p>
          <div class="land-cta">
            <button class="btn primary lg" id="hero-start">${canSignup ? 'เริ่มใช้งานฟรี →' : 'เข้าสู่ระบบ →'}</button>
            <button class="btn ghost lg" id="hero-login">มีบัญชีแล้ว</button>
          </div>
          <p class="hint small">ไม่ต้องใช้บัตร · ข้อมูลอยู่ในเครื่องคุณ · ใช้คีย์ API ของคุณเอง</p>
        </div>
      </section>

      <section class="land-section" id="features">
        <div class="land-section-inner">
          <h2>ทุกอย่างที่ต้องใช้ในหน้าเดียว</h2>
          <p class="land-sub">เว็บ static ล้วน — โฮสต์บน GitHub Pages ได้ฟรี ไม่ต้องมี backend</p>
          <div class="feature-grid">
            ${features.map((f) => `<div class="feature-card"><span class="feature-ico">${f.icon}</span><h3>${esc(f.title)}</h3><p>${esc(f.desc)}</p></div>`).join('')}
          </div>
        </div>
      </section>

      <section class="land-section alt" id="toolkit">
        <div class="land-section-inner">
          <h2>Pentest Toolkit ในตัว</h2>
          <p class="land-sub">${toolCount} เครื่องมือใน ${TOOLKIT.length} หมวด — คำสั่งพร้อมใช้ กดคัดลอก หรือส่งให้ AI อธิบาย flag ทีละตัว</p>
          <div class="tk-preview">
            <div class="tk-preview-cats">
              ${TOOLKIT.map((c) => `<span class="cat-chip">${c.icon} ${esc(c.name)}</span>`).join('')}
            </div>
            <div class="tk-preview-card">
              <div class="tk-preview-head"><strong>${esc(sample.name)}</strong><span class="hint small">${esc(sample.desc)}</span></div>
              ${sample.cmds.map((c) => `<div class="cmd-row"><div class="cmd-info"><span class="cmd-label">${esc(c.label)}</span><code class="cmd-text">${esc(c.cmd)}</code></div></div>`).join('')}
            </div>
          </div>
          <div class="land-cta center"><button class="btn primary" id="tk-cta">ดูเครื่องมือทั้งหมด →</button></div>
        </div>
      </section>

      <section class="land-section" id="nocensor">
        <div class="land-section-inner">
          <h2>ไม่มีการกรองจากตัวเว็บ</h2>
          <p class="land-sub">เว็บนี้เป็นไคลเอนต์ล้วน — ไม่มีตัวกรองคำตอบ ไม่มี prompt สำเร็จรูปที่บังคับทิศทางโมเดล และไม่มีใครอยู่ระหว่างคุณกับผู้ให้บริการ</p>
          <div class="feature-grid three">
            <div class="feature-card"><span class="feature-ico">✍️</span><h3>system prompt เป็นของคุณ</h3><p>ไม่มีชุด prompt ฝังมากับเว็บ — สกิลทุกอันคือข้อความที่คุณเขียนเอง แก้ได้ตลอดเวลา</p></div>
            <div class="feature-card"><span class="feature-ico">🔀</span><h3>เลือกโมเดลเอง</h3><p>สลับผู้ให้บริการ/โมเดลได้ทุกเมื่อ — ค่าเริ่มต้นใช้ FreeAI ฟรี หรือจะใส่คีย์ OpenRouter/ผู้ให้บริการอื่นเองก็ได้ และพิมพ์ชื่อโมเดลเองได้</p></div>
            <div class="feature-card"><span class="feature-ico">🚫</span><h3>ไม่ผ่านเซิร์ฟเวอร์เรา</h3><p>ข้อความส่งตรงจากเบราว์เซอร์ไปยังผู้ให้บริการที่คุณเลือก ไม่มี backend ให้เก็บ log</p></div>
          </div>
          <p class="hint small center">สิ่งที่โมเดลตอบขึ้นอยู่กับผู้ให้บริการและ system prompt ของคุณ — ตัวเว็บไม่เพิ่มตัวกรองและไม่แก้คำตอบ</p>
        </div>
      </section>

      <section class="land-section alt" id="faq">
        <div class="land-section-inner narrow">
          <h2>คำถามที่พบบ่อย</h2>
          <div class="faq-list">
            <details><summary>ต้องสมัครสมาชิกไหม?</summary><p>ต้องมีบัญชี (เก็บใน localStorage ของเบราว์เซอร์นี้) เพื่อเก็บประวัติแชทและสกิล — บัญชีแรกที่สร้างจะเป็นแอดมินของเว็บอัตโนมัติ</p></details>
            <details><summary>ชวนเพื่อนยังไง?</summary><p>ไปที่เมนู “เชิญเพื่อน” แล้วกดสร้างลิงก์เชิญ (กำหนดจำนวนครั้งที่ใช้ได้และวันหมดอายุ) จากนั้นส่งลิงก์ให้เพื่อน — เมื่อเพื่อนเปิดลิงก์จะสมัครผ่านหน้าสมัครได้ทันที แอดมินสามารถบังคับให้สมัครได้เฉพาะผู้มีลิงก์เชิญได้ในหน้า “จัดการระบบ”</p></details>
            <details><summary>ข้อมูลของฉันอยู่ที่ไหน?</summary><p>อยู่ในเบราว์เซอร์เครื่องนี้ทั้งหมด ไม่มีเซิร์ฟเวอร์ ไม่ sync ข้ามอุปกรณ์ — ล้างข้อมูลเว็บเมื่อไหร่ก็หายไป</p></details>
            <details><summary>ใช้โมเดลอะไรได้บ้าง?</summary><p>FreeAI (ฟรี), OpenRouter, OpenAI-compatible (รวม local endpoint), Google Gemini และ Anthropic — ใส่ API key ของคุณเองในหน้า “ตั้งค่า AI”</p></details>
            <details><summary>“ไม่มีการกรอง” หมายถึงอะไร?</summary><p>ตัวเว็บไม่มีการกรองหรือแก้ไขคำตอบ และไม่มี prompt สำเร็จรูปที่บังคับให้โมเดลพูด/ไม่พูด — แต่โมเดลแต่ละตัวก็มีนโยบายของผู้ให้บริการอยู่แล้ว คุณเลือกโมเดลและเขียน system prompt ได้เองเต็มที่</p></details>
            <details><summary>รันโค้ดปลอดภัยไหม?</summary><p>โค้ดรันใน &lt;iframe sandbox="allow-scripts"&gt; ซึ่งแยก origin จากหน้าเว็บ — เข้าถึงข้อมูล/คุกกี้ของหน้าเว็บนี้ไม่ได้ และมี timeout 6 วินาที</p></details>
            <details><summary>เอาไปใช้เองยังไง?</summary><p>โค้ดอยู่บน GitHub repo เดียวกัน — fork หรือ clone แล้วเปิด GitHub Pages ได้ทันที เปลี่ยนชื่อเว็บได้ในหน้า “จัดการระบบ”</p></details>
            <details><summary>มีค่าใช้จ่ายไหม?</summary><p>ตัวเว็บฟรี (static) — ค่า API จ่ายให้ผู้ให้บริการโมเดลที่คุณเลือกเอง</p></details>
          </div>
        </div>
      </section>

      <footer class="land-foot">
        <div class="land-section-inner">
          <div class="brand"><span class="brand-mark">⚡</span><span class="brand-name">${esc(name)}</span></div>
          <p class="hint small">Static app on GitHub Pages · ไม่มี analytics · ข้อมูลอยู่ใน localStorage · ใช้คีย์ API ของคุณเอง</p>
        </div>
      </footer>
    </div>`;

  $$('[data-scroll]').forEach((b) => b.addEventListener('click', () => scrollLanding(b.dataset.scroll)));
  const start = () => openAuthModal(canSignup ? state.authMode : 'login');
  const login = () => openAuthModal('login');
  $('#land-login').addEventListener('click', login);
  $('#hero-login').addEventListener('click', login);
  $('#land-signup').addEventListener('click', start);
  $('#hero-start').addEventListener('click', start);
  $('#tk-cta').addEventListener('click', () => openAuthModal(canSignup ? state.authMode : 'login'));
  const acceptBtn = $('#invite-accept');
  if (acceptBtn) acceptBtn.addEventListener('click', () => openAuthModal(canSignup ? 'signup' : 'login'));
}

function openAuthModal(mode) {
  const db = state.db;
  const allowReg = db.settings.allowRegistration;
  const requireInvite = !!db.settings.requireInvite;
  const invRes = state.inviteCode ? validateInvite(db, state.inviteCode) : null;
  const inviteOk = !!(invRes && invRes.ok);
  const inviterName = inviteOk && invRes.inviter ? invRes.inviter.name : null;
  const canSignup = allowReg && (!requireInvite || inviteOk);
  let m = mode || state.authMode || 'login';
  if (m === 'signup' && !canSignup) m = 'login';
  state.authMode = m;

  const headTitle = m === 'login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก';

  openModal(`
    <div class="modal-head">
      <h3>${headTitle}</h3>
      <button class="icon-btn" data-close>✕</button>
    </div>
    <div class="modal-body">
      <div class="tabs auth-tabs">
        <button class="tab ${m === 'login' ? 'active' : ''}" data-mode="login">เข้าสู่ระบบ</button>
        ${canSignup ? `<button class="tab ${m === 'signup' ? 'active' : ''}" data-mode="signup">สมัครสมาชิก</button>` : ''}
      </div>
      ${m !== 'login' && inviteOk ? `
        <div class="invite-chip">
          <span class="invite-chip-ico">🎟️</span>
          <div>คุณได้รับคำเชิญจาก <strong>${esc(inviterName || 'เพื่อน')}</strong>
          ${invRes.invite.maxUses ? `<span class="hint small"> · เหลือสิทธิ์ ${Math.max(0, invRes.invite.maxUses - invRes.invite.uses)}/${invRes.invite.maxUses}</span>` : ''}</div>
        </div>` : ''}
      <form id="auth-form" autocomplete="on">
        ${m !== 'login' ? '<label class="field"><span>ชื่อที่แสดง</span><input name="name" required maxlength="40" placeholder="เช่น Somchai"></label>' : ''}
        <label class="field"><span>อีเมล</span><input name="email" type="email" required placeholder="you@example.com" autocomplete="username"></label>
        <label class="field"><span>รหัสผ่าน</span><input name="password" type="password" required minlength="6" placeholder="อย่างน้อย 6 ตัวอักษร" autocomplete="${m === 'login' ? 'current-password' : 'new-password'}"></label>
        <div class="auth-error" id="auth-error"></div>
        <button class="btn primary block" type="submit">${m === 'login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</button>
      </form>
      ${requireInvite && !inviteOk && m === 'login' ? '<p class="hint center">โหมดเฉพาะผู้มีลิงก์เชิญ — ต้องเปิดลิงก์เชิญจากเพื่อนก่อนจึงจะสมัครได้</p>' : ''}
      ${!allowReg ? '<p class="hint center">ขณะนี้ปิดรับสมัครสมาชิกใหม่</p>' : ''}
      <p class="hint center">โหมดสาธิต: ข้อมูลบัญชีเก็บใน localStorage ของเบราว์เซอร์นี้</p>
    </div>`, (modal) => {
    $$('[data-close]', modal).forEach((b) => b.addEventListener('click', closeModal));
    $$('[data-mode]', modal).forEach((b) => b.addEventListener('click', () => openAuthModal(b.dataset.mode)));
    $('#auth-form', modal).addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const errEl = $('#auth-error', modal);
      errEl.textContent = '';
      const email = String(fd.get('email') || '').trim().toLowerCase();
      const password = String(fd.get('password') || '');
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        if (m === 'login') {
          const user = state.db.users.find((u) => u.email === email);
          if (!user || !(await verifyPassword(password, user))) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
          if (!user.active) throw new Error('บัญชีนี้ถูกระงับการใช้งาน');
          user.lastLoginAt = Date.now();
          saveDB(state.db);
          state.user = user;
          setSession(user.id);
          closeModal();
          state.view = 'chat';
          renderApp();
          toast('ยินดีต้อนรับกลับ ' + user.name, 'ok');
        } else {
          const name = String(fd.get('name') || '').trim();
          if (name.length < 1) throw new Error('กรุณากรอกชื่อ');
          if (state.db.users.some((u) => u.email === email)) throw new Error('อีเมลนี้ถูกใช้งานแล้ว');
          if (m === 'signup' && !state.db.settings.allowRegistration) throw new Error('ปิดรับสมัครสมาชิกใหม่');
          const inviteCheck = state.inviteCode ? validateInvite(state.db, state.inviteCode) : null;
          if (m === 'signup' && state.db.settings.requireInvite && !(inviteCheck && inviteCheck.ok)) {
            throw new Error('ต้องมีลิงก์เชิญที่ยังใช้ได้จึงสมัครได้' + (state.inviteCode && !inviteCheck.ok ? ' (' + inviteCheck.reason + ')' : ''));
          }
          const { hash, salt } = await hashPassword(password);
          const user = {
            id: uid(), name, email,
            role: state.db.users.length === 0 ? 'admin' : 'member',
            active: true, salt, hash, bio: '',
            avatarEmoji: '🙂', avatarColor: '#e53935',
            invitedBy: inviteCheck && inviteCheck.ok ? inviteCheck.invite.createdBy : null,
            inviteCode: inviteCheck && inviteCheck.ok ? inviteCheck.invite.code : null,
            createdAt: Date.now(), lastLoginAt: Date.now()
          };
          if (inviteCheck && inviteCheck.ok) consumeInvite(state.db, inviteCheck.invite, user.id);
          state.db.users.push(user);
          saveDB(state.db);
          state.user = user;
          setSession(user.id);
          if (inviteCheck && inviteCheck.ok) {
            state.inviteCode = null;
            try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ }
          }
          closeModal();
          state.view = 'chat';
          renderApp();
          toast('สมัครสมาชิกสำเร็จ', 'ok');
        }
      } catch (err) {
        errEl.textContent = (err && err.message) || 'เกิดข้อผิดพลาด';
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function logout() {
  if (state.chat.controller) state.chat.controller.abort();
  clearSession();
  state.user = null;
  state.chat.currentId = null;
  state.chat.sending = false;
  state.chat.controller = null;
  state.view = 'landing';
  state.authMode = 'login';
  renderLanding();
}

/* ============================ shell ============================ */

const NAV = [
  { id: 'chat', label: 'แชทเอเจนต์', icon: '💬' },
  { id: 'toolkit', label: 'เครื่องมือ', icon: '🛠️' },
  { id: 'invite', label: 'เชิญเพื่อน', icon: '🔗' },
  { id: 'skills', label: 'สกิล', icon: '🧩' },
  { id: 'runner', label: 'รันโค้ด', icon: '▶️' },
  { id: 'profile', label: 'โปรไฟล์', icon: '👤' }
];

function renderApp() {
  const u = state.user;
  const isAdmin = u.role === 'admin';
  const nav = NAV
    .filter((n) => n.id !== 'invite' || canInvite(u))
    .concat(isAdmin ? [{ id: 'admin', label: 'จัดการระบบ', icon: '🛡️' }] : []);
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
            ${isAdmin ? '<button class="btn ghost sm" id="api-btn">⚙️ ตั้งค่า AI (แอดมิน)</button>' : ''}
          </div>
        </header>
        ${announceHtml()}
        <section class="view" id="view"></section>
      </div>
    </div>`;

  $$('.nav-item').forEach((b) => b.addEventListener('click', () => navigate(b.dataset.view)));
  $('#logout-btn').addEventListener('click', logout);
  const apiBtn = $('#api-btn');
  if (apiBtn) apiBtn.addEventListener('click', openLLMSettings);
  $('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  renderView();
}

function navigate(id) {
  if (id === 'admin' && state.user.role !== 'admin') return;
  if (id === 'invite' && !canInvite(state.user)) return;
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
  else if (state.view === 'toolkit') renderToolkit();
  else if (state.view === 'invite') renderInvite();
  else if (state.view === 'skills') renderSkills();
  else if (state.view === 'runner') renderRunner();
  else if (state.view === 'profile') renderProfile();
  else if (state.view === 'admin') renderAdmin();
}

/* ============================ LLM settings modal ============================ */

function openLLMSettings() {
  if (!state.user || state.user.role !== 'admin') {
    toast('เฉพาะแอดมินเท่านั้นที่ตั้งค่า API key ได้', 'err');
    return;
  }
  const llm = loadLLM(state.db);
  const prov = PROVIDERS[llm.provider] || PROVIDERS.freeai;
  openModal(`
    <div class="modal-head"><h3>ตั้งค่า API Key ของแอดมิน</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="hint" style="margin-bottom:14px">🔒 P0: คีย์นี้เป็นของแอดมินและใช้สำหรับทุกคนในระบบ สมาชิกไม่สามารถดูหรือเปลี่ยนได้ ค่าถูกเก็บในพร็อพเฉพาะแอดมินของเบราว์เซอร์นี้</p>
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
        <input id="llm-key" type="password" value="${esc(llm.apiKey)}" placeholder="fai_... หรือ sk-..." autocomplete="off">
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
      const keyInput = $('#llm-key', m);
      if (providerSel.value === 'freeai') keyInput.value = DEFAULT_FREEAI_KEY;
      else if (keyInput.value === DEFAULT_FREEAI_KEY) keyInput.value = '';
    });
    $$('[data-close]', m).forEach((b) => b.addEventListener('click', closeModal));
    $('#llm-save', m).addEventListener('click', () => {
      if (!state.user || state.user.role !== 'admin') {
        toast('เฉพาะแอดมินเท่านั้นที่ตั้งค่า API key ได้', 'err');
        closeModal();
        return;
      }
      const provider = providerSel.value;
      const p = PROVIDERS[provider];
      saveLLM(state.db, {
        provider,
        model: $('#llm-model', m).value.trim() || p.defaultModel,
        baseUrl: $('#llm-base', m).value.trim(),
        apiKey: $('#llm-key', m).value.trim()
      });
      state.llm = loadLLM(state.db);
      closeModal();
      toast('บันทึก API Key ของแอดมินแล้ว (ใช้กับทุกคนในระบบ)', 'ok');
      updateModelBadge();
      renderView();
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
  if (m.role === 'tool') {
    const logs = (m.logs || []).map((l) => `<div class="run-line ${esc(l.level || 'log')}">${esc(l.text)}</div>`).join('');
    return `<div class="msg tool">
      <div class="msg-role">🖥️ แซนด์บ็อกซ์</div>
      <div class="msg-body">
        <div class="codeblock" data-code="${encodeURIComponent(m.code || '')}">
          <div class="cb-head"><span class="cb-lang">js</span><span class="cb-actions"><button type="button" class="cb-btn" data-copy>คัดลอก</button></span></div>
          <pre><code>${esc(m.code || '')}</code></pre>
        </div>
        <div class="tool-output">${logs || '<div class="run-line muted">(ไม่มี output)</div>'}
          <div class="run-line ${m.ok ? 'ok' : 'error'}">${m.ok ? '✓ รันเสร็จ' : '✗ ' + esc(m.error || 'error')}</div>
        </div>
      </div>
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
          <label class="auto-toggle" title="ให้ AI รันโค้ด JavaScript ในแซนด์บ็อกซ์และอ่านผลลัพธ์เองอัตโนมัติ (สูงสุด 5 รอบ)">
            <input type="checkbox" id="auto-agent" ${state.chat.autoAgent ? 'checked' : ''}>
            <span>🤖 Auto Agent</span>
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

  $('#auto-agent').addEventListener('change', (e) => {
    state.chat.autoAgent = e.target.checked;
    try { localStorage.setItem('agentstudio_autoagent_v1', state.chat.autoAgent ? '1' : '0'); } catch { /* ignore */ }
    toast(state.chat.autoAgent ? 'เปิดโหมด Auto Agent — AI รันโค้ดในแซนด์บ็อกซ์ได้เอง' : 'ปิดโหมด Auto Agent', 'ok');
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

  if (state.pendingPrompt) {
    const p = $('#prompt');
    if (p) {
      p.value = state.pendingPrompt;
      state.pendingPrompt = null;
      autoGrow(p);
      p.focus();
    }
  }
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

const AUTO_AGENT_PROMPT = [
  'You are an autonomous coding agent with access to a JavaScript sandbox.',
  'When you need to compute, verify, test or demonstrate code, output a single fenced code block tagged js, e.g.',
  '```js',
  'console.log(2 + 2);',
  '```',
  'The app executes the block automatically in a sandboxed iframe and sends the console output back to you in the next message. Then continue until the task is done and give the final answer as normal text.',
  'Sandbox limits: JavaScript only (no DOM, no network/fetch, no Node.js APIs, no imports), output via console.log, 6 second timeout, max 5 automatic runs per turn.',
  'After you receive the sandbox output, summarize the final answer in plain text without another code block unless the user asked for code.',
  'If no code execution is needed, just answer directly.'
].join('\n');

const MAX_AUTO_STEPS = 5;

function extractJsBlocks(text) {
  const out = [];
  const re = /```(?:js|javascript|mjs)[ \t]*\n([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const code = m[1].trim();
    if (code) out.push(code);
  }
  return out;
}

function formatSandboxResult(res) {
  const lines = (res.logs || []).map((l) => l.text);
  let out = lines.join('\n');
  if (out.length > 6000) out = out.slice(0, 6000) + '\n…(ตัดข้อความยาว)';
  if (!res.ok) out += (out ? '\n' : '') + 'ERROR: ' + (res.error || 'unknown error');
  return out || '(ไม่มี output)';
}

function buildHistory(messages) {
  const out = [];
  for (const m of messages) {
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const content = m.role === 'tool'
      ? 'ผลลัพธ์จากการรันโค้ดในแซนด์บ็อกซ์:\n```\n' + m.content + '\n```'
      : m.content;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += '\n\n' + content;
    else out.push({ role, content });
  }
  return out;
}

async function onSend(e) {
  if (e) e.preventDefault();
  if (state.chat.sending) return;
  const input = document.getElementById('prompt');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  state.llm = loadLLM(state.db);
  if (!state.llm.apiKey) {
    toast(state.user.role === 'admin' ? 'กรุณาตั้งค่า API key ของแอดมินก่อนใช้งาน' : 'แอดมินยังไม่ได้ตั้งค่า API key', 'warn');
    if (state.user.role === 'admin') openLLMSettings();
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

  const controller = new AbortController();
  state.chat.controller = controller;
  const skill = visibleSkills().find((s) => s.id === (chat.skillId || state.chat.skillId));
  const baseSystem = skill ? skill.prompt : '';
  const system = state.chat.autoAgent
    ? (baseSystem ? baseSystem + '\n\n' : '') + AUTO_AGENT_PROMPT
    : baseSystem;

  const executed = new Set();
  let autoRuns = 0;
  let acc = '';

  const paint = (acc) => {
    const bubble = document.getElementById('streaming-body');
    if (bubble) {
      bubble.innerHTML = renderMarkdown(acc) + '<span class="cursor"></span>';
      scrollMessages();
    }
  };

  try {
    while (true) {
      const history = buildHistory(chat.messages);
      acc = '';
      let lastPaint = 0;
      const llm = loadLLM(state.db);
      for await (const chunk of streamChat({
        provider: llm.provider,
        apiKey: llm.apiKey,
        baseUrl: llm.baseUrl,
        model: llm.model,
        system,
        messages: history,
        signal: controller.signal
      })) {
        acc += chunk;
        const now = performance.now();
        if (now - lastPaint > 70) {
          lastPaint = now;
          paint(acc);
        }
      }
      if (!acc.trim()) acc = '(ไม่มีคำตอบ)';
      chat.messages.push({ role: 'assistant', content: acc, ts: Date.now() });
      chat.updatedAt = Date.now();
      saveDB(state.db);

      if (!state.chat.autoAgent || controller.signal.aborted) break;
      const blocks = extractJsBlocks(acc).filter((c) => !executed.has(c));
      if (!blocks.length || autoRuns >= MAX_AUTO_STEPS) break;

      for (const code of blocks) {
        if (controller.signal.aborted) break;
        autoRuns++;
        executed.add(code);
        const res = await runJS(code, { timeout: 6000 });
        chat.messages.push({
          role: 'tool',
          content: formatSandboxResult(res),
          code,
          logs: res.logs || [],
          ok: !!res.ok,
          error: res.error || null,
          ts: Date.now()
        });
        chat.updatedAt = Date.now();
        saveDB(state.db);
        if (state.view === 'chat') {
          renderMessages();
          scrollMessages();
        }
      }
      if (controller.signal.aborted) break;
      // next round: show prior messages and a fresh streaming bubble
      if (state.view === 'chat') {
        renderMessages();
        appendStreamingBubble();
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      const partial = acc.trim();
      chat.messages.push({ role: 'assistant', content: partial ? partial + '\n\n(หยุดการตอบแล้ว)' : '(หยุดการตอบแล้ว)', ts: Date.now() });
    } else {
      const msg = '⚠️ ' + ((err && err.message) || 'เชื่อมต่อไม่สำเร็จ');
      chat.messages.push({ role: 'assistant', content: (acc.trim() ? acc + '\n\n' : '') + msg, ts: Date.now() });
    }
  } finally {
    state.chat.controller = null;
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

/* ============================ toolkit ============================ */

function renderToolkit() {
  const view = document.getElementById('view');
  if (!view) return;
  view.innerHTML = `
    <div class="page">
      <div class="view-head">
        <p class="hint">ชุดคำสั่งและเครื่องมือที่ใช้บ่อยในงาน Pentest / CTF / Lab — กดคัดลอก หรือส่งให้ AI อธิบายต่อได้</p>
      </div>
      <div class="toolbar-row">
        <input id="tk-search" type="search" placeholder="ค้นหาเครื่องมือ เช่น nmap, xss, kerberos, trivy…" value="${esc(state.toolkit.q)}">
        <span class="hint small" id="tk-count"></span>
      </div>
      <div class="cat-chips" id="tk-cats"></div>
      <div id="tk-list"></div>
    </div>`;

  const cats = $('#tk-cats', view);
  const renderCats = () => {
    const items = [{ id: 'all', icon: '📦', name: 'ทั้งหมด' }, ...TOOLKIT];
    cats.innerHTML = items
      .map((c) => `<button class="cat-chip as-btn ${state.toolkit.cat === c.id ? 'active' : ''}" data-cat="${c.id}">${c.icon} ${esc(c.name)}</button>`)
      .join('');
    $$('[data-cat]', cats).forEach((b) => b.addEventListener('click', () => {
      state.toolkit.cat = b.dataset.cat;
      renderCats();
      renderToolkitList(view);
    }));
  };

  $('#tk-search', view).addEventListener('input', (e) => {
    state.toolkit.q = e.target.value;
    renderToolkitList(view);
  });
  $('#tk-list', view).addEventListener('click', onToolkitClick);

  renderCats();
  renderToolkitList(view);
}

function onToolkitClick(e) {
  const copyBtn = e.target.closest('[data-copycmd]');
  if (copyBtn) {
    const cmd = decodeURIComponent(copyBtn.dataset.copycmd);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cmd).then(() => toast('คัดลอกคำสั่งแล้ว', 'ok')).catch(() => toast('คัดลอกไม่สำเร็จ', 'err'));
    } else {
      toast('คัดลอกไม่สำเร็จ', 'err');
    }
    return;
  }
  const askBtn = e.target.closest('[data-ask]');
  if (askBtn) {
    state.chat.currentId = null;
    state.chat.skillId = 'seed-6';
    try { localStorage.setItem('agentstudio_skill_v1', 'seed-6'); } catch { /* ignore */ }
    state.pendingPrompt = decodeURIComponent(askBtn.dataset.ask);
    navigate('chat');
  }
}

function renderToolkitList(view) {
  const list = $('#tk-list', view);
  const countEl = $('#tk-count', view);
  if (!list) return;
  const q = state.toolkit.q.trim().toLowerCase();
  const cat = state.toolkit.cat;
  const cats = TOOLKIT.filter((c) => cat === 'all' || c.id === cat);
  let total = 0;

  const html = cats.map((c) => {
    const tools = c.tools.filter((t) => {
      if (!q) return true;
      const hay = (t.name + ' ' + t.desc + ' ' + (t.cmds || []).map((x) => x.label + ' ' + x.cmd).join(' ')).toLowerCase();
      return hay.includes(q) || c.name.toLowerCase().includes(q);
    });
    if (!tools.length) return '';
    total += tools.length;
    return `<section class="tk-cat">
      <div class="tk-cat-head"><h3>${c.icon} ${esc(c.name)}</h3><span class="hint small">${esc(c.blurb)}</span></div>
      <div class="tool-grid">
        ${tools.map((t) => {
          const ask = encodeURIComponent(`อธิบายวิธีใช้ ${t.name} สำหรับงาน ${c.name} แบบละเอียด พร้อมตัวอย่างคำสั่งและ flag ที่สำคัญ`);
          return `<article class="tool-card">
            <div class="tool-head">
              <h3>${esc(t.name)}</h3>
              ${t.link ? `<a class="tool-link" href="${esc(t.link)}" target="_blank" rel="noopener noreferrer">เอกสาร ↗</a>` : ''}
            </div>
            <p class="tool-desc">${esc(t.desc)}</p>
            ${(t.cmds && t.cmds.length)
              ? `<div class="cmd-list">${t.cmds.map((cm) => `<div class="cmd-row"><div class="cmd-info"><span class="cmd-label">${esc(cm.label)}</span><code class="cmd-text">${esc(cm.cmd)}</code></div><button class="cb-btn" data-copycmd="${encodeURIComponent(cm.cmd)}">คัดลอก</button></div>`).join('')}</div>`
              : ''}
            <div class="tool-foot"><button class="btn sm ghost" data-ask="${ask}">🤖 ถาม AI เกี่ยวกับ ${esc(t.name)}</button></div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }).join('');

  list.innerHTML = html || '<p class="hint" style="padding:20px 0">ไม่พบเครื่องมือที่ค้นหา</p>';
  if (countEl) countEl.textContent = `พบ ${total} เครื่องมือ`;
}

/* ============================ invite links ============================ */

const INVITE_STATUS = {
  active: { label: 'ใช้งานได้', cls: 'ok' },
  revoked: { label: 'ยกเลิกแล้ว', cls: 'warn' },
  expired: { label: 'หมดอายุ', cls: 'warn' },
  used: { label: 'ใช้ครบแล้ว', cls: '' }
};

function inviteCardHtml(inv, showOwner = false) {
  const st = inviteStatus(inv);
  const meta = INVITE_STATUS[st] || INVITE_STATUS.used;
  const link = inviteLink(inv.code);
  const owner = state.db.users.find((u) => u.id === inv.createdBy);
  const exp = inv.expiresAt ? ('หมดอายุ ' + formatDate(inv.expiresAt)) : 'ไม่มีวันหมดอายุ';
  return `<div class="invite-card ${st === 'active' ? '' : 'inactive'}">
    <div class="invite-card-head">
      <span class="badge ${meta.cls}">${meta.label}</span>
      <code class="invite-code">${esc(inv.code)}</code>
      ${showOwner ? `<span class="hint small">โดย ${esc(owner ? owner.name : 'ผู้ใช้ที่ถูกลบ')}</span>` : ''}
      <span class="hint small">ใช้แล้ว ${inv.uses}/${inv.maxUses || '∞'} · ${esc(exp)}${inv.note ? ' · ' + esc(inv.note) : ''}</span>
    </div>
    <div class="invite-link-row">
      <input class="input" readonly value="${esc(link)}" aria-label="ลิงก์เชิญ" onfocus="this.select()">
      <button class="btn sm primary" data-copy="${esc(inv.code)}">คัดลอก</button>
      <button class="btn sm ghost" data-share="${esc(inv.code)}">แชร์</button>
      ${st === 'active' ? `<button class="btn sm ghost" data-revoke="${inv.id}">ยกเลิก</button>` : ''}
      <button class="btn sm danger" data-del-inv="${inv.id}">ลบ</button>
    </div>
  </div>`;
}

function bindInviteActions(root, rerender) {
  $$('[data-copy]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await copyText(inviteLink(b.dataset.copy));
    toast(ok ? 'คัดลอกลิงก์เชิญแล้ว' : 'คัดลอกไม่สำเร็จ — ลองคัดลอกจากช่องลิงก์เอง', ok ? 'ok' : 'warn');
  }));
  $$('[data-share]', root).forEach((b) => b.addEventListener('click', async () => {
    const url = inviteLink(b.dataset.share);
    if (navigator.share) {
      try {
        await navigator.share({ title: siteName(), text: 'เข้าร่วม ' + siteName() + ' ผ่านลิงก์เชิญนี้', url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const ok = await copyText(url);
    toast(ok ? 'คัดลอกลิงก์แล้ว (เบราว์เซอร์นี้ไม่รองรับปุ่มแชร์)' : 'แชร์ไม่สำเร็จ', ok ? 'ok' : 'warn');
  }));
  $$('[data-revoke]', root).forEach((b) => b.addEventListener('click', () => {
    const inv = state.db.invites.find((i) => i.id === b.dataset.revoke);
    if (!inv) return;
    inv.revoked = true;
    saveDB(state.db);
    rerender();
    toast('ยกเลิกลิงก์เชิญแล้ว', 'ok');
  }));
  $$('[data-del-inv]', root).forEach((b) => b.addEventListener('click', () => {
    if (!confirm('ลบลิงก์เชิญนี้ถาวร?')) return;
    state.db.invites = state.db.invites.filter((i) => i.id !== b.dataset.delInv);
    saveDB(state.db);
    rerender();
    toast('ลบลิงก์เชิญแล้ว', 'ok');
  }));
}

function renderInvite() {
  const u = state.user;
  const s = state.db.settings;
  const isAdmin = u.role === 'admin';
  const allowed = canInvite(u);
  const mine = state.db.invites.filter((i) => i.createdBy === u.id);
  const activeCount = mine.filter((i) => inviteStatus(i) === 'active').length;
  const limit = Math.max(0, Number(s.maxInvitesPerUser) || 0);
  const remaining = isAdmin ? Infinity : Math.max(0, limit - activeCount);
  const ttlDefault = [1, 7, 30, 0].includes(Number(s.inviteTTLDays)) ? Number(s.inviteTTLDays) : 7;

  const view = document.getElementById('view');
  view.innerHTML = `
    <div class="page">
      <div class="notice invite-notice">ลิงก์เชิญใช้ได้เฉพาะในเบราว์เซอร์/อุปกรณ์นี้ (โหมดสาธิตเก็บข้อมูลใน localStorage) — แชร์ลิงก์ให้เพื่อนที่เปิดเว็บนี้บนเครื่องเดียวกัน หรือต่อ backend เพื่อใช้ข้ามเครื่อง</div>
      ${!allowed ? `
        <div class="card">
          <h3>ปิดการสร้างลิงก์เชิญสำหรับสมาชิก</h3>
          <p class="hint">แอดมินปิดฟีเจอร์นี้ไว้ — ติดต่อแอดมินหากต้องการลิงก์เชิญ</p>
        </div>` : `
        <div class="card invite-create">
          <h3>🔗 สร้างลิงก์เชิญใหม่</h3>
          <div class="invite-form">
            <label class="field"><span>จำนวนครั้งที่ใช้ได้</span>
              <select id="inv-max">
                <option value="1">1 ครั้ง</option>
                <option value="3">3 ครั้ง</option>
                <option value="5" selected>5 ครั้ง</option>
                <option value="10">10 ครั้ง</option>
                <option value="0">ไม่จำกัด</option>
              </select>
            </label>
            <label class="field"><span>อายุลิงก์</span>
              <select id="inv-ttl">
                <option value="1" ${ttlDefault === 1 ? 'selected' : ''}>1 วัน</option>
                <option value="7" ${ttlDefault === 7 ? 'selected' : ''}>7 วัน</option>
                <option value="30" ${ttlDefault === 30 ? 'selected' : ''}>30 วัน</option>
                <option value="0" ${ttlDefault === 0 ? 'selected' : ''}>ไม่มีวันหมดอายุ</option>
              </select>
            </label>
            <label class="field"><span>บันทึก (ไม่บังคับ)</span>
              <input id="inv-note" maxlength="60" placeholder="เช่น สำหรับกลุ่มเพื่อน">
            </label>
          </div>
          <div class="invite-create-foot">
            <button class="btn primary" id="inv-create" ${remaining <= 0 ? 'disabled' : ''}>สร้างลิงก์เชิญ</button>
            <span class="hint small">${isAdmin ? 'แอดมินสร้างได้ไม่จำกัด' : `ลิงก์ที่ใช้งานได้: ${activeCount}/${limit}`}</span>
          </div>
        </div>
        <div class="invite-list-head">
          <h3>ลิงก์เชิญของฉัน</h3>
          <span class="hint small">${mine.length} ลิงก์</span>
        </div>
        ${mine.length
          ? `<div class="invite-list">${mine.map((i) => inviteCardHtml(i)).join('')}</div>`
          : '<div class="card"><p class="hint">ยังไม่มีลิงก์เชิญ — กด “สร้างลิงก์เชิญ” ด้านบน</p></div>'}`}
    </div>`;

  if (allowed) {
    const createBtn = $('#inv-create', view);
    if (createBtn) createBtn.addEventListener('click', () => {
      if (!canInvite(state.user)) return;
      if (remaining <= 0) { toast('ลิงก์ที่ใช้งานได้ครบโควต้าแล้ว — ยกเลิกลิงก์เก่าหรือลบก่อน', 'warn'); return; }
      const maxUses = Number($('#inv-max', view).value) || 0;
      const ttlDays = Number($('#inv-ttl', view).value);
      const note = $('#inv-note', view).value.trim();
      const inv = createInvite(state.db, { createdBy: state.user.id, maxUses, ttlDays, note });
      saveDB(state.db);
      renderInvite();
      toast('สร้างลิงก์เชิญแล้ว: ' + inv.code, 'ok');
    });
  }
  bindInviteActions(view, renderInvite);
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
  const colors = ['#e53935', '#b71c1c', '#ffffff', '#9e9e9e', '#ff6b6b', '#4a4a52', '#d32f2f', '#616161'];
  let tempEmoji = u.avatarEmoji || '🙂';
  let tempColor = u.avatarColor || '#e53935';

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
            ${u.role === 'admin'
              ? `<p class="hint" style="margin-bottom:12px">🔒 API Key ของแอดมิน (ใช้กับทุกคน): ${esc(providerLabel())} · ${esc(state.llm.model)} · ${state.llm.apiKey ? 'มีคีย์แล้ว' : 'ยังไม่มีคีย์'}</p>
                 <button class="btn ghost" id="pf-api">ตั้งค่า API Key ของแอดมิน</button>`
              : `<p class="hint" style="margin-bottom:12px">การเชื่อมต่อ AI ถูกกำหนดโดยแอดมินของระบบ (${esc(providerLabel())} · ${esc(state.llm.model)}) — สมาชิกไม่สามารถดูหรือเปลี่ยน API key ได้</p>`}
          </div>
          ${canInvite(u) ? `<div class="card">
            <h3>🔗 เชิญเพื่อน</h3>
            <p class="hint" style="margin-bottom:12px">คุณสร้างลิงก์เชิญไว้ ${state.db.invites.filter((i) => i.createdBy === u.id).length} ลิงก์</p>
            <button class="btn ghost" id="pf-invite">ไปที่หน้าเชิญเพื่อน</button>
          </div>` : ''}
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

  const pfApi = $('#pf-api', view);
  if (pfApi) pfApi.addEventListener('click', openLLMSettings);
  const pfInvite = $('#pf-invite', view);
  if (pfInvite) pfInvite.addEventListener('click', () => navigate('invite'));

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
  const s = db.settings;
  const totalMsgs = db.chats.reduce((a, c) => a + (c.messages ? c.messages.length : 0), 0);
  const stats = {
    users: db.users.length,
    admins: db.users.filter((u) => u.role === 'admin').length,
    chats: db.chats.length,
    messages: totalMsgs,
    skills: db.skills.length,
    invites: db.invites.length
  };
  const inviterName = (u) => {
    if (!u.invitedBy) return '—';
    const inv = db.users.find((x) => x.id === u.invitedBy);
    return inv ? inv.name : 'ผู้ใช้ที่ถูกลบ';
  };

  document.getElementById('view').innerHTML = `
    <div class="page">
      <div class="view-head">
        <div class="tabs admin-tabs">
          <button class="tab ${state.adminTab === 'users' ? 'active' : ''}" data-atab="users">ผู้ใช้</button>
          <button class="tab ${state.adminTab === 'invites' ? 'active' : ''}" data-atab="invites">คำเชิญ</button>
          <button class="tab ${state.adminTab === 'settings' ? 'active' : ''}" data-atab="settings">พร็อพเฉพาะแอดมิน</button>
        </div>
      </div>
      <div class="notice">โหมดสาธิต: บัญชีและสิทธิ์ถูกเก็บใน localStorage ของเบราว์เซอร์เครื่องนี้ — เหมาะกับเดโม/ใช้งานส่วนตัว หากต้องการหลายผู้ใช้จริงให้ต่อ backend เช่น Supabase หรือ Firebase</div>
      <div class="stats">
        <div class="stat-card"><div class="num">${stats.users}</div><div class="lbl">ผู้ใช้ทั้งหมด</div></div>
        <div class="stat-card"><div class="num">${stats.admins}</div><div class="lbl">แอดมิน</div></div>
        <div class="stat-card"><div class="num">${stats.chats}</div><div class="lbl">แชท</div></div>
        <div class="stat-card"><div class="num">${stats.messages}</div><div class="lbl">ข้อความ</div></div>
        <div class="stat-card"><div class="num">${stats.skills}</div><div class="lbl">สกิล</div></div>
        <div class="stat-card"><div class="num">${stats.invites}</div><div class="lbl">ลิงก์เชิญ</div></div>
      </div>
      ${state.adminTab === 'users' ? `
        <div class="table-wrap">
          <table class="admin-table">
            <thead><tr><th>ผู้ใช้</th><th>อีเมล</th><th>สิทธิ์</th><th>สถานะ</th><th>ชวนโดย</th><th>สมัครเมื่อ</th><th>จัดการ</th></tr></thead>
            <tbody>
              ${db.users.slice().sort((a, b) => a.createdAt - b.createdAt).map((u) => `
                <tr>
                  <td><div class="user-cell"><span class="avatar" style="background:${esc(u.avatarColor)}">${esc(u.avatarEmoji)}</span><span class="name">${esc(u.name)}</span></div></td>
                  <td>${esc(u.email)}</td>
                  <td>${u.role === 'admin' ? '<span class="badge admin">แอดมิน</span>' : '<span class="badge">สมาชิก</span>'}</td>
                  <td>${u.active ? '<span class="badge ok">ใช้งาน</span>' : '<span class="badge warn">ระงับ</span>'}</td>
                  <td>${esc(inviterName(u))}</td>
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
        </div>` : state.adminTab === 'invites' ? `
        <div class="invite-list-head">
          <h3>ลิงก์เชิญทั้งหมดในระบบ</h3>
          <button class="btn sm primary" id="go-invite">+ สร้างลิงก์เชิญ</button>
        </div>
        ${db.invites.length
          ? `<div class="invite-list">${db.invites.map((i) => inviteCardHtml(i, true)).join('')}</div>`
          : '<div class="card"><p class="hint">ยังไม่มีลิงก์เชิญในระบบ</p></div>'}` : `
        <div class="card settings-form">
          <h3>🔒 พร็อพเฉพาะแอดมิน</h3>
          <p class="hint" style="margin-bottom:16px">ค่าต่อไปนี้แก้ไขได้เฉพาะบัญชีแอดมิน — มีผลกับหน้าเว็บและผู้ใช้ทุกคน</p>
          <label class="field"><span>ชื่อเว็บ</span><input id="set-name" maxlength="40" value="${esc(s.siteName || 'Agent Studio')}"></label>
          <label class="field"><span>คำโปรยหน้าแรก (tagline)</span><textarea id="set-tagline" rows="2" maxlength="240">${esc(s.tagline || '')}</textarea></label>
          <label class="field"><span>ประกาศถึงทุกคน (เว้นว่าง = ไม่แสดง)</span><textarea id="set-announce" rows="2" maxlength="240" placeholder="เช่น ประกาศอัปเดตเว็บ...">${esc(s.announcement || '')}</textarea></label>
          <div class="settings-block" style="margin-bottom:16px">
            <h4>🔒 API Key ของแอดมิน (P0 — ใช้สำหรับทุกคน)</h4>
            <p class="hint" style="margin-bottom:10px">ผู้ให้บริการ: ${esc(providerLabel())} · โมเดล: ${esc(state.llm.model)} · ${state.llm.apiKey ? 'มีคีย์แล้ว' : 'ยังไม่มีคีย์'} · สมาชิกไม่สามารถดูหรือเปลี่ยนคีย์นี้ได้</p>
            <button type="button" class="btn ghost" id="set-llm">ตั้งค่า API Key ของแอดมิน</button>
          </div>
          <div class="settings-grid">
            <div class="settings-block">
              <h4>การสมัครสมาชิก</h4>
              <label class="checkbox-field"><input type="checkbox" id="set-reg" ${s.allowRegistration ? 'checked' : ''}><span>เปิดรับสมัครสมาชิกใหม่</span></label>
              <label class="checkbox-field"><input type="checkbox" id="set-req-invite" ${s.requireInvite ? 'checked' : ''}><span>ต้องมีลิงก์เชิญจึงสมัครได้</span></label>
            </div>
            <div class="settings-block">
              <h4>ระบบเชิญเพื่อน</h4>
              <label class="checkbox-field"><input type="checkbox" id="set-mem-invite" ${s.membersCanInvite ? 'checked' : ''}><span>ให้สมาชิกสร้างลิงก์เชิญได้</span></label>
              <label class="field"><span>ลิงก์ที่สมาชิกสร้างได้ (นับลิงก์ที่ใช้งานได้)</span><input type="number" id="set-max-inv" min="0" max="100" value="${Number(s.maxInvitesPerUser) || 0}"></label>
              <label class="field"><span>อายุลิงก์เริ่มต้น (วัน · 0 = ไม่มีวันหมดอายุ)</span><input type="number" id="set-ttl" min="0" max="365" value="${Number(s.inviteTTLDays) || 0}"></label>
            </div>
          </div>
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
      if (state.user.role !== 'admin') return;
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
        db.skills = db.skills.filter((sk) => sk.ownerId !== u.id || sk.isGlobal);
        db.invites = db.invites.filter((i) => i.createdBy !== u.id);
        saveDB(db);
        renderAdmin();
        toast('ลบผู้ใช้แล้ว', 'ok');
      }
    }));
  } else if (state.adminTab === 'invites') {
    const goInvite = $('#go-invite', view);
    if (goInvite) goInvite.addEventListener('click', () => navigate('invite'));
    bindInviteActions(view, renderAdmin);
  } else {
    const setLlm = $('#set-llm', view);
    if (setLlm) setLlm.addEventListener('click', openLLMSettings);
    $('#set-save', view).addEventListener('click', () => {
      if (state.user.role !== 'admin') { toast('เฉพาะแอดมินเท่านั้น', 'err'); return; }
      s.siteName = $('#set-name', view).value.trim() || 'Agent Studio';
      s.tagline = $('#set-tagline', view).value.trim();
      s.announcement = $('#set-announce', view).value.trim();
      s.allowRegistration = $('#set-reg', view).checked;
      s.requireInvite = $('#set-req-invite', view).checked;
      s.membersCanInvite = $('#set-mem-invite', view).checked;
      s.maxInvitesPerUser = Math.max(0, Math.min(100, Number($('#set-max-inv', view).value) || 0));
      s.inviteTTLDays = Math.max(0, Math.min(365, Number($('#set-ttl', view).value) || 0));
      saveDB(db);
      state.adminTab = 'settings';
      renderApp();
      toast('บันทึกพร็อพเฉพาะแอดมินแล้ว', 'ok');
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
  state.llm = loadLLM(state.db);
  state.inviteCode = readInviteParam();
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
    state.view = 'landing';
    renderLanding();
  }
}

init();
