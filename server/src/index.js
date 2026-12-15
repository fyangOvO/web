/**
 * 个人网站 Node.js API 服务
 * - Express 4 + CORS
 * - JSON 文件存储（server/data/db.json）
 * - 留言板 / 联系表单：字段校验 + 敏感词过滤 + honeypot 反垃圾
 */
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const nodemailer = require('nodemailer');
const sharp = require('sharp');
const { readDb, saveDb, nextId } = require('./store');
const { filterSensitive, validateMessage, validateContact } = require('./validate');
const musicRouter = require('./music');
const videoSource = require('./video');
const videoCatalog = require('./videoCatalog');
const duduluSource = require('./dudulu');
const videoResolver = require('./videoResolver');
const videoSites = require('./videoSites');
const showSource = require('./shows');
const oneSource = require('./one');
const cinemaSource = require('./cinema');
const novelSource = require('./novels');
const legadoEngine = require('./legado');
const bookSearch = require('./booksearch');
const mangaSource = require('./manga');
const copyMangaSource = require('./copyManga');
const mangaOnline = require('./mangaOnline');
const liveCam = require('./liveCam');
const shortdramaSource = require('./shortdrama');
const cgdjSource = require('./cgdj');
const huangguoSource = require('./huangguo');
const mangoDramaSource = require('./mangadrama');
const imageGallerySource = require('./imagegallery');
const misskonSource = require('./misskon');
const fulituSource = require('./fulitu');
const morePhotoSource = require('./morePhoto');
const genericSource = require('./genericSource');
const lvguoDrama = require('./lvguoDrama');
const calendarSource = require('./calendar');
const historySource = require('./history');
const essaySource = require('./essays');
const { parsePlanDocument } = require('./planParser');
const visitorStats = require('./visitorStats');

const app = express();
/* ---------------- CORS：同源自动放行 + Origin 白名单 ---------------- */
// 生产为 nginx 同域代理 /api、/uploads，开发为 vite proxy(localhost:8888)，
// 正常前后端请求均同源，本不需要跨域放行。此处仅服务于跨域调试/其他来源。
// 放行顺序：无 Origin → 同源(Origin host === Host) → 白名单 → 拒绝。
// 新增合法跨域来源：配置环境变量 CORS_ORIGINS，无需改代码。
const CORS_ALLOWED_ORIGINS = new Set([
  // 内置默认：本地开发 + 当前生产地址
  'http://localhost:8888', 'http://127.0.0.1:8888',
  'http://localhost:3001', 'http://127.0.0.1:3001',
  'http://8.133.210.172', 'https://8.133.210.172',
  // 环境变量追加：逗号分隔的完整 origin（含协议、端口）
  ...String(process.env.CORS_ORIGINS || '')
    .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
]);

// 用包装中间件是为了让 origin 判定能拿到 req.headers.host（cors 的 origin 回调只传 origin 值）
app.use((req, res, next) => {
  return cors({
    origin: (origin, cb) => {
      // 1) 无 Origin：curl / 服务器端调用 / 同源 GET → 放行
      if (!origin) return cb(null, true);
      // 2) 同源 POST/PUT：浏览器会带 Origin，其 host 与 Host 头一致 → 自动放行
      //    这样以后换任意域名都不需要改白名单
      let originHost = '';
      try { originHost = new URL(origin).host.toLowerCase(); } catch (_) { /* 非法值继续走白名单 */ }
      if (originHost && originHost === String(req.headers.host || '').toLowerCase()) {
        return cb(null, true);
      }
      // 3) 显式白名单
      if (CORS_ALLOWED_ORIGINS.has(origin.replace(/\/$/, ''))) return cb(null, true);
      // 4) 拒绝：返回 false → cors 不写 Access-Control-Allow-Origin 头，浏览器拦截。
      //    切勿 return cb(new Error())：那会走 Express 错误处理器返回 500。
      console.warn(`[cors] 已拒绝跨域来源：${origin}`);
      return cb(null, false);
    },
    credentials: true, // 必须保留：后台用 cookie 认证
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    optionsSuccessStatus: 204,
    // 不设置 allowedHeaders：保持 cors@2.8.5 默认行为——反射 Access-Control-Request-Headers，
    // 与改造前 cors({credentials:true}) 完全兼容，前端无需任何改动。
  })(req, res, next);
});
app.use(cookieParser());
// 書源合集可能包含大量原始規則；允許較大的導入請求，但仍設置總量上限。
app.use(express.json({ limit: '32mb' }));

/* ---------------- 图文上传（静态目录） ---------------- */

/* ---------------- 网易云音乐代理 ---------------- */
app.use('/api/music', musicRouter);

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
// 相冊照片的 400px webp 縮略圖目錄（/uploads/thumbs/xxx.webp）
const THUMB_DIR = path.join(UPLOAD_DIR, 'thumbs');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
if (!fs.existsSync(THUMB_DIR)) {
  fs.mkdirSync(THUMB_DIR, { recursive: true });
}
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
// 兜底：通过 /api/uploads/* 也能访问（绕开 nginx 正则 location 优先级问题）
// 支持 thumbs/ 子目录（缩略图），同时用 resolve + 前缀校验防目录穿越。
app.get('/api/uploads/*', (req, res) => {
  const rel = String(req.params[0] || '');
  const fullPath = path.resolve(UPLOAD_DIR, rel);
  const root = path.resolve(UPLOAD_DIR) + path.sep;
  if (!fullPath.startsWith(root)) return res.status(400).json({ error: '路径不合法' });
  res.sendFile(fullPath, { maxAge: '7d' }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: '文件不存在' });
  });
});

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
// mimetype 由客户端提供、可伪造，扩展名同样需要白名单校验，二者必须同时满足
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8MB/张
const MAX_FILES = 9; // 最多 9 张

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MIME.has(file.mimetype) && ALLOWED_EXT.has(ext)) cb(null, true);
    else cb(new Error('仅支持 JPG / PNG / WebP / GIF 图片'));
  },
});

// 简易请求日志
app.use((req, _res, next) => {
  if (req.path.startsWith('/api')) {
    console.log(`[api] ${req.method} ${req.path}`);
  }
  next();
});

// 统一禁止浏览器缓存所有 /api 响应，确保后台修改后前端即时生效
// 静态资源（/uploads）已有自己的 maxAge，不受此中间件影响
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

/* ---------------- 只读内容接口 ---------------- */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

/* ---------------- 访客统计：公开上报（限流 + 内存聚合 + 节流写盘） ---------------- */
// 前台全局埋点调用；不做鉴权，靠行为间隔限流。IP 默认脱敏，仅后台可看完整。
app.post('/api/visitor/track', (req, res) => {
  try {
    const result = visitorStats.track(req, res);
    if (!result.recorded) return res.json({ ok: false, reason: result.reason });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e && e.message });
  }
});

// 进程退出前把内存中的统计刷盘，避免丢最后一段数据
const flushVisitorStats = () => visitorStats.shutdown();
process.once('SIGTERM', flushVisitorStats);
process.once('SIGINT', flushVisitorStats);
process.once('beforeExit', flushVisitorStats);

/* ---------------- 拾句：今日诗词 / 一言（外部免费接口 + 缓存代理） ---------------- */
const HITOKOTO_TYPES = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']);
// 今日诗词每日一变，缓存 30 分钟足够，避免每个访客都打上游
const poemCache = { at: 0, data: null };
const POEM_TTL = 30 * 60 * 1000;

/** 今日诗词（jinrishici） */
app.get('/api/verse/poem', async (req, res) => {
  // refresh=1 由「换一首」触发，跳过缓存立刻取新的一首
  const force = req.query.refresh === '1';
  if (!force && poemCache.data && Date.now() - poemCache.at < POEM_TTL) {
    return res.json(poemCache.data);
  }
  try {
    const r = await fetch('https://v1.jinrishici.com/all.json', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000),
    });
    const j = await r.json();
    const data = {
      content: String(j.content || '').trim(),
      origin: String(j.origin || '').trim(),
      author: String(j.author || '').trim(),
      category: String(j.category || '').trim(),
    };
    if (!data.content) throw new Error('empty');
    poemCache.at = Date.now();
    poemCache.data = data;
    res.json(data);
  } catch {
    if (poemCache.data) return res.json(poemCache.data); // 上游挂了就退回上一首
    res.status(502).json({ error: '诗词服务暂时不可用' });
  }
});

/** 一言（hitokoto），c 为分类：a动画 b漫画 c游戏 d文学 e原创 f网络 g其他 h影视 i诗词 j网易云 k哲学 l抖机灵 */
app.get('/api/verse/hitokoto', async (req, res) => {
  const raw = String(req.query.c || '').trim();
  const c = HITOKOTO_TYPES.has(raw) ? raw : '';
  const url = `https://v1.hitokoto.cn/?encode=json${c ? `&c=${c}` : ''}`;
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000),
    });
    const j = await r.json();
    res.json({
      text: String(j.hitokoto || '').trim(),
      from: String(j.from || '').trim(),
      fromWho: String(j.from_who || '').trim(),
      type: String(j.type || '').trim(),
    });
  } catch {
    res.status(502).json({ error: '一言服务暂时不可用' });
  }
});

/* ---------------- 相冊版面配置（後台可調） ----------------
 * wall   —— 相冊列表頁（相冊牆）的擺放效果
 * photos —— 單個相冊內部照片的擺放效果
 */
const ALBUM_WALL_LAYOUTS = ['grid', 'masonry', 'tilt'];
const ALBUM_PHOTO_LAYOUTS = ['masonry', 'grid'];
const ALBUM_SIZES = ['sm', 'md', 'lg'];
const ALBUM_GAPS = ['sm', 'md', 'lg'];
const ALBUM_RATIOS = ['original', 'square', '4:3', '3:4', '16:9'];

const DEFAULT_ALBUM_LAYOUT = {
  wall: { layout: 'tilt', columns: 'auto', size: 'md', tilt: 4, showCount: true, showDesc: true },
  photos: { layout: 'masonry', columns: 'auto', gap: 'md', ratio: 'original', rounded: true },
};

function clampInt(v, lo, hi, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** 列數：允許 'auto' 或指定整數 */
function pickCols(v, lo, hi, dflt) {
  if (v === 'auto') return 'auto';
  return clampInt(v, lo, hi, dflt);
}

/** 把任意輸入收斂成合法的相冊版面配置（白名單 + 默認值兜底） */
function sanitizeAlbumLayout(input, base) {
  const b = base && typeof base === 'object' ? base : DEFAULT_ALBUM_LAYOUT;
  const bw = b.wall || DEFAULT_ALBUM_LAYOUT.wall;
  const bp = b.photos || DEFAULT_ALBUM_LAYOUT.photos;
  const w = input && typeof input.wall === 'object' && input.wall ? input.wall : {};
  const p = input && typeof input.photos === 'object' && input.photos ? input.photos : {};
  return {
    wall: {
      layout: ALBUM_WALL_LAYOUTS.includes(w.layout) ? w.layout : bw.layout,
      columns: pickCols(w.columns, 2, 5, bw.columns),
      size: ALBUM_SIZES.includes(w.size) ? w.size : bw.size,
      tilt: clampInt(w.tilt, 0, 10, bw.tilt),
      showCount: typeof w.showCount === 'boolean' ? w.showCount : bw.showCount,
      showDesc: typeof w.showDesc === 'boolean' ? w.showDesc : bw.showDesc,
    },
    photos: {
      layout: ALBUM_PHOTO_LAYOUTS.includes(p.layout) ? p.layout : bp.layout,
      columns: pickCols(p.columns, 2, 6, bp.columns),
      gap: ALBUM_GAPS.includes(p.gap) ? p.gap : bp.gap,
      ratio: ALBUM_RATIOS.includes(p.ratio) ? p.ratio : bp.ratio,
      rounded: typeof p.rounded === 'boolean' ? p.rounded : bp.rounded,
    },
  };
}

/* ---------------- 图文笔记版面配置（后台可调） ---------------- */
const NOTES_LAYOUTS = ['masonry', 'grid'];
const NOTES_GAPS = ['sm', 'md', 'lg'];
const NOTES_RATIOS = ['original', 'square', '4:3', '3:4', '16:9'];
const DEFAULT_NOTES_LAYOUT = {
  layout: 'masonry',
  columns: 'auto',
  gap: 'md',
  ratio: 'original',
  showAuthor: true,
  showLikes: true,
  showDate: false,
};

function sanitizeNotesLayout(input, base = DEFAULT_NOTES_LAYOUT) {
  const b = base && typeof base === 'object' ? base : DEFAULT_NOTES_LAYOUT;
  const raw = input && typeof input === 'object' ? input : {};
  return {
    layout: NOTES_LAYOUTS.includes(raw.layout) ? raw.layout : b.layout,
    columns: pickCols(raw.columns, 2, 4, b.columns),
    gap: NOTES_GAPS.includes(raw.gap) ? raw.gap : b.gap,
    ratio: NOTES_RATIOS.includes(raw.ratio) ? raw.ratio : b.ratio,
    showAuthor: typeof raw.showAuthor === 'boolean' ? raw.showAuthor : b.showAuthor !== false,
    showLikes: typeof raw.showLikes === 'boolean' ? raw.showLikes : b.showLikes !== false,
    showDate: typeof raw.showDate === 'boolean' ? raw.showDate : !!b.showDate,
  };
}

/** /fx 备用首页背景模板白名单，与前端 useBackgroundTemplates.ts 保持一致 */
const VALID_FX_BG = ['aurora', 'blackhole', 'bubbles', 'cosmic-portal', 'falling-stars', 'flickering-grid', 'interactive-grid', 'lamp', 'neural', 'pattern', 'ribbon', 'silk', 'snowfall', 'tetris', 'video-text', 'thunderstorm', 'wavy'];
const DEFAULT_FX_INTERVAL = 9000;

function sanitizeFxBackgrounds(raw) {
  const enabled = Array.isArray(raw?.enabled)
    ? [...new Set(raw.enabled.filter((k) => typeof k === 'string' && VALID_FX_BG.includes(k)))]
    : [...VALID_FX_BG];
  const interval = typeof raw?.interval === 'number' && isFinite(raw.interval)
    && raw.interval >= 3000 && raw.interval <= 60000
    ? Math.round(raw.interval)
    : DEFAULT_FX_INTERVAL;
  return { enabled: enabled.length ? enabled : [...VALID_FX_BG], interval };
}

/** 后台侧栏的前台页面入口。路径只允许站内相对地址，避免把外部链接写进侧栏。 */
function sanitizeAdminPageLinks(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.slice(0, 40).map((item) => {
    if (!item || typeof item !== 'object') return null;
    const key = String(item.key || '').trim().toLowerCase();
    const label = String(item.label || '').trim().slice(0, 16);
    const path = String(item.path || '').trim();
    if (!/^[a-z0-9-]{1,32}$/.test(key) || seen.has(key) || !label) return null;
    if (!path.startsWith('/') || path.startsWith('//') || path.length > 120) return null;
    seen.add(key);
    return {
      key,
      label,
      path,
      icon: /^[a-z0-9-]{1,32}$/.test(String(item.icon || '')) ? String(item.icon).trim() : 'link',
      enabled: item.enabled !== false,
      hidden: item.hidden === true,
      // 进入拦截：开关键 + 独立密码（限长避免撑爆 db.json）
      locked: item.locked === true,
      password: typeof item.password === 'string' ? item.password.slice(0, 64) : '',
    };
  }).filter(Boolean);
}

/**
 * 看板娘动作组：按角色 key 存动作列表。
 * image 允许 /api/uploads/... 相对路径或后台上传的 data URL，限制单条与总量避免撑爆 db.json。
 */
function sanitizeCompanionActionConfigs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const VALID_ACTION_KEY = /^[a-z0-9-]{1,32}$/;
  const result = {};
  let totalBytes = 0;
  for (const [skinKey, actions] of Object.entries(raw).slice(0, 20)) {
    if (!VALID_ACTION_KEY.test(skinKey) || !Array.isArray(actions)) continue;
    const seen = new Set();
    const list = actions.slice(0, 12).map((a) => {
      if (!a || typeof a !== 'object') return null;
      const key = String(a.key || '').trim().toLowerCase();
      if (!VALID_ACTION_KEY.test(key) || seen.has(key)) return null;
      seen.add(key);
      let image = String(a.image || '').trim();
      // 8MB 图片转 base64 约 10.7M 字符，放宽到 12M；总量上限 24M
      if (image.length > 12_000_000 || !/^(\/api\/uploads\/|data:image\/)/.test(image)) image = '';
      totalBytes += image.length;
      if (totalBytes > 24_000_000) image = '';
      return {
        key,
        label: String(a.label || '').trim().slice(0, 16) || key,
        image,
        bubble: String(a.bubble || '').trim().slice(0, 80),
        enabled: a.enabled !== false,
        isIdle: a.isIdle === true,
      };
    }).filter(Boolean);
    if (list.length) result[skinKey] = list;
  }
  return result;
}

/* ---------------- 日曆：日程 / 倒數日欄位白名單 ---------------- */
const CALENDAR_TONES = new Set(['accent', 'rose', 'amber', 'emerald', 'violet']);
function sanitizeCalendarEvent(input, base = {}) {
  const date = calendarSource.normalizeDate(input.date) || base.date || new Date().toISOString().slice(0, 10);
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.time || '')) ? input.time : (base.time || '');
  return {
    id: base.id || nextId('cal'),
    date,
    time,
    title: String(input.title ?? base.title ?? '').trim().slice(0, 60),
    note: String(input.note ?? base.note ?? '').trim().slice(0, 300),
    reminder: [0, 5, 15, 30, 60, 1440].includes(Number(input.reminder))
      ? Number(input.reminder) : (Number(base.reminder) || 0),
    tone: CALENDAR_TONES.has(input.tone) ? input.tone : (CALENDAR_TONES.has(base.tone) ? base.tone : 'accent'),
    done: input.done === undefined ? !!base.done : !!input.done,
    createdAt: base.createdAt || new Date().toISOString(),
  };
}
function sanitizeCountdown(input, base = {}) {
  return {
    id: base.id || nextId('cd'),
    title: String(input.title ?? base.title ?? '').trim().slice(0, 40),
    date: calendarSource.normalizeDate(input.date) || base.date || new Date().toISOString().slice(0, 10),
    tone: CALENDAR_TONES.has(input.tone) ? input.tone : (CALENDAR_TONES.has(base.tone) ? base.tone : 'accent'),
    visible: input.visible === undefined ? (base.visible !== false) : !!input.visible,
  };
}

