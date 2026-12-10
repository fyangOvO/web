'use strict';

/**
 * 芒果短剧订阅源适配（发布页 mg1050.cc / mg51.tv → *.mgcf*.cc 真站）。
 *
 * 只实现订阅源中公开、免登录的接口：配置、视频/短剧列表、搜索、详情。
 * 源站 JS 不在服务端执行；AES 参数、HLS 签名与封面解码在这里按源规则实现。
 * 所有出站请求都经过公网地址校验 + 域名白名单，避免把代理当成任意 URL 抓取器。
 */
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const legado = require('./legado');

const PUBLISH_PAGE = 'https://www.mg1050.cc';
const PERMANENT_PAGE = 'https://mg51.tv/';
const DEFAULT_BASE = 'https://crr4kx031.mgcf596b7w.cc';
const KEY = Buffer.from('gFzviOY0zOxVq1cu', 'utf8');
const IV = Buffer.from('ZmA0Osl677UdSrl0', 'utf8');
const SIGN_SECRET = 'wB760Vqpk76oRSVA1TNz/';
const UA = 'Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

const CATEGORIES = [
  { key: 'drama|0|1', label: '短剧·最近更新' },
  { key: 'drama|0|2', label: '短剧·热门榜' },
  { key: 'video|0|1', label: '视频·综合最新' },
  { key: 'video|0|2', label: '视频·综合热门' },
  { key: 'video|0|3', label: '视频·综合排行' },
  { key: 'video|3|1', label: '视频·日韩' },
  { key: 'video|4|1', label: '视频·欧美' },
  { key: 'video|5|1', label: '视频·传媒' },
  { key: 'video|6|1', label: '视频·动漫' },
  { key: 'video|7|1', label: '视频·换脸' },
  { key: 'video|8|1', label: '视频·三级' },
  { key: 'video|9|1', label: '视频·吃瓜' },
  { key: 'video|10|1', label: '视频·猎奇' },
  { key: 'video|14|1', label: '视频·偷拍探花' },
  { key: 'video|15|1', label: '视频·主播' },
  { key: 'video|16|1', label: '视频·自拍' },
  { key: 'video|20|1', label: '视频·成人综艺' },
  { key: 'video|25|1', label: '视频·解说' },
  { key: 'video|26|1', label: '视频·性爱空客' },
  { key: 'drama|11|1', label: 'AI真人' },
  { key: 'drama|15|1', label: '真人剧' },
  { key: 'drama|13|1', label: 'AI魔改' },
  { key: 'drama|16|1', label: 'AI换脸' },
  { key: 'drama|12|1', label: 'AI漫剧' },
];

const cache = new Map();
let cfgCache = null;
let cfgTime = 0;
let discoverCache = null;
let discoverTime = 0;

