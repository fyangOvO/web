/**
 * 访客统计模块
 * - 前台通过 POST /api/visitor/track 上报三类行为：view(浏览) / click(点击) / watch(观看)
 * - 数据落 db.json.visitorStats：daily(按天) + hourly(24 小时) + logs(明细) + ips + geoCache
 * - 内存聚合 + 节流写盘：点击频率高，直接每次 saveDb 会反复写整个大 db.json 拖慢服务
 * - 限流：同 IP + 同行为有最小间隔，避免脚本刷爆；logs 有总量上限，超出裁剪最旧
 * - 详细信息：UA 解析设备/浏览器/系统，Referer 识别来源，公网 IP 异步查归属地（不阻塞上报）
 */
const { readDb, saveDb } = require('./store');

const MAX_LOGS = 3000;          // 明细上限，防止 db.json 无限膨胀
const MAX_DAILY = 120;          // 按天聚合保留天数
const MAX_IPS = 5000;           // 按 IP 聚合上限
const MAX_GEO = 5000;           // 归属地缓存上限
const FLUSH_MS = 5000;          // 节流写盘间隔
const ACTIONS = new Set(['view', 'click', 'watch']);
const MIN_INTERVAL = { view: 800, click: 250, watch: 1500 };

let cache = null;               // { daily, hourly, logs, ips, geoCache }
let dailyIpSets = {};
let dirty = false;
let timer = null;

function todayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function blankCache() {
  return { daily: {}, hourly: {}, logs: [], ips: {}, geoCache: {} };
}

function load() {
  if (cache) return cache;
  let raw = null;
  try { raw = readDb().visitorStats; } catch (_) { raw = null; }
  cache = blankCache();
  if (raw && typeof raw === 'object') {
    if (raw.daily && typeof raw.daily === 'object') cache.daily = raw.daily;
    if (raw.hourly && typeof raw.hourly === 'object') cache.hourly = raw.hourly;
    if (Array.isArray(raw.logs)) cache.logs = raw.logs.slice(-MAX_LOGS);
    if (raw.ips && typeof raw.ips === 'object') cache.ips = raw.ips;
    if (raw.geoCache && typeof raw.geoCache === 'object') cache.geoCache = raw.geoCache;
  }
  dailyIpSets = {};
  for (const log of cache.logs) {
    const day = typeof log.t === 'number' ? new Date(log.t).toLocaleDateString('sv-SE') : '';
    if (!day || !log.ip) continue;
    (dailyIpSets[day] ||= new Set()).add(log.ip);
  }
  return cache;
}

function persist() {
  if (!dirty || !cache) return;
  try {
    const db = readDb();
    db.visitorStats = {
      daily: cache.daily,
      hourly: cache.hourly,
      logs: cache.logs,
      ips: cache.ips,
      geoCache: cache.geoCache,
      updatedAt: Date.now(),
    };
    saveDb(db);
    dirty = false;
  } catch (e) {
    console.warn('[visitorStats] 写盘失败：', e && e.message);
  }
}

function ensureTimer() {
  if (timer) return;
  timer = setInterval(persist, FLUSH_MS);
  timer.unref && timer.unref();
}

