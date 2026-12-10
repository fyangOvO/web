'use strict';

/**
 * 通用影視解析：貼上播放頁 / 劇集目錄頁網址，辨識站點架構並提取媒體地址。
 *
 * 不含任何站點規則，也不代理視頻流 —— 只回傳地址元數據（url / type / episodes），
 * 由前端 hls.js 或原生 <video> 直接播放，能否播放取決於來源 CDN 與瀏覽器網路。
 *
 * 辨識順序（逐層兜底）：
 *   1. 直接就是媒體地址（.mp4/.m3u8/.mpd/.flv 或回傳 m3u8 清單）→ 單集
 *   2. 靜態 HTML 提取：<video src> / <source src> / JS 變數 / player_aaaa / $ 前綴 / 全文 URL
 *   3. iframe 嵌套：逐層進入播放器子頁（最多兩層）
 *   4. 各 CMS 播放接口兜底（蘋果 CMS / 飛飛 / 海洋的 /api.php/vod/play 等路徑變體）
 *
 * 抓不到的情形：由 JS 動態請求接口生成、帶簽名、加密 HLS 或 DRM 的地址，
 * 通用解析無法處理，需要按站定制。
 *
 * 安全：所有出站請求都先過 assertPublicHost（拒絕本機/內網/憑證式地址），
 * 手動跟隨重定向且每跳重新校驗，限制連接埠、回應大小與逾時。
 */
const cheerio = require('cheerio');
const legado = require('./legado');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/** 允許的出站連接埠：只放常見 Web 埠，降低被當成內網探測器的風險 */
const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

const FETCH_TIMEOUT = 15_000;
const MAX_BODY = 3_000_000;
const MAX_REDIRECTS = 3;
const CACHE_TTL = 120_000;
const MAX_EPISODES = 200;

