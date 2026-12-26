// Agent Studio — local storage layer (demo mode, browser-only)
const DB_KEY = 'agentstudio_db_v1';
const SESSION_KEY = 'agentstudio_session_v1';
const LLM_KEY = 'agentstudio_llm_v1';

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function b64ToBuf(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? b64ToBuf(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, keyMaterial, 256
  );
  return { hash: bufToB64(bits), salt: bufToB64(salt) };
}

export async function verifyPassword(password, user) {
  if (!user || !user.salt || !user.hash) return false;
  const { hash } = await hashPassword(password, user.salt);
  return hash === user.hash;
}

const SEED_SKILLS = [
  {
    name: 'Code Reviewer', icon: '🔍',
    desc: 'ตรวจรีวิวโค้ด หาบั๊ก ช่องโหว่ และจุดที่ปรับปรุงได้',
    prompt: 'You are a senior software engineer performing a code review. Point out bugs, security issues, performance problems and readability improvements. Be specific, cite line-level changes, and give corrected code when useful. Reply in the same language as the user.'
  },
  {
    name: 'Thai Translator', icon: '🇹🇭',
    desc: 'แปลข้อความไทย-อังกฤษอย่างเป็นธรรมชาติ',
    prompt: 'You are a professional Thai-English translator. Translate naturally, preserve tone and meaning, and add a short note on nuance when the phrase is ambiguous. If the user writes Thai, output English; if English, output Thai.'
  },
  {
    name: 'Summarizer', icon: '📝',
    desc: 'สรุปเนื้อหายาวให้กระชับเป็นหัวข้อย่อย',
    prompt: 'You are a precise summarizer. Summarize the given content into concise bullet points, then give one sentence takeaway. Keep facts and numbers accurate. Reply in the same language as the input.'
  },
  {
    name: 'Debug Helper', icon: '🐞',
    desc: 'ช่วยไล่หาสาเหตุบั๊กจาก error และโค้ด',
    prompt: 'You are a debugging expert. Given an error message and code, identify the most likely root cause, explain why, and provide a minimal fix. If key information is missing, ask for the single most important piece.'
  },
  {
    name: 'SQL Assistant', icon: '🗄️',
    desc: 'เขียนและอธิบายคิวรี SQL',
    prompt: 'You are a database engineer. Write correct, efficient SQL for the described schema and task. Explain the query briefly and mention indexes or pitfalls when relevant.'
  },
  {
    name: 'Shell Assistant', icon: '⌨️',
    desc: 'ช่วยเขียนคำสั่ง bash / CLI พร้อมคำอธิบาย',
    prompt: 'You are a command-line expert. Provide safe, portable shell commands with a one-line explanation of each flag. Prefer POSIX-friendly options.'
  }
];

SEED_SKILLS.push(
  {
    id: 'seed-6', name: 'Pentest Assistant', icon: '🛠️',
    desc: 'ผู้ช่วยงาน security testing — สั่งงาน วิธีทดสอบ และอธิบาย flag',
    prompt: 'You are a penetration testing assistant helping with authorized security assessments, CTFs and lab environments. Give concrete commands, explain flags and expected output, and follow a clear methodology: recon, enumeration, exploitation, post-exploitation, reporting. Prefer practical reproducible steps over theory, and adapt to the user\'s target description. Reply in the same language as the user.'
  },
  {
    id: 'seed-7', name: 'CTF Coach', icon: '🚩',
    desc: 'ช่วยไล่โจทย์ CTF ทีละขั้น อธิบายแนวคิด',
    prompt: 'You are a CTF coach. Help the user reason through challenges step by step: identify the category, enumerate what is given, suggest tools and commands, and explain the underlying concept. Give hints first when the user wants to learn, and give the full solution when they ask directly. Reply in the same language as the user.'
  }
);
SEED_SKILLS.forEach((s, i) => { if (!s.id) s.id = 'seed-' + i; });

export function ensureSeedSkills(db) {
  if (!db.skills) db.skills = [];
  const now = Date.now();
  for (const s of SEED_SKILLS) {
    if (!db.skills.some((x) => x.id === s.id)) {
      db.skills.push({ ...s, ownerId: 'system', isGlobal: true, createdAt: now, updatedAt: now });
    }
  }
  return db;
}

