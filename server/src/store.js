/**
 * 极简 JSON 文件存储（带 stat 缓存失效 + 原子写）。
 * - readDb 命中缓存时返回深拷贝，行为与改造前每次 JSON.parse 完全一致
 * - 外部进程（scp / 手工编辑 / 原子 rename）替换 db.json 后，靠 stat 指纹自动失效
 * - saveDb 写临时文件 + rename 原子替换，避免进程异常退出留下半截文件
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// 缓存快照：cache = 最近一次读到的完整 db；cacheKey = 当时文件的 stat 指纹
let cache = null;
let cacheKey = '';

// Node 18+ 内置 structuredClone；低版本回退 JSON 序列化（db.json 为纯 JSON，安全）
const clone = (obj) => (typeof structuredClone === 'function'
  ? structuredClone(obj)
  : JSON.parse(JSON.stringify(obj)));

/** 文件指纹：inode + 大小 + mtime + ctime。
 *  ino 覆盖 rename 替换；mtime/ctime 覆盖原地覆盖写；size 辅助识别。 */
function statKey() {
  try {
    const s = fs.statSync(DB_FILE);
    return `${s.ino}|${s.size}|${s.mtimeMs}|${s.ctimeMs}`;
  } catch (e) {
    if (e.code === 'ENOENT') return '';
    throw e;
  }
}

function readDb() {
  if (!fs.existsSync(DB_FILE)) {
    throw new Error(`数据库文件不存在：${DB_FILE}`);
  }
  const key = statKey();
  // 指纹一致 → 命中；返回深拷贝，调用方可任意原地修改而不污染缓存
  if (cache !== null && key === cacheKey) {
    return clone(cache);
  }
  const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  cache = parsed;
  cacheKey = key;
  return clone(cache); // 保持与改造前一致的"每次返回全新对象"语义
}

function saveDb(db) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const text = JSON.stringify(db, null, 2);
  // 同目录临时文件：保证与 DB_FILE 同一文件系统，rename 才是原子的
  const tmp = path.join(DATA_DIR,
    `.db.json.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.tmp`);
  try {
    fs.writeFileSync(tmp, text, 'utf-8');
    fs.renameSync(tmp, DB_FILE);          // 原子替换：要么旧文件、要么新文件
    cache = clone(db);                    // 同步快照；深拷贝防止调用方 saveDb 后继续改 db 污染缓存
    cacheKey = statKey();                 // 记录 rename 后新文件指纹，避免下次误判为外部变更
  } catch (e) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) { /* 清理失败可忽略 */ }
    cache = null;                         // 写失败：让下次 readDb 重新读盘，绝不留脏缓存
    cacheKey = '';
    throw e;
  }
}

function nextId(prefix) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// 防御性入口：QA 注入数据后可选择主动调用（非必需，stat 已自动检测）
function invalidateCache() { cache = null; cacheKey = ''; }

module.exports = { readDb, saveDb, nextId, DB_FILE, invalidateCache };