const MEDIA_RE = /\.(mp4|m3u8|mpd|flv|mkv|webm|mov|ts)(?:[?#]|$)/i;

const cache = new Map();

/* ---------------- 工具 ---------------- */

function decodeEntities(input) {
  return String(input == null ? '' : input)
    .replace(/\\\//g, '/')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u003A/gi, ':')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ');
}

function stripTags(input) {
  return decodeEntities(String(input || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

/** 把相對地址還原成絕對地址（含 //host/path 與 ../ 消解） */
function absolutize(raw, base) {
  const value = decodeEntities(String(raw == null ? '' : raw))
    .trim()
    .replace(/^["']+/, '')
    .replace(/^\\+/, '')
    .replace(/["'\\,;)\]]+$/, '');
  if (!value) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    // data:/blob:/javascript: 一律拒絕
    return /^https?:/i.test(value) ? value : '';
  }
  try { return new URL(value, base).href; } catch { return ''; }
}

function mediaType(url) {
  if (/\.m3u8(?:[?#]|$)/i.test(url)) return 'm3u8';
  if (/\.mpd(?:[?#]|$)/i.test(url)) return 'mpd';
  if (/\.flv(?:[?#]|$)/i.test(url)) return 'flv';
  if (/\.(mp4|webm|mov|mkv|ts)(?:[?#]|$)/i.test(url)) return 'mp4';
  return 'unknown';
}

function looksLikeMediaUrl(url) {
  return MEDIA_RE.test(String(url || ''));
}

/** 廣告 / 統計 / 佔位圖等明顯非媒體地址，直接排除 */
function looksLikeNoise(url) {
  return /(?:^|\/\/)(?:[\w.-]*\.)?(?:doubleclick|googlesyndication|google-analytics|googletagmanager)\./i.test(url)
    || /[?&](?:utm_|gclid|fbclid)/i.test(url)
    || /\.(?:gif|png|jpe?g|webp|svg|ico|css|js)(?:[?#]|$)/i.test(url);
}

function validateTarget(raw) {
  let parsed;
  try { parsed = new URL(String(raw || '').trim()); } catch { throw new Error('網址無效'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('只接受 HTTP(S) 網址');
  if (parsed.username || parsed.password) throw new Error('網址不能帶帳號密碼');
  if (!ALLOWED_PORTS.has(parsed.port)) throw new Error(`不支援的連接埠 ${parsed.port}，只接受 80/443/8080/8443`);
  return parsed;
}

/**
 * 帶 SSRF 防護的抓取：每一跳都重新校驗主機是否為公網地址。
 * 只讀取文本（HTML / JSON / m3u8 清單），不抓二進位媒體流。
 */
async function safeFetch(rawUrl) {
  let current = validateTarget(rawUrl).href;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await legado.assertPublicHost(current);
    let response;
    try {
      response = await fetch(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml,application/json,application/x-mpegurl,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      });
    } catch (error) {
      // 逾時 / DNS / TLS 憑證 / 連線被重置：給出可讀的原因，不要把 "fetch failed" 直接丟給前端
      if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new Error(`來源回應逾時（${FETCH_TIMEOUT / 1000} 秒），該站可能較慢或屏蔽了伺服器請求`);
      }
      const cause = error && error.cause && (error.cause.code || error.cause.message);
      throw new Error(`無法連線來源${cause ? `（${cause}）` : ''}，該站可能屏蔽了伺服器請求或憑證異常`);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`來源回傳 ${response.status} 但沒有跳轉地址`);
      const next = absolutize(location, current);
      if (!next) throw new Error('來源跳轉地址無效');
      current = next;
      continue;
    }

    if (!response.ok) throw new Error(`來源回應 HTTP ${response.status}`);

    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    const body = (await response.text()).slice(0, MAX_BODY);
    return { url: current, contentType, text: body, status: response.status };
  }
  throw new Error('來源跳轉次數過多');
}

/* ---------------- 站點架構辨識 ---------------- */

const STACKS = [
  ['蘋果CMS / MACCMS', /player_aaaa|player_json|mac_player|vod_play_url|api\.php\/vod\/play|\/nf-play\/|\/nf-detail\//i],
  ['飛飛CMS / DPlayer', /feifei|飛飛|ff_?player|ckplayer|dplayer/i],
  ['海洋CMS / 通用', /seacms|海洋|var\s+urls\s*=|\/play\/\d+-\d+-\d+/i],
  ['iframe 嵌套', /<iframe[^>]+src\s*=\s*["'][^"']+["']/i],
  ['直鏈頁面', /\.(?:mp4|m3u8|mpd|flv)(?:[?#]|["'<\s]|$)/i],
];

function detectStack(html, url) {
  const haystack = `${html} ${url}`;
  for (const [label, pattern] of STACKS) if (pattern.test(haystack)) return label;
  return '未識別 / 動態載入';
}

/* ---------------- 媒體地址提取 ---------------- */

/**
 * 解析蘋果 CMS 的 player_aaaa 配置塊。
 *
 * 這個對象是 JSON，`url` 字段可能被站點二次編碼：
 *   encrypt=0 → 明文地址
 *   encrypt=1 → 僅 URL 編碼（%68%74…）
 *   encrypt=2 → base64 之後再 URL 編碼（先 base64 解，再 decodeURIComponent）
 * 用平衡括號提取，避免 split('</script>') 在別的頁面被截斷。
 */
function decodePlayerAaaa(html) {
  const text = String(html || '');
  const marker = text.indexOf('var player_aaaa=');
  if (marker < 0) return null;
  const start = text.indexOf('{', marker);
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end < 0) return null;

  let data;
  try { data = JSON.parse(text.slice(start, end + 1)); } catch { return null; }
  if (!data || typeof data !== 'object') return null;

  let url = String(data.url || '');
  if (!url) return null;

  const encrypt = Number(data.encrypt || 0);
  if (encrypt === 2) {
    try {
      const decoded = Buffer.from(url.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf8');
      try { url = decodeURIComponent(decoded); } catch { url = decoded; }
    } catch { /* 解不開就保留原值，交給後面的評分邏輯 */ }
  } else if (encrypt === 1) {
    try { url = decodeURIComponent(url); } catch { /* 保留原值 */ }
  }

  url = url.replace(/\\\//g, '/').trim();
  if (!/^https?:\/\//i.test(url) && !/^\/\//.test(url) && !/^\//.test(url)) return null;
  return { url, from: String(data.from || ''), encrypt };
}

/**
 * 從靜態 HTML 裡找播放地址，按可信度打分。
 * 分數 = 來源位置權重 ×10 + 格式加成（m3u8/mpd > mp4 > 其他）。
 */
function extractMedia(html, baseUrl) {
  const text = decodeEntities(html);
  const found = new Map();

  function add(raw, score) {
    const url = absolutize(raw, baseUrl);
    if (!url || !/^https?:/i.test(url)) return;
    if (!looksLikeMediaUrl(url) || looksLikeNoise(url)) return;
    const type = mediaType(url);
    const bonus = type === 'm3u8' || type === 'mpd' ? 3 : type === 'mp4' ? 2 : 1;
    const rank = score * 10 + bonus;
    const prev = found.get(url);
    if (!prev || prev.rank < rank) found.set(url, { url, type, rank });
  }

  // 0. 蘋果 CMS 的 player_aaaa（含 encrypt 1/2 解碼），優先級最高
  const player = decodePlayerAaaa(text);
  if (player) add(player.url, 8);

  // 1. <video src> / <source src>
  for (const re of [/<video\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi, /<source\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi]) {
    let m;
    while ((m = re.exec(text))) add(m[1], 5);
  }

  // 2. player_aaaa / player_json / mac_player 等 CMS 播放器配置塊
  const playerRe = /(?:player_aaaa|player_json|mac_player|playerConfig|playlist|vod_play_url|playData)\s*=\s*['"]?([\s\S]{0,4000}?)['"]?\s*[;\n]/gi;
  let pm;
  while ((pm = playerRe.exec(text))) {
    const block = pm[1];
    const hit = block.match(/"?url"?\s*[:=]\s*["']([^"']{6,800})["']/i)
      || block.match(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4|mpd|flv)[^\s"'<>]*/i);
    if (hit) add(hit[1] || hit[0], 6);
  }

  // 3. $ 開頭的二次解析標記：$https://… 或 $/path/x.m3u8
  const dollarRe = /\$\s*(https?:\/\/[^\s"'<>\\]+|\/[^\s"'<>\\]*\.(?:m3u8|mp4|mpd|flv)[^\s"'<>\\]*)/gi;
  let dm;
  while ((dm = dollarRe.exec(text))) add(dm[1], 5);

  // 4. JS 變數 / JSON 欄位
  const varRe = /(?:["']?)(?:url|src|m3u8|playurl|play_url|playUrl|video_url|videoUrl|source|file|href)(?:["']?)\s*[:=]\s*["']([^"']{6,800})["']/gi;
  let vm2;
  while ((vm2 = varRe.exec(text))) add(vm2[1], 4);

  // 5. 全文任意媒體 URL
  const anyRe = /(?:https?:\/\/|\/\/)[^\s"'<>\\]+/gi;
  let am;
  while ((am = anyRe.exec(text))) add(am[0], 3);

  if (!found.size) return null;
  return [...found.values()].sort((a, b) => b.rank - a.rank)[0];
}

/* ---------------- 分集偵測 ---------------- */

const STRONG_EPISODE_TEXT = /(?:第\s*\d+\s*[集話话期回]|^EP\s*\d+|^P\d+$|^\d{1,3}$|^[\d\-]+集$|全集|正片)/i;
/** 明確寫出集數的標籤（第01集 / EP01 / P01），用來在同集多來源裡挑標籤最清楚的一組 */
const EXPLICIT_EPISODE_TEXT = /(?:第\s*\d+\s*[集話话期回]|^EP\s*\d+|^P\d+$|^[\d\-]+集$)/i;
const EPISODE_URL_HINT = /(?:\/play|\/vodplay|\/watch|\/episode|[?&](?:ep|episode|play|v|sid)=|\/ep\d|_\d+\.html|-\d+\.html)/i;

/**
 * 分集判定（對應原書源的「自動」模式）：
 * 先把候選連結按「網址形狀」分桶（數字段換成 #），取條數最多的那一桶，
 * 再要求這桶本身像劇集列表（標籤多數帶數字、或標籤有共同前綴）才拆成多集。
 * 這樣「/vod-type-id-1-pg-1.html」這種導航連結即使命中網址特徵也不會被當成劇集。
 */
function detectEpisodes(html, baseUrl) {
  const $ = cheerio.load(html);
  const candidates = [];
  const seen = new Set();

  $('a[href]').each((_, node) => {
    if (candidates.length >= MAX_EPISODES * 2) return false;
    const href = absolutize($(node).attr('href'), baseUrl);
    if (!href || !/^https?:/i.test(href) || seen.has(href)) return;
    const label = stripTags($(node).text()).slice(0, 60);
    if (!label) return;
    if (!(STRONG_EPISODE_TEXT.test(label) || EPISODE_URL_HINT.test(href))) return;
    seen.add(href);
    candidates.push({ label, pageUrl: href });
  });

  if (candidates.length < 2) return [];

  // 按網址形狀分桶，避免把側邊欄/導航/相關推薦混進劇集
  const buckets = new Map();
  for (const item of candidates) {
    const signature = item.pageUrl.replace(/\d+/g, '#');
    if (!buckets.has(signature)) buckets.set(signature, []);
    buckets.get(signature).push(item);
  }

  /**
   * 標籤像不像集數：帶數字，或有共同前綴（如「正片」「預告」）。
   * 「第01集 / EP01 / P1」這類明確寫法額外加分，讓同集多來源裡
   * 標籤最清楚的那一組勝出（而不是只標「1」「2」的那組）。
   */
  function episodeScore(group) {
    if (group.length < 2) return -1;
    const withDigit = group.filter((item) => /\d/.test(item.label)).length;
    const explicit = group.filter((item) => EXPLICIT_EPISODE_TEXT.test(item.label)).length;
    const prefix = group.reduce((acc, item) => {
      let i = 0;
      while (i < acc.length && i < item.label.length && acc[i] === item.label[i]) i += 1;
      return acc.slice(0, i);
    }, group[0].label);
    const looksLike = withDigit / group.length >= 0.6 || (prefix.length >= 2 && group.length >= 3);
    if (!looksLike) return -1;
    return group.length + explicit * 2;
  }

  let best = [];
  let bestScore = -1;
  for (const group of buckets.values()) {
    const score = episodeScore(group);
    if (score > bestScore || (score === bestScore && score >= 0 && group.length > best.length)) {
      best = group;
      bestScore = score;
    }
  }
  if (best.length < 2 || bestScore < 0) return [];

  /*
   * 同一桶裡可能混著「同一集的多個播放來源」。
   * 例如蘋果 CMS 的 /vodplay/{id}-{sid}-{nid}.html：sid 是來源、nid 才是集數，
   * 三個來源各 10 集會讓桶裡出現 30 條、標籤從「1」跳到「第01集」。
   * 這裡再按「最後一段數字」細分，取集數最完整的那一組（同集的其他來源留給
   * resolveViaSiblingSources 在解析階段兜底）。
   */
  const subGroups = new Map();
  for (const item of best) {
    const signature = item.pageUrl.replace(/(\d+)(?![\s\S]*\d)/, '#');
    if (!subGroups.has(signature)) subGroups.set(signature, []);
    subGroups.get(signature).push(item);
  }
  if (subGroups.size > 1) {
    let pick = best;
    let pickScore = -1;
    for (const group of subGroups.values()) {
      const score = episodeScore(group);
      if (score > pickScore || (score === pickScore && group.length > pick.length)) {
        pick = group;
        pickScore = score;
      }
    }
    if (pickScore >= 0 && pick.length >= 2) best = pick;
  }

  return best.slice(0, MAX_EPISODES);
}

/**
 * 收集詳情頁上的「播放頁」連結。
 *
 * 電影類條目沒有分集，但詳情頁會掛多個播放頁，標籤是「1080P / 4K / 原聲版 / 正片」
 * 這種版本或線路名（不是集數）。分集判定會（正確地）把它們排除掉，
 * 但如果不另外收一份，詳情頁就完全解析不出東西。
 */
function detectPlayLinks(html, baseUrl) {
  const $ = cheerio.load(html);
  let origin = '';
  try { origin = new URL(baseUrl).origin; } catch { return []; }

  const out = [];
  const seen = new Set([baseUrl]);
  $('a[href]').each((_, node) => {
    if (out.length >= MAX_EPISODES) return false;
    const href = absolutize($(node).attr('href'), baseUrl);
    if (!href || !/^https?:/i.test(href) || seen.has(href)) return;
    if (!/\/vodplay\/|\/play\/|\/watch\//i.test(href)) return;
    try { if (new URL(href).origin !== origin) return; } catch { return; }
    const label = stripTags($(node).text()).replace(/\s+/g, ' ').trim().slice(0, 40) || '線路';
    seen.add(href);
    out.push({ label, pageUrl: href });
  });
  return out;
}

/**
 * 探一下媒體地址還活著沒有。
 *
 * 這些聚合站會把早已失效的來源（主機連不上、憑證過期、回 404）一直掛在頁面上，
 * 靜態提取能拿到地址、但播放器一放就死。與其把死地址丟給前端，不如在這裡
 * 花幾秒探一次，死了就換下一個來源。
 *
 * 只拿前 512 bytes，不會下載整個片源；逾時壓到 4 秒，因為這一步擋在
 * 使用者點擊之後，拖太久比偶爾放行一個死地址更難受。
 */
const MEDIA_ALIVE_TTL = 10 * 60 * 1000;
const MEDIA_ALIVE_TIMEOUT = 3000;
const mediaAliveCache = new Map();

async function mediaAlive(url) {
  const cached = mediaAliveCache.get(url);
  if (cached && Date.now() - cached.time < MEDIA_ALIVE_TTL) return cached.ok;

  let ok = false;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': UA, Range: 'bytes=0-511' },
      signal: AbortSignal.timeout(MEDIA_ALIVE_TIMEOUT),
      redirect: 'follow',
    });
    // 2xx / 206 才算活著；403 是防盜鏈、404 是沒了，都當死
    ok = res.ok;
    if (ok && /mpegurl/i.test(res.headers.get('content-type') || '')) {
      // 有些站點回 200 但內容是錯誤頁，確認真的是 m3u8 清單
      const text = (await res.text()).slice(0, 200);
      ok = text.includes('#EXTM3U');
    }
    try { await res.body?.cancel(); } catch { /* 已讀完 */ }
  } catch {
    ok = false;
  }

  mediaAliveCache.set(url, { ok, time: Date.now() });
  if (mediaAliveCache.size > 300) mediaAliveCache.delete(mediaAliveCache.keys().next().value);
  return ok;
}

/* ---------------- 各 CMS 播放接口兜底 ---------------- */

const CMS_ENDPOINTS = [
  '/api.php/vod/play/id/{id}/sid/{sid}/nid/{nid}.html',
  '/api.php/vod/play/id/{id}/sid/{sid}/nid/{nid}',
  '/index.php/vod/play/id/{id}/sid/{sid}/nid/{nid}.html',
  '/index.php?m=vod-play-id-{id}-sid-{sid}-nid-{nid}.html',
  '/play/{id}-{sid}-{nid}.html',
  '/vodplay/{id}-{sid}-{nid}.html',
];

async function resolveViaCmsApi(pageUrl) {
  let origin;
  let ids;
  try {
    const parsed = new URL(pageUrl);
    origin = parsed.origin;
    ids = parsed.pathname.match(/\/(\d+)-(\d+)-(\d+)\.html?$/i);
    if (!ids) {
      const id = parsed.searchParams.get('id');
      const sid = parsed.searchParams.get('sid');
      const nid = parsed.searchParams.get('nid');
      if (id && sid && nid) ids = [null, id, sid, nid];
    }
  } catch { return null; }
  if (!ids) return null;

  const [, id, sid, nid] = ids;
  for (const template of CMS_ENDPOINTS) {
    const path = template.replace('{id}', id).replace('{sid}', sid).replace('{nid}', nid);
    try {
      const page = await safeFetch(origin + path);
      const hit = extractMedia(page.text, page.url);
      if (hit) return hit;
    } catch { /* 該接口不存在就試下一個 */ }
  }
  return null;
}

async function resolveViaIframe(html, baseUrl) {
  const $ = cheerio.load(html);
  const frames = [];
  $('iframe[src]').each((_, node) => {
    const src = absolutize($(node).attr('src'), baseUrl);
    if (src && /^https?:/i.test(src) && !frames.includes(src)) frames.push(src);
  });

  for (const frameUrl of frames.slice(0, 3)) {
    let page;
    try { page = await safeFetch(frameUrl); } catch { continue; }
    const hit = extractMedia(page.text, page.url);
    if (hit) return hit;

    // 第二層：播放器子頁裡再套一層 iframe
    const $inner = cheerio.load(page.text);
    const nested = [];
    $inner('iframe[src]').each((_, node) => {
      const src = absolutize($inner(node).attr('src'), page.url);
      if (src && /^https?:/i.test(src) && src !== page.url) nested.push(src);
    });
    for (const innerUrl of nested.slice(0, 2)) {
      try {
        const inner = await safeFetch(innerUrl);
        const innerHit = extractMedia(inner.text, inner.url);
        if (innerHit) return innerHit;
      } catch { /* 內層取不到就跳過 */ }
    }
  }
  return null;
}

/**
 * 同一集多線路兜底。
 *
 * 很多蘋果 CMS 站點把同一集掛在多個來源（sid=1/2/3…）上，各來源的加密方式不同：
 * 有的站自研加密（解不開），有的只是標準 base64，有的乾脆是明文。
 * 當前 sid 解不出可播放地址時，換 sid 再試，通常第二、三條就是標準 HLS。
 *
 * 只換 sid、不動 nid，因此拿到的仍是「同一集的另一個來源」，不會跳集。
 */
async function resolveViaSiblingSources(pageUrl) {
  let origin;
  let match;
  try {
    const parsed = new URL(pageUrl);
    origin = parsed.origin;
    match = parsed.pathname.match(/\/(\d+)-(\d+)-(\d+)\.html?$/i);
  } catch { return null; }
  if (!match) return null;

  const [, id, sid, nid] = match;
  const currentSid = Number(sid);

  // 最多試 3 個 sid：站點通常只有 2-3 個來源，逐個試到第 6 個會拖長等待
  let tried = 0;
  for (let nextSid = 1; nextSid <= 6 && tried < 3; nextSid += 1) {
    if (nextSid === currentSid) continue;
    tried += 1;
    let page;
    try {
      page = await safeFetch(`${origin}/vodplay/${id}-${nextSid}-${nid}.html`);
    } catch { continue; }
    // 該 sid 不存在時站點多半回列表頁或 404 頁，靜態提取自然取不到
    const hit = extractMedia(page.text, page.url);
    if (hit) return hit;
  }
  return null;
}

/* ---------------- 對外接口 ---------------- */

/* 站點名／宣傳語的特徵詞，用來把導航欄、頁尾的噪音標題排掉 */
const TITLE_NOISE = /(奈飞工厂|奈飛工廠|NetflixGC|致力于|致力於|免费提供|免費提供|流媒体|流媒體|播放平台|在线观看|線上看|高清影视|高清影視|永久域名|最新地址)/i;

/**
 * 把站點標題收斂成作品名。
 *
 * 蘋果 CMS 的 <title> 通常是「站名+分類-《作品》HD - 站名-一大段宣傳語」這種拼接，
 * 直接顯示會佔滿版面。優先取頁面裡乾淨的標題節點，再退回《》提取，最後才清洗。
 */
function cleanTitle(raw) {
  const text = stripTags(raw).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  // 《作品名》是最可靠的片段，先抽出來
  const quoted = text.match(/《([^》]{1,60})》/);
  if (quoted) return quoted[1].trim();
  // 沒有書名號就按分隔符切，取第一段
  const seg = text.split(/\s*[-|–—_]\s*/)[0].trim();
  return (seg || text).slice(0, 60);
}

function pageTitle(html, url) {
  const $ = cheerio.load(html);

  const og = String($('meta[property="og:title"]').attr('content') || '').trim();
  if (og && !TITLE_NOISE.test(og)) return cleanTitle(og) || og.slice(0, 120);

  // 作品名在蘋果 CMS 模板裡幾乎都落在 .slide-info-title / .detail-info 的標題節點
  const candidates = [
    ...$('.slide-info-title, .detail-info h3, .detail-info h1, .vod-detail h3, h1, h3')
      .map((_, el) => stripTags($(el).text()).replace(/\s+/g, ' ').trim())
      .get(),
  ];
  for (const text of candidates) {
    if (!text || text.length > 60 || TITLE_NOISE.test(text)) continue;
    return text;
  }

  const title = cleanTitle($('title').first().text());
  if (title) return title;
  try { return new URL(url).hostname; } catch { return '影片'; }
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < CACHE_TTL) return hit.value;
  if (hit) cache.delete(key);
  return null;
}

function cacheSet(key, value) {
  cache.set(key, { time: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
}

/**
 * 解析一個播放頁 / 目錄頁。
 * 回傳 { url, type, title, stack, episodes, note }：
 *   url      可播放的媒體地址（取不到時為空字串）
 *   episodes 多集時的分集清單；單集時為空陣列
 *   stack    辨識到的站點架構，方便前端顯示與排錯
 */
async function parse(rawUrl) {
  const target = validateTarget(rawUrl);
  const key = target.href;
  const cached = cacheGet(key);
  if (cached) return cached;

  // 1. 本身就是媒體地址：服務端不會去抓它，但仍要拒絕內網地址，
  //    避免這個端點被當成「把任意內網 URL 包裝成可播放地址」的跳板。
  if (looksLikeMediaUrl(key)) {
    await legado.assertPublicHost(key);
    const result = { url: key, type: mediaType(key), title: '', stack: '直鏈地址', episodes: [], note: '' };
    cacheSet(key, result);
    return result;
  }

  // 2. 抓頁面
  const page = await safeFetch(key);

  // 來源直接回傳 m3u8 清單
  if (/mpegurl/i.test(page.contentType) || /^#EXTM3U/.test(page.text.trim())) {
    const result = { url: page.url, type: 'm3u8', title: '', stack: 'HLS 清單', episodes: [], note: '' };
    cacheSet(key, result);
    return result;
  }

  const stack = detectStack(page.text, page.url);
  const episodes = detectEpisodes(page.text, page.url);
  // 電影類沒有分集，但詳情頁會掛多個播放頁（1080P / 4K / 原聲版…），另外收一份
  const sources = episodes.length ? [] : detectPlayLinks(page.text, page.url);
  const title = pageTitle(page.text, page.url);

  // 3. 靜態提取 → 同集其他來源 → iframe → CMS 接口，逐層兜底。
  //    每層拿到的地址都先探一次活著沒有：這些聚合站會把早已失效的來源一直掛在頁面上。
  let hit = extractMedia(page.text, page.url);
  let note = '';
  if (hit && !(await mediaAlive(hit.url))) hit = null;

  if (!hit) {
    hit = await resolveViaSiblingSources(page.url);
    if (hit && !(await mediaAlive(hit.url))) hit = null;
    if (!hit) hit = await resolveViaIframe(page.text, page.url);
    if (hit && !(await mediaAlive(hit.url))) hit = null;
    if (!hit) hit = await resolveViaCmsApi(page.url);
    if (hit && !(await mediaAlive(hit.url))) hit = null;
    if (!hit) note = `未找到播放地址（辨識為 ${stack}）。該站可能由 JS 動態生成或動態鑑權，通用解析無法處理。`;
  }

  // 4. 貼的是劇集目錄頁 / 電影詳情頁：順手把第一集（或第一條線路）也解掉，
  //    省掉前端再發一次請求（前端連續兩次請求會被節流擋下，體驗上像失敗）。
  //    第一集的上游主機死了就往下試，最多試 2 個：這一步擋在使用者點擊之後，
  //    逐個試到第 3 個會讓一次請求拖到十幾秒。
  let resolvedStack = stack;
  let startIndex = 0;
  if (!hit) {
    const pages = (episodes.length ? episodes : sources).slice(0, 2);
    for (let i = 0; i < pages.length; i += 1) {
      try {
        const child = await parse(pages[i].pageUrl);
        if (child.url && (await mediaAlive(child.url))) {
          hit = { url: child.url, type: child.type };
          // 目錄頁本身通常沒有播放器，架構標籤要用子頁面的辨識結果才有意義
          resolvedStack = child.stack;
          startIndex = i;
          note = '';
          break;
        }
      } catch { /* 這個子頁解不出就試下一個 */ }
    }
  }

  const result = {
    url: hit ? hit.url : '',
    type: hit ? hit.type : 'unknown',
    title,
    stack: resolvedStack,
    episodes,
    sources,
    /** 目錄頁順手解出來的是第幾集（或第幾條線路），前端用來高亮；沒有時為 0 */
    startIndex,
    note,
  };
  cacheSet(key, result);
  return result;
}

/* ---------------- 頻率限制 ---------------- */

const lastCall = new Map();
const MIN_INTERVAL = 1200;

/** 每個 IP 最短間隔，避免這個端點被當成通用爬蟲/探測器 */
function throttle(key) {
  const now = Date.now();
  const prev = lastCall.get(key) || 0;
  if (now - prev < MIN_INTERVAL) {
    const error = new Error(`操作過於頻繁，請 ${Math.ceil((MIN_INTERVAL - (now - prev)) / 1000)} 秒後再試`);
    error.status = 429;
    throw error;
  }
  lastCall.set(key, now);
  if (lastCall.size > 500) lastCall.delete(lastCall.keys().next().value);
}

module.exports = { parse, detectStack, extractMedia, detectEpisodes, detectPlayLinks, mediaType, throttle };