function clientIp(req) {
  const xff = req.headers && req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim().slice(0, 64);
  const ip = (req.ip || (req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  return String(ip).slice(0, 64) || 'unknown';
}

const lastSeen = new Map();
function shouldRecord(ip, action) {
  const key = `${ip}|${action}`;
  const now = Date.now();
  const last = lastSeen.get(key) || 0;
  if (now - last < (MIN_INTERVAL[action] || 500)) return false;
  lastSeen.set(key, now);
  if (lastSeen.size > 20000) {
    const entries = [...lastSeen.entries()].sort((a, b) => a[1] - b[1]);
    for (const [k] of entries.slice(0, 10000)) lastSeen.delete(k);
  }
  return true;
}

function normalizePath(p) {
  const s = String(p || '/');
  return s.split('?')[0].slice(0, 200) || '/';
}

/* ---------------- UA 解析（纯正则，无依赖） ---------------- */
function parseUA(ua) {
  const s = String(ua || '');
  let browser = '其他';
  // 微信/QQ 内置浏览器含 Chrome 字样，须先判断
  if (/MicroMessenger/i.test(s)) browser = '微信';
  else if (/QQ\//i.test(s) || /QQBrowser/i.test(s)) browser = 'QQ浏览器';
  else if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/OPR\//i.test(s) || /Opera/i.test(s)) browser = 'Opera';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';
  else if (/Version\/[\d.]+.*Safari\//i.test(s)) browser = 'Safari';
  else if (/Chrome\//i.test(s)) browser = 'Chrome';
  else if (/MSIE |Trident\//i.test(s)) browser = 'IE';

  let os = '其他';
  if (/Windows NT 10/.test(s)) os = 'Windows 10/11';
  else if (/Windows NT 6\.3/.test(s)) os = 'Windows 8.1';
  else if (/Windows NT 6\.1/.test(s)) os = 'Windows 7';
  else if (/Windows/.test(s)) os = 'Windows';
  else if (/Android/.test(s)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(s)) os = 'iOS';
  else if (/Mac OS X|Macintosh/.test(s)) os = 'macOS';
  else if (/Linux/.test(s)) os = 'Linux';

  let device = '桌面';
  if (/iPad|Tablet/i.test(s)) device = '平板';
  else if (/Mobile|iPhone|Android|Windows Phone/i.test(s)) device = '手机';

  return { browser, os, device };
}

/* ---------------- Referer 来源识别 ---------------- */
const SEARCH_ENGINES = [
  ['baidu', '百度'], ['google.', 'Google'], ['bing', '必应'], ['sogou', '搜狗'],
  ['so.com', '360搜索'], ['duckduckgo', 'DuckDuckGo'], ['yahoo', 'Yahoo'], ['yandex', 'Yandex'],
];
const SOCIAL_SITES = [
  ['weibo', '微博'], ['qq.com', 'QQ'], ['weixin', '微信'], ['douyin', '抖音'],
  ['xiaohongshu', '小红书'], ['zhihu', '知乎'], ['bilibili', 'B站'], ['twitter', 'X'],
];
function parseSource(ref) {
  const s = String(ref || '').trim();
  if (!s) return { type: '直接访问', name: '' };
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    for (const [k, name] of SEARCH_ENGINES) if (host.includes(k)) return { type: '搜索引擎', name };
    for (const [k, name] of SOCIAL_SITES) if (host.includes(k)) return { type: '社交平台', name };
    return { type: '外部链接', name: host.slice(0, 60) };
  } catch (_) {
    return { type: '外部链接', name: s.slice(0, 60) };
  }
}

/* ---------------- IP 归属地（异步查询 + 缓存，不阻塞上报） ---------------- */
function isPublicIp(ip) {
  if (!ip || ip === 'unknown') return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(ip)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return false;
  if (/^(::1|fc|fd|fe80)/i.test(ip)) return false;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
}
const geoPending = new Set();     // 正在查询的 IP，避免重复
const GEO_TIMEOUT = 6000;

async function lookupGeo(ip) {
  if (!isPublicIp(ip)) return;
  load();
  if (cache.geoCache[ip] || geoPending.has(ip)) return;
  geoPending.add(ip);
  // 超时兜底：无论成功失败都要移除 pending
  const timerRef = setTimeout(() => geoPending.delete(ip), GEO_TIMEOUT + 1000);
  timerRef.unref && timerRef.unref();
  try {
    // ipwho.is 免费、无需 key、支持 zh-CN；服务端请求不受浏览器 https 限制
    const ctrl = new AbortController();
    const abortTimer = setTimeout(() => ctrl.abort(), GEO_TIMEOUT);
    abortTimer.unref && abortTimer.unref();
    const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?lang=zh-CN`, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VisitorStats/1.0)' },
    });
    clearTimeout(abortTimer);
    const j = await resp.json();
    if (j && j.success) {
      cache.geoCache[ip] = {
        country: String(j.country || ''),
        region: String(j.region || ''),
        city: String(j.city || ''),
        isp: String((j.connection && j.connection.isp) || ''),
        at: Date.now(),
      };
      // 同步回写 ips 聚合，便于列表直接展示
      if (cache.ips[ip]) cache.ips[ip].geo = cache.geoCache[ip];
      const keys = Object.keys(cache.geoCache);
      if (keys.length > MAX_GEO) {
        const sorted = keys.map((k) => [k, cache.geoCache[k].at || 0]).sort((a, b) => a[1] - b[1]);
        for (const [k] of sorted.slice(0, keys.length - MAX_GEO)) delete cache.geoCache[k];
      }
      dirty = true;
    }
  } catch (_) {
    /* 查询失败静默忽略：归属地属附加信息，不影响统计主流程 */
  } finally {
    geoPending.delete(ip);
  }
}

function geoText(geo) {
  if (!geo) return '';
  return [geo.country, geo.region, geo.city].filter(Boolean).join(' · ');
}

/** 记录一次行为。返回 { recorded, action } */
function track(req, res) {
  const body = req.body || {};
  const action = String(body.action || '');
  if (!ACTIONS.has(action)) return { recorded: false, reason: 'invalid_action' };

  const ip = clientIp(req);
  if (!shouldRecord(ip, action)) return { recorded: false, reason: 'throttled' };

  load();
  ensureTimer();
  const now = Date.now();
  const day = todayKey();
  const path = normalizePath(body.path);
  const device = parseUA(req.headers && req.headers['user-agent']);
  const source = parseSource(req.headers && req.headers.referer);

  const d = (cache.daily[day] ||= { views: 0, clicks: 0, watches: 0, visitors: 0 });
  const field = action === 'view' ? 'views' : action === 'click' ? 'clicks' : 'watches';
  d[field] = (d[field] || 0) + 1;

  // 按小时聚合（24 桶）
  const hour = String(new Date(now).getHours());
  const h = (cache.hourly[hour] ||= { views: 0, clicks: 0, watches: 0 });
  h[field] = (h[field] || 0) + 1;

  (dailyIpSets[day] ||= new Set()).add(ip);
  d.visitors = dailyIpSets[day].size;

  const rec = (cache.ips[ip] ||= {
    first: now, last: now, views: 0, clicks: 0, watches: 0,
    browser: device.browser, os: device.os, device: device.device,
    sourceType: source.type, sourceName: source.name,
  });
  rec.last = now;
  rec[field] = (rec[field] || 0) + 1;
  // 补充首次缺失的设备/来源信息（同一 IP 后续行为可能带更完整 UA）
  if (rec.browser === '其他' && device.browser !== '其他') rec.browser = device.browser;
  if (rec.os === '其他' && device.os !== '其他') rec.os = device.os;
  if (rec.sourceType === '直接访问' && source.type !== '直接访问') {
    rec.sourceType = source.type; rec.sourceName = source.name;
  }

  cache.logs.push({
    t: now, ip, action, path,
    browser: device.browser, os: device.os, device: device.device,
    sourceType: source.type, sourceName: source.name,
  });
  if (cache.logs.length > MAX_LOGS) cache.logs.splice(0, cache.logs.length - MAX_LOGS);

  const days = Object.keys(cache.daily).sort();
  for (const k of days.slice(0, Math.max(0, days.length - MAX_DAILY))) {
    delete cache.daily[k];
    delete dailyIpSets[k];
  }
  const ipKeys = Object.keys(cache.ips);
  if (ipKeys.length > MAX_IPS) {
    const sorted = ipKeys.map((k) => [k, cache.ips[k].last || 0]).sort((a, b) => a[1] - b[1]);
    for (const [k] of sorted.slice(0, ipKeys.length - MAX_IPS)) delete cache.ips[k];
  }

  dirty = true;
  // 异步查归属地：fire-and-forget，绝不 await
  if (isPublicIp(ip) && !cache.geoCache[ip]) void lookupGeo(ip);
  return { recorded: true, action };
}

/** 后台查询：返回聚合结果（IP 默认脱敏，full=true 返回完整） */
function snapshot({ days = 30, full = false, limit = 100 } = {}) {
  load();
  const n = Math.max(1, Math.min(180, Number(days) || 30));
  const dayKeys = Object.keys(cache.daily).sort().slice(-n);
  const series = dayKeys.map((day) => {
    const v = cache.daily[day] || {};
    return {
      day,
      views: Number(v.views) || 0,
      clicks: Number(v.clicks) || 0,
      watches: Number(v.watches) || 0,
      visitors: Number(v.visitors) || 0,
    };
  });

  const totals = series.reduce(
    (a, x) => { a.views += x.views; a.clicks += x.clicks; a.watches += x.watches; return a; },
    { views: 0, clicks: 0, watches: 0 },
  );
  const cutoff = Date.now() - n * 24 * 60 * 60 * 1000;
  const ipSet = new Set();
  for (const log of cache.logs) if (log.t >= cutoff && log.ip) ipSet.add(log.ip);
  totals.visitors = ipSet.size;

  const mask = (ip) => {
    if (full) return ip;
    const parts = String(ip).split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
    return String(ip).slice(0, 3) + '***';
  };

  const topIps = Object.entries(cache.ips)
    .map(([ip, v]) => ({
      ip: mask(ip),
      location: geoText(v.geo || cache.geoCache[ip]),
      isp: (v.geo || cache.geoCache[ip] || {}).isp || '',
      browser: v.browser || '其他',
      os: v.os || '其他',
      device: v.device || '桌面',
      sourceType: v.sourceType || '直接访问',
      sourceName: v.sourceName || '',
      views: Number(v.views) || 0,
      clicks: Number(v.clicks) || 0,
      watches: Number(v.watches) || 0,
      last: Number(v.last) || 0,
    }))
    .sort((a, b) => (b.views + b.clicks + b.watches) - (a.views + a.clicks + a.watches))
    .slice(0, Math.max(1, Math.min(500, Number(limit) || 100)));

  const logs = cache.logs.slice(-200).reverse().map((log) => ({
    t: log.t,
    ip: mask(log.ip),
    location: geoText((cache.ips[log.ip] || {}).geo || cache.geoCache[log.ip]),
    action: log.action,
    path: log.path,
    browser: log.browser || '其他',
    os: log.os || '其他',
    device: log.device || '桌面',
    sourceType: log.sourceType || '直接访问',
    sourceName: log.sourceName || '',
  }));

  // 24 小时时段分布
  const hourly = Array.from({ length: 24 }, (_, i) => {
    const h = cache.hourly[String(i)] || {};
    return {
      hour: i,
      views: Number(h.views) || 0,
      clicks: Number(h.clicks) || 0,
      watches: Number(h.watches) || 0,
    };
  });

  // 分类占比（基于 IP 聚合，按席位去重）
  const tally = (key) => {
    const out = {};
    for (const v of Object.values(cache.ips)) {
      const k = v[key] || (key === 'sourceType' ? '直接访问' : '其他');
      out[k] = (out[k] || 0) + 1;
    }
    return Object.entries(out).map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  };

  // 触发缺失归属地的异步补查（不阻塞本次响应）
  for (const [ip] of Object.entries(cache.ips)) {
    if (isPublicIp(ip) && !cache.geoCache[ip]) void lookupGeo(ip);
  }

  return {
    days: n, series, totals, topIps, logs, hourly,
    breakdown: {
      browser: tally('browser'),
      os: tally('os'),
      device: tally('device'),
      source: tally('sourceType'),
    },
    geoPending: geoPending.size,
    updatedAt: (readDb().visitorStats || {}).updatedAt || 0,
  };
}

/** 清空统计（后台手动重置） */
function reset() {
  cache = blankCache();
  dailyIpSets = {};
  lastSeen.clear();
  dirty = true;
  persist();
  return { ok: true };
}

function shutdown() {
  persist();
  if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { track, snapshot, reset, shutdown, clientIp };
