'use strict';

const cheerio = require('cheerio');
const legado = require('./legado');
const crypto = require('crypto');

const PUBLISH_PAGE = 'https://huangguo-publish.com';
const DEFAULT_LINES = ['https://huangguoai.world', 'https://huangguo.video'];
const CATEGORIES = [
  { key: 'updates', label: '最近更新', path: '/updates' },
  { key: 'all', label: '全部視頻', path: '/videos?category=all' },
  { key: 'series', label: '連續劇', path: '/videos?category=3' },
  { key: 'mv', label: 'MV／音樂劇', path: '/videos?category=1' },
  { key: 'short', label: '短片', path: '/videos?category=2' },
  { key: 'clips', label: '片段', path: '/videos?category=4' },
  { key: 'hot', label: '熱播榜', path: '/ranking' },
  { key: 'new', label: '新劇榜', path: '/ranking/new' },
  { key: 'rising', label: '飆升榜', path: '/ranking/rising' },
  { key: 'good', label: '好評榜', path: '/ranking/good' },
  { key: 'download', label: '下載榜', path: '/ranking/download' },
  { key: 'photos', label: '圖集', path: '/photos' },
  { key: '人妻', label: '都市情感', path: '/videos?tags=2' }, { key: '長輩', label: '家庭倫理', path: '/videos?tags=68' },
  { key: '亂倫', label: '家庭關係', path: '/videos?tags=8' }, { key: '校園', label: '青春校園', path: '/videos?tags=5' },
  { key: '職場', label: '職場', path: '/videos?tags=6' }, { key: '古風', label: '古風', path: '/videos?tags=7' },
  { key: '後宮', label: '多線劇情', path: '/videos?tags=65' }, { key: '調教', label: '情感調教', path: '/videos?tags=60' },
  { key: 'NTR', label: 'NTR', path: '/videos?tags=9' }, { key: '戀愛', label: '戀愛', path: '/videos?tags=64' },
  { key: '仙俠玄幻', label: '仙俠玄幻', path: '/videos?tags=40' }, { key: '逆襲復仇', label: '逆襲復仇', path: '/videos?tags=62' },
];
const cache = new Map();
let queue = Promise.resolve();
let lastStart = 0;
const approvedLines = new Set(DEFAULT_LINES);
const playSessions = new Map();

