/**
 * 直播頻道：把公開直播站的目錄與播放地址代理到本站。
 *
 * 上游 API 沒有 CORS 標頭，瀏覽器直連會被擋，所以列表/詳情/聊天都走後端；
 * HLS 清單本身是 `Access-Control-Allow-Origin: *`，前端可以直接拉，不必中轉分片。
 *
 * 這裡只做「看」，不碰任何需要登入的操作（收藏、打賞、發言）。
 */
const { fetch } = require('undici');

const BASE = 'https://zh.virtualtaboo.live';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const FETCH_TIMEOUT = 15_000;
const LIST_TTL = 60_000;
const DETAIL_TTL = 30_000;
const CHAT_TTL = 10_000;
const CACHE_MAX = 200;

const cache = new Map();

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.time > hit.ttl) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value, ttl) {
  cache.set(key, { time: Date.now(), value, ttl });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

/** 同一個 IP 連續請求時排隊，避免把上游打成爬蟲 */
let queue = Promise.resolve();
let lastCall = 0;
const MIN_INTERVAL = 120;

function enqueue(task) {
  const run = queue.then(async () => {
    const wait = MIN_INTERVAL - (Date.now() - lastCall);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return task();
  });
  queue = run.catch(() => {});
  return run;
}

async function getJson(path) {
  return enqueue(async () => {
    const url = path.startsWith('http') ? path : BASE + path;
    let res;
    try {
      res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          Referer: BASE + '/',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      });
    } catch (e) {
      const code = (e.cause && e.cause.code) || e.name;
      throw Object.assign(new Error(`無法連線直播站（${code}），請稍後再試`), { status: 502 });
    }
    const text = await res.text();
    if (!res.ok) {
      throw Object.assign(new Error(`直播站回應 ${res.status}`), { status: 502 });
    }
    try {
      return JSON.parse(text);
    } catch {
      throw Object.assign(new Error('直播站回傳的內容不是 JSON，可能被風控攔截'), { status: 502 });
    }
  });
}

/* ---------------- 分類 ---------------- */

const SECTIONS = [
  { key: 'girls', label: '女主播', emoji: '👩' },
  { key: 'couples', label: '情侶專區', emoji: '💕' },
  { key: 'men', label: '男主播', emoji: '👨' },
  { key: 'trans', label: '跨性別', emoji: '⚧️' },
];

const SORTS = [
  { key: 'stripRanking', label: '在線熱門' },
  { key: 'trending', label: '人氣趨勢' },
];

const GENDER_TAG = {
  female: 'girls',
  male: 'men',
  group: 'couples',
  couples: 'couples',
  maleFemale: 'couples',
  trans: 'trans',
  tranny: 'trans',
};

/* ---------------- 數據整形 ---------------- */

/**
 * 把上游的 model 對象壓成前端需要的欄位。
 * 上游欄位很多（30+），全傳會讓列表體積翻倍，這裡只留卡片和詳情要用的。
 */
function normalizeModel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id;
  if (id == null) return null;

  const username = String(raw.username || '');
  const streamName = String(raw.streamName || id);
  const snapshot = raw.snapshotTimestamp ? String(raw.snapshotTimestamp) : '';

  // 封面優先取直播截圖，沒有截圖才退回預覽圖與頭像
  const cover = snapshot
    ? `https://img.doppiocdn.com/thumbs/${snapshot}/${streamName}_webp`
    : String(raw.previewUrlThumbBig || raw.previewUrl || raw.previewUrlThumbSmall || raw.avatarUrl || '');

  const settings = raw.broadcastSettings || {};

  return {
    id: String(id),
    username,
    cover,
    avatar: String(raw.avatarUrl || ''),
    status: String(raw.status || 'offline'),
    isLive: Boolean(raw.isLive),
    viewers: Number(raw.viewersCount) || 0,
    country: String(raw.country || '').toUpperCase(),
    gender: String(raw.gender || ''),
    isHd: Boolean(raw.isHd),
    isVr: Boolean(raw.isVr),
    isNew: Boolean(raw.isNew),
    isMobile: Boolean(raw.isMobile),
    doPrivate: Boolean(raw.doPrivate),
    doP2p: Boolean(raw.doP2p),
    doSpy: Boolean(raw.doSpy),
    topBestPlace: Number(raw.topBestPlace) || 0,
    width: Number(settings.width) || 0,
    height: Number(settings.height) || 0,
    streamName,
    presets: Array.isArray(raw.presets) ? raw.presets.filter((p) => typeof p === 'string') : [],
    hlsPlaylist: String(raw.hlsPlaylist || ''),
  };
}

