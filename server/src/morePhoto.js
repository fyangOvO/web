'use strict';
/**
 * 图片/写真订阅源 → 图片收藏馆适配器。
 * 收录：次元岛图集（ciyuandao.com）、福利吧（fulibus.net）、花瓣（api.huaban.com）。
 * 只走公开页面/API；图片地址按站点白名单校验；不抓取也不展示任何指向未成年人的分类。
 */
const cheerio = require('cheerio');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const CACHE_MS = 60_000;
const cache = new Map();

const SOURCES = [
  { id: 'ciyuandao', label: '次元岛图集', home: 'http://ciyuandao.com/photo' },
  { id: 'fulibus', label: '福利吧', home: 'http://fulibus.net/' },
  { id: 'huaban', label: '花瓣', home: 'https://huaban.com/' },
];

const CATEGORIES = {
  ciyuandao: [
    { key: '1', label: '正片' }, { key: '2', label: '私影' }, { key: '3', label: '预告' },
    { key: '0', label: '最新' }, { key: '0-1', label: '精选' }, { key: '0-2', label: '周榜' }, { key: '0-3', label: '月榜' },
  ],
  fulibus: [
    { key: 'latest', label: '最新' }, { key: 'hot', label: '热门' },
  ],
  huaban: [
    { key: 'popular', label: '热门' }, { key: 'travel_places', label: '旅行' },
    { key: 'illustration', label: '漫画' }, { key: 'anime', label: '动漫' },
  ],
};

function allow(url, hosts, base) {
  try {
    const u = new URL(String(url || ''), base || 'http://localhost/');
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    if (u.username || u.password) return '';
    if (hosts && !hosts.some((h) => u.hostname.toLowerCase() === h || u.hostname.toLowerCase().endsWith('.' + h))) return '';
    return u.href;
  } catch { return ''; }
}

async function fetchText(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(12000), headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9', Referer: new URL(url).origin + '/' } });
  if (!res.ok) throw new Error(`来源返回 HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 8_000_000) throw new Error('来源页面超过 8 MB');
  const value = { html: bytes.toString('utf8'), url: res.url || url };
  cache.set(url, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}

const CIYUAN_IMG = ['img.ciyuandao.com', 'ciyuandao.com'];
const FULI_IMG = ['sogoucdn.com', 'sinaimg.cn', 'qhimg.com', 'fulibus.net'];
const HUABAN_IMG = ['huaban.com', 'huabanimg.com', 'hbimg.com', 'mihuashi.com'];

function listUrl(sourceId, category, page) {
  const n = Math.max(1, Math.min(200, Math.trunc(Number(page) || 1)));
  if (sourceId === 'ciyuandao') {
    const [type = '0', extra = '0'] = String(category || '0').split('-');
    return `http://ciyuandao.com/photo/list/${type}-${extra}-${n}`;
  }
  if (sourceId === 'fulibus') return n === 1 ? 'http://fulibus.net/' : `http://fulibus.net/page/${n}/`;
  const HB = { popular: 'popular', travel_places: 'favorite/travel_places', illustration: 'favorite/illustration', anime: 'favorite/anime' };
  return `https://api.huaban.com/${HB[category] || 'popular'}?limit=100`;
}

function parseCiyuan(html, base) {
  const $ = cheerio.load(html);
  const items = [];
  const seen = new Set();
  $('a.tits').each((_, node) => {
    if (items.length >= 60) return;
    const a = $(node);
    const li = a.closest('li');
    const href = allow(a.attr('href'), ['ciyuandao.com'], base);
    if (!href || seen.has(href)) return;
    seen.add(href);
    const img = li.find('img').first();
    const cover = allow(img.attr('src') || img.attr('data-src'), CIYUAN_IMG, base);
    const title = a.text().trim().slice(0, 180) || '未命名图集';
    const meta = li.find('.blue, .greyc').first().text().trim().slice(0, 40);
    items.push({ id: href, title, url: href, cover, category: '图集', meta });
  });
  return items;
}