/** 后台顶部「常用」概览卡。只允许有统计数据的模块 key，最多 8 个，允许空数组表示全部隐藏。 */
const VALID_ADMIN_QUICK_LINKS = [
  'posts', 'projects', 'notes', 'messages', 'comments',
  'friendlinks', 'contacts', 'plans', 'banners', 'album', 'calendar',
];
const DEFAULT_ADMIN_QUICK_LINKS = ['posts', 'projects', 'notes', 'messages'];
function sanitizeAdminQuickLinks(raw) {
  if (!Array.isArray(raw)) return [...DEFAULT_ADMIN_QUICK_LINKS];
  const seen = new Set();
  const out = [];
  for (const key of raw) {
    if (typeof key !== 'string' || !VALID_ADMIN_QUICK_LINKS.includes(key) || seen.has(key)) continue;
    if (out.length >= 8) break;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/** 自定义来源：用户自行填写的正版平台搜索地址模板。
 * 站点只保存链接字符串并在前台做 {keyword} 替换与跳转，不抓取任何内容。 */
const VALID_SOURCE_SCOPES = new Set(['manga', 'novel', 'video', 'shortdrama']);
function sanitizeCustomSources(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim().toLowerCase();
    const name = String(item.name || '').trim().slice(0, 24);
    const url = String(item.url || '').trim().slice(0, 500);
    if (!/^[a-z0-9-]{1,40}$/.test(id) || seen.has(id) || !name || !url) continue;
    // 只允许 http/https，禁止 javascript: 等伪协议
    if (!/^https?:\/\//i.test(url)) continue;
    // URL 模板：可含 {keyword} 占位符（大小写不敏感），或为纯首页链接
    const scopes = Array.isArray(item.scopes)
      ? item.scopes.filter((s) => VALID_SOURCE_SCOPES.has(s)).slice(0, 4)
      : [];
    const method = String(item.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
    const charset = ['gbk', 'gb18030', 'utf-8', 'utf8', 'big5'].includes(String(item.charset || '').toLowerCase())
      ? String(item.charset).toLowerCase() : 'utf-8';
    seen.add(id);
    out.push({
      id,
      name,
      url,
      scopes: scopes.length ? scopes : ['manga', 'novel', 'video', 'shortdrama'],
      icon: /^[a-z0-9-]{1,32}$/.test(String(item.icon || '')) ? String(item.icon).trim() : 'external',
      enabled: item.enabled !== false,
      method,
      body: typeof item.body === 'string' ? item.body.slice(0, 4000) : '',
      charset,
    });
  }
  return out;
}

/** ============ 双站点主题配置（个人网站 / 娱乐中心） ============
 * themeConfig 独立于原有 adminPageLinks / navItems，个人网站配置原样保留不变。 */
const THEME_IDS = ['personal', 'hub'];
const VALID_THEME_COLORS = ['light', 'dark', 'sunset', 'forest', 'grape'];
// 娱乐中心首页默认板块（后台可逐项覆盖；与前端 siteThemesConfig.ts 保持一致）
const DEFAULT_HUB_CARDS = [
  { key: 'novel', title: '小说', subtitle: '多源书城 · 书架 · 沉浸式阅读', icon: 'book', path: '/novel', visible: true,
    links: [{ label: '多源书城', to: '/novel' }, { label: '小说阅读室', to: '/novel/classic' }, { label: '我的书架', to: '/novel/shelf' }] },
  { key: 'manga', title: '漫画', subtitle: '阅读室 · 在线漫画', icon: 'image', path: '/manga', visible: true,
    links: [{ label: '漫画阅读室', to: '/manga' }, { label: '在线漫画', to: '/manga/read-online' }] },
  { key: 'video', title: '视频', subtitle: '研究所 · 网页解析 · 动漫', icon: 'film', path: '/video', visible: true,
    links: [{ label: '视频研究所', to: '/video' }, { label: '资源站', to: '/resources' }, { label: '网页解析', to: '/parse' }, { label: '动漫频道', to: '/anime' }] },
  { key: 'drama', title: '短剧', subtitle: '剧场 · 正版平台入口', icon: 'zap', path: '/shortdrama', visible: true,
    links: [{ label: '短剧剧场', to: '/shortdrama' }, { label: '橙果短剧', to: '/orange-drama' }, { label: '黄果剧场', to: '/huangguo-drama' }] },
  { key: 'live', title: '直播', subtitle: '直播间 · 赛事 · 游戏直播', icon: 'play', path: '/live', visible: true,
    links: [{ label: '直播频道', to: '/live' }] },
  { key: 'favorites', title: '我的收藏', subtitle: '想看清单 · 一站式收藏中心', icon: 'star', path: '/favorites', visible: true,
    links: [{ label: '全部收藏', to: '/favorites' }, { label: '我的书架', to: '/novel/shelf' }] },
];
const DEFAULT_HUB_HOME = {
  background: { url: '', type: 'image' },
  backgrounds: [],
  backgroundBlur: 0,
  heroBadge: '小说 · 漫画 · 视频 · 短剧 · 直播',
  heroTitle: '随时随地\n开启你的娱乐时间',
  heroSubtitle: '小说、漫画、视频、动漫、短剧、直播，一站式聚合。简洁大气，点开即看。',
  cards: DEFAULT_HUB_CARDS,
};

const DEFAULT_THEME_CONFIG = {
  personal: {
    key: 'personal', name: '柳絮 · 个人主页', short: '序', home: '/',
    tagline: '代码、文字与生活的个人角落', colorKey: 'light',
    nav: [
      { to: '/', label: '家' }, { to: '/about', label: '我' },
      { to: '/projects', label: '作' }, { to: '/blog', label: '文' },
      { to: '/essay', label: '思' }, { to: '/notes', label: '影' },
    ],
    pageKeys: [],
  },
  hub: {
    key: 'hub', name: '娱乐中心', short: '乐', home: '/hub',
    tagline: '小说 · 漫画 · 视频 · 短剧 · 直播', colorKey: 'dark',
    nav: [
      { to: '/hub', label: '首页', visible: true }, { to: '/novel', label: '小說', visible: true },
      { to: '/manga', label: '漫畫', visible: true },       { to: '/video', label: '視頻', visible: true },
      { to: '/resources', label: '資源站', visible: true },
      { to: '/anime', label: '動漫', visible: true },       { to: '/shortdrama', label: '短劇', visible: true },
      { to: '/live', label: '直播', visible: true },
      { to: '/favorites', label: '收藏', visible: true },
    ],
    pageKeys: [],
    hideNavbar: false,
    hubHome: DEFAULT_HUB_HOME,
  },
};
function safeThemeMediaUrl(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim().slice(0, 500);
  return /^(https?:\/\/|\/uploads\/|\/api\/uploads\/)/i.test(s) ? s : '';
}
function sanitizeThemeMedia(v) {
  const src = v && typeof v === 'object' ? v : {};
  return { url: safeThemeMediaUrl(src.url), type: src.type === 'video' ? 'video' : 'image' };
}
function sanitizeHubHome(v) {
  const src = v && typeof v === 'object' ? v : {};
  const base = DEFAULT_HUB_HOME;
  const cards = Array.isArray(src.cards)
    ? src.cards.slice(0, 12).map((c, i) => {
        const fb = DEFAULT_HUB_CARDS[i] || DEFAULT_HUB_CARDS[0];
        return {
          key: typeof c?.key === 'string' && c.key ? c.key.slice(0, 32) : fb.key,
          title: typeof c?.title === 'string' ? c.title.slice(0, 24) : fb.title,
          subtitle: typeof c?.subtitle === 'string' ? c.subtitle.slice(0, 60) : fb.subtitle,
          icon: typeof c?.icon === 'string' ? c.icon.slice(0, 32) : fb.icon,
          path: typeof c?.path === 'string' && c.path.startsWith('/') ? c.path.slice(0, 120) : fb.path,
          media: c?.media ? sanitizeThemeMedia(c.media) : { url: '', type: 'image' },
          visible: c?.visible !== false,
          links: Array.isArray(c?.links)
            ? c.links.slice(0, 8).filter((l) => l && typeof l.to === 'string' && l.to.startsWith('/'))
                .map((l) => ({ label: String(l.label || '').slice(0, 12), to: String(l.to).slice(0, 120) }))
            : fb.links,
        };
      })
    : JSON.parse(JSON.stringify(base.cards));
  const backgrounds = Array.isArray(src.backgrounds)
    ? src.backgrounds.slice(0, 12).map(sanitizeThemeMedia).filter((m) => m.url)
    : [];
  return {
    background: src.background ? sanitizeThemeMedia(src.background) : { url: '', type: 'image' },
    backgrounds,
    backgroundBlur: typeof src.backgroundBlur === 'number' && Number.isFinite(src.backgroundBlur)
      ? Math.max(0, Math.min(24, Math.round(src.backgroundBlur)))
      : base.backgroundBlur,
    heroBadge: typeof src.heroBadge === 'string' ? String(src.heroBadge).slice(0, 80) : base.heroBadge,
    heroTitle: typeof src.heroTitle === 'string' ? String(src.heroTitle).slice(0, 80) : base.heroTitle,
    heroSubtitle: typeof src.heroSubtitle === 'string' ? String(src.heroSubtitle).slice(0, 160) : base.heroSubtitle,
    cards,
  };
}
function sanitizeThemeConfig(raw) {
  const out = JSON.parse(JSON.stringify(DEFAULT_THEME_CONFIG));
  if (!raw || typeof raw !== 'object') return out;
  for (const id of THEME_IDS) {
    const src = raw[id];
    if (!src || typeof src !== 'object') continue;
    const base = out[id];
    const nav = Array.isArray(src.nav)
      ? src.nav
          .filter((n) => n && typeof n.to === 'string' && n.to.startsWith('/') && typeof n.label === 'string')
          .slice(0, 24)
          .map((n) => ({ to: n.to.slice(0, 120), label: String(n.label).slice(0, 10), icon: typeof n.icon === 'string' ? n.icon.slice(0, 32) : undefined, visible: n.visible !== false }))
      : base.nav;
    out[id] = {
      key: id,
      name: typeof src.name === 'string' && src.name.trim() ? String(src.name).slice(0, 30) : base.name,
      short: typeof src.short === 'string' && src.short.trim() ? String(src.short).slice(0, 4) : base.short,
      home: typeof src.home === 'string' && src.home.startsWith('/') ? String(src.home).slice(0, 120) : base.home,
      tagline: typeof src.tagline === 'string' ? String(src.tagline).slice(0, 80) : base.tagline,
      colorKey: VALID_THEME_COLORS.includes(src.colorKey) ? src.colorKey : base.colorKey,
      nav,
      pageKeys: Array.isArray(src.pageKeys)
        ? src.pageKeys.filter((k) => typeof k === 'string').slice(0, 120)
        : base.pageKeys,
      ...(id === 'hub' ? { hideNavbar: src.hideNavbar === true, hubHome: sanitizeHubHome(src.hubHome) } : {}),
    };
  }
  return out;
}

/** 站点设置序列化：公开接口与后台接口共用，避免字段定义漂移。
 * includeNavItems 为 true 时额外输出 navItems（仅公开接口需要）。 */
function serializeSettings(s, includeNavItems = false) {
  return {
    fancyButtons: !!s.fancyButtons,
    showCarousel: s.showCarousel !== false,
    carouselPaginate: s.carouselPaginate !== false,
    carouselInterval: s.carouselInterval || 5000,
    carouselShowKind: s.carouselShowKind !== false,
    clickEffectEnabled: s.clickEffectEnabled !== false,
    clickEffect: s.clickEffect || 'hearts',
    customClickImage: s.customClickImage || '',
    clickEffectSize: typeof s.clickEffectSize === 'number' ? s.clickEffectSize : 1,
    clickEffectGlow: s.clickEffectGlow || 'soft',
    clickEffectGlowIntensity:
      typeof s.clickEffectGlowIntensity === 'number' ? s.clickEffectGlowIntensity : 60,
    clickEffectMulticolor: s.clickEffectMulticolor !== false,
    musicEnabled: s.musicEnabled !== false,
    musicSkin: s.musicSkin || 'default',
    musicSkinBg: s.musicSkinBg || '',
    musicSkinOpacity: typeof s.musicSkinOpacity === 'number' ? s.musicSkinOpacity : 85,
    musicSkinBlur: typeof s.musicSkinBlur === 'number' ? s.musicSkinBlur : 12,
    backgroundType: s.backgroundType || 'aurora',
    // /fx 备用首页背景模板配置
    fxBackgrounds: sanitizeFxBackgrounds(s.fxBackgrounds),
    // 后台侧栏的前台页面入口
    adminPageLinks: sanitizeAdminPageLinks(s.adminPageLinks),
    // 后台顶部「常用」概览卡
    adminQuickLinks: sanitizeAdminQuickLinks(s.adminQuickLinks),
    // 视频站入口隐藏开关：隐藏后前台导航/页脚不再出现，直链仍可访问
    videoHidden: !!s.videoHidden,
    // 看板娘
    companionEnabled: s.companionEnabled !== false,
    companionSkin: s.companionSkin || 'default',
    companionIdleAnim: s.companionIdleAnim || 'bob',
    companionCustomImage: s.companionCustomImage || '',
    companionIdleAnimImage: s.companionIdleAnimImage || '',
    companionSays: Array.isArray(s.companionSays) ? s.companionSays : [],
    // 看板娘动作组配置：按角色 key 存动作列表（名称/动图/气泡/启停）
    companionActionConfigs: sanitizeCompanionActionConfigs(s.companionActionConfigs),
    // 看板娘：后台删除的内置造型 key（前台选择器不再显示）
    companionHiddenStyles: Array.isArray(s.companionHiddenStyles)
      ? s.companionHiddenStyles.filter((k) => typeof k === 'string').slice(0, 40)
      : [],
    // 字体
    siteFont: s.siteFont || 'default',
    // 语言
    siteLanguage: ['zh-Hant', 'zh-Hans', 'en'].includes(s.siteLanguage) ? s.siteLanguage : 'zh-Hant',
    // 导航栏（仅公开接口返回）
    ...(includeNavItems ? { navItems: Array.isArray(s.navItems) ? s.navItems : null } : {}),
    // 相冊版面配置
    albumLayout: sanitizeAlbumLayout(s.albumLayout, DEFAULT_ALBUM_LAYOUT),
    // 图文笔记版面配置
    notesLayout: sanitizeNotesLayout(s.notesLayout, DEFAULT_NOTES_LAYOUT),
    // 自定义来源（正版平台搜索地址模板，前台做关键词替换）
    customSources: sanitizeCustomSources(s.customSources),
    // 双站点主题配置
    themeConfig: sanitizeThemeConfig(s.themeConfig),
  };
}

/** 站点公开设置：特效按钮开关、轮播显示开关、点击效果、音乐等 */
app.get('/api/settings', (_req, res) => {
  // 版面配置等需要即改即生效，禁止浏览器缓存
  res.set('Cache-Control', 'no-store');
  const s = readDb().settings || {};
  res.json(serializeSettings(s, true));
});

app.get('/api/profile', (_req, res) => {
  res.json(readDb().profile);
});

app.get('/api/skills', (_req, res) => {
  res.json(readDb().skills);
});

app.get('/api/timeline', (_req, res) => {
  res.json(readDb().timeline);
});

app.get('/api/projects', (req, res) => {
  let list = [...readDb().projects];
  if (req.query.featured === '1' || req.query.featured === 'true') {
    list = list.filter((p) => p.featured);
  }
  res.json(list);
});

app.get('/api/projects/:id', (req, res) => {
  const project = readDb().projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });
  res.json(project);
});

// 友情链接（公开：仅展示中）
app.get('/api/friend-links', (req, res) => {
  res.json((readDb().friendLinks || []).filter((l) => l.visible !== false));
});

// 网址导航（公开：分类 + 站点卡片）
app.get('/api/nav-links', (_req, res) => {
  const db = readDb();
  const links = (db.navLinks || []).map((l, i) => ({
    id: l.id || `nl_${i}`,
    category: l.category,
    name: l.name,
    url: l.url,
    desc: l.desc || '',
    icon: l.icon || buildFaviconUrl(l.url),
    sort: l.sort ?? i,
  }));
  res.json({
    categories: db.navCategories || [],
    links,
  });
});

// 构建 favicon URL（运行时生成，不持久化）
function buildFaviconUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname;
    return `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
  } catch {
    return '';
  }
}

// 地图位置（公开：弹层展示用）
app.get('/api/map', (_req, res) => {
  const db = readDb();
  res.json(db.map || { lat: 32.060255, lng: 118.796877, name: '江苏 · 南京', address: '江苏省南京市', zoom: 12 });
});

// 友链申请（公开，写入待审核）
app.post('/api/friend-links/apply', (req, res) => {
  const body = req.body || {};
  if (body.website) return res.json({ ok: true, pending: true }); // honeypot：假装成功
  const name = String(body.name || '').trim().slice(0, 30);
  const url = String(body.url || '').trim().slice(0, 200);
  const desc = String(body.desc || '').trim().slice(0, 120);
  if (!name || !url) return res.status(400).json({ error: '请填写站点名称与网址' });
  if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: '网址需以 http(s):// 开头' });
  const db = readDb();
  db.friendLinks = db.friendLinks || [];
  if (db.friendLinks.some((l) => l.url === url)) return res.status(400).json({ error: '该网址已在友链名单中' });
  db.friendLinks.push({
    id: nextId('fl'),
    name,
    url,
    desc,
    visible: false,
    date: new Date().toISOString(),
  });
  saveDb(db);
  notifyFriendLinkApplied(db, { name, url, desc }).catch(() => {});
  res.json({ ok: true, pending: true });
});

/** 友链申请邮件通知：db.mailer 未配置时静默跳过 */
async function notifyFriendLinkApplied(db, { name, url, desc }) {
  const m = db.mailer;
  if (!m || !m.host || !m.to || !m.user || !m.pass) return;
  const transporter = nodemailer.createTransport({
    host: m.host,
    port: Number(m.port) || 465,
    secure: m.secure !== false,
    auth: { user: m.user, pass: m.pass },
  });
  await transporter.sendMail({
    from: m.from || m.user,
    to: m.to,
    subject: '【个人网站】新的友链申请',
    text: `站点名称：${name}\n网址：${url}\n简介：${desc || '（无）'}\n\n请在后台「友链」面板审核后展示。`,
  });
}

// 站点统计（文章数 / 总字数 / 运行时长基准 / 最近更新）
app.get('/api/stats', (req, res) => {
  const db = readDb();
  let words = 0;
  const count = (s) => {
    if (s) words += String(s).replace(/\s/g, '').length;
  };
  (db.posts || []).forEach((p) => {
    count(p.title);
    count(p.summary);
    (p.blocks || []).forEach((b) => {
      count(b.content);
      (b.items || []).forEach(count);
    });
  });
  (db.notes || []).forEach((n) => {
    count(n.title);
    count(n.content);
  });
  const dates = [...(db.posts || []), ...(db.notes || [])]
    .map((x) => x.date)
    .filter(Boolean)
    .sort();
  res.json({
    postCount: (db.posts || []).length + (db.notes || []).length,
    wordCount: words,
    startDate: db.siteStartDate || '2026-01-01',
    lastUpdate: dates.length ? String(dates[dates.length - 1]).slice(0, 10) : null,
  });
});

// 随笔每日更新：首次读取时回填最近 30 天缺失的随笔（同一天永远同一篇）
function ensureDailyEssays() {
  const db = readDb();
  const today = new Date().toISOString().slice(0, 10);
  const added = essaySource.backfill(db.posts, today, 30);
  if (!added.length) return;
  db.posts.push(...added);
  saveDb(db);
}

// 文章列表：支持 ?tag=xxx & ?category=blog|essay & ?limit=n，正文不返回（列表页更轻）
app.get('/api/posts', (req, res) => {
  ensureDailyEssays();
  const db = readDb();
  let list = [...db.posts];
  if (req.query.category) {
    list = list.filter((p) => (p.category || 'blog') === String(req.query.category));
  }
  if (req.query.tag) {
    list = list.filter((p) => p.tags.includes(String(req.query.tag)));
  }
  list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (req.query.limit) {
    list = list.slice(0, Number(req.query.limit));
  }
  res.json(list.map(({ blocks, ...rest }) => rest));
});

app.get('/api/posts/:id', (req, res) => {
  ensureDailyEssays();
  const post = readDb().posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: '文章不存在' });
  res.json(post);
});

/* ---------------- 全站搜索（公開） ---------------- */
app.get('/api/search', (req, res) => {
  ensureDailyEssays();
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) return res.json([]);
  const limit = Math.min(Number(req.query.limit) || 10, 30);
  const db = readDb();
  const results = [];
  const push = (type, item) => {
    results.push({ type, ...item });
  };
  // 博客
  for (const p of db.posts || []) {
    const hay = `${p.title} ${p.summary || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
    if (hay.includes(q)) push('blog', { id: p.id, title: p.title, summary: p.summary, to: `/blog/${p.id}`, tags: p.tags });
  }
  // 項目
  for (const p of db.projects || []) {
    const hay = `${p.title} ${p.desc || ''} ${(p.tags || []).join(' ')} ${(p.tech || []).join(' ')}`.toLowerCase();
    if (hay.includes(q)) push('project', { id: p.id, title: p.title, summary: p.desc, to: `/projects`, tags: p.tags });
  }
  // 隨筆
  for (const e of db.essays || []) {
    const hay = `${e.title} ${(e.content || '').slice(0, 200)}`.toLowerCase();
    if (hay.includes(q)) push('essay', { id: e.id, title: e.title, summary: (e.content || '').slice(0, 60), to: `/essay/${e.id}` });
  }
  // 圖文
  for (const n of (db.notes || []).filter((x) => x.visible !== false)) {
    const hay = `${n.title} ${(n.content || '').slice(0, 200)} ${(n.tags || []).join(' ')}`.toLowerCase();
    if (hay.includes(q)) push('note', { id: n.id, title: n.title, summary: (n.content || '').slice(0, 60), to: `/notes`, tags: n.tags });
  }
  // 留言板（搜名字和內容）
  for (const m of (db.messages || []).filter((x) => x.visible)) {
    const hay = `${m.name} ${m.content}`.toLowerCase();
    if (hay.includes(q)) push('message', { id: m.id, title: `留言 · ${m.name}`, summary: m.content.slice(0, 60), to: `/guestbook` });
  }
  // 輪播圖（搜標題）
  for (const b of (db.banners || []).filter((x) => x.visible !== false)) {
    const hay = `${b.title} ${b.subtitle || ''}`.toLowerCase();
    if (hay.includes(q)) push('banner', { id: b.id, title: b.title, summary: b.subtitle, to: b.to });
  }
  res.json(results.slice(0, limit));
});


/* ---------------- 相冊（公開） ---------------- */

/** 獲取相冊全局密碼：環境變量優先，其次 db.json，最後默認 1126 */
function getAlbumPassword() {
  if (process.env.ALBUM_PASSWORD) return process.env.ALBUM_PASSWORD;
  try {
    const db = readDb();
    if (db.albumPassword && typeof db.albumPassword === 'string') return db.albumPassword;
  } catch {}
  return '1126';
}

/* 相冊會話：內存 Map + db.json 持久化（重啟不失效），token 綁定「作用域 + 密碼指紋」 */
const ALBUM_SESSION_TTL = 7 * 24 * 60 * 60 * 1000; // 與 cookie maxAge 對齊
const MAX_ALBUM_SESSIONS = 64;                      // 上限，防止 db.json 無限膨脹
const albumSessions = new Map();                    // token -> rec

/** 啟動時從 db.json 恢復，清理過期與超限（按寫入順序保留最新 MAX 條） */
function loadAlbumSessions() {
  const db = readDb();
  const now = Date.now();
  let list = (db.albumTokens || []).filter((t) => t && t.token && t.exp > now);
  if (list.length > MAX_ALBUM_SESSIONS) list = list.slice(-MAX_ALBUM_SESSIONS);
  if (!db.albumTokens || list.length !== db.albumTokens.length) {
    db.albumTokens = list;
    saveDb(db);
  }
  albumSessions.clear();
  for (const t of list) albumSessions.set(t.token, t);
}
loadAlbumSessions();

/** 簽發即持久化：同步讀改寫，中間不得 await */
function persistAlbumSession(rec) {
  const db = readDb();
  let list = (db.albumTokens || []).filter((t) => t && t.token && t.exp > Date.now());
  list.push(rec);
  if (list.length > MAX_ALBUM_SESSIONS) list = list.slice(-MAX_ALBUM_SESSIONS);
  db.albumTokens = list;
  saveDb(db);
  albumSessions.set(rec.token, rec);
}

/** 移除單個會話（內存 + 持久化同步） */
function removeAlbumSession(token) {
  albumSessions.delete(token);
  const db = readDb();
  db.albumTokens = (db.albumTokens || []).filter((t) => t.token !== token);
  saveDb(db);
}

/** 統一校驗：cookie 值 -> Map 查記錄 -> exp / scope / catId / pwdHash 全部匹配 */
function readAlbumSession(req, cookieName, scope, pwdHash, catId) {
  const token = req.cookies && req.cookies[cookieName];
  if (!token || typeof token !== 'string') return null;
  const rec = albumSessions.get(token);
  if (!rec || rec.exp <= Date.now()) return null;
  if (rec.scope !== scope || rec.pwdHash !== pwdHash) return null;
  if (scope === 'category' && rec.catId !== catId) return null;
  return rec;
}

/** 統一 cookie 屬性 */
function issueAlbumCookie(res, name, token) {
  res.cookie(name, token, {
    httpOnly: true,
    maxAge: ALBUM_SESSION_TTL,
    sameSite: 'lax',
    // 不設 secure：本地 HTTP 開發 + 生產 HTTP IP 訪問，設了瀏覽器不發 cookie
  });
}

app.post('/api/album/verify', (req, res) => {
  const pwd = String(req.body?.password || '');
  if (safeEqualStr(pwd, getAlbumPassword())) {
    const token = crypto.randomBytes(24).toString('hex'); // 48位hex
    persistAlbumSession({
      token, exp: Date.now() + ALBUM_SESSION_TTL,
      scope: 'global', pwdHash: sha256(getAlbumPassword()),
    });
    issueAlbumCookie(res, 'album_auth', token);
    return res.json({ ok: true });
  }
  res.status(401).json({ error: '密碼錯誤' });
});

function isAlbumAuthed(req) {
  const pwdHash = sha256(getAlbumPassword()); // 每次請求重新讀 env>db>默認，改密即時生效
  return !!readAlbumSession(req, 'album_auth', 'global', pwdHash);
}

/** 檢查某分類是否已通過密碼驗證（該分類有密碼保護時才需要） */
function isCategoryAuthed(req, catId) {
  if (!isAlbumAuthed(req)) return false;
  try {
    const cat = (readDb().albumCategories || []).find((c) => c.id === catId);
    if (!cat || !cat.passwordHash) return true; // 無密碼保護：全局通過即可
    return !!readAlbumSession(req, `cat_auth_${catId}`, 'category', cat.passwordHash, catId);
  } catch {
    return false;
  }
}

