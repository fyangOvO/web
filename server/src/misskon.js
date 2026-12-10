'use strict';

/**
 * MissKon.us 图片来源适配器（把 Legado 订阅源里的 JS 规则搬到服务端）。
 * 只抓公开 HTML 与公开图片 CDN；域名严格白名单，出站请求做公网地址校验。
 * 站点自述限频 60 req/min，这里做串行队列 + 1 秒间隔 + 缓存。
 */

const cheerio = require('cheerio');
const legado = require('./legado');

const PUBLISHER = 'https://misskon.cc';
const DEFAULT_LINE = 'https://misskon.us';
const IMAGE_HOST = 'images.misskon.us';
const ALLOWED_HOSTS = new Set([
  'misskon.us', 'www.misskon.us', 'misskon.org', 'www.misskon.org',
  'misskon.cc', 'www.misskon.cc', IMAGE_HOST,
]);
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const CACHE_MS = 45_000;
const MIN_GAP_MS = 1000;
const MAX_IMAGE_COUNT = 1200;

/** slug 与订阅源 sortUrl 完全一致，label 只影响本站显示。 */
const SERIES = [
  ['a4u', 'A4U'], ['ai-photos', 'AI 写真'], ['aiss', 'AISS'], ['all-xiuren', '秀人合集'],
  ['artgravia', 'ArtGravia'], ['beijing-angel', '北京天使'], ['book-scans', '写真杂志'],
  ['chinese-nude', '国模写真'], ['chinese-studios', '国内机构'], ['ddy', 'DDY'],
  ['dongguan-vgirls', '东莞女孩'], ['ed-mosaic', 'ED 马赛克'], ['escape', 'Escape'],
  ['espacia-korea', 'Espacia Korea'], ['fairy-club', 'Fairy Club'], ['fantasy-factory', 'Fantasy Factory'],
  ['flash', 'Flash'], ['friday', 'Friday'], ['girlt', 'GirlT'], ['graphis', 'Graphis'],
  ['hongkong-nude', '中国香港写真'], ['huang-fu', '皇甫'], ['iss', 'ISS'],
  ['japanese-nude', '日系写真'], ['jvid', 'JVID'], ['korean-nude', '韩系写真'],
  ['leaked', '网络流出'], ['litu100', 'LITU100'], ['loozy', 'Loozy'], ['makemodel', 'MakeModel'],
  ['metcn', 'METCN'], ['midnight-project', 'Midnight Project'], ['missleg', 'MissLeg'],
  ['morning-sexy', '晨间写真'], ['other-photos', '其它写真'], ['other-regions', '其它地区'],
  ['other-studios', '其它机构'], ['pandora', 'Pandora'], ['pans', 'PANS'],
  ['partycat', 'PartyCat'], ['pomelo', 'Pomelo'], ['prestige', 'Prestige'], ['pure-media', 'Pure Media'],
  ['sivvi-studio', 'SIVVI Studio'], ['sk-silk', 'SK 丝袜'], ['street-snap', '街拍'],
  ['super-pose-book', '姿势图鉴'], ['taiwan-nude', '中国台湾写真'], ['toutiaogirls', '头条女孩'],
  ['tpimage', 'TPImage'], ['tuigirl', '推女郎'], ['u238', 'U238'], ['ugirls', 'UGirls'],
  ['urabon', '裏本'], ['weekly-post-digital-photo', '周刊数字写真'], ['wind-sings', '风吟'],
  ['wuji-works', '无极作品'], ['x-city', 'X-City'], ['xing-se', '性感写真'],
  ['youmei', '尤美'], ['youmi', '优米'],
];

/** 两个来源：一个是纯净的最新作品流，一个是完整系列图库。 */
const SOURCES = [
  { id: 'misskon-art', label: '艺术摄影作品', home: `${DEFAULT_LINE}/zh/`, mode: 'latest' },
  { id: 'misskon', label: 'MissKon写真图库', home: `${DEFAULT_LINE}/zh/`, mode: 'full' },
];

const cache = new Map();
let serial = Promise.resolve();
let lastRequestAt = 0;