/* ---------------- HLS 地址 ---------------- */

/**
 * CDN 線路清單。
 *
 * 上游在 /v3/config/initial 裡給了一組 hlsStreamHosts（A/A1/B/B1/C/C1/…），
 * 同一組後綴常常重複指向同一個域名，去重後才是真正可切的線路。
 * 拿不到配置時退回內建的六條線路。
 */
const FALLBACK_HOSTS = [
  'doppiocdn.media',
  'doppiocdn.net',
  'doppiocdn.org',
  'doppiocdn.live',
  'doppiocdn.com',
];

const HOST_ORDER = ['C', 'C1', 'D', 'D1', 'E', 'E1', 'F', 'F1', 'A', 'A1', 'B', 'B1'];

async function resolveLines() {
  const cached = cacheGet('lines');
  if (cached) return cached;

  let hosts = [];
  try {
    const cfg = await getJson('/api/front/v3/config/initial');
    const map = (cfg && cfg.initial && cfg.initial.common && cfg.initial.common.hlsStreamHosts) || {};
    for (const slot of HOST_ORDER) {
      const host = map[slot];
      if (host && !hosts.includes(host)) hosts.push(host);
    }
  } catch { /* 配置拉不到就用內建清單，不讓整個頁面因此失敗 */ }

  if (!hosts.length) hosts = FALLBACK_HOSTS.slice();

  const lines = hosts.map((host, i) => ({
    key: host,
    label: `線路 ${i + 1}`,
    host,
  }));
  cacheSet('lines', lines, 10 * 60_000);
  return lines;
}

/**
 * 解鎖真正直播流的 pkey。
 *
 * 來源站對匿名訪客預設只發一段 12 秒預告（variant 只有 1 個分片 + #EXT-X-ENDLIST）。
 * master / variant 網址帶上這個 pkey 後，回的就是真實直播（Multiple segments、endlist=false），
 * 不必登入、不必跳轉。這是書源作者提供的通用靜態 key，對所有主播與線路都有效。
 */
const HLS_PKEY = 'bXorqTB5ZhP5FcpX';

/**
 * 組播放地址。
 *
 * 關鍵：`_auto` 這個 master playlist 裡就包含了全部清晰度（source/960p60/960p/480p/240p），
 * 所以切清晰度只要在已載入的清單裡換 level，不必重拉地址，也就沒有中斷。
 * 一定要帶 pkey，否則拿到的是 12 秒預告片而非直播。
 */
function buildPlaylist(host, streamName, preset) {
  return `https://edge-hls.${host}/hls/${streamName}/master/${streamName}_${preset}.m3u8?pkey=${HLS_PKEY}`;
}

/* ---------------- 對外接口 ---------------- */

async function sections() {
  return SECTIONS.map((s) => ({ ...s }));
}

async function sorts() {
  return SORTS.map((s) => ({ ...s }));
}

/**
 * 列表。
 * @param {{section?:string, sort?:string, page?:number, limit?:number}} opts
 */
async function list({ section = 'girls', sort = 'stripRanking', page = 1, limit = 36 } = {}) {
  const primaryTag = SECTIONS.some((s) => s.key === section) ? section : 'girls';
  const sortBy = SORTS.some((s) => s.key === sort) ? sort : 'stripRanking';
  const size = Math.min(Math.max(Number(limit) || 36, 1), 60);
  const offset = Math.max(Number(page) || 1, 1) - 1;
  const key = `list:${primaryTag}:${sortBy}:${offset}:${size}`;

  const cached = cacheGet(key);
  if (cached) return cached;

  const qs = new URLSearchParams({
    removeShows: 'false',
    recInFeatured: 'false',
    limit: String(size),
    offset: String(offset * size),
    primaryTag,
    sortBy,
    userRole: 'user',
    sac: 'true',
  });
  const data = await getJson(`/api/front/models?${qs.toString()}`);
  const models = (Array.isArray(data.models) ? data.models : []).map(normalizeModel).filter(Boolean);

  const result = {
    section: primaryTag,
    sort: sortBy,
    page: offset + 1,
    items: models,
    // 上游一次最多回 60 條，取不滿就代表到底了
    hasMore: models.length >= size,
  };
  cacheSet(key, result, LIST_TTL);
  return result;
}

