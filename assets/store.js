// Agent Studio — local storage layer (demo mode, browser-only)
const DB_KEY = 'agentstudio_db_v1';
const SESSION_KEY = 'agentstudio_session_v1';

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
  },
  {
    id: 'seed-8', name: 'Android 脱壳 / 反混淆', icon: '📱',
    desc: 'Android 加壳识别与脱壳、OLLVM/VMP 反混淆、反调试绕过（含 7 份参考文档）',
    prompt: "# Android 加壳识别与脱壳、OLLVM反混淆完整技能\n\n## 快速开始\n\n当需要分析加壳APK或混淆SO时，按以下流程执行：\n\n1. **壳识别**：先判断是第几代壳，什么厂商\n2. **反调试绕过**：有反调试的先绕过去\n3. **选择脱壳方案**：根据壳的代际和类型选工具\n4. **执行脱壳**：dump出原始DEX和SO\n5. **脱壳后修复**：修复DEX/SO结构\n6. **反混淆**：OLLVM/Hikari控制流还原\n7. **VMP分析（可选）**：如果是VMP壳，分析虚拟机结构\n\n---\n\n## 一、壳的代际划分\n\nAndroid加固经历了四代发展，脱壳难度逐级上升：\n\n| 代际 | 核心技术 | 代表壳 | 脱壳难度 | 脱壳方法 |\n|---|---|---|---|---|\n| **第一代** | DEX整体加密，落盘加载 | 早期360、爱加密 | 低 | 内存dump即可 |\n| **第二代** | DEX加密，不落盘，纯内存解密 | 360、腾讯、百度 | 中 | 内存dump + 主动调用 |\n| **第三代** | 函数/指令抽取，按需解密 | 腾讯乐固、梆梆 | 高 | 主动调用所有类 |\n| **第四代** | VMP指令虚拟化 | 梆梆VMP、娜迦、T盾 | 很高 | 动态trace + 手动分析 |\n\n---\n\n## 二、常见Android加壳识别\n\n### 2.1 壳厂商特征速查表\n\n| 壳厂商 | 特征SO文件 | Application入口 | 代际 | 脱壳难度 |\n|---|---|---|---|---|\n| **360加固** | libjiagu.so, libprotectClass.so | com.qihoo.util.* | 2-3代 | 中 |\n| **腾讯乐固/御安全** | libshella*.so, libshell.so | com.tencent.StubShell.TxAppEntry | 3代 | 中高 |\n| **爱加密** | libexec.so, libexecmain.so | com.ijiami.* | 2代 | 中 |\n| **梆梆加固** | libsecexe.so, libsecmain.so, libDexHelper.so | com.bangcle.* | 3-4代 | 高（含VMP） |\n| **百度加固** | libbaiduprotect.so | com.baidu.protect.* | 2代 | 中 |\n| **阿里聚安全** | libsgmain.so, libsgsecuritybody.so | com.taobao.* | 2-3代 | 中 |\n| **娜迦加固** | libchaosvmp.so, libddog.so, libfdog.so | com.nagainfo.* | 4代（VMP） | 很高 |\n| **通付盾** | libegis.so | com.tongfudun.* | 2-3代 | 中 |\n| **网秦** | libnqshield.so | com.netqin.* | 2代 | 中 |\n| **腾讯云Aegis** | libshellcode.so | com.tencent.** | 3代 | 中高 |\n| **网易易盾** | libnesec.so | com.netease.** | 3代 | 中高 |\n| **T盾/VMP类** | 自定义SO，OLLVM混淆 | 自定义 | 4代 | 很高 |\n| **Virbox深思数盾** | libvmprotect.so | com.senseshield.** | 4代 | 很高 |\n| **AppSealing** | libappsealing.so | com.appsealing.** | 3代 | 中 |\n| **LIAPP** | libliapp.so | com.liapp.** | 3-4代 | 高 |\n\n### 2.2 识别方法\n\n**方法1：看lib目录下的SO文件名**\n```bash\nunzip -l app.apk | grep lib/arm64-v8a/\n```\n\n**方法2：看AndroidManifest.xml的Application类名**\n```bash\naapt dump xmltree app.apk AndroidManifest.xml | grep application\n```\n\n**方法3：看assets目录下的加密文件**\n- 360：assets/jiagu/*.jar\n- 爱加密：assets/ijiami.dat\n- 梆梆：assets/secData.jar\n- 腾讯：assets/tosversion\n\n**方法4：字符串搜索**\n```bash\nstrings lib/arm64-v8a/lib*.so | grep -i \"jiagu\\|bangcle\\|ijiami\\|baiduprotect\"\n```\n\n---\n\n## 三、脱壳工具大全\n\n### 3.1 按代际分类推荐\n\n| 壳代际 | 首选工具 | 备选工具 |\n|---|---|---|\n| 第一代壳 | FRIDA-DEXDump | drizzleDumper |\n| 第二代壳 | FART / Youpk | FRIDA-DEXDump |\n| 第三代壳（函数抽取） | FART / FUPK3 | Youpk |\n| 第四代壳（VMP） | FART + 手动分析 | frida-trace + 逆向VM |\n\n### 3.2 主流脱壳工具\n\n| 工具 | 原理 | 支持壳代际 | 优势 |\n|---|---|---|---|\n| **FART** | ART源码修改，主动调用所有类 | 2-4代Java层 | 脱壳最彻底，函数抽取也能脱 |\n| **Youpk** | Xposed hook ClassLoader + 主动调用 | 2-3代 | 不需要刷系统 |\n| **FRIDA-DEXDump** | 内存搜索DEX魔数 | 1-2代 | 通用，快速 |\n| **blackdex** | 无root脱壳 | 1-2代 | 图形化，一键脱 |\n| **FUPK3** | 主动调用脱壳 | 3代 | 专门针对函数抽取壳 |\n| **Dexhunter** | 内存遍历 + dump | 2代 | 经典工具 |\n| **dumpDex** | Xposed模块 | 2代 | 老牌工具 |\n| **FDex2** | Xposed hook ClassLoader | 2代 | 简单轻量 |\n| **FunDex** | Xposed主动调用 | 3代 | 函数抽取专用 |\n| **MDex** | Xposed hook | 2-3代 | 支持多DEX |\n| **反射大师** | Xposed反射调用 | 3代 | 图形化 |\n| **frida-unpack** | Frida动态脱壳 | 2代 | 灵活定制 |\n| **CrackSo** | SO脱壳，二代壳 | native壳 | 专门脱SO壳 |\n\n详细脱壳步骤见 [references/unpack-methods.md](references/unpack-methods.md)\n\n---\n\n## 四、OLLVM及衍生混淆反混淆\n\n### 4.1 常见混淆工具/分支\n\n| 混淆工具 | 类型 | 特点 |\n|---|---|---|\n| **OLLVM (obfuscator-llvm)** | 原始版本 | 控制流平坦化、指令替换、虚假控制流 |\n| **Hikari / Hikari-LLVM15** | OLLVM增强版 | 更多混淆选项，支持Swift |\n| **Goron** | OLLVM分支 | 支持LLVM7-10 |\n| **Pluto / Polaris** | 商业级混淆 | 更强的混淆强度 |\n| **Tigress** | 二进制混淆 | 多种虚拟化方案 |\n\n### 4.2 反混淆工具大全\n\n| 工具 | 平台 | 原理 | 支持架构 |\n|---|---|---|---|\n| **unflat** | IDA插件 | 识别分发逻辑，重建CFG | x86/ARM |\n| **obpo-plugin** | IDA插件 | Hex-Rays微码 + 数据流分析 | x86/ARM |\n| **ollvm-unflattener** | IDA插件 | CFG重建 + BFS遍历 | x86/x64 |\n| **deflat.py** | angr | 符号执行 + 路径分析 | 通用 |\n| **deollvm** | Unicorn | ARM64专用，模拟执行 | ARM64 |\n| **threadtear** | Java | Java反混淆套件 | Java字节码 |\n| **FART** | 动态 | 主动执行 + trace | Android |\n| **Frida Stalker** | 动态 | 指令级追踪 | ARM/x86 |\n\n详细反混淆方法见 [references/ollvm-deobfuscation.md](references/ollvm-deobfuscation.md)\n\n---\n\n## 五、VMP虚拟机保护分析\n\n### 5.1 VMP原理\n\nVMP把原生指令编译成自定义虚拟机字节码，运行时由解释器执行。\n\n### 5.2 分析工具\n\n| 工具 | 用途 |\n|---|---|\n| **VMPUnpacker** | IDA插件，ARM64 VMP识别 |\n| **VMBridgeAnalyzer** | Ghidra脚本，自动标记VM跳转表 |\n| **定制Android ROM** | 禁用反调试，方便分析 |\n\n详细VMP分析步骤见 [references/vmp-analysis.md](references/vmp-analysis.md)\n\n---\n\n## 六、反调试与反Hook绕过\n\n### 6.1 常见反调试手段\n\n| 手段 | 原理 | 绕过方法 |\n|---|---|---|\n| **ptrace自附加** | 自己ptrace自己，防止别人attach | hook ptrace |\n| **检查TracerPid** | 读/proc/self/status看TracerPid | hook open/read |\n| **检查ro.debuggable** | 看系统属性是不是debuggable | hook __system_property_get |\n| **检测Frida端口** | 看27042端口有没有开 | hook connect |\n| **检测Frida线程** | 扫线程名找gum-js-loop | hook pthread_create |\n| **检测Magisk** | 看有没有magisk路径 | hook access/stat |\n| **Hook检测** | 检查函数前几个字节是不是跳转指令 | 隐藏Hook痕迹 |\n\n详细绕过方法见 [references/anti-debug-bypass.md](references/anti-debug-bypass.md)\n\n---\n\n## 七、常见坑和解决方案\n\n详细坑点和调试技巧见 [references/common-pitfalls.md](references/common-pitfalls.md)\n\n---\n\n## 八、完整工具清单\n\n详细工具列表和安装方式见 [references/tool-list.md](references/tool-list.md)\n\n---\n\n## 九、完整工作流\n\n从加壳APK到可读源码的完整8步流程见 [references/workflow.md](references/workflow.md)\n\n---\n\n## 十、输出交付物\n\n完成分析后，应交付：\n1. **壳识别报告**：判断是什么壳，第几代，特征是什么\n2. **脱壳方案**：推荐用什么工具，怎么操作\n3. **脱壳后DEX/SO**：可反编译的原始文件\n4. **反混淆报告**：OLLVM还原结果，控制流图\n5. **VMP分析报告**：虚拟机结构、指令集、还原结果\n6. **原始算法**：还原出的核心算法逻辑"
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

export const DEFAULT_LLM = {
  provider: 'freeai',
  apiKey: DEFAULT_FREEAI_KEY,
  baseUrl: '',
  model: 'auto/coding:free'
};

// P0: API key ถูกเก็บในพร็อพของแอดมิน (state.db.settings.llm) เท่านั้น
// สมาชิกไม่มีช่องตั้งค่า และทุกคำขอจะอ่านค่าจากที่นี่เสมอ
export function loadLLM(db) {
  try {
    return Object.assign({}, DEFAULT_LLM, (db && db.settings && db.settings.llm) || {});
  } catch {
    return { ...DEFAULT_LLM };
  }
}

export function saveLLM(db, v) {
  if (!db || !db.settings) return;
  db.settings.llm = Object.assign({}, DEFAULT_LLM, v || {});
  saveDB(db);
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