function parseFulibus(html, base) {
  const $ = cheerio.load(html);
  const items = [];
  const seen = new Set();
  $('article').each((_, node) => {
    if (items.length >= 60) return;
    const card = $(node);
    const href = allow(card.find('h2 a').first().attr('href') || card.find('a.focus').first().attr('href'), ['fulibus.net'], base);
    if (!href || seen.has(href)) return;
    seen.add(href);
    const img = card.find('img').first();
    const cover = allow(img.attr('src') || img.attr('data-src'), FULI_IMG, base);
    const title = card.find('h2 a').first().attr('title') || card.find('h2').first().text().trim() || '未命名图集';
    items.push({ id: href, title: String(title).trim().slice(0, 180), url: href, cover, category: '写真', meta: '' });
  });
  return items;
}

function parseHuaban(json) {
  let data; try { data = JSON.parse(json); } catch { return []; }
  const pins = Array.isArray(data.pins) ? data.pins : [];
  const items = [];
  const seen = new Set();
  for (const p of pins.slice(0, 60)) {
    if (!p || !p.pin_id) continue;
    const url = `https://huaban.com/pins/${p.pin_id}`;
    if (seen.has(url)) continue;
    seen.add(url);
    const cover = allow(p.file?.url, HUABAN_IMG);
    const title = String(p.board?.title || p.raw_text || '花瓣图集').trim().slice(0, 180);
    items.push({ id: url, title, url, cover, category: '美图', meta: p.user?.username ? `By ${p.user.username}` : '' });
  }
  return items;
}

async function list({ source = 'ciyuandao', category = '', page = 1 } = {}) {
  const sid = SOURCES.some((s) => s.id === source) ? source : 'ciyuandao';
  const url = listUrl(sid, category || (CATEGORIES[sid][0]?.key || ''), page);
  const result = await fetchText(url);
  let items;
  if (sid === 'huaban') items = parseHuaban(result.html);
  else if (sid === 'fulibus') items = parseFulibus(result.html, result.url);
  else items = parseCiyuan(result.html, result.url);
  return { items, page: Math.max(1, Number(page) || 1), hasMore: items.length >= 20, nextUrl: '' };
}

async function detail(rawUrl, source) {
  const url = allow(rawUrl);
  if (!url) throw new Error('图片地址无效');
  const host = new URL(url).hostname.toLowerCase();
  // 花瓣 pin 只有一张主图，直接返回
  if (host.includes('huaban')) {
    const result = await fetchText('https://api.huaban.com/popular?limit=100');
    const data = JSON.parse(result.html);
    const pin = (data.pins || []).find((p) => url.includes('/pins/' + p.pin_id));
    const image = pin?.file?.url ? [allow(pin.file.url, HUABAN_IMG)] : [];
    return { id: url, title: String(pin?.board?.title || pin?.raw_text || '花瓣图集').slice(0, 180), url, images: image.filter(Boolean), meta: `${image.filter(Boolean).length} 张` };
  }
  const result = await fetchText(url);
  const $ = cheerio.load(result.html);
  const hosts = host.includes('ciyuandao') ? CIYUAN_IMG : FULI_IMG;
  const title = ($('h1').first().text().trim() || $('h2').first().text().trim() || $('title').first().text().trim() || '未命名图集').slice(0, 180);
  const seen = new Set();
  const images = [];
  $('img').each((_, node) => {
    const src = allow($(node).attr('data-original') || $(node).attr('src') || $(node).attr('data-src'), hosts, result.url);
    if (src && !seen.has(src) && !/logo|icon|avatar|loading/i.test(src)) { seen.add(src); images.push(src); }
  });
  return { id: url, title, url, images, meta: `${images.length} 张` };
}

function categories(source) { return CATEGORIES[source] || CATEGORIES.ciyuandao; }

module.exports = { SOURCES, categories, list, detail };