function normalizeBase(raw) {
  const u = new URL(String(raw || DEFAULT_LINES[0]).trim());
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('線路必須是有效的 HTTP(S) 網址');
  const host = u.hostname.toLowerCase();
  if (!(host === 'huangguoai.world' || host.endsWith('.huangguoai.world') || host === 'huangguo.video' || host.endsWith('.huangguo.video') || approvedLines.has(`${u.protocol}//${u.host}`))) throw new Error('線路必須來自黃果發布頁');
  return `${u.protocol}//${u.host}`;
}
function allowedHost(host, lines = []) {
  const h = String(host || '').toLowerCase();
  return h === 'huangguo-publish.com' || h === 'cdn.huangguoai.world' || h === 'huangguoai.world' || h.endsWith('.huangguoai.world') || h === 'huangguo.video' || h.endsWith('.huangguo.video') || lines.some((line) => { try { return new URL(line).hostname.toLowerCase() === h; } catch { return false; } });
}
async function throttledFetch(raw, { headers = {}, cacheMs = 0, lines = [], binary = false } = {}) {
  const url = new URL(raw);
  if (!allowedHost(url.hostname, lines)) throw new Error('僅允許黃果劇場發布頁、線路與其 HLS/CDN 網域');
  const key = `${binary ? 'b:' : 't:'}${url.href}`;
  const old = cache.get(key);
  if (cacheMs && old && Date.now() - old.time < cacheMs) return old.value;
  let release;
  const prev = queue;
  queue = new Promise((resolve) => { release = resolve; });
  await prev;
  try {
    const delay = Math.max(0, 1200 - (Date.now() - lastStart));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastStart = Date.now();
    await legado.assertPublicHost(url.href);
    let response;
    for (let hop = 0; hop < 6; hop++) {
      response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36', Accept: 'text/html,application/json,*/*', Referer: `${url.origin}/`, ...headers }, redirect: 'manual', signal: AbortSignal.timeout(18000) });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      if (url.pathname.includes('/api/hls_key')) throw new Error('HLS 密鑰端點不接受重新導向');
      const next = new URL(response.headers.get('location') || '', url);
      if (!allowedHost(next.hostname, lines)) throw new Error('黃果來源重新導向到不允許的網域');
      await legado.assertPublicHost(next.href);
      url.href = next.href;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      lastStart = Date.now();
    }
    if (!response || [301, 302, 303, 307, 308].includes(response.status)) throw new Error('黃果來源重新導向次數過多');
    if (!response.ok) throw new Error(`黃果來源返回 HTTP ${response.status}`);
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > 12_000_000) throw new Error('黃果來源回應超過 12 MB');
    const value = binary ? { status: response.status, headers: response.headers, body, url: response.url || url.href } : { html: new TextDecoder('utf-8').decode(body), url: response.url || url.href, status: response.status, headers: response.headers };
    if (cacheMs) cache.set(key, { time: Date.now(), value });
    return value;
  } finally { release(); }
}

async function publisherLines() {
  const r = await throttledFetch(PUBLISH_PAGE, { cacheMs: 30_000 });
  const $ = cheerio.load(r.html); const result = [];
  $('li.site[data-host]').each((_, node) => {
    const li = $(node); const href = li.find('a.go').first().attr('href') || '';
    const host = li.attr('data-host') || '';
    try { const base = normalizeBase(/^https?:/i.test(href) ? href : `https://${host}`); if (!result.includes(base)) result.push(base); } catch { /* skip malformed */ }
  });
  if (!result.length) {
    $('[data-host]').each((_, node) => { try { const base = normalizeBase(`https://${$(node).attr('data-host')}`); if (!result.includes(base)) result.push(base); } catch { /* ignore */ } });
  }
  const lines = result.length ? result.slice(0, 12) : [...DEFAULT_LINES];
  lines.forEach((item) => approvedLines.add(item));
  return lines;
}
async function testLine(base) {
  const url = normalizeBase(base), started = Date.now();
  try { const r = await throttledFetch(`${url}/`, { cacheMs: 0, lines: [url] }); return { url, ok: true, status: r.status, elapsedMs: Date.now() - started, bytes: Buffer.byteLength(r.html) }; }
  catch (e) { return { url, ok: false, elapsedMs: Date.now() - started, bytes: 0, error: e.message }; }
}
async function fastestLine() {
  const lines = await publisherLines(); const checks = [];
  for (const line of lines) checks.push(await testLine(line));
  const good = checks.filter((item) => item.ok).sort((a, b) => a.elapsedMs - b.elapsedMs);
  return { lines: checks, selected: good[0]?.url || '', error: good.length ? '' : '發布頁線路目前都無法連線' };
}
function getCategoryPath(key) { return CATEGORIES.find((item) => item.key === key)?.path || CATEGORIES[0].path; }
function parseCards(html, base, typeHint = '') {
  const $ = cheerio.load(html); const rows = []; const seen = new Set();
  $('article.video-card, article.search-content-card, article.photo-card').each((_, node) => {
    const card = $(node); const a = card.find('a[href]').toArray().find((el) => /\/(series|video|photo)\//.test($(el).attr('href') || ''));
    if (!a) return;
    const href = $(a).attr('href') || ''; const url = new URL(href, base).href;
    if (!allowedHost(new URL(url).hostname)) return;
    if (seen.has(url)) return; seen.add(url);
    const title = card.find('p.font-card-title').first().text().trim() || card.find('img').first().attr('alt') || '';
    if (!title) return;
    const photo = /\/photo\//.test(url) || card.hasClass('photo-card');
    const img = card.find(photo ? 'img.photo-cover-img' : 'img.video-cover-img').first();
    const cover = new URL(img.attr('data-src') || img.attr('data-original') || img.attr('src') || '', base).href;
    const pill = card.find('.cover-pill-text').first().text().trim();
    const meta = card.find('.font-mono-meta').first().text().trim();
    rows.push({ id: url, title: String(title).trim().slice(0, 180), url, cover, type: photo ? 'photo' : typeHint || 'video', meta: [pill, card.find('.hg-card-tag--vip').length ? 'VIP' : '', meta && meta !== pill ? meta : ''].filter(Boolean).join(' · '), isSeries: /\/series\//.test(url) });
  });
  return rows.slice(0, 60);
}
async function list({ line = DEFAULT_LINES[0], category = 'updates', q = '', pageUrl = '' } = {}) {
  const base = normalizeBase(line);
  let url;
  if (pageUrl) { const u = new URL(pageUrl, base); if (!allowedHost(u.hostname, [base])) throw new Error('分頁連結不是目前黃果線路'); url = u.href; }
  else if (String(q || '').trim()) {
    const kw = String(q).trim().slice(0, 80);
    if (kw.length < 2) throw new Error('搜索詞至少需要 2 個字');
    url = new URL(`/search?q=${encodeURIComponent(kw)}`, base).href;
  } else url = new URL(getCategoryPath(category), base).href;
  const result = await throttledFetch(url, { cacheMs: 30_000, lines: [base] });
  const rows = parseCards(result.html, result.url, category === 'photos' ? 'photo' : 'video');
  const $ = cheerio.load(result.html); const nextHref = $('a[rel="next"]').first().attr('href') || '';
  return { items: rows, hasMore: Boolean(nextHref), nextUrl: nextHref ? new URL(nextHref, result.url).href : '', currentUrl: result.url };
}
function parseEpisodeList($) {
  const eps = []; const seen = new Set();
  $('[data-episode-list] a').each((_, node) => {
    const a = $(node); const href = a.attr('href') || ''; const match = href.match(/\/video\/([a-z0-9]+)/i);
    if (!match) return;
    const title = a.attr('title') || a.text().trim(); const number = Number(title.match(/第\s*(\d+)\s*集/)?.[1] || title.match(/\d+/)?.[0]) || eps.length + 1;
    if (seen.has(number)) return; seen.add(number);
    eps.push({ number, videoId: match[1], title, vip: String(a.attr('class') || '').includes('has-vip'), duration: title.match(/·\s*([0-9]{1,2}:[0-9]{2})\s*$/)?.[1] || '' });
  });
  return eps.sort((a, b) => a.number - b.number);
}
function seasonTitleBase(title) {
  return String(title || '').replace(/[\s·\-–—_]*第[一二三四五六七八九十百零〇0-9]+季\s*$/, '').replace(/[\s·\-–—_]*(?:Season\s*\d+|S\d+)\s*$/i, '').trim();
}
async function detail({ line = DEFAULT_LINES[0], url }) {
  const base = normalizeBase(line); const target = new URL(String(url || ''), base);
  if (!allowedHost(target.hostname, [base])) throw new Error('詳情連結不是目前黃果線路');
  const result = await throttledFetch(target.href, { cacheMs: 60_000, lines: [base] }); const $ = cheerio.load(result.html);
  const title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content')?.split(' · ')[0] || '黃果劇場';
  const isPhoto = /\/photo\//.test(target.pathname);
  if (isPhoto) {
    const images = []; const seen = new Set();
    $('.slide[data-src]').each((_, node) => { const src = new URL($(node).attr('data-src') || '', base).href; if (!seen.has(src)) { seen.add(src); images.push(src); } });
    if (!images.length) $('img[src*="/display/"]').each((_, node) => { const src = new URL($(node).attr('src') || '', base).href; if (!seen.has(src)) { seen.add(src); images.push(src); } });
    return { type: 'photo', id: target.href, title, description: $('meta[property="og:description"]').attr('content') || '', cover: $('meta[property="og:image"]').attr('content') || images[0] || '', images, url: target.href };
  }
  const shell = $('[data-hg-player]').first();
  const cover = $('.series-cover img').attr('src') || shell.attr('data-poster') || $('meta[property="og:image"]').attr('content') || '';
  const description = $('.series-hero-body .whitespace-pre-wrap').first().text().trim() || $('meta[property="og:description"]').attr('content') || '';
  const tags = []; $('.series-hero-body a[href*="tags="]').each((_, node) => { const value = $(node).text().trim(); if (value && !tags.includes(value)) tags.push(value); });
  const episodes = parseEpisodeList($);
  const videoId = target.pathname.match(/\/video\/([a-z0-9]+)/i)?.[1] || '';
  if (!episodes.length && videoId) episodes.push({ number: 1, videoId, title: '第 1 集', vip: /has-vip/.test($('[data-hg-player]').first().attr('class') || ''), duration: '' });
  const baseTitle = seasonTitleBase(title);
  let seasons = [];
  if (!isPhoto && baseTitle.length >= 2 && /\/series\//.test(target.pathname)) {
    try {
      const related = await list({ line: base, q: baseTitle });
      seasons = related.items.filter((item) => {
        const rest = item.title.startsWith(baseTitle) ? item.title.slice(baseTitle.length).replace(/^[\s·\-–—_]+/, '').trim() : '';
        return rest && /^(?:第[一二三四五六七八九十百零〇0-9]+季|Season\s*\d+|S\d+)$/i.test(rest);
      }).map((item) => ({ title: item.title, url: item.url }));
      if (!seasons.some((item) => item.url === target.href)) seasons.unshift({ title, url: target.href });
    } catch { seasons = [{ title, url: target.href }]; }
  }
  const data = { type: 'video', id: target.href, title, description, cover: new URL(cover, base).href, tags, episodes, seriesUrl: target.href, videoId,
    seasons, current: episodes.find((ep) => ep.videoId === videoId)?.number || episodes[0]?.number || 1, vip: /has-vip/.test(shell.attr('class') || ''), status: $('.series-hero-body p.font-mono-meta').toArray().map((el) => $(el).text().trim()).find((value) => /集|連載|完結/.test(value)) || '' };
  return data;
}
async function playback({ line = DEFAULT_LINES[0], videoId }) {
  const base = normalizeBase(line); const safeId = String(videoId || '').replace(/[^a-z0-9]/gi, '').slice(0, 100);
  if (!safeId) throw new Error('影片 ID 無效');
  const pageUrl = new URL(`/video/${safeId}`, base).href;
  const result = await throttledFetch(pageUrl, { cacheMs: 0, lines: [base] }); const $ = cheerio.load(result.html); const shell = $('[data-hg-player]').first();
  const hls = String(shell.attr('data-hls') || '').replace(/&amp;/g, '&'); const contentId = String(shell.attr('data-content-id') || '');
  if (!hls) throw new Error('此集沒有可播放的 HLS 地址');
  const cookieList = typeof result.headers.getSetCookie === 'function' ? result.headers.getSetCookie() : [result.headers.get('set-cookie') || ''];
  const cookies = cookieList.map((value) => String(value).split(';')[0]).filter(Boolean).join('; ');
  const tokenData = await throttledFetch(new URL('/api/preview-token', base).href, { cacheMs: 0, lines: [base], headers: { Accept: 'application/json', Referer: pageUrl, ...(cookies ? { Cookie: cookies } : {}) } });
  let token = ''; let expires = 60;
  try { const parsed = JSON.parse(tokenData.html); token = String(parsed.token || ''); expires = Math.max(10, Number(parsed.expires_in) || 60); } catch { throw new Error('播放授權 token 格式錯誤'); }
  if (!token) throw new Error('無法取得播放授權 token');
  const sessionId = crypto.randomBytes(18).toString('hex');
  playSessions.set(sessionId, { token, cookies, expires: Date.now() + Math.min(expires, 300) * 1000 });
  for (const [key, value] of playSessions) if (value.expires < Date.now()) playSessions.delete(key);
  const master = new URL(hls, base).href;
  return { videoId: safeId, pageUrl, master, contentId, sessionId, expires, line: base, title: $('h1').first().text().trim() };
}
function validateProxyTarget(raw, line) {
  const u = new URL(String(raw || ''));
  const base = normalizeBase(line);
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('HLS 請求網址無效');
  if (!allowedHost(u.hostname, [base])) throw new Error('HLS 網址不在黃果線路/CDN 網域內');
  return u;
}
function proxyUrl(target, page, sessionId, line) {
  const params = new URLSearchParams({ target, page, session: sessionId, line });
  return `/api/huangguo/hls?${params.toString()}`;
}
async function hlsResource({ target, page, sessionId, line }) {
  const u = validateProxyTarget(target, line); const pageUrl = validateProxyTarget(page, line);
  const headers = { Referer: pageUrl.href, Origin: pageUrl.origin };
  const session = playSessions.get(String(sessionId || ''));
  if (!session || session.expires < Date.now()) throw new Error('播放授權已過期，請重新選集');
  if (session?.cookies) headers.Cookie = session.cookies;
  if (u.pathname.includes('/api/hls_key')) headers['X-Preview-Token'] = session.token;
  const result = await throttledFetch(u.href, { cacheMs: 0, lines: [normalizeBase(line), 'https://cdn.huangguoai.world'], headers, binary: true });
  const contentType = String(result.headers.get('content-type') || '');
  const looksPlaylist = /mpegurl|\.m3u8/i.test(contentType + u.pathname) || result.body.toString('utf8', 0, Math.min(100, result.body.length)).includes('#EXTM3U');
  if (!looksPlaylist) return { body: result.body, contentType: contentType || 'application/octet-stream' };
  let text = result.body.toString('utf8');
  text = text.replace(/(URI=\")([^\"]+)(\")/g, (_m, before, value, after) => {
    const absolute = new URL(value, u).href;
    return `${before}${proxyUrl(absolute, pageUrl.href, sessionId, line)}${after}`;
  });
  text = text.split(/\r?\n/).map((row) => {
    const value = row.trim();
    if (!value || value.startsWith('#')) return row;
    const absolute = new URL(value, u).href;
    return /\.m3u8(?:$|\?)/i.test(absolute) ? proxyUrl(absolute, pageUrl.href, sessionId, line) : absolute;
  }).join('\n');
  return { body: Buffer.from(text), contentType: 'application/vnd.apple.mpegurl' };
}

module.exports = { PUBLISH_PAGE, DEFAULT_LINES, CATEGORIES, normalizeBase, publisherLines, testLine, fastestLine, list, detail, playback, hlsResource };
