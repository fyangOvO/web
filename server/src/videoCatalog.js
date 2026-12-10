'use strict';

const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const legado = require('./legado');
const dudulu = require('./dudulu');

const PROVIDER_FILE = path.join(__dirname, '..', 'data', 'video-source-providers.json');
const PROVIDERS = JSON.parse(fs.readFileSync(PROVIDER_FILE, 'utf8').replace(/^\uFEFF/, ''));
const SOURCES = [
  {
    id: 'sakura', label: '樱花动漫 · 新站', home: 'https://www.yinghuazz.com', minSearchInterval: 30,
    aliases: ['www.yinghuazz.com', 'www.yinghua228.com'],
    categories: [
      ['日漫', '/index.php/vod/show/id/20/page/{page}.html'], ['国漫', '/index.php/vod/show/id/21/page/{page}.html'], ['美漫', '/index.php/vod/show/id/22/page/{page}.html'],
      ['电影', '/index.php/vod/show/id/23/page/{page}.html'], ['其它', '/index.php/vod/show/id/24/page/{page}.html'], ['里番', '/index.php/vod/show/id/26/page/{page}.html'],
    ],
  },
];
const cache = new Map();
const lastSakuraSearch = new Map();

// 动漫榜单：服务端聚合双站若干分类首页，缓存 5 分钟，避免频繁请求外部站
const RANKING_TTL = 300_000;
const RANKING_LIMIT = 12;
const RANKING_CATEGORIES = {
  sakura: ['日漫', '国漫', '美漫', '电影'],
};
let rankingCache = null;
let rankingPending = null;

function sourceById(id) { return SOURCES.find((source) => source.id === String(id)); }
function providerById(id) { return PROVIDERS.find((provider) => String(provider.id || provider.label) === String(id)); }
/** 目录来源 = 樱花站（HTML 抓取）+ 嘟嘟噜（官方 /api/v2 接口），前端用同一套卡片渲染。 */
function sourceList() {
  const list = SOURCES.map(({ id, label, home, categories, minSearchInterval }) => ({ id, label, home, categories: categories.map(([name, path]) => ({ name, path })), minSearchInterval }));
  list.push(dudulu.sourceDescriptor());
  return list;
}
function providers() { return PROVIDERS.map(({ id, label, api, siteDomains }) => ({ id: String(id || label), label, home: (siteDomains || []).find(Boolean) || api })); }