/** 公開返回分類時，去掉敏感字段，只保留 hasPassword 標識；
 * 同時附帶該分類的照片數量；若分類沒有封面，自動取該分類第一張照片作為封面 */
function sanitizeCategoryForPublic(cat, db) {
  const { passwordHash, ...public } = cat;
  public.hasPassword = !!passwordHash;
  if (db) {
    const own = (db.albumPhotos || []).filter((p) => p.categoryId === cat.id);
    public.photoCount = own.length;
    // 沒有 cover 時自動取該分類的第一張照片
    if (!public.cover && own.length) {
      const firstPhoto = own.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0))[0];
      if (firstPhoto) public.cover = firstPhoto.url;
    }
  }
  return public;
}

app.post('/api/album/categories/:id/verify', (req, res) => {
  if (!isAlbumAuthed(req)) return res.status(401).json({ error: '需要先驗證相冊全局密碼' });
  const catId = req.params.id;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(catId)) return res.status(400).json({ error: '分類標識不合法' });
  const cat = (readDb().albumCategories || []).find((c) => c.id === catId);
  if (!cat) return res.status(404).json({ error: '分類不存在' });
  if (!cat.passwordHash) return res.json({ ok: true });
  const pwd = String(req.body?.password || '');
  if (safeEqualHash(pwd, cat.passwordHash)) {
    const token = crypto.randomBytes(24).toString('hex');
    persistAlbumSession({
      token, exp: Date.now() + ALBUM_SESSION_TTL,
      scope: 'category', catId, pwdHash: cat.passwordHash,
    });
    issueAlbumCookie(res, `cat_auth_${catId}`, token);
    return res.json({ ok: true });
  }
  res.status(401).json({ error: '密碼錯誤' });
});

app.get('/api/album/categories', (_req, res) => {
  if (!isAlbumAuthed(_req)) return res.status(401).json({ error: '需要密碼' });
  const db = readDb();
  const cats = (db.albumCategories || []).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  res.json(cats.map((c) => sanitizeCategoryForPublic(c, db)));
});

app.get('/api/album/categories/:id', (req, res) => {
  if (!isCategoryAuthed(req, req.params.id)) {
    const db = readDb();
    const cat = (db.albumCategories || []).find((c) => c.id === req.params.id);
    if (cat && cat.passwordHash) return res.status(401).json({ error: '該分類需要密碼驗證' });
    return res.status(401).json({ error: '需要密碼' });
  }
  const db = readDb();
  const cat = (db.albumCategories || []).find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ error: '分類不存在' });
  res.json(sanitizeCategoryForPublic(cat, db));
});

app.get('/api/album/categories/:id/photos', (req, res) => {
  if (!isCategoryAuthed(req, req.params.id)) {
    const db = readDb();
    const cat = (db.albumCategories || []).find((c) => c.id === req.params.id);
    if (cat && cat.passwordHash) return res.status(401).json({ error: '該分類需要密碼驗證' });
    return res.status(401).json({ error: '需要密碼' });
  }
  const db = readDb();
  const photos = (db.albumPhotos || []).filter((p) => p.categoryId === req.params.id).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  res.json(photos);
});

/* 统一后台鉴权：所有 /api/admin/* 路由自动受保护；仅 login 公开。
 * 新增 admin 路由必须注册在本行之后，无需再写 requireAdmin。 */
app.use('/api/admin', (req, res, next) => {
  // req.path 在挂载点内已剥离前缀：/api/admin/login → '/login'
  if (req.method === 'POST' && req.path === '/login') return next();
  return requireAdmin(req, res, next);
});

/* ---------------- 后台：访客统计查询 / 清空（已受 admin 鉴权保护） ---------------- */
app.get('/api/admin/visitor/stats', (req, res) => {
  try {
    const full = String(req.query.full || '') === '1';
    const days = Number(req.query.days) || 30;
    const limit = Number(req.query.limit) || 100;
    res.json(visitorStats.snapshot({ days, full, limit }));
  } catch (e) {
    res.status(500).json({ error: e && e.message });
  }
});
app.post('/api/admin/visitor/reset', (_req, res) => {
  try { res.json(visitorStats.reset()); }
  catch (e) { res.status(500).json({ error: e && e.message }); }
});

// Read a public raw JSON source file server-side to avoid browser CORS failures.
// Restrict hosts and every redirect hop; never execute the downloaded rules.
app.post('/api/admin/source-import-url', async (req, res) => {
  const input = String((req.body || {}).url || '').trim();
  if (!input || input.length > 2048) return res.status(400).json({ error: '請提供有效的來源鏈接' });
  let current;
  try { current = new URL(input); } catch { return res.status(400).json({ error: '鏈接格式無效' }); }
  const allowedHost = (host) => host === 'gitee.com' || host === 'raw.giteeusercontent.com' || host === 'raw.githubusercontent.com' || host === 'www.yckceo.com' || host === 'yckceo.com';
  let response;
  try {
    for (let hop = 0; hop <= 3; hop += 1) {
      if (current.protocol !== 'https:' || !allowedHost(current.hostname)) {
        return res.status(400).json({ error: '僅允許 Gitee、GitHub Raw 或 YCKCEO 書源倉庫的 HTTPS 文件鏈接' });
      }
      response = await fetch(current, {
        method: 'GET', redirect: 'manual',
        headers: { Accept: 'application/json,text/plain;q=0.9,*/*;q=0.1', 'User-Agent': 'YueduWindows-Web/1.0' },
        signal: AbortSignal.timeout(20000),
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (hop === 3) return res.status(502).json({ error: '來源鏈接重定向次數過多' });
        const location = response.headers.get('location');
        if (!location) return res.status(502).json({ error: '來源重定向缺少目標地址' });
        current = new URL(location, current);
        continue;
      }
      break;
    }
    if (!response || !response.ok) return res.status(502).json({ error: `來源服務返回 HTTP ${response ? response.status : '無響應'}` });
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > 25_000_000) return res.status(413).json({ error: '來源文件超過 25 MB 導入上限' });
    const reader = response.body.getReader();
    const chunks = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 25_000_000) { await reader.cancel(); return res.status(413).json({ error: '來源文件超過 25 MB 導入上限' }); }
      chunks.push(Buffer.from(value));
    }
    const text = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
    try {
      const data = JSON.parse(text);
      if (!(Array.isArray(data) || (data && typeof data === 'object'))) throw new Error('頂層格式錯誤');
    } catch (error) {
      return res.status(422).json({ error: `下載成功，但內容不是有效書源 JSON：${error.message}` });
    }
    res.json({ text, finalUrl: current.toString(), bytes: size });
  } catch (error) {
    res.status(502).json({ error: error.name === 'TimeoutError' ? '下載超時（20 秒）' : '來源鏈接下載失敗' });
  }
});

/* ---------------- 相冊管理（admin） ---------------- */
app.get('/api/admin/album/categories', (_req, res) => {
  // 管理端也不返回密碼哈希，只返回 hasPassword 標識
  const db = readDb();
  const cats = (db.albumCategories || []).map((c) => sanitizeCategoryForPublic(c, db));
  res.json(cats);
});

// 管理端直接讀取某分類所有照片（不需要密碼，僅需 admin token）
app.get('/api/admin/album/categories/:id/photos', (req, res) => {
  const db = readDb();
  const photos = (db.albumPhotos || [])
    .filter((p) => p.categoryId === req.params.id)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0));
  res.json(photos);
});

app.post('/api/admin/album/categories', (req, res) => {
  const db = readDb();
  const cat = {
    id: nextId('AC'),
    title: String(req.body?.title || '未命名分類').slice(0, 40),
    cover: String(req.body?.cover || ''),
    desc: String(req.body?.desc || '').slice(0, 120),
    sort: Number(req.body?.sort) || 0,
  };
  // 處理可選密碼
  const rawPassword = String(req.body?.password || '').trim();
  const passwordConfirm = String(req.body?.passwordConfirm || '').trim();
  if (rawPassword) {
    if (rawPassword !== passwordConfirm) {
      return res.status(400).json({ error: '兩次輸入的密碼不一致' });
    }
    if (rawPassword.length < 4 || rawPassword.length > 64) {
      return res.status(400).json({ error: '密碼長度需在 4-64 位之間' });
    }
    cat.passwordHash = sha256(rawPassword);
  }
  // 分類級獨立版面配置：白名單收斂，缺省值回退到全局配置
  if (req.body?.layout && typeof req.body.layout === 'object') {
    cat.layout = sanitizeAlbumLayout(req.body.layout, db.settings.albumLayout || DEFAULT_ALBUM_LAYOUT);
  }
  db.albumCategories = db.albumCategories || [];
  db.albumCategories.push(cat);
  saveDb(db);
  res.status(201).json(sanitizeCategoryForPublic(cat, db));
});

app.put('/api/admin/album/categories/:id', (req, res) => {
  const db = readDb();
  db.albumCategories = db.albumCategories || [];
  const idx = db.albumCategories.findIndex((c) => c.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '分類不存在' });

  const updateData = {
    ...db.albumCategories[idx],
  };
  if (req.body.title !== undefined) updateData.title = String(req.body.title).slice(0, 40);
  if (req.body.cover !== undefined) updateData.cover = String(req.body.cover);
  if (req.body.desc !== undefined) updateData.desc = String(req.body.desc).slice(0, 120);
  if (req.body.sort !== undefined) updateData.sort = Number(req.body.sort);

  // 處理密碼更新
  const rawPassword = String(req.body?.password || '').trim();
  const passwordConfirm = String(req.body?.passwordConfirm || '').trim();
  const clearPassword = Boolean(req.body?.clearPassword);

  if (clearPassword) {
    // 清除密碼保護
    delete updateData.passwordHash;
  } else if (rawPassword) {
    // 更新密碼
    if (rawPassword !== passwordConfirm) {
      return res.status(400).json({ error: '兩次輸入的密碼不一致' });
    }
    if (rawPassword.length < 4 || rawPassword.length > 64) {
      return res.status(400).json({ error: '密碼長度需在 4-64 位之間' });
    }
    updateData.passwordHash = sha256(rawPassword);
  }
  // 否則：不動原密碼

  // 分類級版面配置：傳 object 更新（收斂白名單），傳 null 清除（回退全局）
  if (req.body.layout && typeof req.body.layout === 'object') {
    updateData.layout = sanitizeAlbumLayout(req.body.layout, db.settings.albumLayout || DEFAULT_ALBUM_LAYOUT);
  } else if (req.body.layout === null) {
    delete updateData.layout;
  }

  db.albumCategories[idx] = updateData;
  saveDb(db);
  res.json(sanitizeCategoryForPublic(db.albumCategories[idx], db));
});

app.delete('/api/admin/album/categories/:id', (req, res) => {
  const db = readDb();
  db.albumCategories = (db.albumCategories || []).filter((c) => c.id !== req.params.id);
  db.albumPhotos = (db.albumPhotos || []).filter((p) => p.categoryId !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// 单张图片上传（通用，返回 /uploads/xxx 路径）
app.post('/api/admin/upload/image', (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: '图片不能超过 5MB' });
      return res.status(400).json({ error: err.message || '上传失败' });
    }
    if (!req.file) return res.status(400).json({ error: '请选择图片' });
    res.json({ url: '/uploads/' + req.file.filename });
  });
});

// 轮播图视频上传（独立 multer：mime + 大小规则与图片不同）
const VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
// 与图片同理：mimetype 之外再校验扩展名（quicktime 对应 .mov）
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov']);
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50MB/个
const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
      cb(null, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: MAX_VIDEO_SIZE, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (VIDEO_MIME.has(file.mimetype) && VIDEO_EXT.has(ext)) cb(null, true);
    else cb(new Error('仅支持 MP4 / WebM / MOV 视频'));
  },
});
app.post('/api/admin/upload/video', (req, res) => {
  videoUpload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: '视频不能超过 50MB' });
      return res.status(400).json({ error: err.message || '上传失败' });
    }
    if (!req.file) return res.status(400).json({ error: '请选择视频' });
    res.json({ url: '/uploads/' + req.file.filename });
  });
});

app.post('/api/admin/album/upload', (req, res) => {
  upload.array('images', 30)(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: '單張圖片不能超過 8MB' });
      if (err.code === 'LIMIT_FILE_COUNT') return res.status(400).json({ error: '一次最多上傳 30 張' });
      return res.status(400).json({ error: err.message || '上傳失敗' });
    }
    if (!req.files || !req.files.length) return res.status(400).json({ error: '請選擇圖片' });
    const categoryId = String(req.body.categoryId || '');
    try {
      const db = readDb();
      db.albumPhotos = db.albumPhotos || [];
      const photos = [];
      // sharp 為異步：逐張讀取真實寬高並生成 400px webp 縮略圖，全部完成後再一次性 saveDb
      for (const [i, f] of req.files.entries()) {
        const photo = {
          id: nextId('AP'),
          categoryId,
          url: '/uploads/' + f.filename,
          caption: '',
          sort: Date.now() + i,
        };
        try {
          const meta = await sharp(f.path).metadata();
          if (meta.width && meta.height) {
            photo.width = meta.width;
            photo.height = meta.height;
          }
          const thumbName = path.basename(f.filename, path.extname(f.filename)) + '.webp';
          await sharp(f.path)
            .rotate() // 尊重 EXIF 方向，避免縮略圖與原圖朝向不一致
            .resize({ width: 400, withoutEnlargement: true })
            .webp({ quality: 80 })
            .toFile(path.join(THUMB_DIR, thumbName));
          photo.thumbUrl = '/uploads/thumbs/' + thumbName;
        } catch (sharpErr) {
          // 單張處理失敗不阻塞其餘圖片：前台會回退用原圖 + 默認寬高
          console.warn('[album] 縮略圖生成失敗，回退原圖：', f.filename, sharpErr?.message || sharpErr);
        }
        photos.push(photo);
      }
      db.albumPhotos.push(...photos);
      saveDb(db);
      res.status(201).json(photos);
    } catch (e) {
      console.error('[album] 上傳落庫失敗：', e);
      res.status(500).json({ error: '保存失敗' });
    }
  });
});

app.delete('/api/admin/album/photos/:id', (req, res) => {
  const db = readDb();
  const idx = (db.albumPhotos || []).findIndex((p) => p.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '圖片不存在' });
  db.albumPhotos.splice(idx, 1);
  saveDb(db);
  res.json({ ok: true });
});

app.put('/api/admin/album/photos/:id', (req, res) => {
  const db = readDb();
  const p = (db.albumPhotos || []).find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: '圖片不存在' });
  if (req.body.caption !== undefined) p.caption = String(req.body.caption).slice(0, 80);
  if (req.body.sort !== undefined) p.sort = Number(req.body.sort);
  if (req.body.categoryId !== undefined) p.categoryId = String(req.body.categoryId);
  saveDb(db);
  res.json(p);
});

/* ---------------- 网址导航管理（admin 写） ---------------- */

// Admin 读：返回原始数据（带 id/sort 字段）
app.get('/api/admin/nav-links', (_req, res) => {
  const db = readDb();
  res.json({
    categories: db.navCategories || [],
    links: db.navLinks || [],
  });
});

// Categories CRUD
app.post('/api/admin/nav-categories', (req, res) => {
  const db = readDb();
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ code: 1, msg: '分类名不能为空' });
  if ((db.navCategories || []).includes(name)) return res.status(400).json({ code: 1, msg: '分类已存在' });
  db.navCategories = [...(db.navCategories || []), name];
  saveDb(db);
  res.json({ code: 0, data: db.navCategories });
});

app.put('/api/admin/nav-categories/:oldName', (req, res) => {
  const db = readDb();
  const oldName = decodeURIComponent(req.params.oldName);
  const newName = (req.body.name || '').trim();
  if (!newName) return res.status(400).json({ code: 1, msg: '分类名不能为空' });
  const cats = db.navCategories || [];
  const idx = cats.indexOf(oldName);
  if (idx < 0) return res.status(404).json({ code: 1, msg: '分类不存在' });
  cats[idx] = newName;
  // 同步更新 links 里的 category
  db.navLinks = (db.navLinks || []).map((l) => (l.category === oldName ? { ...l, category: newName } : l));
  db.navCategories = cats;
  saveDb(db);
  res.json({ code: 0, data: { categories: db.navCategories, links: db.navLinks } });
});

app.delete('/api/admin/nav-categories/:name', (req, res) => {
  const db = readDb();
  const name = decodeURIComponent(req.params.name);
  const cats = db.navCategories || [];
  if (!cats.includes(name)) return res.status(404).json({ code: 1, msg: '分类不存在' });
  db.navCategories = cats.filter((c) => c !== name);
  db.navLinks = (db.navLinks || []).filter((l) => l.category !== name);
  saveDb(db);
  res.json({ code: 0, data: { categories: db.navCategories, links: db.navLinks } });
});

