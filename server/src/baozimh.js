'use strict';

/**
 * 包子漫畫（baozimh）來源適配器。
 *
 * 站長給的 Legado 書源指向 www.baozimh.com，但那組域名全部 302 到
 * cn.bzmgcn.com 並返回 gatekeeper 人機挑戰（403 challenge_required），
 * 服務端過不去。可用的鏡像是 baozimh.org（同名鏡像 godamh.com）：
 *
 *   - 列表：/hots、/manga、/manga-genre/{kr,cn,jp}、/manga-tag/{tag}
 *           卡片為 a[href^="/manga/"] → h3 標題 + img.card 封面
 *           （分頁參數 ?page=N 無效，站點只給首頁 27 條，故不分頁）
 *   - 搜索：/s?q=<keyword>（不是 /search），返回同一套卡片
 *   - 詳情：/manga/{slug} → h1「書名 + 連載狀態」、og:image 封面、
 *           [data-mid] 為上游漫畫 id、ld+json 內有作者與題材
 *   - 章節：https://v2.apikk.top/api/manga/get?mid={mid}&mode=all
 *   - 正文：https://v2.apikk.top/api/v2/chapter/getinfo?m={mid}&c={chapterId}
 *           返回 data.info.images = { images: <加密字串>, line }，
 *           需用站內 /assets/runtime/chapter-decoder.js 解密成
 *           [{ order, url: '/scomic/…webp' }]，再拼上圖床域名。
 *
 * 解密器是混淆過的腳本，且內建站點白名單自檢（location.hostname 不在
 * 白名單裡就 throw new Error('x0')）。所以在 Node 的 vm 沙箱裡把
 * location.hostname 設成 'baozimh.org' 即可正常執行，解密完全在本機完成，
 * 不需要瀏覽器。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const cheerio = require('cheerio');

const BASE = 'https://baozimh.org';
/** 解密器白名單裡的一個站點，僅用於滿足它的自檢，不代表真的訪問 */
const DECODER_HOST = 'baozimh.org';
const API = 'https://v2.apikk.top';

/** 圖床：line=2 用 nd2，其餘用 nd3；route c 為漫畫圖、t 為備用線路 */
const IMAGE_HOSTS = {
  c: { 2: 'https://c-nd2-1.6wm.top', default: 'https://c-nd3-1.6wm.top' },
  t: { 2: 'https://t-nd2-1.6wm.top', default: 'https://t-nd3-1.6wm.top' },
};

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  Referer: `${BASE}/`,
};

/** 分類入口：key 即顯示名，值是相對路徑 */
const EXPLORE = [
  ['人氣推薦', '/hots'],
  ['全部漫畫', '/manga'],
  ['韓漫', '/manga-genre/kr'],
  ['國漫', '/manga-genre/cn'],
  ['日漫', '/manga-genre/jp'],
  ['穿越', '/manga-tag/chuanyue'],
  ['大女主', '/manga-tag/danvzhu'],
  ['戀愛', '/manga-tag/lianai'],
  ['系統', '/manga-tag/xitong'],
  ['復仇', '/manga-tag/fuchou'],
  ['玄幻', '/manga-tag/xuanhuan'],
  ['熱血', '/manga-tag/rexue'],
];
const EXPLORE_MAP = new Map(EXPLORE);

/* ---------------- 請求（排隊 + 快取） ---------------- */

let queue = Promise.resolve();
let lastRequest = 0;
const cache = new Map();