function putCache(key, value, ttl) { cache.set(key, { time: Date.now(), value, ttl }); return value; }
function getCache(key, ttl) {
  const hit = cache.get(key);
  return hit && Date.now() - hit.time < ttl ? hit.value : null;
}
function trimBase(raw) { return String(raw || '').replace(/\/+$/, ''); }
function isSiteHost(host) { return /^(?:[a-z0-9-]+\.)*mgcf[a-z0-9-]*\.cc$/i.test(String(host || '')); }
function isLandingHost(host) {
  const h = String(host || '').toLowerCase();
  return h === 'mg1050.cc' || h.endsWith('.mg1050.cc') || h === 'mg51.tv' || h.endsWith('.mg51.tv') || /(^|\.)lmg[a-z0-9-]*\.cc$/.test(h);
}
function normalizeBase(raw) {
  let url;
  try { url = new URL(String(raw || DEFAULT_BASE).trim()); } catch { throw new Error('線路地址無效'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('線路必須是 HTTPS 地址');
  if (!isSiteHost(url.hostname)) throw new Error('線路必須是芒果真站（*.mgcf*.cc）');
  return trimBase(url.origin);
}
function allowedMediaHost(host, cfg) {
  const h = String(host || '').toLowerCase();
  return Object.values(cfg || {}).some((arr) => Array.isArray(arr) && arr.some((item) => {
    try { return new URL(item).hostname.toLowerCase() === h; } catch { return false; }
  }));
}
function encryptJson(obj) {
  const cipher = crypto.createCipheriv('aes-128-cbc', KEY, IV);
  return Buffer.concat([cipher.update(JSON.stringify(obj || {}), 'utf8'), cipher.final()]).toString('base64');
}
function decryptText(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return '';
  if (text.charAt(0) === '{' || text.charAt(0) === '[') return text;
  try {
    const decipher = crypto.createDecipheriv('aes-128-cbc', KEY, IV);
    return Buffer.concat([decipher.update(Buffer.from(text, 'base64')), decipher.final()]).toString('utf8');
  } catch { return text; }
}
function signUrl(raw) {
  const url = new URL(String(raw));
  const stamp = String(Math.floor(Date.now() / 1000));
  const sign = crypto.createHash('md5').update(SIGN_SECRET + url.pathname + stamp).digest('hex');
  url.search = '';
  url.hash = '';
  url.searchParams.set('sign', sign);
  url.searchParams.set('t', stamp);
  return url.href;
}

async function fetchRaw(raw, { headers = {}, timeout = 12000, allow = () => false, redirects = 4 } = {}) {
  let url;
  try { url = new URL(String(raw)); } catch { throw new Error('請求地址無效'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('只允許無憑據的 HTTP(S) 請求');
  if (!allow(url.hostname.toLowerCase())) throw new Error('請求域名不在芒果來源白名單內');
  await legado.assertPublicHost(url.href);
  let response;
  for (let hop = 0; hop <= redirects; hop += 1) {
    response = await fetch(url.href, {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json,application/vnd.apple.mpegurl,application/octet-stream,*/*', ...headers },
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    if (hop === redirects) throw new Error('芒果來源重定向次數過多');
    const next = new URL(response.headers.get('location') || '', url);
    if (!allow(next.hostname.toLowerCase())) throw new Error('芒果來源重定向到不允許的域名');
    await legado.assertPublicHost(next.href);
    url = next;
  }
  if (!response || !response.ok) throw new Error(`芒果來源返回 HTTP ${response ? response.status : 0}`);
  return { url, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
}
async function fetchText(raw, options = {}) {
  const result = await fetchRaw(raw, options);
  if (result.body.length > 4 * 1024 * 1024) throw new Error('芒果來源響應過大');
  return { ...result, text: new TextDecoder('utf8').decode(result.body) };
}

async function api(base, path, body, { encrypted = false, referer = `${base}/drama`, uuid = '' } = {}) {
  const url = `${normalizeBase(base)}/api-backend/${path}`;
  const payload = encrypted ? encryptJson(body) : new URLSearchParams(body || {}).toString();
  let response;
  try {
    response = await fetch(url, {
      method: 'POST', signal: AbortSignal.timeout(14000), redirect: 'manual',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
        'X-Should-Encrypt': '1', 'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        Origin: normalizeBase(base), Referer: referer,
        ...(uuid ? { 'X-AUTH-UUID': uuid } : {}),
      },
      body: payload,
    });
  } catch (error) { throw new Error(`芒果接口請求失敗：${error.message}`); }
  if (!response.ok) throw new Error(`芒果接口返回 HTTP ${response.status}`);
  const decoded = decryptText(await response.text());
  let data;
  try { data = JSON.parse(decoded); }
  catch { throw new Error(`芒果接口返回格式異常：${decoded.slice(0, 80)}`); }
  if (String(data.code) !== '200') throw new Error(String(data.message || `芒果接口錯誤 ${data.code}`));
  return data;
}
async function config(base) {
  const b = normalizeBase(base);
  if (cfgCache && cfgCache.base === b && Date.now() - cfgTime < 30 * 60 * 1000) return cfgCache.map;
  const response = await api(b, 'Web/Config3', 'ids=CDNURL,PlayDomain,ImageDomain');
  const map = {};
  for (const row of response.data || []) if (row && row.a) map[String(row.a)] = [row.b, row.c, row.d, row.e].filter((x) => typeof x === 'string' && /^https?:\/\//i.test(x)).map(trimBase);
  if (!map.CDNURL?.length && !map.PlayDomain?.length) throw new Error('芒果配置沒有返回可用 CDN');
  cfgCache = { base: b, map };
  cfgTime = Date.now();
  return map;
}
async function configFor(base) {
  try { return await config(base); }
  catch { return { CDNURL: ['https://00gcspcdn1.fghfwg.com/'], PlayDomain: ['https://00gcspcdn1.fghfwg.com/'], ImageDomain: ['https://00gcspcdn1.fghfwg.com/'] }; }
}
function firstHost(map) { return (map.CDNURL || map.PlayDomain || map.ImageDomain || [])[0] || DEFAULT_BASE; }

async function discover() {
  const hit = getCache('discover', 10 * 60 * 1000);
  if (hit) return hit;
  const found = [];
  const add = (raw) => {
    try { const url = new URL(String(raw)); if (isSiteHost(url.hostname)) { const base = trimBase(url.origin); if (!found.includes(base)) found.push(base); } } catch { /* ignore */ }
  };
  let html = '';
  for (const page of [PERMANENT_PAGE, PUBLISH_PAGE]) {
    try {
      const result = await fetchText(page, { allow: isLandingHost, timeout: 10000 });
      html += result.text;
      const landing = result.text.match(/https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.lmg[a-z0-9-]*\.cc\/?/i);
      if (landing) {
        try {
          const land = await fetchText(landing[0], { allow: isLandingHost, timeout: 10000 });
          const direct = land.text.match(/targetUrl\s*[:=]\s*["']([^"']+)["']/i) || land.text.match(/targetUrl\s*=\s*["']([^"']+)["']/i);
          if (direct) add(String(direct[1]).replace(/\\\//g, '/'));
        } catch { /* next publisher page */ }
      }
    } catch { /* next publisher page */ }
  }
  const domains = [...html.matchAll(/["']([a-z0-9-]+\.lmg[a-z0-9-]*\.cc)["']/gi)].map((match) => match[1]);
  const unique = [...new Set(domains)].slice(0, 6);
  for (const domain of unique) {
    if (found.length >= 2) break;
    const sub = crypto.randomBytes(6).toString('hex');
    try {
      const land = await fetchText(`https://${sub}.${domain}/`, { allow: isLandingHost, timeout: 8000 });
      const direct = land.text.match(/targetUrl\s*[:=]\s*["']([^"']+)["']/i);
      if (direct) add(String(direct[1]).replace(/\\\//g, '/'));
    } catch { /* skip failed landing domain */ }
  }
  const lines = found.length ? found.slice(0, 4) : [DEFAULT_BASE];
  return putCache('discover', lines, 10 * 60 * 1000);
}
async function lines() { return { lines: await discover(), publishPage: PUBLISH_PAGE }; }
async function testLine(raw) {
  const url = normalizeBase(raw);
  const started = Date.now();
  try {
    const result = await fetchText(`${url}/manifest.webmanifest`, { allow: (host) => host === new URL(url).hostname, timeout: 9000 });
    return { url, ok: true, status: 200, elapsedMs: Date.now() - started, bytes: result.body.length, error: '' };
  } catch (error) {
    return { url, ok: false, status: 0, elapsedMs: Date.now() - started, bytes: 0, error: error.message };
  }
}
async function fastestLine() {
  const checks = [];
  for (const line of await discover()) checks.push(await testLine(line));
  const good = checks.filter((item) => item.ok).sort((a, b) => a.elapsedMs - b.elapsedMs);
  return { lines: checks, selected: good[0]?.url || '', error: good.length ? '' : '芒果線路暫時都無法連線' };
}

function coverUrl(path) {
  return path ? `/api/mangadrama/cover?path=${encodeURIComponent(String(path))}` : '';
}
function mapItem(item, mode) {
  const id = String(item?.id || '').replace(/[^0-9a-z]/gi, '');
  const title = String(item?.title || '').trim().slice(0, 160);
  if (!id || !title) return null;
  const kind = mode === 'video' ? 'video' : 'drama';
  const total = parseInt(item.totalEpisodeCount || item.episodeCount || item.currentEpisodeCount || 0, 10) || 0;
  const current = parseInt(item.currentEpisodeCount || item.currentEpisodes || 0, 10) || 0;
  const status = String(item.movieStatus ?? '');
  const episodeText = kind === 'drama' && total ? (status === '0' ? `全${total}集` : (current ? `更新至${current}集` : `共${total}集`)) : '';
  const duration = parseInt(item.duration || 0, 10) || 0;
  const meta = [episodeText, duration && kind === 'video' ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}` : '', item.channelName || ''].filter(Boolean).join(' · ');
  return {
    slug: `${kind}/${id}`, title, cover: coverUrl(item.imgUrl || item.coverImage || ''),
    channel: String(item.channelName || ''), episodes: total || (kind === 'video' ? 1 : 0),
    heat: parseInt(item.viewCount || item.playCount || 0, 10) || 0,
    detailRoute: `/${kind}/${id}`, playRoute: `/${kind}/${id}`, type: 'video', meta,
  };
}
function parseCategory(raw) {
  const parts = String(raw || 'drama|0|1').split('|');
  const mode = parts[0] === 'video' ? 'video' : 'drama';
  const ch = parseInt(parts[1], 10) || 0;
  const sort = parseInt(parts[2], 10) || 1;
  return { mode, ch, sort };
}
async function list({ line = DEFAULT_BASE, category = 'drama|0|1', q = '', page = 1 } = {}) {
  const base = normalizeBase(line);
  const { mode, ch, sort } = parseCategory(category);
  const index = Math.max(1, Math.min(100000, parseInt(page, 10) || 1));
  const keyword = String(q || '').trim().slice(0, 80);
  let items = [];
  let linkMode = mode;
  if (keyword) {
    const videoParams = { PageIndex: index, PageSize: 12, SortType: sort || 1, KeyWord: keyword };
    const response = await api(base, 'Web/VideoList', videoParams, { referer: `${base}/short-video` });
    items = (response.data && response.data.items) || [];
    linkMode = items.length ? 'video' : mode;
    if (!items.length && mode === 'drama') {
      let uuid = getCache('uuid', 24 * 60 * 60 * 1000) || crypto.randomUUID();
      putCache('uuid', uuid, 24 * 60 * 60 * 1000);
      const fallback = await api(base, 'WEB/SearchByKeyword', { KeyWord: keyword, SearchType: 3, PageIndex: index, PageSize: 12 }, { encrypted: true, referer: `${base}/drama`, uuid });
      items = (fallback.data && fallback.data.items) || [];
      linkMode = 'drama';
    }
  } else if (mode === 'video') {
    const params = { PageIndex: index, PageSize: 12, SortType: sort };
    if (ch) params.ChannelId = ch;
    const response = await api(base, 'Web/VideoList', params, { referer: `${base}/short-video` });
    items = (response.data && response.data.items) || [];
  } else {
    const params = { PageIndex: index, PageSize: 12, SortType: sort };
    if (ch) { params.ChannelId = ch; params.GenderChannelType = 1; }
    const response = await api(base, 'ShortMovie/ShortMovieList', params, { encrypted: true });
    items = (response.data && response.data.items) || [];
  }
  const mapped = items.slice(0, 60).map((item) => mapItem(item, linkMode)).filter(Boolean);
  return { items: mapped, page: index, hasMore: mapped.length >= 12, nextPage: mapped.length >= 12 ? String(index + 1) : '', currentUrl: '' };
}

async function detail({ line = DEFAULT_BASE, slug = '' } = {}) {
  const base = normalizeBase(line);
  const match = /^(drama|video)\/([0-9a-z]+)$/i.exec(String(slug || ''));
  if (!match) throw new Error('作品標識無效');
  const [, mode, id] = match;
  let response;
  if (mode === 'drama') response = await api(base, 'ShortMovie/ShortMovieDetail', { Id: id }, { encrypted: true });
  else response = await api(base, 'Web/VideoDetail', { id }, { referer: `${base}/short-video` });
  const data = response.data || {};
  if (!data.id) throw new Error('芒果詳情沒有返回作品');
  const episodes = [];
  if (mode === 'drama') {
    for (const [index, item] of (Array.isArray(data.items) ? data.items : []).entries()) {
      const playUrl = String(item?.playUrl || '');
      if (!playUrl) continue;
      episodes.push({ number: parseInt(item.collectionIndex, 10) || index + 1, title: `第 ${item.collectionIndex || index + 1} 集`, videoId: String(item.id || ''), playUrl, duration: String(item.duration || '') });
    }
  } else {
    const playUrl = String(data.playUrl || '');
    if (!playUrl) throw new Error('該視頻暫時沒有可用播放地址');
    episodes.push({ number: 1, title: '正片', videoId: id, playUrl, duration: String(data.duration || '') });
  }
  episodes.sort((a, b) => a.number - b.number);
  const description = String(data.introduction || data.description || '') || (Array.isArray(data.tags) ? data.tags.map((tag) => tag.title || '').filter(Boolean).join(' · ') : '');
  return {
    slug, id: slug, title: String(data.title || ''), description,
    poster: coverUrl(data.imgUrl || data.coverImage || ''), cover: coverUrl(data.imgUrl || data.coverImage || ''),
    type: 'video', episodes, totalEpisodes: episodes.length, current: 1, seasons: [], vip: false,
    channel: String(data.channelName || ''),
  };
}
function mediaUrl(playUrl, map) {
  if (/^https?:\/\//i.test(String(playUrl))) return String(playUrl);
  return new URL(String(playUrl).replace(/^\/+/, ''), firstHost(map)).href;
}
async function play({ line = DEFAULT_BASE, slug = '', episode = 1 } = {}) {
  const base = normalizeBase(line);
  const info = await detail({ line: base, slug });
  const number = parseInt(episode, 10) || 1;
  const ep = info.episodes.find((item) => item.number === number) || info.episodes[0];
  if (!ep?.playUrl) throw new Error('該集暫時沒有可用的播放地址');
  const map = await configFor(base);
  const target = mediaUrl(ep.playUrl, map);
  const params = new URLSearchParams({ target, line: base });
  return {
    url: `/api/mangadrama/hls?${params.toString()}`, line: base,
    pageUrl: `${base}${info.slug.startsWith('/') ? info.slug : `/${info.slug}`}`,
    videoId: ep.videoId || String(number), expires: 60, title: info.title, poster: info.poster,
  };
}
function proxyUrl(target, base) { return `/api/mangadrama/hls?target=${encodeURIComponent(target)}&line=${encodeURIComponent(base)}`; }
async function hlsResource({ target = '', line = DEFAULT_BASE } = {}) {
  const base = normalizeBase(line);
  const map = await configFor(base);
  let url;
  try { url = new URL(String(target)); } catch { throw new Error('HLS 地址無效'); }
  if (!allowedMediaHost(url.hostname, map) && !isSiteHost(url.hostname)) throw new Error('HLS 地址不在芒果 CDN 白名單內');
  const result = await fetchRaw(signUrl(url.href), { allow: (host) => host === url.hostname.toLowerCase(), timeout: 15000, headers: { Referer: `${base}/drama`, Origin: base } });
  const contentType = String(result.headers.get('content-type') || '');
  const looksPlaylist = /mpegurl|m3u8/i.test(contentType + url.pathname) || result.body.toString('utf8', 0, Math.min(64, result.body.length)).includes('#EXTM3U');
  if (!looksPlaylist) return { body: result.body, contentType: contentType || 'application/octet-stream' };
  let text = result.body.toString('utf8');
  text = text.replace(/(URI\s*=\s*")([^"]+)(")/g, (all, before, value, after) => {
    try { return `${before}${proxyUrl(new URL(value, url).href, base)}${after}`; } catch { return all; }
  });
  text = text.split(/\r?\n/).map((row) => {
    const value = row.trim();
    if (!value || value.startsWith('#')) return row;
    try { return proxyUrl(new URL(value, url).href, base); } catch { return row; }
  }).join('\n');
  return { body: Buffer.from(text), contentType: 'application/vnd.apple.mpegurl' };
}

function imageType(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif';
  return '';
}
function decodeCover(buf) {
  let raw = buf;
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    try { raw = zlib.gunzipSync(raw); } catch { /* keep original */ }
  }
  const type = imageType(raw);
  if (type) return { body: raw, contentType: type };
  // 源站的 .jpg.js / .webp.js：AES-CBC 密文（二進位）→ base64 文本 → 圖片字節。
  // 少數老源在 AES 之前還有一層 base64 文本，或解壓後是 base64 文本。
  const text = raw.toString('utf8').replace(/[^A-Za-z0-9+/=]/g, '');
  const candidates = [raw];
  if (text.length >= 32 && /^[A-Za-z0-9+/=]+$/.test(text)) candidates.push(Buffer.from(text, 'base64'));
  for (const cipher of candidates) {
    if (cipher.length < 32 || cipher.length % 16 !== 0) continue;
    try {
      const decipher = crypto.createDecipheriv('aes-128-cbc', KEY, IV);
      const plain = Buffer.concat([decipher.update(cipher), decipher.final()]).toString('utf8').replace(/[^A-Za-z0-9+/=]/g, '');
      const image = Buffer.from(plain, 'base64');
      const imageMime = imageType(image);
      if (imageMime) return { body: image, contentType: imageMime };
    } catch { /* try next candidate */ }
  }
  const direct = Buffer.from(text, 'base64');
  const directMime = imageType(direct);
  if (directMime) return { body: direct, contentType: directMime };
  return null;
}
async function coverResource({ path = '', line = DEFAULT_BASE } = {}) {
  const base = normalizeBase(line);
  const map = await configFor(base);
  let url;
  if (/^https?:\/\//i.test(String(path))) url = new URL(String(path));
  else url = new URL(String(path).replace(/^\/+/, ''), (map.ImageDomain || map.CDNURL || map.PlayDomain)[0]);
  if (!allowedMediaHost(url.hostname, map) && !isSiteHost(url.hostname)) throw new Error('封面地址不在芒果 CDN 白名單內');
  const key = `cover:${url.href}`;
  const hit = getCache(key, 60 * 60 * 1000);
  if (hit) return hit;
  const result = await fetchRaw(url.href, { allow: (host) => host === url.hostname.toLowerCase(), timeout: 12000 });
  if (result.body.length > 8 * 1024 * 1024) throw new Error('封面文件過大');
  const directType = imageType(result.body) || String(result.headers.get('content-type') || '').split(';')[0];
  if (directType.startsWith('image/')) return putCache(key, { body: result.body, contentType: directType }, 60 * 60 * 1000);
  const decoded = decodeCover(result.body);
  if (!decoded) throw new Error('封面解碼失敗');
  return putCache(key, decoded, 60 * 60 * 1000);
}

module.exports = {
  PUBLISH_PAGE, PERMANENT_PAGE, DEFAULT_BASE, CATEGORIES,
  normalizeBase, discover, lines, testLine, fastestLine, categories: () => CATEGORIES.map(({ key, label }) => ({ key, label })),
  list, detail, play, hlsResource, coverResource, signUrl,
};