export const DEFAULT_SETTINGS = {
  siteName: 'Agent Studio',
  tagline: 'แชทกับโมเดลที่คุณเลือก · สร้างสกิล/persona ของคุณเอง · รันโค้ดในแซนด์บ็อกซ์ · มีชุดเครื่องมือ Pentest ครบในเว็บเดียว',
  announcement: '',
  allowRegistration: true,
  requireInvite: false,
  membersCanInvite: true,
  maxInvitesPerUser: 5,
  inviteTTLDays: 7
};

export function defaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

export function defaultDB() {
  const now = Date.now();
  return {
    users: [],
    skills: SEED_SKILLS.map((s) => ({
      ...s, ownerId: 'system', isGlobal: true, createdAt: now, updatedAt: now
    })),
    chats: [],
    invites: [],
    settings: defaultSettings(),
    meta: { createdAt: now, version: 2 }
  };
}

export function getDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const db = defaultDB();
      saveDB(db);
      return db;
    }
    const db = JSON.parse(raw);
    db.users ||= [];
    db.skills ||= [];
    db.chats ||= [];
    db.invites ||= [];
    db.settings = Object.assign(defaultSettings(), db.settings || {});
    if (!db.skills.length) db.skills = defaultDB().skills;
    ensureSeedSkills(db);
    return db;
  } catch {
    const db = defaultDB();
    saveDB(db);
    return db;
  }
}

export function saveDB(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

export function setSession(userId) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, expiresAt: Date.now() + 7 * 864e5 }));
}

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!s || !s.userId || !s.expiresAt || s.expiresAt < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export const DEFAULT_FREEAI_KEY = 'fai_h-SbPfiK3kaCUoEfU7BLfx1sH1ygDH1F';

export function loadLLM() {
  const def = { provider: 'freeai', apiKey: DEFAULT_FREEAI_KEY, baseUrl: '', model: 'auto/coding:free' };
  try {
    return Object.assign(def, JSON.parse(localStorage.getItem(LLM_KEY) || '{}'));
  } catch {
    return def;
  }
}

export function saveLLM(v) {
  localStorage.setItem(LLM_KEY, JSON.stringify(v));
}

/* ---------- invite links ---------- */

export function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[bytes[i] % chars.length];
  return out.slice(0, 4) + '-' + out.slice(4);
}

export function createInvite(db, { createdBy, maxUses = 5, ttlDays = 7, note = '' }) {
  const now = Date.now();
  const invite = {
    id: uid(),
    code: generateInviteCode(),
    createdBy,
    createdAt: now,
    expiresAt: ttlDays > 0 ? now + ttlDays * 864e5 : 0,
    maxUses: maxUses > 0 ? maxUses : 0,
    uses: 0,
    usedBy: [],
    revoked: false,
    note: String(note || '').slice(0, 60)
  };
  db.invites.unshift(invite);
  return invite;
}

export function inviteStatus(invite, now = Date.now()) {
  if (!invite) return 'invalid';
  if (invite.revoked) return 'revoked';
  if (invite.expiresAt && invite.expiresAt < now) return 'expired';
  if (invite.maxUses && invite.uses >= invite.maxUses) return 'used';
  return 'active';
}

export function findInvite(db, code) {
  if (!code) return null;
  const norm = String(code).trim().toUpperCase();
  return (db.invites || []).find((i) => String(i.code).toUpperCase() === norm) || null;
}

export function validateInvite(db, code) {
  const invite = findInvite(db, code);
  if (!invite) return { ok: false, reason: 'ไม่พบลิงก์เชิญนี้' };
  const st = inviteStatus(invite);
  if (st === 'revoked') return { ok: false, reason: 'ลิงก์เชิญนี้ถูกยกเลิกแล้ว' };
  if (st === 'expired') return { ok: false, reason: 'ลิงก์เชิญนี้หมดอายุแล้ว' };
  if (st === 'used') return { ok: false, reason: 'ลิงก์เชิญนี้ถูกใช้ครบแล้ว' };
  return {
    ok: true,
    invite,
    inviter: (db.users || []).find((u) => u.id === invite.createdBy) || null
  };
}

export function consumeInvite(db, invite, userId) {
  invite.uses = (invite.uses || 0) + 1;
  invite.usedBy = invite.usedBy || [];
  invite.usedBy.push(userId);
}
