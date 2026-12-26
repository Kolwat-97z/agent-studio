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

export function defaultDB() {
  const now = Date.now();
  return {
    users: [],
    skills: SEED_SKILLS.map((s) => ({
      ...s, ownerId: 'system', isGlobal: true, createdAt: now, updatedAt: now
    })),
    chats: [],
    settings: { siteName: 'Agent Studio', allowRegistration: true },
    meta: { createdAt: now, version: 1 }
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
    db.settings ||= { siteName: 'Agent Studio', allowRegistration: true };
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

export function loadLLM() {
  const def = { provider: 'openrouter', apiKey: '', baseUrl: '', model: 'google/gemini-2.5-flash' };
  try {
    return Object.assign(def, JSON.parse(localStorage.getItem(LLM_KEY) || '{}'));
  } catch {
    return def;
  }
}

export function saveLLM(v) {
  localStorage.setItem(LLM_KEY, JSON.stringify(v));
}