async function request(url, { json = false, cacheMs = 120_000, headers = {} } = {}) {
  const key = `${json ? 'j' : 'h'} ${url}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < cacheMs) return hit.value;

  let release;
  const previous = queue;
  queue = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    const gap = Math.max(0, 300 - (Date.now() - lastRequest));
    if (gap) await new Promise((r) => setTimeout(r, gap));
    lastRequest = Date.now();

    const response = await fetch(url, {
      headers: { ...HEADERS, ...headers },
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) throw new Error(`包子漫畫回應 HTTP ${response.status}`);
    const value = json ? await response.json() : await response.text();
    cache.set(key, { time: Date.now(), value });
    if (cache.size > 240) cache.delete(cache.keys().next().value);
    return value;
  } finally {
    release();
  }
}

/* ---------------- 解密器（本機 vm 執行，一次載入後復用） ---------------- */

let decoderPromise = null;

function makeSandbox() {
  const noop = () => {};
  const sandbox = {
    document: {
      createElement: () => ({ style: {}, dataset: {}, setAttribute: noop, appendChild: noop, addEventListener: noop, getContext: () => null, remove: noop }),
      head: { appendChild: noop },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: noop,
      body: { style: {}, appendChild: noop },
      documentElement: { classList: { add: noop, toggle: noop } },
      cookie: '',
      referrer: `${BASE}/`,
    },
    navigator: { userAgent: HEADERS['User-Agent'], language: 'zh-CN', languages: ['zh-CN'], platform: 'Win32' },
    location: {
      href: `${BASE}/`,
      hostname: DECODER_HOST,
      host: DECODER_HOST,
      origin: BASE,
      pathname: '/',
      protocol: 'https:',
      search: '',
      hash: '',
      port: '',
    },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop },
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    atob: (s) => Buffer.from(String(s), 'base64').toString('binary'),
    btoa: (s) => Buffer.from(String(s), 'binary').toString('base64'),
    TextDecoder, TextEncoder, URL, URLSearchParams, Uint8Array, ArrayBuffer, DataView,
    crypto: crypto.webcrypto,
    performance: { now: () => Date.now() },
    fetch: (...args) => fetch(...args),
    XMLHttpRequest: function XMLHttpRequest() { this.open = noop; this.send = noop; this.setRequestHeader = noop; },
    Image: function Image() { this.src = ''; },
    MutationObserver: function MutationObserver() { this.observe = noop; this.disconnect = noop; },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.top = sandbox;
  sandbox.parent = sandbox;
  sandbox.document.defaultView = sandbox;
  return sandbox;
}

/** 取得解密器；失敗就快取失敗結果，避免每次請求都重試 */
function getDecoder() {
  if (decoderPromise) return decoderPromise;
  decoderPromise = (async () => {
    const source = await request(`${BASE}/assets/runtime/chapter-decoder.js`, { cacheMs: 6 * 3600_000 });
    const sandbox = makeSandbox();
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { timeout: 20_000, filename: 'chapter-decoder.js' });
    const cimg = sandbox.__cimg || (sandbox.window && sandbox.window.__cimg);
    if (!cimg || typeof cimg.r !== 'function') throw new Error('章節解密器未就緒');
    return cimg;
  })();
  decoderPromise.catch(() => { decoderPromise = null; });
  return decoderPromise;
}

/* ---------------- 解析工具 ---------------- */

function absolute(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (value.startsWith('//')) return `https:${value}`;
  if (/^https?:\/\//i.test(value)) return value;
  return new URL(value, BASE).href;
}

function cleanText(value) {
  return String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function slugFromHref(href) {
  const match = String(href || '').match(/\/manga\/([^/?#]+)/);
  return match ? match[1] : '';
}

function imageBase(line, route = 'c') {
  const group = IMAGE_HOSTS[route] || IMAGE_HOSTS.c;
  return Number(line) === 2 ? group[2] : group.default;
}

function proxied(url) {
  return `/api/manga-online/baozimh/image?u=${encodeURIComponent(url)}`;
}

/* ---------------- 對外接口 ---------------- */

function categories() {
  return [{ key: 'all', label: '全部題材' }, ...EXPLORE.map(([label]) => ({ key: label, label }))];
}

function parseCards(html) {
  const $ = cheerio.load(html);
  const items = [];
  const seen = new Set();
  $('a[href^="/manga/"]').each((i, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    const id = slugFromHref(href);
    const img = $a.find('img').first();
    const title = cleanText($a.find('h3').first().text()) || cleanText(img.attr('alt'));
    if (!id || !title || seen.has(id)) return;
    seen.add(id);
    items.push({
      id,
      title,
      cover: absolute(img.attr('src') || img.attr('data-src')),
      author: '',
      description: '',
      tags: [],
      kind: '',
      status: '',
      rating: 0,
      updated: '',
    });
  });
  return items;
}

async function list({ category = 'all', q = '', page = 1 } = {}) {
  const keyword = String(q || '').trim().slice(0, 60);
  // 站點分頁參數無效（?page=N 內容不變），所以只取首頁，hasMore 恆為 false
  const pageNo = Math.max(1, Number(page) || 1);

  if (keyword) {
    const html = await request(`${BASE}/s?q=${encodeURIComponent(keyword)}`, { cacheMs: 120_000 });
    const items = parseCards(html);
    return { items, hasMore: false, page: 1 };
  }

  const path = EXPLORE_MAP.get(category) || EXPLORE_MAP.get('人氣推薦');
  const html = await request(BASE + path, { cacheMs: 180_000 });
  return { items: parseCards(html), hasMore: false, page: pageNo };
}

async function detail(id) {
  const slug = String(id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(slug)) throw new Error('作品 id 無效');
  const html = await request(`${BASE}/manga/${slug}`, { cacheMs: 300_000 });
  const $ = cheerio.load(html);

  const heading = cleanText($('h1').first().text());
  const statusMatch = heading.match(/(連載中|已完結|已完结|连载中|休刊中)$/);
  const status = statusMatch ? statusMatch[1] : '';
  const title = cleanText(statusMatch ? heading.slice(0, -statusMatch[1].length) : heading);

  const cover = absolute($('meta[property="og:image"]').attr('content') || $('img.card').first().attr('src'));
  const mid = cleanText($('[data-mid]').first().attr('data-mid'));
  const tags = $('a[href*="/manga-tag/"]').map((i, el) => cleanText($(el).text())).get()
    .map((t) => t.replace(/^#/, '')).filter(Boolean).slice(0, 10);

  // ld+json 才有乾淨的作者與題材，meta description 前面會混進章節標題
  let authors = [];
  let description = '';
  let genres = [];
  const ld = $('script[type="application/ld+json"]').first().text();
  if (ld) {
    try {
      const parsed = JSON.parse(ld);
      authors = Array.isArray(parsed.author) ? parsed.author.map((a) => a && a.name).filter(Boolean) : [];
      description = cleanText(parsed.description || '');
      genres = Array.isArray(parsed.genre) ? parsed.genre.map(String) : [];
    } catch { /* 結構異常就退回 meta */ }
  }
  if (!description) description = cleanText($('meta[name="description"]').attr('content') || '');

  return {
    id: slug,
    title,
    alias: '',
    cover,
    author: authors.join('、'),
    description: description.slice(0, 800),
    tags: tags.length ? tags : genres.slice(0, 10),
    status,
    year: '',
    meta: mid ? `來源作品 ID ${mid}` : '',
    mid,
  };
}

/** 詳情頁的 data-mid 是上游漫畫 id，章節與正文接口都要用它 */
async function resolveMid(id) {
  const slug = String(id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(slug)) throw new Error('作品 id 無效');
  const html = await request(`${BASE}/manga/${slug}`, { cacheMs: 300_000 });
  const mid = (html.match(/data-mid="(\d+)"/) || [])[1] || '';
  if (!mid) throw new Error('未能取得這部作品的來源 ID');
  return mid;
}

async function chapters(id, offset = 0) {
  const mid = await resolveMid(id);
  const data = await request(`${API}/api/manga/get?mid=${encodeURIComponent(mid)}&mode=all`, { json: true, cacheMs: 300_000 });
  const rows = Array.isArray(data?.data?.chapters) ? data.data.chapters : [];
  const all = rows.map((row) => ({
    id: String(row?.id || ''),
    title: cleanText(row?.attributes?.title || ''),
    comicId: String(id),
  })).filter((c) => c.id && c.title);

  const start = Math.max(0, Number(offset) || 0);
  return { items: all.slice(start, start + 100), total: all.length };
}

async function read(comicId, chapterId) {
  const mid = await resolveMid(comicId);
  const cid = String(chapterId || '').replace(/[^\d]/g, '');
  if (!cid) throw new Error('章節參數無效');

  const data = await request(`${API}/api/v2/chapter/getinfo?m=${encodeURIComponent(mid)}&c=${encodeURIComponent(cid)}`, {
    json: true,
    cacheMs: 300_000,
  });
  const info = data?.data?.info;
  if (!info) throw new Error('來源沒有返回章節內容');

  const encrypted = info.images;
  if (!encrypted || typeof encrypted.images !== 'string') throw new Error('章節圖片資料格式異常');

  const decoder = await getDecoder();
  const decoded = await Promise.resolve(decoder.r(encrypted.images));
  const entries = Array.isArray(decoded) ? decoded : Array.isArray(decoded?.images) ? decoded.images : [];
  if (!entries.length) throw new Error('章節圖片解密結果為空');

  const base = imageBase(encrypted.line, 'c');
  const images = entries
    .map((entry) => (typeof entry === 'string' ? entry : entry && entry.url))
    .filter((url) => typeof url === 'string' && url)
    .map((url) => proxied(/^https?:\/\//i.test(url) ? url : `${base}${url.startsWith('/') ? '' : '/'}${url}`));

  if (!images.length) throw new Error('本章沒有解析到圖片');
  return { images, title: cleanText(info.title || '').slice(0, 80) };
}

/** 圖片代理：圖床對站外 Referer 有風控，統一由服務端轉發 */
async function fetchImage(rawUrl) {
  let target;
  try { target = new URL(String(rawUrl || '')); } catch { throw new Error('圖片地址無效'); }
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('圖片地址無效');
  const host = target.hostname.toLowerCase();
  if (!(host === '6wm.top' || host.endsWith('.6wm.top'))) throw new Error('圖片域名不在白名單');

  const response = await fetch(target, {
    headers: {
      'User-Agent': HEADERS['User-Agent'],
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      'Sec-Fetch-Dest': 'image',
      'Sec-Fetch-Mode': 'no-cors',
      Referer: `${BASE}/`,
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`圖片來源回應 HTTP ${response.status}`);
  return {
    buffer: Buffer.from(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') || 'image/webp',
  };
}

module.exports = {
  key: 'baozimh',
  label: '包子漫畫',
  description: '國漫/韓漫/日漫收錄齊全，支持站內搜索與在線閱讀',
  categories,
  list,
  detail,
  chapters,
  read,
  fetchImage,
};