// Links CRUD
app.post('/api/admin/nav-links', (req, res) => {
  const db = readDb();
  const { category, name, url, desc, icon, sort } = req.body || {};
  if (!category || !name || !url) return res.status(400).json({ code: 1, msg: '分类/名称/URL 必填' });
  const id = `nl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const link = { id, category, name: name.trim(), url: url.trim(), desc: (desc || '').trim(), icon: icon || '', sort: sort ?? (db.navLinks?.length || 0) };
  db.navLinks = [...(db.navLinks || []), link];
  saveDb(db);
  res.json({ code: 0, data: link });
});

// 批量更新排序（拖拽后保存）- 必须在 :id 之前
app.put('/api/admin/nav-links/batch-reorder', (req, res) => {
  const db = readDb();
  const { links } = req.body || {};
  if (!Array.isArray(links)) return res.status(400).json({ code: 1, msg: 'links 必须是数组' });
  const map = new Map(links.map((l) => [l.id, l]));
  db.navLinks = (db.navLinks || []).map((l) => {
    const upd = map.get(l.id);
    return upd ? { ...l, sort: upd.sort ?? l.sort, category: upd.category || l.category } : l;
  });
  saveDb(db);
  res.json({ code: 0 });
});

app.put('/api/admin/nav-links/:id', (req, res) => {
  const db = readDb();
  const links = db.navLinks || [];
  const idx = links.findIndex((l) => l.id === req.params.id);
  if (idx < 0) return res.status(404).json({ code: 1, msg: '链接不存在' });
  links[idx] = { ...links[idx], ...req.body };
  db.navLinks = links;
  saveDb(db);
  res.json({ code: 0, data: links[idx] });
});

app.delete('/api/admin/nav-links/:id', (req, res) => {
  const db = readDb();
  db.navLinks = (db.navLinks || []).filter((l) => l.id !== req.params.id);
  saveDb(db);
  res.json({ code: 0 });
});


app.get('/api/messages', (_req, res) => {
  const list = readDb().messages.filter((m) => m.visible);
  res.json(list);
});

/* ---------------- 輪播圖（公開） ---------------- */
app.get('/api/banners', (_req, res) => {
  const list = (readDb().banners || [])
    .filter((b) => b.visible !== false)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    // 補齊向前兼容的默認字段（舊 db 對象缺 showKind 等），不寫回磁盤
    .map((b) => ({
      ...b,
      showKind: b.showKind !== false,
      video: b.video || '',
    }));
  res.json(list);
});

/* ---------------- 图文笔记（公开只读 + 点赞） ---------------- */

// 图文列表：仅返回公开笔记，按时间倒序，支持 ?tag=xxx
app.get('/api/notes', (req, res) => {
  const db = readDb();
  let list = (db.notes || []).filter((n) => n.visible);
  if (req.query.tag) {
    list = list.filter((n) => (n.tags || []).includes(String(req.query.tag)));
  }
  // 后台手动排序优先；未设置 sort 的旧笔记仍按日期倒序
  list.sort((a, b) => {
    const sa = Number(a.sort);
    const sb = Number(b.sort);
    if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
    return String(b.date).localeCompare(String(a.date));
  });
  res.json(list);
});

app.get('/api/notes/:id', (req, res) => {
  const note = (readDb().notes || []).find((n) => n.id === req.params.id && n.visible);
  if (!note) return res.status(404).json({ error: '笔记不存在' });
  res.json(note);
});

// 点赞 / 取消点赞（客户端去重，简单计数）
app.post('/api/notes/:id/like', (req, res) => {
  const db = readDb();
  const note = (db.notes || []).find((n) => n.id === req.params.id);
  if (!note) return res.status(404).json({ error: '笔记不存在' });
  const action = req.body && req.body.action === 'unlike' ? 'unlike' : 'like';
  note.likes = Math.max(0, (note.likes || 0) + (action === 'like' ? 1 : -1));
  saveDb(db);
  res.json({ id: note.id, likes: note.likes });
});

/* ---------------- 笔记评论（公开只读 + 发表） ---------------- */

// 某篇笔记的可见评论（时间正序）
app.get('/api/notes/:id/comments', (req, res) => {
  const db = readDb();
  const note = (db.notes || []).find((n) => n.id === req.params.id);
  if (!note) return res.status(404).json({ error: '笔记不存在' });
  const list = (db.comments || [])
    .filter((c) => c.noteId === req.params.id && c.visible)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  res.json(list);
});

// 发表评论：校验 + 敏感词打码 + honeypot
app.post('/api/notes/:id/comments', (req, res) => {
  const db = readDb();
  const note = (db.notes || []).find((n) => n.id === req.params.id && n.visible);
  if (!note) return res.status(404).json({ error: '笔记不存在' });

  const { name, content, website } = req.body || {};
  if (website) {
    return res.status(200).json({ id: 'spam', name: '', content: '', date: '' });
  }
  const err = validateMessage(name, content);
  if (err) return res.status(400).json({ error: err });

  if (!db.comments) db.comments = [];
  const comment = {
    id: nextId('cm'),
    noteId: req.params.id,
    name: String(name).trim().slice(0, 20),
    content: filterSensitive(String(content).trim()).slice(0, 300),
    date: new Date().toISOString(),
    visible: true,
  };
  db.comments.push(comment);
  saveDb(db);
  res.status(201).json(comment);
});

/* ---------------- 视频页：PeerTube 数据代理 + 弹幕/评论 ---------------- */

/* ---------------- 小说页：内置公版书库 + 本地书架进度 ---------------- */

app.get('/api/novels/categories', (_req, res) => {
  res.json(novelSource.categories());
});

app.get('/api/novels/list', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  const category = String(req.query.category || 'all').slice(0, 20);
  const sort = ['latest', 'words', 'rating'].includes(String(req.query.sort)) ? String(req.query.sort) : 'latest';
  res.json(novelSource.list({ category, q, sort }));
});

app.get('/api/novels/detail/:id', (req, res) => {
  const book = novelSource.detail(req.params.id);
  if (!book) return res.status(404).json({ error: '小说不存在' });
  res.json(book);
});

app.get('/api/novels/chapters/:id', (req, res) => {
  const list = novelSource.chapterList(req.params.id);
  if (!list) return res.status(404).json({ error: '小说不存在' });
  res.json(list);
});

app.get('/api/novels/chapter/:id/:chapterId', (req, res) => {
  const data = novelSource.chapter(req.params.id, req.params.chapterId);
  if (!data) return res.status(404).json({ error: '章节不存在' });
  res.json(data);
});

/** 合法公开书目 API：只返回元数据，不含正文；超时/失败时降级为空列表 */
app.get('/api/novels/search-sources', (_req, res) => {
  res.json(bookSearch.providers());
});

app.get('/api/novels/legado-sources', (_req, res) => {
  const sources = legadoEngine.sanitizeStoredSources((readDb().settings || {}).legadoSources || []);
  res.json(sources.filter((s) => s.kind === 'book' && s.enabled && legadoEngine.compatibility(s).canSearch)
    .map((s) => ({
      id: s.id,
      name: s.bookSourceName,
      url: s.bookSourceUrl,
      explore: Boolean(legadoEngine.exploreCategories(s).length && (s.ruleExplore || {}).bookList),
    })));
});

app.post('/api/novels/legado-search', async (req, res) => {
  const q = String((req.body || {}).q || '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(100, Number((req.body || {}).page) || 1));
  if (!q) return res.status(400).json({ error: '請輸入書名或作者' });
  const configured = legadoEngine.sanitizeStoredSources((readDb().settings || {}).legadoSources || []).filter((s) => s.kind === 'book' && s.enabled);
  const requested = Array.isArray(req.body.sourceIds) ? new Set(req.body.sourceIds.slice(0, 100).map(String)) : null;
  const selected = requested ? configured.filter((s) => requested.has(s.id)) : configured;
  if (!selected.length) return res.json({ query: q, page, sources: [], total: 0 });
  const results = await legadoEngine.runSearch(selected, q, page);
  res.json({ query: q, page, sources: results, total: results.reduce((n, s) => n + s.count, 0) });
});

function findEnabledLegadoSource(sourceId) {
  return legadoEngine.sanitizeStoredSources((readDb().settings || {}).legadoSources || [])
    .find((source) => source.id === String(sourceId) && source.enabled && source.kind === 'book');
}

app.post('/api/novels/legado-book', async (req, res) => {
  const source = findEnabledLegadoSource((req.body || {}).sourceId);
  if (!source) return res.status(404).json({ error: '找不到已啟用的小說來源' });
  const bookUrl = String((req.body || {}).bookUrl || '').slice(0, 2000);
  if (!bookUrl) return res.status(400).json({ error: '缺少書籍網址' });
  try { res.json(await legadoEngine.loadBook(source, bookUrl)); }
  catch (error) { res.status(422).json({ error: error.message || '書籍詳情或目錄規則解析失敗' }); }
});

app.post('/api/novels/legado-chapter', async (req, res) => {
  const source = findEnabledLegadoSource((req.body || {}).sourceId);
  if (!source) return res.status(404).json({ error: '找不到已啟用的小說來源' });
  const chapterUrl = String((req.body || {}).chapterUrl || '').slice(0, 2000);
  if (!chapterUrl) return res.status(400).json({ error: '缺少章節網址' });
  try { res.json(await legadoEngine.loadChapter(source, chapterUrl)); }
  catch (error) { res.status(422).json({ error: error.message || '正文規則解析失敗' }); }
});

app.get('/api/novels/legado-categories', (req, res) => {
  const source = findEnabledLegadoSource(req.query.sourceId);
  if (!source) return res.status(404).json({ error: '找不到已啟用的小說來源' });
  const categories = legadoEngine.exploreCategories(source);
  if (!categories.length) return res.json({ sourceId: source.id, categories: [], reason: '此來源未提供分類或排行入口' });
  if (!(source.ruleExplore || {}).bookList) return res.json({ sourceId: source.id, categories: [], reason: '此來源的分類頁缺少列表規則' });
  res.json({ sourceId: source.id, categories });
});

app.post('/api/novels/legado-explore', async (req, res) => {
  const source = findEnabledLegadoSource((req.body || {}).sourceId);
  if (!source) return res.status(404).json({ error: '找不到已啟用的小說來源' });
  const categoryUrl = String((req.body || {}).categoryUrl || '').slice(0, 2000);
  if (!categoryUrl) return res.status(400).json({ error: '缺少分類網址' });
  const page = Math.max(1, Math.min(50, Number((req.body || {}).page) || 1));
  try {
    const result = await legadoEngine.exploreList(source, categoryUrl, page);
    res.json({ ...result, sourceId: source.id, categoryUrl });
  } catch (error) {
    res.status(422).json({ error: error.message || '分類列表解析失敗' });
  }
});

app.get('/api/admin/legado-sources', (_req, res) => {
  const sources = legadoEngine.sanitizeStoredSources((readDb().settings || {}).legadoSources || []);
  res.json(sources.map((s) => {
    const support = legadoEngine.compatibility(s);
    return { id: s.id, name: s.bookSourceName, url: s.bookSourceUrl, enabled: s.enabled, kind: s.kind,
      method: support.method || (support.status === 'browse-only' ? 'BROWSE' : (() => { try { return legadoEngine.requestConfig(s.searchUrl).method; } catch { return 'INVALID'; } })()),
      status: support.status, reason: support.reason, canSearch: support.canSearch };
  }));
});

app.post('/api/admin/legado-sources/import', (req, res) => {
  const incoming = legadoEngine.sanitizeStoredSources((req.body || {}).sources);
  if (!incoming.length) return res.status(400).json({ error: '沒有有效的書源配置' });
  const db = readDb(); db.settings = db.settings || {};
  const old = legadoEngine.sanitizeStoredSources(db.settings.legadoSources || []);
  const map = new Map(old.map((s) => [s.id, s]));
  for (const source of incoming) map.set(source.id, { ...source, enabled: map.has(source.id) ? map.get(source.id).enabled : source.enabled });
  db.settings.legadoSources = [...map.values()].slice(0, 100);
  saveDb(db);
  res.json({ ok: true, imported: incoming.length, total: db.settings.legadoSources.length });
});

app.patch('/api/admin/legado-sources/:id', (req, res) => {
  const db = readDb(); db.settings = db.settings || {};
  const sources = legadoEngine.sanitizeStoredSources(db.settings.legadoSources || []);
  const source = sources.find((s) => s.id === req.params.id);
  if (!source) return res.status(404).json({ error: '書源不存在' });
  source.enabled = !!((req.body || {}).enabled);
  db.settings.legadoSources = sources; saveDb(db); res.json({ ok: true });
});

app.delete('/api/admin/legado-sources/:id', (req, res) => {
  const db = readDb(); db.settings = db.settings || {};
  const sources = legadoEngine.sanitizeStoredSources(db.settings.legadoSources || []);
  const next = sources.filter((s) => s.id !== req.params.id);
  if (next.length === sources.length) return res.status(404).json({ error: '書源不存在' });
  db.settings.legadoSources = next; saveDb(db); res.json({ ok: true });
});

app.post('/api/admin/legado-sources/:id/test', async (req, res) => {
  const sources = legadoEngine.sanitizeStoredSources((readDb().settings || {}).legadoSources || []);
  const source = sources.find((s) => s.id === req.params.id);
  if (!source) return res.status(404).json({ error: '書源不存在' });
  const q = String((req.body || {}).q || '').trim().slice(0, 80) || '西游记';
  res.json(await legadoEngine.searchOne(source, q, 1));
});

app.post('/api/admin/source-link-test', requireAdmin, async (req, res) => {
  let target;
  try { target = new URL(String((req.body || {}).url || '')); }
  catch { return res.status(400).json({ ok: false, error: '网址无效' }); }
  const host = target.hostname.toLowerCase();
  if (!['http:', 'https:'].includes(target.protocol) || host === 'localhost' || host.endsWith('.local') || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
    return res.status(400).json({ ok: false, error: '只允许测试公网 HTTP/HTTPS 地址' });
  }
  const started = Date.now();
  try {
    const response = await fetch(target, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10000) });
    res.json({ ok: response.ok, status: response.status, elapsedMs: Date.now() - started, error: response.ok ? '' : `HTTP ${response.status}` });
  } catch (error) {
    res.json({ ok: false, elapsedMs: Date.now() - started, error: error && error.name === 'TimeoutError' ? '连接超时' : '连接失败或目标拒绝 HEAD 请求' });
  }
});

app.get('/api/novels/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (!q) return res.json({ books: [], provider: String(req.query.provider || 'openlibrary'), sourceLabel: '' });
  const provider = String(req.query.provider || 'openlibrary');
  if (!bookSearch.PROVIDER_KEYS.includes(provider)) {
    return res.status(400).json({ error: '不支持的数据源' });
  }
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 8));
  const offset = Math.max(0, Math.min(100, Number(req.query.offset) || 0));
  try {
    const result = await bookSearch.searchBooks({ provider, q, limit, offset });
    res.json(result);
  } catch (err) {
    console.warn('[booksearch] upstream failed:', err && err.message);
    // 上游不可用时返回明确错误，让前端提示「稍后重试 / 换一个数据源」
    res.status(502).json({ error: '书目服务暂时不可用，请稍后重试或更换数据源', books: [], provider, sourceLabel: '' });
  }
});

/* ---------------- 漫画页：内置作品资料库 + 正版平台入口 ---------------- */

app.get('/api/manga/categories', (_req, res) => {
  res.json(mangaSource.categories());
});

app.get('/api/manga/list', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  const category = String(req.query.category || 'all').slice(0, 20);
  const sort = ['latest', 'rating', 'volumes', 'year'].includes(String(req.query.sort)) ? String(req.query.sort) : 'latest';
  res.json(mangaSource.list({ category, q, sort }));
});

app.get('/api/manga/detail/:id', (req, res) => {
  const item = mangaSource.detail(req.params.id);
  if (!item) return res.status(404).json({ error: '漫画不存在' });
  res.json(item);
});

/* ---------------- 漫畫在線閱讀：多來源（provider 由 mangaOnline 註冊表決定） ---------------- */

// 來源清單：前端據此渲染 tab，順序即展示順序，第一個為默認
app.get('/api/manga-online/providers', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(mangaOnline.listProviders());
});

function mangaProvider(req, res) {
  const provider = mangaOnline.getProvider(req.params.provider);
  if (!provider) { res.status(404).json({ error: '不支援的漫畫來源' }); return null; }
  return provider;
}

app.get('/api/manga-online/:provider/categories', async (req, res) => {
  const provider = mangaProvider(req, res); if (!provider) return;
  try { res.json(await provider.categories()); }
  catch (e) { res.status(502).json({ error: e.message || '分類載入失敗' }); }
});

app.get('/api/manga-online/:provider/list', async (req, res) => {
  const provider = mangaProvider(req, res); if (!provider) return;
  try {
    res.json(await provider.list({
      category: String(req.query.category || 'all'),
      q: String(req.query.q || '').slice(0, 60),
      page: Math.max(1, Math.min(200, Number(req.query.page) || 1)),
    }));
  } catch (e) { res.status(502).json({ error: e.message || '漫畫列表載入失敗' }); }
});

app.get('/api/manga-online/:provider/detail/:id', async (req, res) => {
  const provider = mangaProvider(req, res); if (!provider) return;
  try { res.json(await provider.detail(req.params.id)); }
  catch (e) { res.status(502).json({ error: e.message || '漫畫詳情載入失敗' }); }
});

app.get('/api/manga-online/:provider/chapters/:id', async (req, res) => {
  const provider = mangaProvider(req, res); if (!provider) return;
  try { res.json(await provider.chapters(req.params.id, Math.max(0, Number(req.query.offset) || 0))); }
  catch (e) { res.status(502).json({ error: e.message || '章節列表載入失敗' }); }
});

app.get('/api/manga-online/:provider/read/:comicId/:chapterId', async (req, res) => {
  const provider = mangaProvider(req, res); if (!provider) return;
  try { res.json(await provider.read(req.params.comicId, req.params.chapterId)); }
  catch (e) { res.status(422).json({ error: e.message || '章節載入失敗' }); }
});

// 圖片代理：第三方圖床對站外 Referer 一律 403，瀏覽器必須經本站轉發
app.get('/api/manga-online/:provider/image', async (req, res) => {
  const provider = mangaProvider(req, res); if (!provider) return;
  try {
    const { buffer, contentType } = await provider.fetchImage(String(req.query.u || ''));
    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (e) {
    res.status(502).json({ error: e.message || '圖片載入失敗' });
  }
});

/* ---------------- 拷贝漫画在线浏览与阅读（舊路徑，保留兼容） ---------------- */
app.get('/api/copy-manga/categories', async (_req, res) => { try { res.json(await copyMangaSource.categories()); } catch (e) { res.status(502).json({ error: e.message || '分類載入失敗' }); } });
app.get('/api/copy-manga/list', async (req, res) => { try { res.json(await copyMangaSource.list({ category: String(req.query.category || 'all'), q: String(req.query.q || ''), page: req.query.page })); } catch (e) { res.status(502).json({ error: e.message || '漫畫列表載入失敗' }); } });
app.get('/api/copy-manga/detail/:id', async (req, res) => { try { res.json(await copyMangaSource.detail(req.params.id)); } catch (e) { res.status(502).json({ error: e.message || '漫畫詳情載入失敗' }); } });
app.get('/api/copy-manga/chapters/:id', async (req, res) => { try { res.json(await copyMangaSource.chapters(req.params.id, req.query.offset)); } catch (e) { res.status(502).json({ error: e.message || '章節列表載入失敗' }); } });
app.get('/api/copy-manga/read/:comicId/:chapterId', async (req, res) => { try { res.json(await copyMangaSource.read(req.params.comicId, req.params.chapterId)); } catch (e) { res.status(502).json({ error: e.message || '漫畫正文載入失敗' }); } });

/* ---------------- 短剧页：内置题材资料库 + 正版平台入口 ---------------- */

/* ---------------- 通用源：后台配置页生成，按统一适配器规则执行 ---------------- */

function genericConfigs() {
  const db = readDb();
  return (db.genericSources || []).filter((c) => c && c.id && ['gallery', 'video', 'shortdrama', 'live'].includes(c.kind) && c.enabled !== false);
}

function genericConfigById(id) {
  const db = readDb();
  return (db.genericSources || []).find((c) => c && c.id === id) || (id === 'builtin-x15-drama' ? { id, kind: 'shortdrama', compatibility: 'legado-x15', name: 'X15 短剧', origin: 'https://x15niryray6be.com:58015', siteHosts: ['x15niryray6be.com','x15eu5hel5kc6.com','x15yyx88b3x611t.com','x15byrd58b1a7.com','x15uqdqtuggjct.com','x15ancy7wjbphxp.com','x15ueq2469gwm.com','x153hw6fcgxfgo.com','x15i2p0u9s20wx.com','x15iwxrnddmcctx.com'], categories: [], listUrl: '', list: {}, playback: { url: 'player_data' }, enabled: true } : null);
}

function genericByKind(kind) {
  const saved = (readDb().genericSources || []).filter((c) => c && c.id && c.kind === kind && c.enabled !== false);
  if (kind === 'shortdrama' && !saved.some((c) => c.id === 'builtin-x15-drama')) saved.push(genericConfigById('builtin-x15-drama'));
  return saved;
}

app.get('/api/generic-media/:kind/sources', (req, res) => {
  const kind = String(req.params.kind);
  if (!['video', 'shortdrama', 'live'].includes(kind)) return res.status(400).json({ error: '来源类型无效' });
  res.json(genericByKind(kind).map((c) => ({ id: c.id, label: c.name, home: c.origin, compatibility: c.compatibility || '' })));
});
app.get('/api/generic-media/:kind/categories', (req, res) => {
  const config = genericConfigById(String(req.query.source || ''));
  if (!config || config.kind !== req.params.kind || config.enabled === false) return res.status(404).json({ error: '来源不存在或已停用' });
  if (genericSource.k8Categories && config.compatibility === 'legado-8k') return genericSource.k8Categories(config).then((items) => res.json(items)).catch((error) => res.status(502).json({ error: error.message }));
  res.json(genericSource.categoriesOf(config));
});
app.get('/api/generic-media/:kind/list', async (req, res) => {
  const config = genericConfigById(String(req.query.source || ''));
  if (!config || config.kind !== req.params.kind || config.enabled === false) return res.status(404).json({ error: '来源不存在或已停用' });
  try { res.json(await genericSource.listOf(config, { category: String(req.query.category || ''), page: req.query.page })); }
  catch (error) { res.status(502).json({ error: error.message || '来源列表读取失败' }); }
});
app.get('/api/generic-media/:kind/search', async (req, res) => {
  const config = genericConfigById(String(req.query.source || ''));
  if (!config || config.kind !== req.params.kind || config.enabled === false) return res.status(404).json({ error: '来源不存在或已停用' });
  try { res.json(await genericSource.searchOf(config, String(req.query.q || '').slice(0, 80), req.query.page)); }
  catch (error) { res.status(502).json({ error: error.message || '来源搜索失败' }); }
});
app.get('/api/generic-media/:kind/detail', async (req, res) => {
  const config = genericConfigById(String(req.query.source || ''));
  if (!config || config.kind !== req.params.kind || config.enabled === false) return res.status(404).json({ error: '来源不存在或已停用' });
  try { res.json(await genericSource.detailOf(config, String(req.query.url || ''))); }
  catch (error) { res.status(502).json({ error: error.message || '来源详情读取失败' }); }
});
app.get('/api/generic-media/:kind/play', async (req, res) => {
  const config = genericConfigById(String(req.query.source || ''));
  if (!config || config.kind !== req.params.kind || config.enabled === false || !['legado-8k', 'legado-x15'].includes(config.compatibility)) return res.status(404).json({ error: '该来源没有可用的播放适配器' });
  try { res.json(config.compatibility === 'legado-x15' ? await genericSource.x15Playback(config, String(req.query.url || ''), Number(req.query.line) || 0) : await genericSource.k8Playback(config, String(req.query.url || ''), Number(req.query.line) || 0)); }
  catch (error) { res.status(502).json({ error: error.message || '播放地址解析失败' }); }
});

/** 通用配置包装成 mangaOnline provider（契约与内置漫画源完全一致） */
function buildGenericMangaProvider(config) {
  return {
    key: config.id,
    label: config.name,
    description: '后台通用配置源',
    categories: () => genericSource.categoriesOf(config),
    async list({ category = '', q = '', page = 1 } = {}) {
      const result = await genericSource.listOf(config, { category, page });
      return {
        items: result.items.map((item) => ({
          id: item.id, title: item.title, cover: item.cover,
          author: '', description: '', tags: [], kind: '', status: '', rating: 0, updated: '',
        })),
        hasMore: Boolean(result.hasMore),
        page: Number(result.page) || 1,
      };
    },
    detail: (id) => genericSource.detailOf(config, id),
    chapters: (id, offset) => genericSource.chaptersOf(config, id, offset),
    read: (comicId, chapterId) => genericSource.readOf(config, comicId, chapterId),
    isImageHost: (hostname) => genericSource.isImageHostOf(config, hostname),
    fetchImage: (rawUrl) => genericSource.fetchImageOf(config, rawUrl),
  };
}

const registeredGenericManga = new Set();

function syncGenericManga() {
  const db = readDb();
  const wanted = new Map();
  for (const config of db.genericSources || []) {
    if (config && config.id && config.kind === 'manga' && config.enabled !== false) wanted.set(config.id, config);
  }
  for (const id of [...registeredGenericManga]) {
    if (!wanted.has(id)) { mangaOnline.unregisterProvider(id); registeredGenericManga.delete(id); }
  }
  for (const config of wanted.values()) {
    mangaOnline.registerProvider(buildGenericMangaProvider(config));
    registeredGenericManga.add(config.id);
  }
}
syncGenericManga();

app.get('/api/admin/generic-sources', (_req, res) => {
  res.json(readDb().genericSources || []);
});

app.post('/api/admin/generic-sources', (req, res) => {
  const body = req.body || {};
  const errors = genericSource.validateConfig(body);
  if (errors.length) return res.status(400).json({ error: errors.join('；') });
  const db = readDb();
  const now = new Date().toISOString();
  const list = db.genericSources || [];
  const existing = body.id ? list.find((c) => c.id === body.id) : null;
  const config = {
    ...body,
    id: existing ? existing.id : nextId('gen-'),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  db.genericSources = existing ? list.map((c) => (c.id === config.id ? config : c)) : [...list, config];
  saveDb(db);
  syncGenericManga();
  res.json(config);
});

app.delete('/api/admin/generic-sources/:id', (req, res) => {
  const db = readDb();
  db.genericSources = (db.genericSources || []).filter((c) => c.id !== req.params.id);
  saveDb(db);
  syncGenericManga();
  res.json({ ok: true });
});

/** 用待保存的配置（或已存配置）真实抓取一次列表，返回样例 */
app.post('/api/admin/generic-sources/:id/test', async (req, res) => {
  const config = (req.body && req.body.config) || genericConfigById(req.params.id);
  if (!config) return res.status(404).json({ error: '源配置不存在' });
  const errors = genericSource.validateConfig(config);
  if (errors.length) return res.status(400).json({ error: errors.join('；') });
  const started = Date.now();
  try {
    const category = String((req.body && req.body.category) || (config.categories || [])[0]?.key || '');
    const result = await genericSource.listOf(config, { category, page: 1 });
    res.json({ ok: true, elapsedMs: Date.now() - started, count: result.items.length, hasMore: result.hasMore, sample: result.items.slice(0, 6) });
  } catch (e) {
    res.status(502).json({ ok: false, elapsedMs: Date.now() - started, error: e.message || '测试抓取失败' });
  }
});

/* ---------------- 圖片收藏館：ssimg + MissKon 两套订阅规则适配 ---------------- */
app.get('/api/photo-gallery/sources', (_req, res) => res.json([
  { id: 'ssimg', label: '.ssimg 图库', home: imageGallerySource.ORIGIN },
  ...misskonSource.SOURCES,
  ...fulituSource.SOURCES,
  ...morePhotoSource.SOURCES,
  ...genericConfigs().map((c) => ({ id: c.id, label: c.name, home: c.origin })),
]));

const MORE_PHOTO_IDS = new Set(morePhotoSource.SOURCES.map((s) => s.id));

app.get('/api/photo-gallery/categories', (req, res) => {
  const source = String(req.query.source || 'ssimg');
  if (source === 'ssimg') return res.json(imageGallerySource.CATEGORIES);
  if (source === 'fulitu') return res.json(fulituSource.categories());
  if (MORE_PHOTO_IDS.has(source)) return res.json(morePhotoSource.categories(source));
  if (source.startsWith('gen-')) {
    const config = genericConfigById(source);
    if (!config || config.enabled === false) return res.status(404).json({ error: '该通用源已下线' });
    return res.json(genericSource.categoriesOf(config));
  }
  res.json(misskonSource.categories(source));
});

app.get('/api/photo-gallery/list', async (req, res) => {
  try {
    const source = String(req.query.source || 'ssimg');
    const result = source === 'ssimg'
      ? await imageGallerySource.list({ category: String(req.query.category || 'home'), page: req.query.page, q: String(req.query.q || '') })
      : source === 'fulitu'
      ? await fulituSource.list({ category: String(req.query.category || 'latest'), page: req.query.page })
      : MORE_PHOTO_IDS.has(source)
      ? await morePhotoSource.list({ source, category: String(req.query.category || ''), page: req.query.page })
      : source.startsWith('gen-')
      ? await genericSource.listOf(genericConfigById(source) || (() => { throw new Error('该通用源已下线'); })(), {
        category: String(req.query.category || ''),
        page: req.query.page,
      })
      : await misskonSource.list({
        sourceId: source,
        line: String(req.query.line || ''),
        category: String(req.query.category || 'latest'),
        page: req.query.page,
        q: String(req.query.q || ''),
      });
    res.json(result);
  } catch (error) { res.status(502).json({ error: error.message || '圖集列表載入失敗' }); }
});

app.get('/api/photo-gallery/detail', async (req, res) => {
  try {
    const source = String(req.query.source || 'ssimg');
    const result = source === 'ssimg'
      ? await imageGallerySource.detail(String(req.query.url || ''))
      : source === 'fulitu'
      ? await fulituSource.detail(String(req.query.url || ''))
      : MORE_PHOTO_IDS.has(source)
      ? await morePhotoSource.detail(String(req.query.url || ''), source)
      : source.startsWith('gen-')
      ? await genericSource.detailOf(genericConfigById(source) || (() => { throw new Error('该通用源已下线'); })(), String(req.query.url || ''))
      : await misskonSource.detail(String(req.query.url || ''), String(req.query.line || ''));
    res.json(result);
  } catch (error) { res.status(502).json({ error: error.message || '圖集內容載入失敗' }); }
});

// MissKon 线路：发布页发现 + 测速，全部在服务端完成，前端只拿到可用域名列表
app.get('/api/photo-gallery/misskon/lines', async (_req, res) => {
  try { res.json(await misskonSource.lines()); }
  catch (error) { res.status(502).json({ error: error.message || '线路读取失败' }); }
});
app.get('/api/photo-gallery/misskon/lines/test', async (_req, res) => {
  try { res.json(await misskonSource.testLines()); }
  catch (error) { res.status(502).json({ error: error.message || '线路测速失败' }); }
});
app.get('/api/photo-gallery/misskon/lines/fastest', async (_req, res) => {
  try { res.json({ line: await misskonSource.fastestLine() }); }
  catch (error) { res.status(502).json({ error: error.message || '线路测速失败' }); }
});

app.get('/api/shortdrama/categories', (_req, res) => {
  res.json(shortdramaSource.categories());
});

app.get('/api/shortdrama/lvguo/list', async (req, res) => {
  try { res.json(await lvguoDrama.list({ page: req.query.page, category: String(req.query.category || ''), q: String(req.query.q || ''), sort: String(req.query.sort || 'recommend') })); }
  catch (error) { res.status(502).json({ error: error.message || '绿果短剧列表读取失败' }); }
});
app.get('/api/shortdrama/lvguo/detail/:id', async (req, res) => {
  try { res.json(await lvguoDrama.detail(req.params.id)); }
  catch (error) { res.status(502).json({ error: error.message || '绿果短剧详情读取失败' }); }
});
app.get('/api/shortdrama/lvguo/play/:id/:episode', async (req, res) => {
  try { res.json(await lvguoDrama.play(req.params.id, req.params.episode)); }
  catch (error) { res.status(502).json({ error: error.message || '绿果短剧播放地址获取失败' }); }
});

const X15_SHORTDRAMA = { id:'x15-shortdrama', kind:'shortdrama', compatibility:'legado-x15', name:'X15短剧', origin:'https://x15niryray6be.com:58015', siteHosts:['x15niryray6be.com','x15eu5hel5kc6.com','x15yyx88b3x611t.com','x15byrd58b1a7.com','x15uqdqtuggjct.com','x15ancy7wjbphxp.com','x15ueq2469gwm.com','x153hw6fcgxfgo.com','x15i2p0u9s20wx.com','x15iwxrnddmcctx.com'], categories:[], enabled:true };
app.get('/api/shortdrama/x15/categories', (_req,res) => res.json(genericSource.x15Categories(X15_SHORTDRAMA)));
app.get('/api/shortdrama/x15/list', async (req,res) => { try { res.json(await genericSource.listOf(X15_SHORTDRAMA,{category:String(req.query.category||'0'),page:req.query.page})); } catch(e) { res.status(502).json({error:e.message||'X15列表读取失败'}); } });
app.get('/api/shortdrama/x15/search', async (req,res) => { try { res.json(await genericSource.searchOf(X15_SHORTDRAMA,String(req.query.q||''),req.query.page)); } catch(e) { res.status(502).json({error:e.message||'X15搜索失败'}); } });
app.get('/api/shortdrama/x15/detail', async (req,res) => { try { res.json(await genericSource.detailOf(X15_SHORTDRAMA,String(req.query.url||''))); } catch(e) { res.status(502).json({error:e.message||'X15详情读取失败'}); } });
app.get('/api/shortdrama/x15/play', async (req,res) => { try { res.json(await genericSource.x15Playback(X15_SHORTDRAMA,String(req.query.url||''),Number(req.query.line)||0)); } catch(e) { res.status(502).json({error:e.message||'X15播放地址解析失败'}); } });

// 【已註釋】前台「橙果短劇來源與線路」面板已註釋，以下線路接口不再提供
// app.get('/api/shortdrama/provider/lines', async (_req, res) => {
//   try { res.json({ lines: await cgdjSource.publisherLines(), publishPage: cgdjSource.PUBLISH_PAGE }); }
//   catch (error) { res.status(502).json({ error: error.message || '發布頁讀取失敗' }); }
// });
//
// app.post('/api/shortdrama/provider/lines/fastest', async (_req, res) => {
//   try { res.json(await cgdjSource.fastestLine()); }
//   catch (error) { res.status(502).json({ error: error.message || '线路测速失败' }); }
// });
//
// app.post('/api/shortdrama/provider/lines/test', async (req, res) => {
//   try { res.json(await cgdjSource.testLine((req.body || {}).line)); }
//   catch (error) { res.status(400).json({ ok: false, error: error.message || '线路地址无效' }); }
// });

app.get('/api/shortdrama/provider/categories', async (req, res) => {
  try { res.json(await cgdjSource.categories(String(req.query.line || cgdjSource.DEFAULT_LINE))); }
  catch (error) { res.status(502).json({ error: error.message || '频道读取失败' }); }
});

app.get('/api/shortdrama/provider/search', async (req, res) => {
  try { res.json(await cgdjSource.search({ line: String(req.query.line || cgdjSource.DEFAULT_LINE), q: String(req.query.q || ''), category: String(req.query.category || ''), page: req.query.page })); }
  catch (error) { res.status(502).json({ error: error.message || '短剧搜索失败' }); }
});

app.get('/api/shortdrama/provider/detail/:slug', async (req, res) => {
  try { res.json(await cgdjSource.detail(req.params.slug, String(req.query.line || cgdjSource.DEFAULT_LINE))); }
  catch (error) { res.status(502).json({ error: error.message || '短剧详情读取失败' }); }
});

app.get('/api/shortdrama/provider/play/:slug/:episode', async (req, res) => {
  try { res.json(await cgdjSource.play(req.params.slug, req.params.episode, String(req.query.line || cgdjSource.DEFAULT_LINE))); }
  catch (error) { res.status(502).json({ error: error.message || '影片加载失败' }); }
});

// 黃果短劇：HTML 只在服務端解析；播放地址/token 不持久化，切集時即時重取。
app.get('/api/huangguo/lines', async (_req, res) => {
  try { res.json({ lines: await huangguoSource.publisherLines(), publishPage: huangguoSource.PUBLISH_PAGE }); }
  catch (error) { res.status(502).json({ error: error.message || '黃果發布頁讀取失敗' }); }
});
app.post('/api/huangguo/lines/fastest', async (_req, res) => {
  try { res.json(await huangguoSource.fastestLine()); }
  catch (error) { res.status(502).json({ error: error.message || '黃果線路測速失敗' }); }
});
app.post('/api/huangguo/lines/test', async (req, res) => {
  try { res.json(await huangguoSource.testLine((req.body || {}).line)); }
  catch (error) { res.status(400).json({ ok: false, error: error.message || '黃果線路無效' }); }
});
app.get('/api/huangguo/categories', (_req, res) => {
  res.json(huangguoSource.CATEGORIES.map(({ key, label }) => ({ label, route: key })));
});
app.get('/api/huangguo/list', async (req, res) => {
  try {
    const data = await huangguoSource.list({ line: String(req.query.line || huangguoSource.DEFAULT_LINES[0]), category: String(req.query.category || 'updates'), q: String(req.query.q || ''), pageUrl: String(req.query.pageUrl || '') });
    res.json({ ...data, items: data.items.map((item) => ({ slug: item.url, title: item.title, cover: item.cover, channel: item.type === 'photo' ? '圖集' : item.isSeries ? '連續劇' : '短劇', episodes: 0, heat: 0, detailRoute: item.url, playRoute: item.url, type: item.type })) });
  } catch (error) { res.status(502).json({ error: error.message || '黃果短劇列表載入失敗' }); }
});
app.get('/api/huangguo/detail', async (req, res) => {
  try {
    const data = await huangguoSource.detail({ line: String(req.query.line || huangguoSource.DEFAULT_LINES[0]), url: String(req.query.url || '') });
    res.json({ ...data, slug: data.id, poster: data.cover, totalEpisodes: data.episodes?.length || 0, episodes: (data.episodes || []).map((ep) => ({ number: ep.number, title: ep.title, vip: ep.vip, videoId: ep.videoId })) });
  } catch (error) { res.status(502).json({ error: error.message || '黃果短劇詳情載入失敗' }); }
});
app.get('/api/huangguo/play', async (req, res) => {
  try {
    const data = await huangguoSource.playback({ line: String(req.query.line || huangguoSource.DEFAULT_LINES[0]), videoId: String(req.query.videoId || '') });
    const params = new URLSearchParams({ target: data.master, page: data.pageUrl, session: data.sessionId, line: data.line });
    const { sessionId, master, ...safeData } = data;
    res.json({ ...safeData, url: `/api/huangguo/hls?${params.toString()}`, poster: '' });
  } catch (error) { res.status(502).json({ error: error.message || '黃果播放地址取得失敗' }); }
});
app.get('/api/huangguo/hls', async (req, res) => {
  try {
    const data = await huangguoSource.hlsResource({ target: String(req.query.target || ''), page: String(req.query.page || ''), sessionId: String(req.query.session || ''), line: String(req.query.line || '') });
    res.set('Content-Type', data.contentType).set('Cache-Control', 'no-store').send(data.body);
  } catch (error) { res.status(502).set('Cache-Control', 'no-store').json({ error: error.message || '黃果影片分段載入失敗' }); }
});

// 芒果短剧：在「黄果剧场」内作为可切换来源；源站 AES 参数与 HLS 签名只在服务端处理。
app.get('/api/mangadrama/lines', async (_req, res) => {
  try { res.json(await mangoDramaSource.lines()); }
  catch (error) { res.status(502).json({ error: error.message || '芒果发布页读取失败' }); }
});
app.post('/api/mangadrama/lines/fastest', async (_req, res) => {
  try { res.json(await mangoDramaSource.fastestLine()); }
  catch (error) { res.status(502).json({ error: error.message || '芒果线路测速失败' }); }
});
app.post('/api/mangadrama/lines/test', async (req, res) => {
  try { res.json(await mangoDramaSource.testLine((req.body || {}).line)); }
  catch (error) { res.status(400).json({ ok: false, error: error.message || '线路地址无效' }); }
});
app.get('/api/mangadrama/categories', (_req, res) => res.json(mangoDramaSource.categories()));
app.get('/api/mangadrama/list', async (req, res) => {
  try {
    res.json(await mangoDramaSource.list({
      line: String(req.query.line || mangoDramaSource.DEFAULT_BASE),
      category: String(req.query.category || 'drama|0|1'),
      q: String(req.query.q || ''),
      page: req.query.page,
    }));
  } catch (error) { res.status(502).json({ error: error.message || '芒果短剧列表读取失败' }); }
});
app.get('/api/mangadrama/detail', async (req, res) => {
  try {
    res.json(await mangoDramaSource.detail({ line: String(req.query.line || mangoDramaSource.DEFAULT_BASE), slug: String(req.query.slug || '') }));
  } catch (error) { res.status(502).json({ error: error.message || '芒果短剧详情读取失败' }); }
});
app.get('/api/mangadrama/play', async (req, res) => {
  try {
    res.json(await mangoDramaSource.play({
      line: String(req.query.line || mangoDramaSource.DEFAULT_BASE),
      slug: String(req.query.slug || ''),
      episode: req.query.episode,
    }));
  } catch (error) { res.status(502).json({ error: error.message || '芒果播放地址取得失败' }); }
});
app.get('/api/mangadrama/cover', async (req, res) => {
  try {
    const data = await mangoDramaSource.coverResource({ path: String(req.query.path || ''), line: String(req.query.line || mangoDramaSource.DEFAULT_BASE) });
    res.set('Content-Type', data.contentType).set('Cache-Control', 'public, max-age=3600').send(data.body);
  } catch (error) { res.status(502).set('Cache-Control', 'no-store').json({ error: error.message || '芒果封面读取失败' }); }
});
app.get('/api/mangadrama/hls', async (req, res) => {
  try {
    const data = await mangoDramaSource.hlsResource({
      target: String(req.query.target || ''), line: String(req.query.line || mangoDramaSource.DEFAULT_BASE),
    });
    res.set('Content-Type', data.contentType).set('Cache-Control', 'no-store').send(data.body);
  } catch (error) { res.status(502).set('Cache-Control', 'no-store').json({ error: error.message || '芒果影片分段读取失败' }); }
});

app.get('/api/shortdrama/subscriptions', async (req, res) => {
  const sources = legadoEngine.sanitizeStoredSources((readDb().settings || {}).legadoSources || [])
    .filter((source) => source.kind === 'subscription' && source.enabled);
  const requested = String(req.query.sourceId || '');
  const requestedIds = String(req.query.sourceIds || '').split(',').filter(Boolean).slice(0, 30);
  const selected = requested ? sources.filter((source) => source.id === requested)
    : requestedIds.length ? sources.filter((source) => requestedIds.includes(source.id)) : sources;
  const query = String(req.query.q || '').trim().slice(0, 80).toLocaleLowerCase();
  const result = await Promise.all(selected.slice(0, 12).map(async (source) => {
    try {
      const articles = await legadoEngine.parseSubscriptionFeed(source);
      const matched = query ? articles.filter((article) => `${article.title} ${article.description}`.toLocaleLowerCase().includes(query)) : articles;
      return { sourceId: source.id, sourceName: source.sourceName, ok: true, count: matched.length, articles: matched };
    }
    catch (error) { return { sourceId: source.id, sourceName: source.sourceName, ok: false, error: error.message, articles: [] }; }
  }));
  res.json(result);
});

app.get('/api/shortdrama/list', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  const category = String(req.query.category || 'all').slice(0, 20);
  const sort = ['latest', 'rating', 'episodes', 'year'].includes(String(req.query.sort)) ? String(req.query.sort) : 'latest';
  res.json(shortdramaSource.list({ category, q, sort }));
});

app.get('/api/shortdrama/detail/:id', (req, res) => {
  const item = shortdramaSource.detail(req.params.id);
  if (!item) return res.status(404).json({ error: '短剧不存在' });
  res.json(item);
});

// 书架/进度完全存浏览器 localStorage，这里只提供公开榜单统计（无个人信息）
app.get('/api/videos/categories', (_req, res) => {
  res.json(videoSource.CATEGORIES.map(({ key, label, keyword }) => ({ key, label, keyword })));
});

app.get('/api/video-catalog/sources', (_req, res) => res.json(videoCatalog.sourceList()));
app.get('/api/video-catalog/providers', (_req, res) => res.json(videoCatalog.providers()));
app.get('/api/video-catalog/search', async (req, res) => {
  const { source = 'sakura', providerId = '', q = '', category = '', categoryId = '', page = 1, cursor = '' } = req.query;
  try {
    let result;
    if (source === 'dudulu') {
      result = await videoCatalog.searchDudulu({ q: String(q), category: String(category), cursor: String(cursor), pageSize: 24 });
    } else if (source === 'aggregate') {
      result = await videoCatalog.searchAggregator({ providerId: String(providerId), q: String(q), categoryId: String(categoryId), page });
    } else {
      result = await videoCatalog.searchSakura({ sourceId: String(source), q: String(q), category: String(category), page, clientKey: String(req.ip || req.socket.remoteAddress || 'unknown') });
    }
    res.json(result);
  } catch (error) {
    if (error.status === 429) res.set('Retry-After', String(error.retryAfter || 30));
    res.status(error.status || 502).json({ error: error.message || '影視來源搜索失敗', retryAfter: error.retryAfter || 0 });
  }
});

// 资源站详情 → 真实播放地址解析（苹果 CMS player_aaaa）。仅返回地址元数据，不代理视频流。
app.get('/api/video-catalog/play-url', async (req, res) => {
  try {
    res.json(await videoCatalog.resolvePlayUrl(String(req.query.url || '')));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '播放地址解析失败' });
  }
});

// 通用影視解析：貼播放頁/目錄頁網址，辨識站點架構並提取媒體地址。
// 只回傳地址元數據，不代理、不緩存視頻流；出站請求全部過公網校驗（見 videoResolver.js）。
app.get('/api/video-resolver/parse', async (req, res) => {
  const url = String(req.query.url || '').trim().slice(0, 2000);
  if (!url) return res.status(400).json({ error: '請提供播放頁或目錄頁網址' });
  try {
    videoResolver.throttle(String(req.ip || req.socket.remoteAddress || 'unknown'));
    res.json(await videoResolver.parse(url));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '播放地址解析失敗' });
  }
});

// 影視站目錄：按名稱搜尋、按分類瀏覽，回傳作品清單（不含播放地址）
app.get('/api/video-resolver/sites', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ sites: videoSites.sites() });
});

app.get('/api/video-resolver/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  if (!q) return res.status(400).json({ error: '請提供作品名稱' });
  try {
    videoSites.throttle(String(req.ip || req.socket.remoteAddress || 'unknown'));
    res.json(await videoSites.search(String(req.query.site || ''), q));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '搜尋失敗' });
  }
});

app.get('/api/video-resolver/list', async (req, res) => {
  try {
    videoSites.throttle(String(req.ip || req.socket.remoteAddress || 'unknown'));
    res.json(await videoSites.list(String(req.query.site || ''), String(req.query.cat || '1')));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '取得分類清單失敗' });
  }
});

// 直播頻道：公開直播站的目錄、詳情與播放地址（只讀，不含登入相關操作）
app.get('/api/live-cam/meta', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const [sections, sorts] = await Promise.all([liveCam.sections(), liveCam.sorts()]);
    res.json({ sections, sorts });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '直播頻道暫時不可用' });
  }
});

app.get('/api/live-cam/list', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await liveCam.list({
      section: String(req.query.section || 'girls'),
      sort: String(req.query.sort || 'stripRanking'),
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 36,
    }));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '取得直播列表失敗' });
  }
});

app.get('/api/live-cam/search', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await liveCam.search({
      q: String(req.query.q || ''),
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 36,
    }));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '搜尋失敗' });
  }
});

app.get('/api/live-cam/detail/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await liveCam.detail(req.params.id));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '取得直播詳情失敗' });
  }
});

app.get('/api/live-cam/chat/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await liveCam.chat(req.params.id, { limit: Number(req.query.limit) || 60 }));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || '取得聊天記錄失敗' });
  }
});

// 动漫频道热门排行：服务端合并樱花双站若干分类首页，缓存 5 分钟
app.get('/api/anime/ranking', async (_req, res) => {
  try {
    res.json(await videoCatalog.animeRanking());
  } catch (error) {
    res.status(502).json({ error: error.message || '热门排行暂时不可用' });
  }
});

// 嘟嘟噜动漫：详情（简介 / 多源评分 / 站外观看入口）。只回元数据与外链，不解析播放地址。
app.get('/api/anime/dudulu/detail/:id', async (req, res) => {
  try {
    res.json(await duduluSource.detail(req.params.id));
  } catch (error) {
    res.status(502).json({ error: error.message || '嘟嘟噜资料读取失败' });
  }
});

app.get('/api/videos/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);
  const allowed = ['-views', '-publishedAt', '-likes', 'relevance'];
  const sort = allowed.includes(String(req.query.sort)) ? String(req.query.sort) : '-views';
  try {
    res.json(await videoSource.search(q, { count: 24, sort }));
  } catch {
    res.status(502).json({ error: '视频服务暂时不可用，请稍后再试' });
  }
});

app.get('/api/videos/ranking', async (_req, res) => {
  try {
    res.json(await videoSource.recommend());
  } catch {
    res.status(502).json({ error: '排行榜暂时不可用' });
  }
});

app.get('/api/videos/detail/:id', async (req, res) => {
  try {
    const item = await videoSource.detail(req.params.id, req.query.host);
    if (!item) return res.status(404).json({ error: '视频不存在或实例暂时不可用' });
    res.json(item);
  } catch {
    res.status(502).json({ error: '视频信息获取失败' });
  }
});

/*
 * 影视资料（TVMaze）：只有元数据，不含片源。
 * 播放走各平台官方渠道，本站仅展示资料与官方入口。
 */
app.get('/api/shows/highlights', async (_req, res) => {
  try {
    res.json(await showSource.highlights());
  } catch {
    res.status(502).json({ error: '影视资料暂时不可用，请稍后再试' });
  }
});

app.get('/api/shows/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);
  try {
    res.json(await showSource.search(q));
  } catch {
    res.status(502).json({ error: '影视资料搜索暂时不可用' });
  }
});

app.get('/api/shows/detail/:id', async (req, res) => {
  try {
    const item = await showSource.detail(req.params.id);
    if (!item) return res.status(404).json({ error: '没有找到这部剧的资料' });
    res.json(item);
  } catch {
    res.status(502).json({ error: '影视资料获取失败' });
  }
});

/*
 * 「ONE · 一个」影视频道：影评图文 + 电影资料（导演/主演/剧照/简介）。
 * 上游是 http 明文，统一由后端代理；正文已解析成纯文本块，前端不接触 HTML。
 */
app.get('/api/one/movies', async (req, res) => {
  try {
    res.json(await oneSource.list(req.query.cursor));
  } catch {
    res.status(502).json({ error: '影评内容暂时不可用，请稍后再试' });
  }
});

app.get('/api/one/movie/:id', async (req, res) => {
  try {
    const item = await oneSource.detail(req.params.id);
    if (!item) return res.status(404).json({ error: '没有找到这部电影的资料' });
    res.json(item);
  } catch {
    res.status(502).json({ error: '影评内容获取失败' });
  }
});

/*
 * 院线电影（猫眼公开资料）：热映 / 待映 / 搜索 / 电影资料与官方预告片。
 * 只有电影信息与预告，不含正片地址；购票观看走猫眼与影院官方渠道。
 */
app.get('/api/cinema/hot', async (_req, res) => {
  try {
    res.json(await cinemaSource.hot());
  } catch {
    res.status(502).json({ error: '院线数据暂时不可用，请稍后再试' });
  }
});

app.get('/api/cinema/coming', async (_req, res) => {
  try {
    res.json(await cinemaSource.coming());
  } catch {
    res.status(502).json({ error: '待映数据暂时不可用，请稍后再试' });
  }
});

app.get('/api/cinema/search', async (req, res) => {
  try {
    res.json(await cinemaSource.search(req.query.q));
  } catch {
    res.status(502).json({ error: '电影搜索暂时不可用' });
  }
});

app.get('/api/cinema/detail/:id', async (req, res) => {
  try {
    const item = await cinemaSource.detail(req.params.id);
    if (!item) return res.status(404).json({ error: '没有找到这部电影的资料' });
    res.json(item);
  } catch {
    res.status(502).json({ error: '电影资料获取失败' });
  }
});

// 弹幕限流：同一 IP 一分钟内最多 30 条，避免刷屏写爆 db.json
const danmakuRate = new Map();
function danmakuAllowed(ip) {
  const now = Date.now();
  const arr = (danmakuRate.get(ip) || []).filter((t) => now - t < 60000);
  if (arr.length >= 30) {
    danmakuRate.set(ip, arr);
    return false;
  }
  arr.push(now);
  danmakuRate.set(ip, arr);
  if (danmakuRate.size > 2000) danmakuRate.clear();
  return true;
}

app.get('/api/videos/danmaku', (req, res) => {
  const id = String(req.query.videoId || '').slice(0, 64);
  const db = readDb();
  res.json((db.danmaku || []).filter((d) => d.videoId === id).slice(-500));
});

app.post('/api/videos/danmaku', (req, res) => {
  const { videoId, text, color, time } = req.body || {};
  const id = String(videoId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64);
  const body = String(text || '').trim();
  if (!id) return res.status(400).json({ error: '视频标识无效' });
  if (body.length < 1 || body.length > 40) return res.status(400).json({ error: '弹幕长度需为 1~40 字' });
  if (!danmakuAllowed(req.ip || 'unknown')) return res.status(429).json({ error: '弹幕发太快了，稍后再试' });

  const colors = ['#ffffff', '#ff6b6b', '#ffd166', '#4ade80', '#60a5fa', '#c084fc'];
  const db = readDb();
  db.danmaku = db.danmaku || [];
  const item = {
    id: nextId('dm'),
    videoId: id,
    text: filterSensitive(body).slice(0, 40),
    color: colors.includes(color) ? color : '#ffffff',
    time: Math.max(0, Math.min(86400, Number(time) || 0)),
    date: new Date().toISOString(),
  };
  db.danmaku.push(item);
  if (db.danmaku.length > 3000) db.danmaku = db.danmaku.slice(-3000);
  saveDb(db);
  res.status(201).json(item);
});

app.get('/api/videos/comments', (req, res) => {
  const id = String(req.query.videoId || '').slice(0, 64);
  const db = readDb();
  res.json((db.videoComments || []).filter((c) => c.videoId === id && c.visible !== false));
});

app.post('/api/videos/comments', (req, res) => {
  const { videoId, name, content, website } = req.body || {};
  if (website) return res.status(200).json({ id: 'spam', name: '', content: '', date: '' });
  const id = String(videoId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64);
  const err = validateMessage(name, content);
  if (err || !id) return res.status(400).json({ error: err || '视频标识无效' });

  const db = readDb();
  db.videoComments = db.videoComments || [];
  const comment = {
    id: nextId('vc'),
    videoId: id,
    name: String(name).trim().slice(0, 20),
    content: filterSensitive(String(content).trim()).slice(0, 500),
    date: new Date().toISOString(),
    visible: true,
  };
  db.videoComments.unshift(comment);
  saveDb(db);
  res.status(201).json(comment);
});

/* ---------------- 日曆（公開：詳情 / 倒數 / 日程） ---------------- */

app.get('/api/calendar/day', (req, res) => {
  const detail = calendarSource.dayDetail(String(req.query.date || ''));
  if (!detail) return res.status(400).json({ error: '日期格式无效，应为 YYYY-MM-DD' });
  res.json(detail);
});

app.get('/api/calendar/month', (req, res) => {
  res.json(calendarSource.monthGrid(req.query.year, req.query.month));
});

app.get('/api/calendar/festivals', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  res.json(calendarSource.upcomingFestivals(String(req.query.from || today), 140));
});

/** 历史上的今天：按 MMDD 缓存，上游失败退回旧数据 */
app.get('/api/calendar/history', async (req, res) => {
  const input = String(req.query.date || '').trim();
  const data = await historySource.getHistory(input || new Date().toISOString().slice(5));
  if (!data) return res.status(400).json({ error: '日期格式无效' });
  res.json(data);
});

function listCalendarData() {
  const db = readDb();
  const events = [...(db.calendarEvents || [])].sort((a, b) =>
    `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`));
  const countdowns = (db.calendarCountdowns || []).filter((c) => c.visible !== false);
  return { events, countdowns };
}

app.get('/api/calendar/overview', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const date = calendarSource.normalizeDate(String(req.query.date || '')) || today;
  const { events, countdowns } = listCalendarData();
  res.json({
    detail: calendarSource.dayDetail(date),
    festivals: calendarSource.upcomingFestivals(today, 140),
    events,
    countdowns,
  });
});

app.get('/api/calendar/events', (_req, res) => {
  res.json(listCalendarData().events);
});

app.post('/api/calendar/events', (req, res) => {
  const body = req.body || {};
  if (body.website) return res.status(200).json({ ok: true }); // honeypot
  if (!String(body.title || '').trim()) return res.status(400).json({ error: '请填写日程标题' });
  const db = readDb();
  db.calendarEvents = db.calendarEvents || [];
  const item = sanitizeCalendarEvent(body);
  db.calendarEvents.push(item);
  saveDb(db);
  res.status(201).json(item);
});

app.patch('/api/calendar/events/:id', (req, res) => {
  const db = readDb();
  const item = (db.calendarEvents || []).find((e) => e.id === req.params.id);
  if (!item) return res.status(404).json({ error: '日程不存在' });
  // 公开接口只允许切换完成状态，避免被随意篡改内容
  if (req.body && typeof req.body.done === 'boolean') item.done = req.body.done;
  saveDb(db);
  res.json(item);
});

app.delete('/api/calendar/events/:id', (req, res) => {
  const db = readDb();
  db.calendarEvents = (db.calendarEvents || []).filter((e) => e.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/calendar/countdowns', (_req, res) => {
  res.json(listCalendarData().countdowns);
});

/* ---------------- 写入接口（UGC） ---------------- */

// 留言板：昵称 + 内容，敏感词打码，公开可见
app.post('/api/messages', (req, res) => {
  const { name, content, website } = req.body || {};
  // honeypot：隐藏字段被填了即判定为机器人，假装成功但不入库
  if (website) {
    return res.status(200).json({ id: 'spam', name: '', content: '', date: '' });
  }
  const err = validateMessage(name, content);
  if (err) return res.status(400).json({ error: err });

  const db = readDb();
  const message = {
    id: nextId('m'),
    name: String(name).trim().slice(0, 20),
    content: filterSensitive(String(content).trim()).slice(0, 500),
    date: new Date().toISOString().slice(0, 10),
    visible: true,
  };
  db.messages.unshift(message);
  saveDb(db);
  res.status(201).json(message);
});

// 联系表单：仅入库，不回显敏感信息；上线可接邮件服务（SMTP/Resend 等）
app.post('/api/contact', (req, res) => {
  const { name, email, message, website } = req.body || {};
  if (website) {
    return res.status(200).json({ ok: true });
  }
  const err = validateContact(name, email, message);
  if (err) return res.status(400).json({ error: err });

  const db = readDb();
  db.contactMessages.push({
    id: nextId('c'),
    name: String(name).trim().slice(0, 30),
    email: String(email).trim().slice(0, 100),
    message: filterSensitive(String(message).trim()).slice(0, 1000),
    date: new Date().toISOString(),
    read: false,
  });
  saveDb(db);
  res.status(201).json({ ok: true });
});

/* ================================================================
 * 后台管理 API（隐藏入口 /admin，token 鉴权）
 * 密码来源优先级：环境变量 ADMIN_PASSWORD > db.json.adminPassword > 默认 admin123
 * db.json.adminPassword 存 scrypt 哈希；环境变量 ADMIN_PASSWORD 仍是明文语义
 * 修改密码接口会将新密码以 scrypt 哈希写入 db.json.adminPassword
 * ================================================================ */

const DEFAULT_ADMIN_PASSWORD = 'admin123';
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** 判断 db 中的后台密码是否已是 scrypt 哈希 */
function isHashedAdminPassword(v) {
  return typeof v === 'string' && v.startsWith('scrypt$');
}

/** 生成 scrypt 哈希：scrypt$<saltHex>$<keyHex>（盐 16 字节，密钥 32 字节） */
function hashAdminPassword(plain) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(plain), salt, 32, SCRYPT_PARAMS);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

/** 校验明文与 scrypt 哈希是否一致；格式或计算异常一律返回 false */
function verifyAdminHash(plain, stored) {
  try {
    // 存储格式为 scrypt$<saltHex>$<keyHex>，共 3 段
    const [, saltHex, keyHex] = String(stored).split('$');
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(keyHex, 'hex');
    if (salt.length !== 16 || expected.length !== 32) return false;
    const actual = crypto.scryptSync(String(plain), salt, 32, SCRYPT_PARAMS);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** 后台密码来源：env 明文优先，其次 db 哈希（或旧明文），最后默认值 */
function getAdminPasswordSource() {
  if (process.env.ADMIN_PASSWORD) return { source: 'env', value: process.env.ADMIN_PASSWORD };
  try {
    const db = readDb();
    if (db.adminPassword && typeof db.adminPassword === 'string') {
      return { source: 'db', value: db.adminPassword };
    }
  } catch {
    /* db.json 读取失败时回退默认 */
  }
  return { source: 'default', value: DEFAULT_ADMIN_PASSWORD };
}

/** 兼容旧调用方：返回当前生效的密码值（env 明文 / db scrypt 哈希 / 默认值） */
function getAdminPassword() {
  return getAdminPasswordSource().value;
}

if (!process.env.ADMIN_PASSWORD) {
  const dbPwd = (() => {
    try {
      const db = readDb();
      return db.adminPassword;
    } catch {
      return null;
    }
  })();
  if (!dbPwd) {
    console.warn('[warn] 未设置环境变量 ADMIN_PASSWORD 与 db.json.adminPassword，正在使用默认密码 admin123，请尽快修改！');
  }
}

/** 将新密码以 scrypt 哈希持久化到 db.json.adminPassword */
function persistAdminPassword(newPassword) {
  const db = readDb();
  db.adminPassword = hashAdminPassword(newPassword);
  saveDb(db);
}

/** 校验后台密码；命中 db 中旧明文时机会式补迁移（失败也不影响本次登录） */
function verifyAdminPassword(plain) {
  const { source, value } = getAdminPasswordSource();
  if (source === 'env' || source === 'default') return safeEqualStr(plain, value);
  if (isHashedAdminPassword(value)) return verifyAdminHash(plain, value);
  if (!safeEqualStr(plain, value)) return false;
  try {
    persistAdminPassword(plain);
  } catch (e) {
    console.warn('[warn] 后台密码补迁移失败，本次仍允许登录：', e && e.message ? e.message : e);
  }
  return true;
}

/** 启动时将 db 中的旧明文密码迁移为 scrypt 哈希；失败只警告不阻断启动（兼容模式） */
function migrateAdminPasswordOnBoot() {
  try {
    const db = readDb();
    if (typeof db.adminPassword === 'string' && db.adminPassword
        && !isHashedAdminPassword(db.adminPassword)) {
      db.adminPassword = hashAdminPassword(db.adminPassword);
      saveDb(db);
      console.log('[startup] 已将 db.json.adminPassword 从明文迁移为 scrypt 哈希');
    }
  } catch (e) {
    console.warn('[warn] db.json.adminPassword 迁移失败，兼容模式运行：', e && e.message ? e.message : e);
  }
}

// 会话：内存缓存 + db.json 持久化（重启服务不失效），有效期 7 天
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
const adminSessions = new Map();

/* ------------------------------------------------------------------
 * 无状态后台会话：线上沙箱可能多实例 / 重启 / 只读文件系统，
 * 单纯依赖「进程内存 + db.json 会话表」会导致登录态莫名失效、反复弹
 * 「登录已过期」。这里改为自校验签名 token：过期时间 + 随机数 + HMAC。
 * 签名密钥为应用内置常量：线上沙箱 db.json 是独立副本、且可能多实例，
 * 不能依赖各实例本地的 adminPassword 哈希（会不一致导致误判 401）。
 * token 为 100 位纯 hex（兼容前端 /^[0-9a-f]{32,}$/ 的校验）。
 * ------------------------------------------------------------------ */
const ADMIN_TOKEN_SIGNING_KEY = crypto.createHash('sha256')
  .update('liuxu-personal-site::admin-session::v1')
  .digest();
function adminSigningKey() {
  return ADMIN_TOKEN_SIGNING_KEY;
}
function issueStatelessToken(exp) {
  const payload = Math.floor(exp).toString(16).padStart(12, '0') + crypto.randomBytes(12).toString('hex');
  const sig = crypto.createHmac('sha256', adminSigningKey()).update(payload).digest('hex');
  return payload + sig;
}
function verifyStatelessToken(token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{100}$/.test(token)) return null;
  const payload = token.slice(0, 36);
  const sig = token.slice(36);
  const expected = crypto.createHmac('sha256', adminSigningKey()).update(payload).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const exp = parseInt(payload.slice(0, 12), 16);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  return exp;
}

/** 从 db.json 恢复持久化会话（启动时调用） */
function loadAdminSessions() {
  const db = readDb();
  const now = Date.now();
  const valid = (db.adminTokens || []).filter((t) => t && t.exp > now);
  if (valid.length !== (db.adminTokens || []).length) {
    db.adminTokens = valid;
    saveDb(db);
  }
  adminSessions.clear();
  for (const t of valid) adminSessions.set(t.token, t.exp);
}

loadAdminSessions();
// 启动时一次性迁移旧明文密码（即使设置了 ADMIN_PASSWORD 也执行：db 旧明文是死数据）
migrateAdminPasswordOnBoot();

/** 撤销全部后台会话（含当前）：清空内存并把传入 db 的 adminTokens 置空，由调用方一次 saveDb 落盘 */
function revokeAllAdminSessions(db) {
  adminSessions.clear();
  db.adminTokens = [];
}

/** 登录成功：写入内存 + 持久化（同时清理过期会话） */
function persistAdminSession(token, exp) {
  const db = readDb();
  db.adminTokens = (db.adminTokens || []).filter((t) => t && t.exp > Date.now());
  db.adminTokens.push({ token, exp });
  saveDb(db);
  adminSessions.set(token, exp);
}

/** 退出登录：内存 + 持久化同时移除 */
function removeAdminSession(token) {
  adminSessions.delete(token);
  const db = readDb();
  db.adminTokens = (db.adminTokens || []).filter((t) => t && t.token !== token);
  saveDb(db);
}

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function safeEqualStr(a, b) {
  const ba = Buffer.from(sha256(a));
  const bb = Buffer.from(sha256(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** 校验明文与 sha256 十六进制摘要是否相等（分类相册密码存的是摘要） */
function safeEqualHash(plain, hashHex) {
  try {
    const a = Buffer.from(sha256(plain), 'hex');
    const b = Buffer.from(String(hashHex), 'hex');
    return a.length === b.length && a.length === 32 && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  let token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  // 线上沙箱网关会无条件改写 Authorization 头（注入 sit_a_* 内部令牌），
  // 因此同时支持从 query / body 取 token：这两个位置网关不会改写。
  const alt = (req.query && req.query.admin_token) || (req.body && req.body.admin_token);
  if (typeof alt === 'string' && /^[0-9a-f]{100}$/.test(alt)) token = alt;
  // 优先：无状态签名 token（跨重启 / 跨实例 / 只读文件系统均有效）
  if (verifyStatelessToken(token) !== null) return next();
  // 兼容：旧版会话表 token（本地已有登录仍能继续用，直到过期）
  const exp = adminSessions.get(token);
  if (!exp) return res.status(401).json({ error: '未登录或登录已过期' });
  if (exp < Date.now()) {
    removeAdminSession(token);
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
  next();
}

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  if (!password || typeof password !== 'string' || !verifyAdminPassword(password)) {
    return res.status(401).json({ error: '密码错误' });
  }
  const exp = Date.now() + SESSION_TTL;
  const token = issueStatelessToken(exp);
  persistAdminSession(token, exp);
  res.json({ token, expiresAt: new Date(exp).toISOString() });
});

app.post('/api/admin/logout', (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  removeAdminSession(token);
  res.json({ ok: true });
});

/* 相冊會話退出：無需 admin 鑑權，清理 cookie 中已簽發的相冊會話 */
app.post('/api/album/logout', (req, res) => {
  const cookies = req.cookies || {};
  for (const [name, token] of Object.entries(cookies)) {
    if (name === 'album_auth' || /^cat_auth_[A-Za-z0-9_-]{1,64}$/.test(name)) {
      if (typeof token === 'string' && albumSessions.has(token)) {
        removeAlbumSession(token);
      }
      res.clearCookie(name, { sameSite: 'lax' });
    }
  }
  res.json({ ok: true });
});

app.get('/api/admin/me', (_req, res) => {
  res.json({ ok: true, sessionMode: 'stateless-v1' });
});

/* 修改后台密码：旧密码校验 + 新密码写入 db.json.adminPassword
 * 注意：若通过环境变量 ADMIN_PASSWORD 设密码，则不允许通过此接口修改（環境變量優先級最高） */
app.post('/api/admin/change-password', (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || typeof oldPassword !== 'string') {
    return res.status(400).json({ error: '请输入旧密码' });
  }
  if (!newPassword || typeof newPassword !== 'string') {
    return res.status(400).json({ error: '请输入新密码' });
  }
  if (newPassword.length < 6 || newPassword.length > 64) {
    return res.status(400).json({ error: '新密码长度需在 6-64 位之间' });
  }
  if (process.env.ADMIN_PASSWORD) {
    return res.status(400).json({ error: '当前密码由环境变量 ADMIN_PASSWORD 设置，无法在此修改' });
  }
  if (!verifyAdminPassword(oldPassword)) {
    return res.status(401).json({ error: '旧密码错误' });
  }
  if (safeEqualStr(oldPassword, newPassword)) {
    return res.status(400).json({ error: '新密码不能与旧密码相同' });
  }
  // 单次 read-modify-write：新密码哈希落库 + 撤销所有会话（含当前）
  const db = readDb();
  db.adminPassword = hashAdminPassword(newPassword);
  revokeAllAdminSessions(db);
  saveDb(db);
  res.json({ ok: true, sessionsRevoked: true });
});

/* ---------- 站点设置 ---------- */

app.get('/api/admin/settings', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const s = readDb().settings || {};
  res.json(serializeSettings(s));
});

app.put('/api/admin/settings', (req, res) => {
  const body = req.body || {};
  const db = readDb();
  db.settings = db.settings || {};
  if (typeof body.fancyButtons === 'boolean') db.settings.fancyButtons = body.fancyButtons;
  if (typeof body.showCarousel === 'boolean') db.settings.showCarousel = body.showCarousel;
  if (typeof body.carouselPaginate === 'boolean') db.settings.carouselPaginate = body.carouselPaginate;
  if (typeof body.carouselInterval === 'number') db.settings.carouselInterval = Math.max(2000, Math.min(15000, body.carouselInterval));
  if (typeof body.carouselShowKind === 'boolean') db.settings.carouselShowKind = body.carouselShowKind;
  // 点击页面效果总开关
  if (typeof body.clickEffectEnabled === 'boolean') db.settings.clickEffectEnabled = body.clickEffectEnabled;
  if (typeof body.clickEffect === 'string' && ['hearts', 'burst', 'sparkle', 'firework', 'petal', 'confetti', 'ripple', 'custom'].includes(body.clickEffect)) {
    db.settings.clickEffect = body.clickEffect;
  }
  if (typeof body.customClickImage === 'string') db.settings.customClickImage = body.customClickImage.slice(0, 500000);
  // 点击粒子：大小倍率 / 发光样式 / 发光强度 / 是否多色
  // 越界值直接丢弃该字段（保留原值），不静默 clamp，避免前端与后端状态不一致
  if (typeof body.clickEffectSize === 'number' && isFinite(body.clickEffectSize)
      && body.clickEffectSize >= 0.4 && body.clickEffectSize <= 3) {
    db.settings.clickEffectSize = Math.round(body.clickEffectSize * 100) / 100;
  }
  const VALID_CLICK_GLOW = ['none', 'soft', 'strong', 'neon'];
  if (typeof body.clickEffectGlow === 'string' && VALID_CLICK_GLOW.includes(body.clickEffectGlow)) {
    db.settings.clickEffectGlow = body.clickEffectGlow;
  }
  if (typeof body.clickEffectGlowIntensity === 'number' && isFinite(body.clickEffectGlowIntensity)
      && body.clickEffectGlowIntensity >= 0 && body.clickEffectGlowIntensity <= 100) {
    db.settings.clickEffectGlowIntensity = Math.round(body.clickEffectGlowIntensity);
  }
  if (typeof body.clickEffectMulticolor === 'boolean') {
    db.settings.clickEffectMulticolor = body.clickEffectMulticolor;
  }
  if (typeof body.musicEnabled === 'boolean') db.settings.musicEnabled = body.musicEnabled;
  // 音乐播放器皮肤：内置若干套 + custom（上传图片）
  const VALID_MUSIC_SKIN = [
    'default',   // 跟随主题（毛玻璃）
    'light',     // 浅色纸感
    'dark',      // 深色午夜
    'glass',     // 通透玻璃
    'frosted',   // 磨砂白
    'midnight',  // 暗夜蓝紫
    'sunset',    // 暖阳渐变
    'neon',      // 霓虹暗色
    'paper',     // 米白素纸
    'custom',    // 自定义图片
  ];
  if (typeof body.musicSkin === 'string' && VALID_MUSIC_SKIN.includes(body.musicSkin)) {
    db.settings.musicSkin = body.musicSkin;
  }
  if (typeof body.musicSkinBg === 'string') db.settings.musicSkinBg = body.musicSkinBg.slice(0, 2000000);
  // 自定义皮肤的图层面板调节（透明度 0~100 / 模糊 0~40px）
  // 注意：数值越界时直接丢弃该字段（保留原值），而不是静默 clamp，
  // 否则「999」会被悄悄写成「100」，前端滑块与后端状态就不一致了。
  if (typeof body.musicSkinOpacity === 'number' && isFinite(body.musicSkinOpacity)
      && body.musicSkinOpacity >= 0 && body.musicSkinOpacity <= 100) {
    db.settings.musicSkinOpacity = Math.round(body.musicSkinOpacity);
  }
  if (typeof body.musicSkinBlur === 'number' && isFinite(body.musicSkinBlur)
      && body.musicSkinBlur >= 0 && body.musicSkinBlur <= 40) {
    db.settings.musicSkinBlur = Math.round(body.musicSkinBlur);
  }
  const VALID_BG = ['none','aurora','blackhole','bubbles','cosmic-portal','falling-stars','flickering-grid','interactive-grid','lamp','neural','pattern','ribbon','silk','snowfall','tetris','video-text','thunderstorm','wavy'];
  if (typeof body.backgroundType === 'string' && VALID_BG.includes(body.backgroundType)) {
    db.settings.backgroundType = body.backgroundType;
  }
  // /fx 备用首页：启用哪些背景模板、按什么顺序轮播、间隔多久
  if (body.fxBackgrounds && typeof body.fxBackgrounds === 'object' && !Array.isArray(body.fxBackgrounds)) {
    db.settings.fxBackgrounds = sanitizeFxBackgrounds(body.fxBackgrounds);
  }
  // 看板娘
  if (typeof body.companionEnabled === 'boolean') db.settings.companionEnabled = body.companionEnabled;
  const VALID_SKIN = ['default', 'cat', 'bunny', 'bear', 'panda', 'fox', 'avatar', 'custom', 'style-pixel8', 'style-pixel16', 'style-hd2d', 'style-ink', 'style-cyber', 'style-rubber', 'style-chibi', 'style-lowpoly', 'style-clay', 'style-comic', 'style-wuxia', 'style-storybook', 'style-mage', 'style-cyber-blade'];
  if (typeof body.companionSkin === 'string' && VALID_SKIN.includes(body.companionSkin)) {
    db.settings.companionSkin = body.companionSkin;
  }
  const VALID_IDLE = ['bob', 'sway', 'breathe', 'none', 'custom'];
  if (typeof body.companionIdleAnim === 'string' && VALID_IDLE.includes(body.companionIdleAnim)) {
    db.settings.companionIdleAnim = body.companionIdleAnim;
  }
  if (typeof body.companionCustomImage === 'string') db.settings.companionCustomImage = body.companionCustomImage.slice(0, 500000);
  if (typeof body.companionIdleAnimImage === 'string') db.settings.companionIdleAnimImage = body.companionIdleAnimImage.slice(0, 2000000);
  if (Array.isArray(body.companionSays)) {
    db.settings.companionSays = body.companionSays
      .map((s) => String(s || '').trim())
      .filter((s) => s.length > 0)
      .slice(0, 30);
  }
  if (body.companionActionConfigs && typeof body.companionActionConfigs === 'object'
      && !Array.isArray(body.companionActionConfigs)) {
    db.settings.companionActionConfigs = sanitizeCompanionActionConfigs(body.companionActionConfigs);
  }
  if (Array.isArray(body.companionHiddenStyles)) {
    db.settings.companionHiddenStyles = body.companionHiddenStyles
      .map((k) => String(k || '').trim())
      .filter((k) => /^[a-z0-9-]{1,32}$/.test(k))
      .slice(0, 40);
  }
  // 语言
  if (typeof body.siteLanguage === 'string' && ['zh-Hant', 'zh-Hans', 'en'].includes(body.siteLanguage)) {
    db.settings.siteLanguage = body.siteLanguage;
  }
  // 字体（白名单）
  const VALID_FONTS = [
    'default',
    'inter', 'system-ui', 'noto-sans-sc', 'roboto',
    'poppins', 'quicksand', 'nunito', 'open-sans',
    'montserrat', 'lora', 'playfair-display', 'source-sans-3',
    'jetbrains-mono',
  ];
  if (typeof body.siteFont === 'string' && VALID_FONTS.includes(body.siteFont)) {
    db.settings.siteFont = body.siteFont;
  }
  // 后台侧栏的前台页面入口
  if (Array.isArray(body.adminPageLinks)) {
    db.settings.adminPageLinks = sanitizeAdminPageLinks(body.adminPageLinks);
  }
  if (Array.isArray(body.adminQuickLinks)) {
    db.settings.adminQuickLinks = sanitizeAdminQuickLinks(body.adminQuickLinks);
  }
  // 视频入口隐藏：只允许布尔值，默认 false（显示）
  if (typeof body.videoHidden === 'boolean') db.settings.videoHidden = body.videoHidden;
  // 导航栏
  if (Array.isArray(body.navItems)) {
    db.settings.navItems = body.navItems
      .map((n) => ({
        to: String(n.to || '').trim().slice(0, 100),
        label: String(n.label || '').trim().slice(0, 10),
        icon: typeof n.icon === 'string' ? n.icon.trim().slice(0, 300) : '',
        hidden: n.hidden === true,
      }))
      .filter((n) => n.to && n.label)
      .slice(0, 30);
  }
  // 相冊版面配置
  if (body.albumLayout && typeof body.albumLayout === 'object') {
    db.settings.albumLayout = sanitizeAlbumLayout(
      body.albumLayout,
      db.settings.albumLayout || DEFAULT_ALBUM_LAYOUT,
    );
  }
  // 图文笔记版面配置
  if (body.notesLayout && typeof body.notesLayout === 'object') {
    db.settings.notesLayout = sanitizeNotesLayout(
      body.notesLayout,
      db.settings.notesLayout || DEFAULT_NOTES_LAYOUT,
    );
  }
  // 自定义来源
  if (Array.isArray(body.customSources)) {
    db.settings.customSources = sanitizeCustomSources(body.customSources);
  }
  // 双站点主题配置
  if (body.themeConfig && typeof body.themeConfig === 'object') {
    db.settings.themeConfig = sanitizeThemeConfig(body.themeConfig);
  }
  saveDb(db);
  res.json({ ok: true, settings: db.settings });
});

/* ---------- 文章管理 ---------- */

function sanitizePost(input, existing) {
  const base = existing || {};
  const title = input.title !== undefined ? String(input.title).trim() : base.title;
  if (!title) return { error: '标题不能为空' };
  const category = input.category !== undefined ? String(input.category) : base.category || 'blog';
  if (!['blog', 'essay'].includes(category)) return { error: '分类只能为 blog 或 essay' };
  return {
    post: {
      id: base.id,
      category,
      title: title.slice(0, 120),
      date: String(
        input.date !== undefined ? input.date : base.date || new Date().toISOString().slice(0, 10)
      ).slice(0, 10),
      tags: Array.isArray(input.tags)
        ? input.tags.map(String).slice(0, 8)
        : Array.isArray(base.tags)
          ? base.tags
          : [],
      summary: String(input.summary !== undefined ? input.summary : base.summary || '').slice(0, 300),
      readMinutes: Math.max(
        1,
        Math.min(120, Number(input.readMinutes !== undefined ? input.readMinutes : base.readMinutes) || 5)
      ),
      blocks: Array.isArray(input.blocks)
        ? input.blocks.slice(0, 300)
        : Array.isArray(base.blocks)
          ? base.blocks
          : [],
    },
  };
}

app.get('/api/admin/posts', (_req, res) => {
  res.json(readDb().posts);
});

app.post('/api/admin/posts', (req, res) => {
  const { post, error } = sanitizePost(req.body || {});
  if (error) return res.status(400).json({ error });
  const db = readDb();
  if (req.body.id && db.posts.some((x) => x.id === req.body.id)) {
    return res.status(409).json({ error: '该 id 已存在，请更换' });
  }
  post.id = req.body.id ? String(req.body.id).slice(0, 40) : nextId('p');
  db.posts.push(post);
  saveDb(db);
  res.status(201).json(post);
});

app.put('/api/admin/posts/:id', (req, res) => {
  const db = readDb();
  const idx = db.posts.findIndex((x) => x.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '文章不存在' });
  const { post, error } = sanitizePost(req.body || {}, db.posts[idx]);
  if (error) return res.status(400).json({ error });
  post.id = db.posts[idx].id;
  db.posts[idx] = post;
  saveDb(db);
  res.json(post);
});

app.delete('/api/admin/posts/:id', (req, res) => {
  const db = readDb();
  if (!db.posts.some((x) => x.id === req.params.id)) {
    return res.status(404).json({ error: '文章不存在' });
  }
  db.posts = db.posts.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 项目管理 ---------- */

function sanitizeProject(input, existing) {
  const base = existing || {};
  const title = input.title !== undefined ? String(input.title).trim() : base.title;
  if (!title) return { error: '项目名称不能为空' };
  // 只接受本站上传路径或 http(s) 网址，避免把 javascript: 之类的值写进图集
  const imageUrl = (value) => {
    const raw = String(value ?? '').trim().slice(0, 500);
    return /^(https?:\/\/|\/api\/uploads\/|\/uploads\/)/i.test(raw) ? raw : '';
  };
  return {
    project: {
      id: base.id,
      title: title.slice(0, 60),
      desc: String(input.desc !== undefined ? input.desc : base.desc || '').slice(0, 300),
      tech: Array.isArray(input.tech)
        ? input.tech.map(String).slice(0, 10)
        : Array.isArray(base.tech)
          ? base.tech
          : [],
      tags: Array.isArray(input.tags)
        ? input.tags.map(String).slice(0, 6)
        : Array.isArray(base.tags)
          ? base.tags
          : [],
      repo: String(input.repo !== undefined ? input.repo : base.repo || '#').slice(0, 300),
      demo: String(input.demo !== undefined ? input.demo : base.demo || '#').slice(0, 300),
      featured: input.featured !== undefined ? Boolean(input.featured) : Boolean(base.featured),
      // 自訂封面圖：只接受本站上傳路徑或 http(s) 網址
      cover: imageUrl(input.cover !== undefined ? input.cover : base.cover),
      // 图文详情：逐条要点 + 截图图集，后台可编辑
      details: Array.isArray(input.details)
        ? input.details.map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 12)
        : Array.isArray(base.details)
          ? base.details
          : [],
      gallery: Array.isArray(input.gallery)
        ? input.gallery.map(imageUrl).filter(Boolean).slice(0, 9)
        : Array.isArray(base.gallery)
          ? base.gallery
          : [],
      gradient: String(input.gradient || base.gradient || 'linear-gradient(135deg, var(--accent-1), var(--accent-2))'),
      icon: String(input.icon || base.icon || 'code'),
    },
  };
}

app.get('/api/admin/projects', (_req, res) => {
  res.json(readDb().projects);
});

app.post('/api/admin/projects', (req, res) => {
  const { project, error } = sanitizeProject(req.body || {});
  if (error) return res.status(400).json({ error });
  const db = readDb();
  if (req.body.id && db.projects.some((x) => x.id === req.body.id)) {
    return res.status(409).json({ error: '该 id 已存在，请更换' });
  }
  project.id = req.body.id ? String(req.body.id).slice(0, 40) : nextId('pr');
  db.projects.push(project);
  saveDb(db);
  res.status(201).json(project);
});

app.put('/api/admin/projects/:id', (req, res) => {
  const db = readDb();
  const idx = db.projects.findIndex((x) => x.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '项目不存在' });
  const { project, error } = sanitizeProject(req.body || {}, db.projects[idx]);
  if (error) return res.status(400).json({ error });
  project.id = db.projects[idx].id;
  db.projects[idx] = project;
  saveDb(db);
  res.json(project);
});

app.delete('/api/admin/projects/:id', (req, res) => {
  const db = readDb();
  if (!db.projects.some((x) => x.id === req.params.id)) {
    return res.status(404).json({ error: '项目不存在' });
  }
  db.projects = db.projects.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 友链管理 ---------- */

app.get('/api/admin/friend-links', (req, res) => {
  const list = [...(readDb().friendLinks || [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  res.json(list);
});

app.post('/api/admin/friend-links', (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim().slice(0, 30);
  const url = String(body.url || '').trim().slice(0, 200);
  if (!name || !url) return res.status(400).json({ error: '请填写站点名称与网址' });
  const db = readDb();
  db.friendLinks = db.friendLinks || [];
  const item = {
    id: nextId('fl'),
    name,
    url,
    desc: String(body.desc || '').trim().slice(0, 120),
    visible: body.visible !== false,
    date: new Date().toISOString(),
  };
  db.friendLinks.push(item);
  saveDb(db);
  res.json(item);
});

app.patch('/api/admin/friend-links/:id', (req, res) => {
  const db = readDb();
  const item = (db.friendLinks || []).find((l) => l.id === req.params.id);
  if (!item) return res.status(404).json({ error: '友链不存在' });
  const body = req.body || {};
  if (body.name !== undefined) item.name = String(body.name).trim().slice(0, 30) || item.name;
  if (body.url !== undefined) item.url = String(body.url).trim().slice(0, 200) || item.url;
  if (body.desc !== undefined) item.desc = String(body.desc).trim().slice(0, 120);
  if (body.visible !== undefined) item.visible = !!body.visible;
  saveDb(db);
  res.json(item);
});

app.delete('/api/admin/friend-links/:id', (req, res) => {
  const db = readDb();
  db.friendLinks = (db.friendLinks || []).filter((l) => l.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 日曆管理（admin） ---------- */

app.get('/api/admin/calendar', requireAdmin, (_req, res) => {
  const db = readDb();
  res.json({
    events: [...(db.calendarEvents || [])].sort((a, b) =>
      `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`)),
    countdowns: db.calendarCountdowns || [],
  });
});

app.post('/api/admin/calendar/events', requireAdmin, (req, res) => {
  if (!String(req.body?.title || '').trim()) return res.status(400).json({ error: '请填写日程标题' });
  const db = readDb();
  db.calendarEvents = db.calendarEvents || [];
  const item = sanitizeCalendarEvent(req.body || {});
  db.calendarEvents.push(item);
  saveDb(db);
  res.status(201).json(item);
});

app.put('/api/admin/calendar/events/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const idx = (db.calendarEvents || []).findIndex((e) => e.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '日程不存在' });
  const item = sanitizeCalendarEvent(req.body || {}, db.calendarEvents[idx]);
  item.id = req.params.id;
  db.calendarEvents[idx] = item;
  saveDb(db);
  res.json(item);
});

app.delete('/api/admin/calendar/events/:id', requireAdmin, (req, res) => {
  const db = readDb();
  db.calendarEvents = (db.calendarEvents || []).filter((e) => e.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/calendar/countdowns', requireAdmin, (req, res) => {
  if (!String(req.body?.title || '').trim()) return res.status(400).json({ error: '请填写倒数日名称' });
  const db = readDb();
  db.calendarCountdowns = db.calendarCountdowns || [];
  const item = sanitizeCountdown(req.body || {});
  db.calendarCountdowns.push(item);
  saveDb(db);
  res.status(201).json(item);
});

app.put('/api/admin/calendar/countdowns/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const idx = (db.calendarCountdowns || []).findIndex((c) => c.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '倒数日不存在' });
  const item = sanitizeCountdown(req.body || {}, db.calendarCountdowns[idx]);
  item.id = req.params.id;
  db.calendarCountdowns[idx] = item;
  saveDb(db);
  res.json(item);
});

app.delete('/api/admin/calendar/countdowns/:id', requireAdmin, (req, res) => {
  const db = readDb();
  db.calendarCountdowns = (db.calendarCountdowns || []).filter((c) => c.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 轮播图管理 ---------- */

/** 轮播分类标签白名单，与前端 useBannerKinds.ts 保持一致 */
const VALID_BANNER_KINDS = new Set([
  'blog', 'essay', 'note', 'project', 'custom',
  'novel', 'video', 'music', 'album', 'photo',
  'tech', 'code', 'life', 'travel', 'food', 'read', 'about', 'link',
]);

function sanitizeBanner(input, existing) {
  const base = existing || {};
  // 标题允许为空（纯图片/视频轮播不需要文字）。空时降级到 ' '，方便后续 trim/slice。
  const title = input.title !== undefined ? String(input.title).trim() : (base.title || '');

  // 文字样式字段：每个字段都有兜底默认值
  const num = (v, d, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return d;
    return Math.max(min, Math.min(max, n));
  };
  const str = (v, d) => (v !== undefined && v !== null ? String(v) : d);

  return {
    banner: {
      id: base.id,
      title: title.slice(0, 80),
      subtitle: String(input.subtitle !== undefined ? input.subtitle : base.subtitle || '').slice(0, 200),
      desc: String(input.desc !== undefined ? input.desc : base.desc || '').slice(0, 300),
      to: String(input.to !== undefined ? input.to : base.to || '/').slice(0, 200),
      image: String(input.image !== undefined ? input.image : base.image || '').slice(0, 500),
      gradient: String(input.gradient !== undefined ? input.gradient : base.gradient || 'from-cyan-700 via-sky-800 to-blue-900').slice(0, 100),
      kind: VALID_BANNER_KINDS.has(input.kind) ? input.kind : (VALID_BANNER_KINDS.has(base.kind) ? base.kind : 'custom'),
      sort: num(input.sort !== undefined ? input.sort : base.sort, 0, 0, 999),
      visible: input.visible !== undefined ? Boolean(input.visible) : Boolean(base.visible !== false),

      // 文字显示开关
      showTitle: input.showTitle !== undefined ? Boolean(input.showTitle) : Boolean(base.showTitle !== false),
      showSubtitle: input.showSubtitle !== undefined ? Boolean(input.showSubtitle) : Boolean(base.showSubtitle !== false),
      showDesc: input.showDesc !== undefined ? Boolean(input.showDesc) : Boolean(base.showDesc !== false),

      // 主标题样式
      titleSize: num(input.titleSize !== undefined ? input.titleSize : base.titleSize, 48, 14, 120),
      titleWeight: ['normal', 'medium', 'semibold', 'bold', '900'].includes(input.titleWeight) ? input.titleWeight : (base.titleWeight || 'bold'),
      titleColor: str(input.titleColor !== undefined ? input.titleColor : base.titleColor, '#ffffff'),

      // 副标题样式
      subtitleSize: num(input.subtitleSize !== undefined ? input.subtitleSize : base.subtitleSize, 16, 12, 48),
      subtitleColor: str(input.subtitleColor !== undefined ? input.subtitleColor : base.subtitleColor, 'rgba(255,255,255,0.85)'),

      // 描述文字样式
      descSize: num(input.descSize !== undefined ? input.descSize : base.descSize, 14, 10, 36),
      descColor: str(input.descColor !== undefined ? input.descColor : base.descColor, 'rgba(255,255,255,0.75)'),

      // 位置控制
      textPosition: ['left', 'center', 'right'].includes(input.textPosition) ? input.textPosition : (base.textPosition || 'left'),
      textAlign: ['left', 'center', 'right'].includes(input.textAlign) ? input.textAlign : (base.textAlign || 'left'),
      textOffsetY: num(input.textOffsetY !== undefined ? input.textOffsetY : base.textOffsetY, 0, -30, 30),

      // 媒体扩展：可选的视频背景（mp4/webm/mov），存在时前台优先用视频做底图。
      video: String(input.video !== undefined ? input.video : base.video || '').slice(0, 500),
      // 是否显示左上角「博客 / 随笔 / ...」分类标签。默认 true（向前兼容旧数据）。
      showKind: input.showKind !== undefined ? Boolean(input.showKind) : (base.showKind === undefined ? true : base.showKind !== false),
    },
  };
}

app.get('/api/admin/banners', (_req, res) => {
  res.json(readDb().banners || []);
});

app.post('/api/admin/banners', (req, res) => {
  const { banner, error } = sanitizeBanner(req.body || {});
  if (error) return res.status(400).json({ error });
  const db = readDb();
  if (req.body.id && (db.banners || []).some((x) => x.id === req.body.id)) {
    return res.status(409).json({ error: '该 id 已存在，请更换' });
  }
  banner.id = req.body.id ? String(req.body.id).slice(0, 40) : nextId('b');
  if (!db.banners) db.banners = [];
  db.banners.push(banner);
  saveDb(db);
  res.status(201).json(banner);
});

app.put('/api/admin/banners/:id', (req, res) => {
  const db = readDb();
  const idx = (db.banners || []).findIndex((x) => x.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '轮播项不存在' });
  const { banner, error } = sanitizeBanner(req.body || {}, db.banners[idx]);
  if (error) return res.status(400).json({ error });
  banner.id = db.banners[idx].id;
  db.banners[idx] = banner;
  saveDb(db);
  res.json(banner);
});

app.patch('/api/admin/banners/:id', (req, res) => {
  const db = readDb();
  const banner = (db.banners || []).find((x) => x.id === req.params.id);
  if (!banner) return res.status(404).json({ error: '轮播项不存在' });
  if (req.body.visible !== undefined) banner.visible = Boolean(req.body.visible);
  if (req.body.sort !== undefined) banner.sort = Math.max(0, Math.min(999, Number(req.body.sort) || 0));
  saveDb(db);
  res.json(banner);
});

app.delete('/api/admin/banners/:id', (req, res) => {
  const db = readDb();
  if (!(db.banners || []).some((x) => x.id === req.params.id)) {
    return res.status(404).json({ error: '轮播项不存在' });
  }
  db.banners = db.banners.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 留言管理（隐藏/显示、删除） ---------- */

app.get('/api/admin/messages', (_req, res) => {
  res.json(readDb().messages);
});

app.patch('/api/admin/messages/:id', (req, res) => {
  const db = readDb();
  const msg = db.messages.find((x) => x.id === req.params.id);
  if (!msg) return res.status(404).json({ error: '留言不存在' });
  msg.visible = req.body.visible !== undefined ? Boolean(req.body.visible) : !msg.visible;
  saveDb(db);
  res.json(msg);
});

app.delete('/api/admin/messages/:id', (req, res) => {
  const db = readDb();
  if (!db.messages.some((x) => x.id === req.params.id)) {
    return res.status(404).json({ error: '留言不存在' });
  }
  db.messages = db.messages.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 联系消息管理 ---------- */

app.get('/api/admin/contact-messages', (_req, res) => {
  res.json(readDb().contactMessages);
});

app.patch('/api/admin/contact-messages/:id', (req, res) => {
  const db = readDb();
  const msg = db.contactMessages.find((x) => x.id === req.params.id);
  if (!msg) return res.status(404).json({ error: '消息不存在' });
  msg.read = req.body.read !== undefined ? Boolean(req.body.read) : true;
  saveDb(db);
  res.json(msg);
});

app.delete('/api/admin/contact-messages/:id', (req, res) => {
  const db = readDb();
  if (!db.contactMessages.some((x) => x.id === req.params.id)) {
    return res.status(404).json({ error: '消息不存在' });
  }
  db.contactMessages = db.contactMessages.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 资料 / 技能 / 时间线 ---------- */

const PROFILE_KEYS = [
  'name', 'title', 'location', 'email', 'avatarText', 'avatar',
  'tagline', 'bio', 'socials', 'stats', 'hobbies', 'info',
];

app.put('/api/admin/profile', (req, res) => {
  const db = readDb();
  const input = req.body || {};
  const next = { ...db.profile };
  for (const key of PROFILE_KEYS) {
    if (input[key] !== undefined) next[key] = input[key];
  }
  if (typeof next.name !== 'string' || !next.name.trim()) {
    return res.status(400).json({ error: '姓名不能为空' });
  }
  next.name = next.name.trim().slice(0, 30);
  next.title = String(next.title || '').slice(0, 40);
  next.location = String(next.location || '').slice(0, 60);
  next.email = String(next.email || '').slice(0, 120);
  if (typeof next.avatar === 'string') next.avatar = next.avatar.slice(0, 2000000);
  db.profile = next;
  saveDb(db);
  res.json(db.profile);
});

app.put('/api/admin/skills', (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: '格式错误：需要数组' });
  const db = readDb();
  db.skills = req.body.slice(0, 20);
  saveDb(db);
  res.json(db.skills);
});

app.put('/api/admin/timeline', (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: '格式错误：需要数组' });
  const db = readDb();
  db.timeline = req.body.slice(0, 50);
  saveDb(db);
  res.json(db.timeline);
});

/* ---------- 图文笔记管理 ---------- */

// 上传图片（管理端）：multipart/form-data，字段名 images，最多 9 张
app.post('/api/admin/notes/upload', (req, res) => {
  upload.array('images', MAX_FILES)(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: '单张图片不能超过 8MB' });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ error: `一次最多上传 ${MAX_FILES} 张图片` });
      }
      return res.status(400).json({ error: err.message || '上传失败' });
    }
    if (!req.files || !req.files.length) {
      return res.status(400).json({ error: '请至少选择一张图片' });
    }
    res.status(201).json({
      urls: req.files.map((f) => `/uploads/${f.filename}`),
    });
  });
});

function sanitizeNote(input, existing, defaultAuthor = '') {
  const base = existing || {};
  const title = input.title !== undefined ? String(input.title).trim() : base.title;
  if (!title) return { error: '标题不能为空' };
  // 作者留空时跟随个人资料，避免旧数据里写死的署名被继续沿用
  const author = String(input.author !== undefined ? input.author : base.author || '').trim().slice(0, 20)
    || String(defaultAuthor || '').trim().slice(0, 20)
    || '柳絮';
  return {
    note: {
      id: base.id,
      title: title.slice(0, 60),
      content: String(input.content !== undefined ? input.content : base.content || '').slice(0, 1000),
      images: Array.isArray(input.images)
        ? input.images.map(String).slice(0, MAX_FILES)
        : Array.isArray(base.images)
          ? base.images.slice(0, MAX_FILES)
          : [],
      tags: Array.isArray(input.tags)
        ? input.tags.map(String).slice(0, 10)
        : Array.isArray(base.tags)
          ? base.tags
          : [],
      author,
      likes: Math.max(0, Number(input.likes !== undefined ? input.likes : base.likes) || 0),
      date: String(
        input.date !== undefined ? input.date : base.date || new Date().toISOString().slice(0, 10)
      ).slice(0, 10),
      ...(input.sort !== undefined || base.sort !== undefined
        ? {
            sort: Number.isFinite(Number(input.sort !== undefined ? input.sort : base.sort))
              ? Math.max(0, Math.round(Number(input.sort !== undefined ? input.sort : base.sort)))
              : 0,
          }
        : {}),
      visible: input.visible !== undefined ? Boolean(input.visible) : Boolean(base.visible !== false),
    },
  };
}

app.get('/api/admin/notes', (_req, res) => {
  const list = [...(readDb().notes || [])];
  list.sort((a, b) => {
    const sa = Number(a.sort);
    const sb = Number(b.sort);
    if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
    return String(b.date).localeCompare(String(a.date));
  });
  res.json(list);
});

app.post('/api/admin/notes', (req, res) => {
  const db = readDb();
  const { note, error } = sanitizeNote(req.body || {}, null, db.profile?.name);
  if (error) return res.status(400).json({ error });
  if (req.body.id && (db.notes || []).some((x) => x.id === req.body.id)) {
    return res.status(409).json({ error: '该 id 已存在，请更换' });
  }
  note.id = req.body.id ? String(req.body.id).slice(0, 40) : nextId('n');
  if (!db.notes) db.notes = [];
  if (!Number.isFinite(Number(note.sort))) note.sort = db.notes.length;
  db.notes.push(note);
  saveDb(db);
  res.status(201).json(note);
});

// 手动排序：必须放在 /api/admin/notes/:id 之前，避免 id 被解析成 'reorder'
app.put('/api/admin/notes/reorder', (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: '格式错误：需要 items 数组' });
  const db = readDb();
  const notes = db.notes || [];
  for (const item of items) {
    const target = notes.find((n) => n.id === String(item?.id || ''));
    if (target) target.sort = Math.max(0, Math.round(Number(item?.sort) || 0));
  }
  saveDb(db);
  res.json({ ok: true });
});

app.put('/api/admin/notes/:id', (req, res) => {
  const db = readDb();
  const idx = (db.notes || []).findIndex((x) => x.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '笔记不存在' });
  const { note, error } = sanitizeNote(req.body || {}, db.notes[idx], db.profile?.name);
  if (error) return res.status(400).json({ error });
  note.id = db.notes[idx].id;
  db.notes[idx] = note;
  saveDb(db);
  res.json(note);
});

app.patch('/api/admin/notes/:id', (req, res) => {
  const db = readDb();
  const note = (db.notes || []).find((x) => x.id === req.params.id);
  if (!note) return res.status(404).json({ error: '笔记不存在' });
  if (req.body.visible !== undefined) note.visible = Boolean(req.body.visible);
  saveDb(db);
  res.json(note);
});

app.delete('/api/admin/notes/:id', (req, res) => {
  const db = readDb();
  if (!(db.notes || []).some((x) => x.id === req.params.id)) {
    return res.status(404).json({ error: '笔记不存在' });
  }
  db.notes = db.notes.filter((x) => x.id !== req.params.id);
  // 级联删除该笔记的评论
  if (db.comments) db.comments = db.comments.filter((c) => c.noteId !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------- 评论管理 ---------- */

app.get('/api/admin/comments', (req, res) => {
  const db = readDb();
  let list = [...(db.comments || [])];
  if (req.query.noteId) list = list.filter((c) => c.noteId === req.query.noteId);
  list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  res.json(list);
});

app.patch('/api/admin/comments/:id', (req, res) => {
  const db = readDb();
  const comment = (db.comments || []).find((c) => c.id === req.params.id);
  if (!comment) return res.status(404).json({ error: '评论不存在' });
  if (req.body.visible !== undefined) comment.visible = Boolean(req.body.visible);
  saveDb(db);
  res.json(comment);
});

app.delete('/api/admin/comments/:id', (req, res) => {
  const db = readDb();
  if (!(db.comments || []).some((c) => c.id === req.params.id)) {
    return res.status(404).json({ error: '评论不存在' });
  }
  db.comments = db.comments.filter((c) => c.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* ---------------- 计划（Plan） ---------------- */

const PLAN_CATEGORIES = new Set(['travel', 'tech', 'game', 'health', 'life']);
const PLAN_SECTION_KINDS = new Set(['timeline', 'cards', 'budget', 'list', 'table', 'text']);
const DEFAULT_GRADIENT = 'from-cyan-600 via-sky-700 to-blue-800';

const pStr = (v, d = '', max = 500) => (v === undefined || v === null ? d : String(v).slice(0, max));
const pArr = (v) => (Array.isArray(v) ? v : []);

function sanitizePlanMeta(list) {
  return pArr(list)
    .slice(0, 6)
    .map((m) => ({ label: pStr(m && m.label, '', 20), value: pStr(m && m.value, '', 40) }))
    .filter((m) => m.label || m.value);
}

function sanitizePlanSection(s) {
  const src = s || {};
  const kind = PLAN_SECTION_KINDS.has(src.kind) ? src.kind : 'text';
  const out = { icon: pStr(src.icon, 'type', 40), title: pStr(src.title, '', 80), kind };
  if (src.desc) out.desc = pStr(src.desc, '', 500);

  if (kind === 'timeline') {
    out.nodes = pArr(src.nodes)
      .slice(0, 80)
      .map((n) => {
        const node = { badge: pStr(n && n.badge, '', 8), title: pStr(n && n.title, '', 140) };
        if (n && n.meta) node.meta = pStr(n.meta, '', 40);
        if (n && n.emoji) node.emoji = pStr(n.emoji, '', 8);
        if (n && pArr(n.tags).length) node.tags = pArr(n.tags).slice(0, 6).map((t) => pStr(t, '', 20));
        if (n && n.desc) node.desc = pStr(n.desc, '', 800);
        if (n && pArr(n.items).length) {
          node.items = pArr(n.items)
            .slice(0, 50)
            .map((i) => {
              const item = { label: pStr(i && i.label, '', 400) };
              if (i && i.time) item.time = pStr(i.time, '', 16);
              if (i && i.note) item.note = pStr(i.note, '', 200);
              return item;
            })
            .filter((i) => i.label);
        }
        if (n && pArr(n.footer).length) {
          node.footer = pArr(n.footer)
            .slice(0, 6)
            .map((f) => {
              const foot = {
                icon: pStr(f && f.icon, 'alert-circle', 40),
                label: pStr(f && f.label, '', 20),
                value: pStr(f && f.value, '', 300),
              };
              if (f && f.warn) foot.warn = true;
              return foot;
            })
            .filter((f) => f.value);
        }
        return node;
      })
      .filter((n) => n.title || n.items || n.desc);
  }

  if (kind === 'cards') {
    out.cards = pArr(src.cards)
      .slice(0, 40)
      .map((c) => {
        const card = { title: pStr(c && c.title, '', 80), desc: pStr(c && c.desc, '', 300) };
        if (c && c.emoji) card.emoji = pStr(c.emoji, '', 8);
        if (c && c.badge) card.badge = pStr(c.badge, '', 20);
        return card;
      })
      .filter((c) => c.title);
  }

  if (kind === 'budget') {
    out.budget = pArr(src.budget)
      .slice(0, 30)
      .map((b) => {
        const item = { label: pStr(b && b.label, '', 40), amount: pStr(b && b.amount, '', 24) };
        if (b && b.note) item.note = pStr(b.note, '', 160);
        return item;
      })
      .filter((b) => b.label);
  }

  if (kind === 'list') {
    out.list = pArr(src.list)
      .slice(0, 20)
      .map((g) => {
        const group = { items: pArr(g && g.items).slice(0, 40).map((i) => pStr(i, '', 500)).filter(Boolean) };
        if (g && g.icon) group.icon = pStr(g.icon, '', 8);
        if (g && g.title) group.title = pStr(g.title, '', 60);
        return group;
      })
      .filter((g) => g.items.length);
  }

  if (kind === 'table') {
    out.table = {
      headers: pArr(src.table && src.table.headers).slice(0, 8).map((h) => pStr(h, '', 30)),
      rows: pArr(src.table && src.table.rows)
        .slice(0, 80)
        .map((r) => pArr(r).slice(0, 8).map((c) => pStr(c, '', 240))),
    };
  }

  if (kind === 'text') out.text = pStr(src.text, '', 4000);

  return out;
}

/** 计划字段白名单 + 兜底默认值 */
function sanitizePlan(input, existing) {
  const base = existing || {};
  const pick = (k, d) => (input[k] !== undefined ? input[k] : base[k] !== undefined ? base[k] : d);

  const category = PLAN_CATEGORIES.has(pick('category', '')) ? pick('category', '') : 'life';
  const sortRaw = Number(pick('sort', 0));

  const plan = {
    id: base.id,
    title: pStr(pick('title', ''), '', 80),
    subtitle: pStr(pick('subtitle', ''), '', 140),
    category,
    emoji: pStr(pick('emoji', '📌'), '📌', 8),
    gradient: pStr(pick('gradient', DEFAULT_GRADIENT), DEFAULT_GRADIENT, 120),
    tags: pArr(pick('tags', []))
      .slice(0, 6)
      .map((t) => pStr(t, '', 20))
      .filter(Boolean),
    summary: pStr(pick('summary', ''), '', 500),
    meta: sanitizePlanMeta(pick('meta', [])),
    sections: pArr(pick('sections', [])).slice(0, 30).map(sanitizePlanSection),
    tips: pArr(pick('tips', []))
      .slice(0, 12)
      .map((g) => ({
        icon: pStr(g && g.icon, '📌', 8),
        title: pStr(g && g.title, '', 60),
        items: pArr(g && g.items).slice(0, 30).map((i) => pStr(i, '', 500)).filter(Boolean),
      }))
      .filter((g) => g.items.length),
    visible: pick('visible', true) !== false,
    sort: Number.isFinite(sortRaw) ? Math.max(0, Math.min(999, Math.trunc(sortRaw))) : 0,
    updatedAt: new Date().toISOString(),
  };

  const route = pArr(pick('route', []))
    .slice(0, 12)
    .map((r) => pStr(r, '', 20))
    .filter(Boolean);
  if (route.length) plan.route = route;

  return { plan };
}

/* 公开：只返回已发布的计划，按 sort 升序 */
app.get('/api/plans', (_req, res) => {
  const list = (readDb().plans || [])
    .filter((p) => p && p.visible !== false)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  res.json(list);
});

/**
 * 计划库是否已初始化。
 * 前端据此决定：未初始化 → 先用内置数据兜底（并可引导去后台一键导入）；
 * 已初始化 → 完全以后台数据为准（后台把计划全隐藏时前台就该是空的）。
 */
app.get('/api/plans-seed-state', (_req, res) => {
  const db = readDb();
  res.json({ seeded: Array.isArray(db.plans), count: (db.plans || []).length });
});

app.get('/api/plans/:id', (req, res) => {
  const plan = (readDb().plans || []).find((p) => p.id === req.params.id);
  if (!plan || plan.visible === false) return res.status(404).json({ error: '计划不存在' });
  res.json(plan);
});

/* 后台：计划管理 */
app.get('/api/admin/plans', (_req, res) => {
  const list = [...(readDb().plans || [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  res.json(list);
});

app.post('/api/admin/plans', (req, res) => {
  const body = req.body || {};
  const { plan } = sanitizePlan(body);
  if (!plan.title) return res.status(400).json({ error: '标题不能为空' });
  const db = readDb();
  if (!db.plans) db.plans = [];
  plan.id = body.id ? String(body.id).slice(0, 60) : nextId('p');
  if (db.plans.some((p) => p.id === plan.id)) {
    return res.status(409).json({ error: '该 id 已存在，请更换' });
  }
  if (body.sort === undefined) plan.sort = db.plans.length;
  db.plans.push(plan);
  saveDb(db);
  res.status(201).json(plan);
});

app.put('/api/admin/plans/:id', (req, res) => {
  const db = readDb();
  const idx = (db.plans || []).findIndex((p) => p.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: '计划不存在' });
  const { plan } = sanitizePlan(req.body || {}, db.plans[idx]);
  if (!plan.title) return res.status(400).json({ error: '标题不能为空' });
  plan.id = db.plans[idx].id;
  db.plans[idx] = plan;
  saveDb(db);
  res.json(plan);
});

app.patch('/api/admin/plans/:id', (req, res) => {
  const db = readDb();
  const plan = (db.plans || []).find((p) => p.id === req.params.id);
  if (!plan) return res.status(404).json({ error: '计划不存在' });
  if (req.body.visible !== undefined) plan.visible = Boolean(req.body.visible);
  if (req.body.sort !== undefined) {
    plan.sort = Math.max(0, Math.min(999, Number(req.body.sort) || 0));
  }
  saveDb(db);
  res.json(plan);
});

app.delete('/api/admin/plans/:id', (req, res) => {
  const db = readDb();
  if (!(db.plans || []).some((p) => p.id === req.params.id)) {
    return res.status(404).json({ error: '计划不存在' });
  }
  db.plans = db.plans.filter((p) => p.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

/* 上传 md / html → 解析成计划草稿（不落库，交给前端预览确认） */
const DOC_EXT_RE = /\.(md|markdown|html?|txt)$/i;
const MAX_DOC_SIZE = 2 * 1024 * 1024; // 2MB
const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOC_SIZE, files: 1 },
});

app.post('/api/admin/plans/parse', (req, res) => {
  docUpload.single('file')(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? '文件不能超过 2MB' : `上传失败：${err.message}`;
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: '请选择要上传的文件' });
    const name = req.file.originalname || 'plan.md';
    if (!DOC_EXT_RE.test(name)) {
      return res.status(400).json({ error: '只支持 .md / .markdown / .html / .txt 文件' });
    }
    const raw = req.file.buffer.toString('utf-8');
    if (!raw.trim()) return res.status(400).json({ error: '文件内容为空' });
    try {
      const category = PLAN_CATEGORIES.has(req.body && req.body.category)
        ? req.body.category
        : undefined;
      const plan = parsePlanDocument(raw, name, { id: '', category });
      plan.id = '';
      res.json({ plan, filename: name, size: req.file.size });
    } catch (e) {
      res.status(500).json({ error: `解析失败：${e.message}` });
    }
  });
});

/* 一次性把前端内置计划导入数据库（首次启用后台管理时用） */
app.post('/api/admin/plans/import-builtin', (req, res) => {
  const incoming = Array.isArray(req.body && req.body.plans) ? req.body.plans : [];
  if (!incoming.length) return res.status(400).json({ error: '没有可导入的数据' });
  const db = readDb();
  if (!db.plans) db.plans = [];
  let added = 0;
  let skipped = 0;
  for (const raw of incoming) {
    const { plan } = sanitizePlan(raw || {});
    if (!plan.title) {
      skipped++;
      continue;
    }
    plan.id = raw && raw.id ? String(raw.id).slice(0, 60) : nextId('p');
    if (db.plans.some((p) => p.id === plan.id)) {
      skipped++;
      continue;
    }
    plan.visible = true;
    plan.sort = db.plans.length;
    db.plans.push(plan);
    added++;
  }
  saveDb(db);
  res.json({ ok: true, added, skipped, total: db.plans.length });
});

/* ---------------- 兜底 ---------------- */

app.use('/api', (_req, res) => {
  res.status(404).json({ error: '接口不存在' });
});

/* ---------------- 生产静态站点 ---------------- */
// 单端口部署：同一进程既提供 /api，也提供前端构建产物。
// 本地跑用 web/dist，部署包前端在 client/；自动探测两种布局，避免部署后首页 404。
const CLIENT_DIST = [
  path.join(__dirname, '..', '..', 'web', 'dist'),
  path.join(__dirname, '..', '..', 'client'),
].find((p) => fs.existsSync(path.join(p, 'index.html'))) || path.join(__dirname, '..', '..', 'web', 'dist');
if (fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
  // 注入脚本：网关会改写 Authorization 头，前端 token 需改走 query；
  // 同时给 /api 请求带上当前分享码，确保沙箱网关放行。只读 HTML，不改前端源码。
  const inject = `<script>(function(){try{var m=location.search.match(/[?&]sharecode=([^&]+)/);var code=m?decodeURIComponent(m[1]):'';function add(u){if(typeof u!=='string'||u.charAt(0)!=='/')return u;try{var extra=[];if(code&&u.indexOf('sharecode=')<0)extra.push('sharecode='+encodeURIComponent(code));if(u.indexOf('/api/admin/')===0){var t=null;try{t=localStorage.getItem('admin_token');}catch(e){}if(t&&u.indexOf('admin_token=')<0)extra.push('admin_token='+encodeURIComponent(t));}if(!extra.length)return u;return u+(u.indexOf('?')>=0?'&':'?')+extra.join('&');}catch(e){return u;}}var X=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(){arguments[1]=add(arguments[1]);return X.apply(this,arguments);};var F=window.fetch;window.fetch=function(i,o){if(typeof i==='string')i=add(i);return F.call(this,i,o);};}catch(e){}})();<\/script>`;
  const indexPath = path.join(CLIENT_DIST, 'index.html');
  let injectedHtml = '';
  try {
    const raw = fs.readFileSync(indexPath, 'utf8');
    injectedHtml = raw.includes('</head>') ? raw.replace('</head>', inject + '</head>') : inject + raw;
  } catch { injectedHtml = ''; }

  app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  // Vue Router history 模式：非 API 的 GET 全部回落到 index.html
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    if (injectedHtml) return res.type('html').set('Cache-Control', 'no-cache').send(injectedHtml);
    res.sendFile(indexPath);
  });
  console.log(`[startup] 已启用前端静态站点：${CLIENT_DIST}${injectedHtml ? '（已注入 API 分享码/token 脚本）' : ''}`);
}

// 统一错误处理（body-parser 解析错误 → 400，其余 → 500）
app.use((err, _req, res, _next) => {
  const status = err.statusCode || err.status || 500;
  if (status >= 500) console.error('[error]', err.message);
  res
    .status(status)
    .json({ error: status >= 500 ? '服务器内部错误' : '请求体格式有误' });
});


// 启动时自动给缺失 id 的 navLinks 补 id
const _startupDb = readDb();
let _fixedNavLinks = 0;
if (_startupDb.navLinks && _startupDb.navLinks.some((l) => !l.id)) {
  _startupDb.navLinks = _startupDb.navLinks.map((l) => {
    if (l.id) return l;
    _fixedNavLinks++;
    return { ...l, id: nextId('NL') };
  });
  saveDb(_startupDb);
  console.log(`[startup] 自动为 ${_fixedNavLinks} 条导航链接补齐 id`);
}
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`个人网站 API 服务已启动：http://localhost:${PORT}`);
  console.log(`数据文件：${require('./store').DB_FILE}`);
});