async function search({ q = '', page = 1, limit = 36 } = {}) {
  const keyword = String(q || '').trim();
  if (!keyword) return { q: '', page: 1, items: [], hasMore: false };

  const size = Math.min(Math.max(Number(limit) || 36, 1), 60);
  const offset = Math.max(Number(page) || 1, 1) - 1;
  const key = `search:${keyword}:${offset}:${size}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const qs = new URLSearchParams({
    query: keyword,
    limit: String(size),
    offset: String(offset * size),
    primaryTag: 'girls',
    uniq: '',
  });
  const data = await getJson(`/api/front/v4/models/search/group/username?${qs.toString()}`);
  const models = (Array.isArray(data.models) ? data.models : []).map(normalizeModel).filter(Boolean);

  const result = { q: keyword, page: offset + 1, items: models, hasMore: models.length >= size };
  cacheSet(key, result, LIST_TTL);
  return result;
}

/**
 * 單個主播詳情 + 可播地址。
 *
 * 同時打 cam（主播資料）、broadcasts（開播狀態與清晰度）、members（在線人數）三個接口，
 * 任何一個失敗都不影響其他欄位，缺的部分留空。
 */
async function detail(modelId) {
  const id = String(modelId || '').trim();
  if (!/^\d{1,20}$/.test(id)) {
    throw Object.assign(new Error('主播 ID 格式不正確'), { status: 400 });
  }

  const key = `detail:${id}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const [camRes, bcRes, memRes] = await Promise.allSettled([
    getJson(`/api/front/v2/models/${id}/cam?timezoneOffset=-480&triggerRequest=loadCam&primaryTag=girls&withRecentShow=1&skipTipMenu=1&uniq=0`),
    getJson(`/api/front/v2/broadcasts/${id}?uniq=0`),
    getJson(`/api/front/v2/models/${id}/members?uniq=0`),
  ]);

  if (camRes.status !== 'fulfilled') {
    throw Object.assign(new Error('查不到這位主播，可能已註銷或 ID 有誤'), { status: 404 });
  }

  const cam = camRes.value || {};
  const user = (cam.user && cam.user.user) || {};
  const camInfo = cam.cam || {};
  const broadcast = (bcRes.status === 'fulfilled' && bcRes.value && bcRes.value.item) || {};

  const status = String(broadcast.status || user.status || 'offline');
  const isLive = Boolean(broadcast.isLive || user.isLive);
  const streamName = String(broadcast.streamName || id);
  const snapshot = broadcast.snapshotTimestamp ? String(broadcast.snapshotTimestamp) : '';

  let viewers = 0;
  if (memRes.status === 'fulfilled' && memRes.value) {
    const m = memRes.value;
    viewers =
      (Number(m.guests) || 0) +
      (Number(m.spies) || 0) +
      (Number(m.invisibles) || 0) +
      (Number(m.greens) || 0) +
      (Number(m.golds) || 0) +
      (Number(m.regulars) || 0);
  }

  // 付費場次（groupShow/p2p）不給高清，上游只給一張模糊的預覽
  const rawPresets = (broadcast.settings && broadcast.settings.presets) || user.presets || [];
  let presets = (Array.isArray(rawPresets) ? rawPresets : []).filter(
    (p) => typeof p === 'string' && !p.includes('blurred'),
  );
  if (status !== 'public') presets = [];
  if (!presets.length && status === 'public') {
    const h = Number((broadcast.settings && broadcast.settings.height) || 0);
    presets = h >= 720 ? ['960p', '480p', '240p'] : ['480p', '240p'];
  }

  const lines = await resolveLines();
  const preset = presets.length ? 'auto' : '160p_blurred';

  const cover = snapshot
    ? `https://img.doppiocdn.com/thumbs/${snapshot}/${streamName}_webp`
    : String(user.avatarUrl || '');

  const tips = ((camInfo.tipMenu && camInfo.tipMenu.settings) || []).map((t) => ({
    activity: String((t && t.activity) || ''),
    price: Number((t && t.price) || 0),
  }));

  const result = {
    id,
    username: String(user.username || ''),
    name: String(user.name || user.username || ''),
    cover,
    avatar: String(user.avatarUrl || ''),
    status,
    isLive,
    viewers,
    country: String(user.country || '').toUpperCase(),
    gender: String(user.gender || ''),
    age: Number(user.age) || 0,
    ethnicity: String(user.ethnicity || ''),
    bodyType: String(user.bodyType || ''),
    hairColor: String(user.hairColor || ''),
    languages: Array.isArray(user.languages) ? user.languages.map(String) : [],
    tags: Array.isArray((cam.user && cam.user.tags) || []) ? (cam.user.tags || []).map(String) : [],
    description: String(user.description || ''),
    topic: String(camInfo.topic || ''),
    topBestPlace: Number(user.topBestPlace) || 0,
    favoritedCount: Number(user.favoritedCount) || 0,
    isHd: Boolean(user.isHd),
    isVr: Boolean(user.isVr),
    isNew: Boolean(user.isNew),
    isMobile: Boolean(user.isMobile),
    doPrivate: Boolean(user.doPrivate),
    doP2p: Boolean(user.doP2p),
    doSpy: Boolean(user.doSpy),
    privateRate: Number(user.privateRate) || 0,
    p2pRate: Number(user.p2pRate) || 0,
    spyRate: Number(user.spyRate) || 0,
    publicRecordingsRate: Number(user.publicRecordingsRate) || 0,
    startedAt: String(broadcast.statusChangedAt || user.statusChangedAt || ''),
    tips,
    // 播放相關
    streamName,
    presets,
    defaultPreset: preset,
    lines,
    playlists: lines.map((l) => ({
      key: l.key,
      label: l.label,
      url: buildPlaylist(l.host, streamName, preset),
    })),
    cover2: String((broadcast.settings && broadcast.settings.cover) || ''),
    width: Number((broadcast.settings && broadcast.settings.width) || 0),
    height: Number((broadcast.settings && broadcast.settings.height) || 0),
  };

  cacheSet(key, result, DETAIL_TTL);
  return result;
}

