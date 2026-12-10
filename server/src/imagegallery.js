'use strict';

const cheerio = require('cheerio');
const legado = require('./legado');

const ORIGIN = 'https://ssimg.xyz';
const CATEGORIES = [
  { key: 'home', label: '首頁', path: (page) => `/page/${page}/` },
  { key: 'r18', label: 'R18', path: (page) => `/category/r18/${page}/` },
  { key: 'r15', label: 'R15', path: (page) => `/category/r15/${page}/` },
  { key: 'cos', label: 'COS', path: (page) => `/category/cos/${page}/` },
];
const CACHE_MS = 45_000;
const cache = new Map();
let lastRequestAt = 0;
let serial = Promise.resolve();

function validSiteUrl(raw) {
  const url = new URL(String(raw || ''), `${ORIGIN}/`);
  const host = url.hostname.toLowerCase();
  if (!['http:', 'https:'].includes(url.protocol) || !(host === 'ssimg.xyz' || host.endsWith('.ssimg.xyz')) || url.username || url.password) {
    throw new Error('只允許 ssimg.xyz 網站與其圖片子網域');
  }
  return url;
}

async function requestPage(rawUrl) {
  const url = validSiteUrl(rawUrl);
  const key = url.href;
  const saved = cache.get(key);
  if (saved && Date.now() - saved.time < CACHE_MS) return saved.value;
  let release;
  const previous = serial;
  serial = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    const wait = Math.max(0, 1000 - (Date.now() - lastRequestAt));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    let current = url;
    let response;
    for (let redirects = 0; redirects <= 3; redirects += 1) {
      await legado.assertPublicHost(current.href);
      response = await fetch(current, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
          Referer: `${ORIGIN}/`,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9',
        }, redirect: 'manual', signal: AbortSignal.timeout(15000),
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      if (redirects === 3) throw new Error('圖集頁重定向次數過多');
      current = validSiteUrl(new URL(response.headers.get('location') || '', current).href);
    }
    if (!response.ok) throw new Error(`圖片來源返回 HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 8_000_000) throw new Error('圖片來源頁面超過 8 MB');
    const value = { html: new TextDecoder('utf-8').decode(bytes), url: response.url || url.href };
    cache.set(key, { time: Date.now(), value });
    return value;
  } finally { release(); }
}

function imageUrl(raw, baseUrl) {
  if (!raw) return '';
  try { return validSiteUrl(new URL(raw, baseUrl).href).href; } catch { return ''; }
}

function categoryPath(key, page) {
  const category = CATEGORIES.find((item) => item.key === key) || CATEGORIES[0];
  return category.path(Math.max(1, Math.floor(Number(page) || 1)));
}

async function list({ category = 'home', page = 1, q = '' } = {}) {
  const currentPage = Math.max(1, Math.floor(Number(page) || 1));
  const query = String(q || '').trim().slice(0, 80);
  const path = query
    ? `/search/${encodeURIComponent(query)}/${currentPage}/`
    : categoryPath(category, currentPage);
  const result = await requestPage(new URL(path, `${ORIGIN}/`).href);
  const $ = cheerio.load(result.html);
  const items = [];
  $('.item').each((index, node) => {
    if (items.length >= 60) return;
    const item = $(node);
    const link = item.find('.item-link').first();
    const title = item.find('.item-link-text').first().text().trim() || link.attr('title') || '';
    const href = link.attr('href') || item.find('a[href]').first().attr('href') || '';
    const image = item.find('img').first();
    const cover = imageUrl(image.attr('data-original') || image.attr('src') || '', result.url);
    if (!title || !href) return;
    const url = imageUrl(href, result.url);
    if (!url) return;
    items.push({ id: url, title: title.slice(0, 180), url, cover, category: CATEGORIES.find((entry) => entry.key === category)?.label || '搜索結果' });
  });
  const nextLink = $('a[rel="next"], .pagination a.next, a.next').first().attr('href');
  const nextPage = nextLink ? imageUrl(nextLink, result.url) : '';
  const hasMore = Boolean(nextPage) || items.length > 0;
  return { items, page: currentPage, hasMore, nextUrl: nextPage };
}

async function detail(rawUrl) {
  const result = await requestPage(validSiteUrl(rawUrl).href);
  const $ = cheerio.load(result.html);
  const title = $('h1').first().text().trim() || $('title').first().text().trim() || '未命名圖集';
  const nodes = $('div[data-fancybox="gallery"]');
  const seen = new Set();
  const images = [];
  nodes.each((_, node) => {
    const src = imageUrl($(node).attr('data-src') || '', result.url);
    if (src && !seen.has(src)) { seen.add(src); images.push(src); }
  });
  if (!images.length) {
    $('img.post-item-img').each((_, node) => {
      const src = imageUrl($(node).attr('data-original') || $(node).attr('src') || '', result.url);
      if (src && !seen.has(src)) { seen.add(src); images.push(src); }
    });
  }
  return { id: result.url, title: title.slice(0, 180), url: result.url, images };
}

module.exports = { ORIGIN, CATEGORIES: CATEGORIES.map(({ key, label }) => ({ key, label })), list, detail };