function allowedUrl(raw, base) {
  const url = new URL(String(raw || ''), base || `${DEFAULT_LINE}/`);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password) {
    throw new Error('只接受 misskon.us 站点与图片 CDN 的 HTTPS 地址');
  }
  return url;
}

function normalizeLine(raw) {
  const value = String(raw || '').trim();
  if (!value) return DEFAULT_LINE;
  const url = allowedUrl(value.startsWith('http') ? value : `https://${value}`);
  if (['misskon.cc', 'www.misskon.cc'].includes(url.hostname.toLowerCase())) return DEFAULT_LINE;
  return url.origin;
}

async function fetchPage(rawUrl, { ttl = CACHE_MS } = {}) {
  const url = allowedUrl(rawUrl);
  const key = url.href;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;

  let release;
  const previous = serial;
  serial = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    const wait = MIN_GAP_MS - (Date.now() - lastRequestAt);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();

    await legado.assertPublicHost(url.href);
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        Referer: `${normalizeLine(url.origin)}/zh/`,
      },
    });
    if (!response.ok) throw new Error(`MissKon 返回 HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 10_000_000) throw new Error('MissKon 页面超过 10 MB');
    let value;
    if (/json/i.test(response.headers.get('content-type') || '') || key.endsWith('.json')) {
      try { value = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('发布页数据格式异常'); }
    } else {
      value = { html: bytes.toString('utf8'), url: response.url || key };
    }
    cache.set(key, { at: Date.now(), value });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return value;
  } finally { release(); }
}

/** 发布页 misskon.cc/data.json → primary + mirrors；失败时回退静态默认值。 */
async function lines() {
  const result = [];
  try {
    const data = await fetchPage(`${PUBLISHER}/data.json`, { ttl: 300_000 });
    if (data?.primary?.url) result.push(normalizeLine(data.primary.url));
    for (const mirror of data?.mirrors || []) {
      if (mirror?.url) result.push(normalizeLine(mirror.url));
    }
  } catch { /* 发布页不可达时用内置地址 */ }
  for (const fallback of [DEFAULT_LINE, 'https://misskon.org']) {
    if (!result.includes(fallback)) result.push(fallback);
  }
  return [...new Set(result)].slice(0, 12);
}

/** 测速：抓 /zh/albums 记录耗时；不并发，避免触发站点限频。 */
async function testLines() {
  const targets = await lines();
  const rows = [];
  for (const line of targets) {
    const start = Date.now();
    try {
      await fetchPage(`${line}/zh/albums`, { ttl: 0 });
      rows.push({ line, ms: Date.now() - start, ok: true });
    } catch (error) {
      rows.push({ line, ms: 0, ok: false, error: String(error.message || error).slice(0, 100) });
    }
  }
  return rows;
}

async function fastestLine() {
  const rows = await testLines();
  const ok = rows.filter((row) => row.ok).sort((a, b) => a.ms - b.ms);
  return ok[0]?.line || DEFAULT_LINE;
}

function categories(sourceId = 'misskon') {
  if (String(sourceId) === 'misskon-art') {
    return [
      { key: 'latest', label: '最新作品' },
      { key: 'all', label: '全部图集' },
    ];
  }
  return [
    { key: 'latest', label: '最新图集' },
    { key: 'all', label: '所有分类' },
    ...SERIES.map(([slug, label]) => ({ key: slug, label })),
  ];
}

function targetUrl(line, category, page, q) {
  const base = normalizeLine(line);
  const number = Math.max(1, Math.min(5000, Math.trunc(Number(page) || 1)));
  const keyword = String(q || '').trim().slice(0, 80);
  if (keyword) return `${base}/zh/albums/search?q=${encodeURIComponent(keyword)}&page=${number}`;
  if (category === 'all' || category === 'home') return `${base}/zh/?page=${number}`;
  if (category === 'latest' || !category) return `${base}/zh/albums?page=${number}`;
  const slug = SERIES.find(([key]) => key === category)?.[0];
  if (!slug) throw new Error('未知图集分类');
  return `${base}/zh/series/${slug}?page=${number}`;
}

function stripTags(raw) { return String(raw || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }

async function list({ line = DEFAULT_LINE, category = 'latest', page = 1, q = '', sourceId = 'misskon' } = {}) {
  const url = targetUrl(line, category, page, q);
  const result = await fetchPage(url);
  const $ = cheerio.load(result.html);
  const categoryLabel = categories(sourceId).find((entry) => entry.key === category)?.label || (q ? '搜索结果' : '最新图集');
  const items = [];
  const seen = new Set();
  $('a.album-card').each((_, node) => {
    if (items.length >= 60) return;
    const card = $(node);
    const href = card.attr('href') || '';
    let detailUrl;
    try { detailUrl = allowedUrl(href, result.url).href; } catch { return; }
    if (seen.has(detailUrl)) return;
    seen.add(detailUrl);
    const image = card.find('img').first();
    const coverRaw = image.attr('src') || image.attr('data-src') || image.attr('data-original') || '';
    let cover = '';
    try { cover = allowedUrl(coverRaw, result.url).href; } catch { /* 无封面则空 */ }
    const title = stripTags(card.find('h3').first().text()) || stripTags(image.attr('alt')) || stripTags(card.text()).slice(0, 80) || '未命名图集';
    const badge = stripTags(card.find('span').first().text()).slice(0, 40);
    items.push({ id: detailUrl, title: title.slice(0, 180), url: detailUrl, cover, category: categoryLabel, meta: badge });
  });
  const nextHref = $('a[rel="next"]').first().attr('href') || '';
  let nextUrl = '';
  try { nextUrl = allowedUrl(nextHref, result.url).href; } catch { /* 无下一页 */ }
  return { items, page: Math.max(1, Number(page) || 1), hasMore: Boolean(nextUrl), nextUrl };
}

/** 详情页：按订阅源规则从 photos/{slug}/{1..N}.webp 直构图链，只抓一次 HTML。 */
async function detail(rawUrl, line = DEFAULT_LINE) {
  const url = allowedUrl(rawUrl, `${normalizeLine(line)}/zh/`).href;
  const result = await fetchPage(url);
  const html = result.html;
  const $ = cheerio.load(html);

  const title = stripTags($('h1').first().text()) || '未命名图集';
  const slugMatch = html.match(/photos\/([a-z0-9-]+)\/cover\.webp/i);
  const slug = slugMatch?.[1] || '';
  const countMatch = html.match(/(\d[\d,]*)\s*张照片/);
  const fallbackMatch = html.match(/(\d[\d,]+)\s*张/);
  let total = Number(String(countMatch?.[1] || fallbackMatch?.[1] || '').replace(/,/g, '')) || 0;
  if (total > MAX_IMAGE_COUNT) total = MAX_IMAGE_COUNT;

  const images = [];
  const seen = new Set();
  const add = (src) => {
    try {
      const safe = allowedUrl(src, result.url).href;
      if (!seen.has(safe)) { seen.add(safe); images.push(safe); }
    } catch { /* 跳过非白名单图片 */ }
  };

  if (slug && total > 0) {
    for (let index = 1; index <= total; index += 1) add(`${normalizeLine(IMAGE_HOST)}/photos/${slug}/${index}.webp`);
  } else {
    // 总数解析失败时退回页面里实际出现的图片链接
    const found = Array.from(html.matchAll(/https?:\/\/images\.misskon\.us\/photos\/[a-z0-9-]+\/\d+\.webp/g)).map((match) => match[0]);
    for (const src of found) add(src);
    $('img[src]').each((_, node) => add($(node).attr('src')));
  }

  const keywords = stripTags((html.match(/"keywords":"([^"]*)"/) || [])[1]);
  const datePublished = String((html.match(/"datePublished":"([^"]*)"/) || [])[1] || '').slice(0, 10);
  const model = stripTags((html.match(/"creator":\{"@type":"Person","name":"([^"]*)"/) || [])[1]);
  return {
    id: result.url, title: title.slice(0, 180), url: result.url, images,
    meta: [model && `模特 ${model}`, keywords && `标签 ${keywords}`, datePublished && `发布 ${datePublished}`, total && `${total} 张`].filter(Boolean).join(' · ').slice(0, 300),
  };
}

module.exports = {
  PUBLISHER, DEFAULT_LINE, IMAGE_HOST, SOURCES, SERIES,
  lines, testLines, fastestLine, categories, list, detail,
};