async function fetchText(raw, { headers = {}, allowedHosts = [] } = {}) {
  let url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('只接受 HTTP(S) 來源');
  let response;
  for (let hop = 0; hop < 5; hop += 1) {
    await legado.assertPublicHost(url.href);
    response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', ...headers } });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const next = new URL(response.headers.get('location') || '', url);
    if (next.protocol !== 'https:' && next.protocol !== 'http:') throw new Error('來源重新導向網址無效');
    if (allowedHosts.length && !allowedHosts.includes(next.hostname.toLowerCase())) throw new Error('來源重新導向到未授權網域');
    url = next;
  }
  if (!response || [301, 302, 303, 307, 308].includes(response.status)) throw new Error('來源重新導向次數過多');
  if (!response.ok) throw new Error(`來源返回 HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > 10_000_000) throw new Error('來源回應超過 10 MB');
  return { text: body.toString('utf8'), url: response.url || url.href, status: response.status };
}

function cachedFetch(url, ttl = 60_000, allowedHosts = []) {
  const key = String(url);
  const current = cache.get(key);
  if (current && Date.now() - current.at < ttl) return Promise.resolve(current.value);
  return fetchText(key, { allowedHosts }).then((value) => {
    cache.set(key, { at: Date.now(), value });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return value;
  });
}

function enforceSakuraSearchGap(sourceId, query, clientKey) {
  if (!query || !sourceById(sourceId)) return;
  const key = `${clientKey}:${sourceId}`;
  const now = Date.now();
  const previous = lastSakuraSearch.get(key) || 0;
  const remaining = 30_000 - (now - previous);
  if (remaining > 0) {
    const error = new Error(`樱花動漫搜索需要間隔 30 秒，請 ${Math.ceil(remaining / 1000)} 秒後再試`);
    error.status = 429;
    error.retryAfter = Math.ceil(remaining / 1000);
    throw error;
  }
  lastSakuraSearch.set(key, now);
}

function normalizedItem({ id, title, cover, detailUrl, meta = '', sourceLabel }) {
  return { id: String(id || detailUrl || title).slice(0, 500), title: String(title || '').trim().slice(0, 200), cover: String(cover || ''), detailUrl: String(detailUrl || ''), meta: String(meta || '').trim().slice(0, 180), sourceLabel };
}

/** 封面可能是相对路径；转成绝对 HTTP(S) 链接，避免卡片把图片指向本站。 */
function absoluteCover(raw, pageUrl) {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    const resolved = new URL(value, pageUrl);
    return resolved.protocol === 'https:' || resolved.protocol === 'http:' ? resolved.href : '';
  } catch {
    return '';
  }
}

function parseSakura(html, pageUrl, source, page) {
  const $ = cheerio.load(html);
  const rows = [];
  const seen = new Set();
  const cards = $('.stui-vodlist > li, .stui-vodlist__media > li, .lpic li, .video-item');
  cards.each((_, node) => {
    const card = $(node);
    const anchor = card.find('a.stui-vodlist__thumb[href], h2 a[href], a[href*="/detail/"], a[href*="/archives/"]').first();
    const href = anchor.attr('href') || card.find('a[href]').first().attr('href') || '';
    if (!href || href.startsWith('javascript:')) return;
    const detailUrl = new URL(href, pageUrl).href;
    if (!source.aliases.includes(new URL(detailUrl).hostname.toLowerCase()) || seen.has(detailUrl)) return;
    const image = card.find('img').first();
    // 樱花新版用 <a class="stui-vodlist__thumb" data-original="..."> 做 lazyload 背景，沒有 <img> 標籤
    const coverRaw = image.attr('data-original') || image.attr('data-src') || image.attr('src')
      || anchor.attr('data-original') || anchor.attr('data-src') || card.find('[data-original]').first().attr('data-original') || '';
    const title = anchor.attr('title') || image.attr('alt') || card.find('.title, h2, h3, .text').first().text().trim() || anchor.text().trim();
    if (!title) return;
    seen.add(detailUrl);
    const meta = card.find('.pic-text, .text-muted, .text, p').map((__, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 3).join(' · ');
    rows.push(normalizedItem({ id: detailUrl, title, detailUrl, cover: absoluteCover(coverRaw, pageUrl), meta, sourceLabel: source.label }));
  });
  const next = $('ul.stui-page a:contains("下一页"), a:contains("下一页")').first().attr('href') || '';
  return { items: rows.slice(0, 60), nextUrl: next ? new URL(next, pageUrl).href : '', page, source: source.id };
}

async function searchSakura({ sourceId, q = '', category = '', page = 1, clientKey = 'unknown' }) {
  const source = sourceById(sourceId);
  if (!source) throw new Error('樱花動漫來源不存在');
  const keyword = String(q || '').trim().slice(0, 80);
  const pageNumber = Math.max(1, Math.min(1000, Number(page) || 1));
  if (pageNumber === 1) enforceSakuraSearchGap(source.id, keyword, String(clientKey).slice(0, 100));
  let target;
  if (keyword) {
    const encoded = encodeURIComponent(keyword);
    target = `${source.home}/index.php/vod/search/wd/${encoded}.html`;
  } else {
    const selected = source.categories.find(([name, route]) => name === category || route === category) || source.categories[0];
    let route = selected[1].replace(/\{page\}/g, String(pageNumber));
    if (!route.includes('{page}')) route = route.replace(/\/page\/\d+\.html$/, `/page/${pageNumber}.html`);
    target = new URL(route, source.home).href;
  }
  const result = await cachedFetch(target, 60_000, source.aliases);
  return parseSakura(result.text, result.url, source, pageNumber);
}

/**
 * 嘟嘟噜目录：关键词走 /api/v2/search，分类浏览走 /api/v2/anime/filter。
 * 该站是游标分页（page 参数无效），续页靠 nextCursor。
 */
async function searchDudulu({ q = '', category = '', cursor = '', pageSize = 24 }) {
  const keyword = String(q || '').trim().slice(0, 80);
  if (keyword) {
    const result = await dudulu.search({ q: keyword, pageSize: 30 });
    return { items: result.items, page: 1, nextCursor: '', hasMore: false, source: dudulu.LABEL };
  }
  const result = await dudulu.list({ category, cursor, pageSize });
  return { items: result.items, page: cursor ? 2 : 1, nextCursor: result.nextCursor, hasMore: result.hasMore, source: dudulu.LABEL };
}

function normalizeRankTitle(title) {
  return String(title || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '').slice(0, 120);
}

/** 按来源/分类轮转交错合并，避免榜单被单一分类占满；按标题去重。 */
async function buildAnimeRanking() {
  const tasks = [];
  for (const source of SOURCES) {
    const names = RANKING_CATEGORIES[source.id] || [];
    for (const categoryName of names) {
      const selected = source.categories.find(([name]) => name === categoryName);
      if (!selected) continue;
      tasks.push((async () => {
        try {
          const result = await searchSakura({ sourceId: source.id, category: categoryName, page: 1, clientKey: 'anime-ranking' });
          return { sourceId: source.id, label: source.label, categoryName, categoryPath: selected[1], items: result.items, ok: true, error: '' };
        } catch (error) {
          return { sourceId: source.id, label: source.label, categoryName, categoryPath: selected[1], items: [], ok: false, error: error.message };
        }
      })());
    }
  }

  const streams = await Promise.all(tasks);

  // 嘟嘟噜作为独立来源参与合并：它自带口碑/热度综合排序，单独一条流即可
  try {
    const items = await dudulu.ranking({ pageSize: 24 });
    streams.push({ sourceId: 'dudulu', label: dudulu.LABEL, categoryName: '综合热门', categoryPath: '', items, ok: items.length > 0, error: items.length ? '' : '暂无数据' });
  } catch (error) {
    streams.push({ sourceId: 'dudulu', label: dudulu.LABEL, categoryName: '综合热门', categoryPath: '', items: [], ok: false, error: error.message });
  }

  if (!streams.some((stream) => stream.ok)) throw new Error('热门排行来源暂时不可用');

  const merged = [];
  const seen = new Set();
  for (let index = 0; index < 30 && merged.length < RANKING_LIMIT; index += 1) {
    for (const stream of streams) {
      const item = stream.items[index];
      if (!item) continue;
      const key = normalizeRankTitle(item.title) || item.detailUrl;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push({
        ...item,
        rank: merged.length + 1,
        sourceId: stream.sourceId,
        category: stream.categoryName,
        categoryPath: stream.categoryPath,
      });
      if (merged.length >= RANKING_LIMIT) break;
    }
  }

  const sourceMap = new Map();
  for (const stream of streams) {
    const summary = sourceMap.get(stream.sourceId) || { sourceId: stream.sourceId, label: stream.label, ok: false, count: 0, error: '' };
    summary.ok = summary.ok || stream.ok;
    summary.count += stream.items.length;
    if (!stream.ok) summary.error = stream.error || '分类读取失败';
    sourceMap.set(stream.sourceId, summary);
  }

  return {
    items: merged,
    updatedAt: new Date().toISOString(),
    partial: streams.some((stream) => !stream.ok),
    sources: [...sourceMap.values()],
  };
}

/** 对外只暴露缓存后的聚合结果，5 分钟内不重复打外部站。 */
async function animeRanking() {
  if (rankingCache && Date.now() - rankingCache.at < RANKING_TTL) return rankingCache.value;
  if (rankingPending) return rankingPending;
  rankingPending = buildAnimeRanking()
    .then((value) => {
      rankingCache = { at: Date.now(), value };
      return value;
    })
    .finally(() => { rankingPending = null; });
  return rankingPending;
}

function apiEndpoint(provider, params) {
  const base = String(provider.api || '').replace(/\/+$/, '');
  const prefix = String(provider.apiPrefix || '');
  const endpoint = new URL(`${base}${prefix}`);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') endpoint.searchParams.set(key, String(value));
  return endpoint.href;
}

function mapMacCmsItem(raw, provider) {
  const id = String(raw.vod_id || raw.id || '');
  const detailUrl = provider.siteDomains?.[0] ? new URL(`/detail/${encodeURIComponent(id)}.html`, provider.siteDomains[0]).href : '';
  return normalizedItem({ id, title: raw.vod_name || raw.name, cover: raw.vod_pic || raw.pic, detailUrl, meta: [raw.vod_year, raw.vod_remarks, raw.vod_actor].filter(Boolean).join(' · '), sourceLabel: provider.label });
}

async function searchAggregator({ providerId, q = '', categoryId = '', page = 1 }) {
  const provider = providerById(providerId);
  if (!provider) throw new Error('聚合影視來源不存在');
  const keyword = String(q || '').trim().slice(0, 80);
  // videolist 才会回 vod_pic 封面；ac=list 不含封面欄位，卡片會全部沒圖
  const params = { ac: 'videolist', [provider.pageParam || 'pg']: Math.max(1, Math.min(1000, Number(page) || 1)) };
  if (keyword) params.wd = keyword;
  else if (categoryId) params.t = String(categoryId).slice(0, 20);
  const allowedHosts = [new URL(provider.api).hostname.toLowerCase(), ...(provider.siteDomains || []).map((site) => new URL(site).hostname.toLowerCase())];
  const result = await cachedFetch(apiEndpoint(provider, params), 120_000, [...new Set(allowedHosts)]);
  let json;
  try { json = JSON.parse(result.text); } catch { throw new Error(`${provider.label} 回傳格式不是有效 JSON`); }
  const rawItems = Array.isArray(json.list) ? json.list : Array.isArray(json.data?.list) ? json.data.list : [];
  return { items: rawItems.map((item) => mapMacCmsItem(item, provider)).filter((item) => item.title).slice(0, 60), page: Math.max(1, Number(page) || 1), totalPages: Number(json.pagecount || json.data?.total_page || 0), categories: (json.class || json.data?.class || []).map((item) => ({ id: String(item.type_id || item.id || ''), name: String(item.type_name || item.name || '') })).filter((item) => item.id && item.name).slice(0, 100), source: provider.label };
}

/** 所有已知来源域名（樱花双站 + 聚合站 api/siteDomains），用于校验详情链接与播放页跳转，防止 SSRF。 */
function knownHosts() {
  const hosts = new Set();
  for (const source of SOURCES) for (const alias of source.aliases || []) hosts.add(alias.toLowerCase());
  for (const provider of PROVIDERS) {
    if (provider.api) { try { hosts.add(new URL(provider.api).hostname.toLowerCase()); } catch { /* 忽略无效配置 */ } }
    for (const site of provider.siteDomains || []) { try { hosts.add(new URL(site).hostname.toLowerCase()); } catch { /* 忽略无效配置 */ } }
  }
  return [...hosts];
}

const PLAY_URL_TTL = 120_000;

/**
 * 聚合源解析：卡片 detailUrl 是拼出来的官网 /detail/{id}.html，多数聚合站该路径 404，
 * 真实播放地址在其 API 的 vod_play_url 里。按域名反查 provider → 提取 id → 调 detail 接口。
 * 解析每集地址与分集列表；播放地址是跳转页时再抓一次提取内嵌 m3u8。
 */
function providerByDetailUrl(detailUrl) {
  const host = detailUrl.hostname.toLowerCase();
  return PROVIDERS.find((p) => (p.siteDomains || []).some((site) => {
    try { return new URL(site).hostname.toLowerCase() === host; } catch { return false; }
  })) || null;
}

/** 把 API 的 vod_play_url（`第1集$url#第2集$url`）拆成分集列表 */
function parseVodPlayUrl(raw) {
  const episodes = [];
  for (const seg of String(raw || '').split('#')) {
    const parts = seg.split('$');
    let label = '';
    let url = '';
    for (const part of parts) {
      const m = part.match(/https?:\/\/[^\s]+/);
      if (m) { url = m[0]; label = part.slice(0, m.index).trim(); break; }
    }
    if (!url) continue;
    if (!/^https?:\/\//i.test(url)) continue;
    episodes.push({ url, label: label || `第${episodes.length + 1}集` });
  }
  return episodes;
}

/** 播放地址若是跳转页（非 m3u8/mp4），抓页面提取内嵌的 m3u8/mp4 直链 */
async function resolveEmbeddedMedia(mediaUrl, allowedHosts) {
  if (/\.(m3u8|mp4|webm|mov)(?:[?#]|$)/i.test(mediaUrl)) return mediaUrl;
  try {
    const page = await cachedFetch(mediaUrl, PLAY_URL_TTL, allowedHosts);
    const m = page.text.match(/https?:\/\/[^\s"'<>]+?\.m3u8[^\s"'<>]*/i) || page.text.match(/https?:\/\/[^\s"'<>]+?\.mp4[^\s"'<>]*/i);
    if (m) return m[0];
    // 相对路径：const url = "/xxx/index.m3u8?sign=..."
    const rel = page.text.match(/["'](\/[^"']+\.m3u8[^"']*)["']/i);
    if (rel) return new URL(rel[1], page.url).href;
  } catch { /* 抓不到就用原地址，让播放器兜底 */ }
  return mediaUrl;
}

async function resolveAggregatePlayUrl(detailUrl, provider) {
  const idMatch = detailUrl.pathname.match(/\/detail\/(\d+)\.html/i) || detailUrl.pathname.match(/\/(\d+)\.html/i);
  if (!idMatch) throw new Error('无法从详情链接提取视频 ID');
  const vodId = idMatch[1];
  const detailApi = apiEndpoint(provider, { ac: 'detail', ids: vodId });
  const allowedHosts = [new URL(provider.api).hostname.toLowerCase(), ...(provider.siteDomains || []).map((s) => { try { return new URL(s).hostname.toLowerCase(); } catch { return ''; } }).filter(Boolean)];
  const result = await cachedFetch(detailApi, PLAY_URL_TTL, [...new Set(allowedHosts)]);
  let json;
  try { json = JSON.parse(result.text); } catch { throw new Error(`${provider.label} 详情接口返回格式异常`); }
  const item = (Array.isArray(json.list) ? json.list : (json.data && Array.isArray(json.data.list) ? json.data.list : []))[0];
  if (!item) throw new Error('该来源未提供此视频详情');
  const episodes = parseVodPlayUrl(item.vod_play_url);
  if (!episodes.length) throw new Error('该来源未提供可播放地址');
  const first = await resolveEmbeddedMedia(episodes[0].url, []);
  const type = /\.m3u8(?:[?#]|$)/i.test(first) ? 'm3u8' : /\.(mp4|webm|mov)(?:[?#]|$)/i.test(first) ? 'mp4' : 'unknown';
  return {
    url: first,
    type,
    from: String(item.vod_play_from || ''),
    title: String(item.vod_name || '').slice(0, 200),
    episodes,
    source: detailUrl.hostname,
  };
}

/**
 * 解析资源站详情页的真实播放地址。
 * 樱花站：详情页 → /vod/play/ → player_aaaa JSON（苹果 CMS 网页结构）。
 * 聚合站：详情 URL 反查 provider → API detail 接口取 vod_play_url（这些站的官网详情页多为 404）。
 * 只返回播放地址元数据，不代理、不缓存视频流本身；能否播放取决于来源 CDN 与浏览器网络。
 */
async function resolvePlayUrl(rawDetailUrl) {
  const input = String(rawDetailUrl || '').trim();
  let detail;
  try { detail = new URL(input); } catch { throw new Error('详情链接无效'); }
  if (detail.protocol !== 'https:' && detail.protocol !== 'http:') throw new Error('详情链接只接受 HTTP(S)');

  const hosts = knownHosts();
  if (!hosts.includes(detail.hostname.toLowerCase())) throw new Error('该来源不在支持列表内');

  // 聚合源走 API detail 接口；樱花站继续走下面的 HTML 解析
  const aggregateProvider = providerByDetailUrl(detail);
  if (aggregateProvider) return resolveAggregatePlayUrl(detail, aggregateProvider);

  const detailPage = await cachedFetch(detail.href, PLAY_URL_TTL, hosts);

  // 分集列表：详情/播放页里所有 /vod/play/ 链接，去重保留顺序
  const $ = cheerio.load(detailPage.text);
  const episodes = [];
  const seen = new Set();
  $('a[href*="/vod/play/"]').each((_, node) => {
    const href = $(node).attr('href') || '';
    let absolute;
    try { absolute = new URL(href, detailPage.url).href; } catch { return; }
    const parsed = new URL(absolute);
    if (!hosts.includes(parsed.hostname.toLowerCase()) || seen.has(absolute)) return;
    seen.add(absolute);
    episodes.push({ url: absolute, label: $(node).text().trim().slice(0, 40) || `第${episodes.length + 1}集` });
  });

  // 优先取播放页（详情页第一条 /vod/play/ 链接），没有则用详情页本身尝试
  const playUrl = episodes[0]?.url || detail.href;
  const playPageUrl = new URL(playUrl);
  if (!hosts.includes(playPageUrl.hostname.toLowerCase())) throw new Error('播放页来源无效');
  const playPage = await cachedFetch(playUrl, PLAY_URL_TTL, hosts);

  // 解析 player_aaaa={...}：注意 JSON 里 url 可能是 \/\/ 转义
  const match = playPage.text.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/) || playPage.text.match(/player_aaaa\s*=\s*(\{[\s\S]*?\});/);
  if (!match) throw new Error('来源未提供可解析的播放地址（页面结构可能已变更）');
  let data;
  try { data = JSON.parse(match[1].replace(/\\\//g, '/')); } catch { throw new Error('播放地址解析失败'); }

  const rawUrl = String(data.url || '').trim();
  let mediaUrl = '';
  try {
    const resolved = new URL(rawUrl, playPage.url);
    if (resolved.protocol === 'https:' || resolved.protocol === 'http:') mediaUrl = resolved.href;
  } catch { /* 无有效地址 */ }
  if (!mediaUrl) throw new Error('来源播放地址为空或无效');

  const type = /\.m3u8(?:[?#]|$)/i.test(mediaUrl) ? 'm3u8' : /\.(mp4|webm|mov)(?:[?#]|$)/i.test(mediaUrl) ? 'mp4' : 'unknown';
  return {
    url: mediaUrl,
    type,
    from: String(data.from || ''),
    title: String(data.vod_data?.vod_name || '').replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))).slice(0, 200),
    episodes: episodes.slice(0, 200),
    source: detail.hostname,
  };
}

module.exports = { sourceList, providers, searchSakura, searchDudulu, searchAggregator, animeRanking, resolvePlayUrl, knownHosts };