/**
 * 聊天歷史（唯讀）。
 * 上游只回最近若干條，往前翻要靠分頁參數，這裡先固定拿最近 60 條。
 */
async function chat(modelId, { limit = 60 } = {}) {
  const id = String(modelId || '').trim();
  if (!/^\d{1,20}$/.test(id)) {
    throw Object.assign(new Error('主播 ID 格式不正確'), { status: 400 });
  }

  const size = Math.min(Math.max(Number(limit) || 60, 1), 100);
  const key = `chat:${id}:${size}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const data = await getJson(`/api/front/v2/models/${id}/chat?limit=${size}`);
  const raw = Array.isArray(data.messages) ? data.messages : [];

  const messages = raw
    .map((m) => {
      if (!m || !m.details) return null;
      const user = m.userData || {};
      const base = {
        id: String(m.id || `${m.type}-${Math.random().toString(36).slice(2, 8)}`),
        type: String(m.type || ''),
        username: String(user.username || ''),
        level: Number((user.userRanking && user.userRanking.level) || 0),
        league: String((user.userRanking && user.userRanking.league) || ''),
        isModel: Boolean(user.isModel),
        isAdmin: Boolean(user.isAdmin),
      };
      if (m.type === 'text') return { ...base, text: String(m.details.body || '') };
      if (m.type === 'tip') {
        return { ...base, text: String(m.details.body || ''), amount: Number(m.details.amount) || 0 };
      }
      if (m.type === 'lovense') {
        const d = (m.details.lovenseDetails && m.details.lovenseDetails.detail) || {};
        const owner = (m.details.lovenseDetails && m.details.lovenseDetails.clientUserInfo) || {};
        return {
          ...base,
          username: String(owner.username || base.username),
          text: `${String(d.power || '')} · ${Number(d.time) || 0}s`,
        };
      }
      if (m.type === 'goal') return { ...base, text: String(m.details.description || '') };
      if (m.type === 'newKing') return { ...base, text: '成為新王' };
      return null;
    })
    .filter(Boolean);

  const result = { messages };
  cacheSet(key, result, CHAT_TTL);
  return result;
}

module.exports = { sections, sorts, list, search, detail, chat, SECTIONS, SORTS };
