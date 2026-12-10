'use strict';

/**
 * 漫畫庫（www.manhuaku.com.cn）來源適配器。
 *
 * 對應站長提供的 Legado 書源規則，改用 cheerio 在服務端解析，不執行書源 JS：
 *   - 分類：/categories?category=X&page=N、/categories?tag=X&page=N
 *   - 搜索：/search?query={q}&page=N
 *   - 詳情：/comic/{id}.html
 *   - 目錄：詳情頁 .profile-latest a 指向某一話，該話頁 .drawer-list a 即完整目錄
 *   - 正文：/chapter/{comicId}-{chapterId}.html 內
 *           var imgBaseUrl = '前綴' + ('hash' || '標題') + '/'
 *           var totalPages = parseInt('N') → 圖片為 {前綴}{hash}/{1..N}.webp
 *
 * 圖片走本站代理（第三方圖床對站外 Referer 有風控）。
 *
 * 本模塊實現 mangaOnline.js 註釋中定義的 provider 契約（categories/list/detail/
 * chapters/read/fetchImage/isImageHost），由 mangaOnline.js 註冊後供路由與前端按 key 調用。
 */
const cheerio = require('cheerio');

const BASE = 'https://www.manhuaku.com.cn';
const API_BASE = 'https://us1.manhuaku.com.cn';
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 14; 25060RK16C Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  Referer: `${BASE}/`,
};

/** 分類 key → 查詢串（{page} 由 list 替換） */
const CATEGORIES = [
  ['all', '全部漫画', 'categories?page={page}'],
  ['jp', '日本漫画', 'categories?category=1&page={page}'],
  ['kr', '韩国漫画', 'categories?category=2&page={page}'],
  ['cn', '大陆漫画', 'categories?category=3&page={page}'],
  ['love', '爱情', 'categories?tag=4&page={page}'],
  ['fantasy', '奇幻', 'categories?tag=10&page={page}'],
  ['campus', '校园', 'categories?tag=11&page={page}'],
  ['adventure', '冒险', 'categories?tag=2&page={page}'],
];
const CAT_MAP = new Map(CATEGORIES.map((c) => [c[0], c[2]]));
const PAGE_SIZE = 24;

/* ---------------- 請求（短時快取，避免打爆來源） ---------------- */
let queue = Promise.resolve();
let lastRequest = 0;
const cache = new Map();

function request(url, cacheMs = 60_000) {
  const now = Date.now();
  if (cacheMs > 0 && cache.has(url) && now - cache.get(url).at < cacheMs) {
    return Promise.resolve(cache.get(url).text);
  }
  const run = async () => {
    const wait = 200 - (Date.now() - lastRequest);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    const resp = await fetch(url, {
      headers: HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });
    if (!resp.ok) throw new Error(`來源回應 HTTP ${resp.status}`);
    const text = await resp.text();
    if (cacheMs > 0) cache.set(url, { text, at: Date.now() });
    if (cache.size > 400) cache.clear();
    return text;
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

function absolute(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return BASE + (path.startsWith('/') ? path : '/' + path);
}

function clean(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function coverFromStyle(style) {
  const m = String(style || '').match(/url\(['"]?([^'")]+)/i);
  return m ? m[1] : '';
}

function parseCards(html) {
  const $ = cheerio.load(html);
  const items = [];
  $('section.catalog a.book').each((i, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    const id = (href.match(/\/comic\/(\d+)/) || [])[1] || '';
    const title = clean($a.find('h3').first().text());
    if (!id || !title) return;
    const style = $a.find('.thumb').first().attr('style') || '';
    items.push({
      id,
      title,
      cover: coverFromStyle(style),
      author: '',
      description: '',
      tags: [],
      kind: '',
      status: '',
      rating: 0,
      updated: clean($a.find('.thumb').first().attr('data-title')),
    });
  });
  return items;
}

function categories() {
  return CATEGORIES.map(([key, label]) => ({ key, label }));
}

async function list({ category = 'all', q = '', page = 1 } = {}) {
  const pageNo = Math.max(1, Math.min(200, Number(page) || 1));
  const keyword = String(q || '').trim().slice(0, 60);
  let path;
  if (keyword) {
    path = `search?query=${encodeURIComponent(keyword)}&page=${pageNo}`;
  } else {
    const tpl = CAT_MAP.get(String(category)) || CAT_MAP.get('all');
    path = tpl.replace('{page}', String(pageNo));
  }
  const html = await request(`${BASE}/${path}`, keyword ? 0 : 60_000);
  const items = parseCards(html);
  return { items, hasMore: items.length >= PAGE_SIZE, page: pageNo };
}

async function detail(id) {
  const comicId = String(id || '').replace(/[^\d]/g, '');
  if (!comicId) throw new Error('作品 id 無效');
  const html = await request(`${BASE}/comic/${comicId}.html`, 300_000);
  const $ = cheerio.load(html);

  const title = clean($('.profile-title h1').first().text());
  const cover = coverFromStyle($('.cover').first().attr('style'));
  const description = clean($('.profile-desc').first().text()).slice(0, 800);
  let author = '';
  let kind = '';
  $('.profile-meta p').each((i, el) => {
    const t = clean($(el).text());
    const val = t.replace(/^[^：:]+[：:]\s*/, '');
    if (t.indexOf('作者') === 0) author = val;
    if (t.indexOf('类型') === 0) kind = val;
  });
  const latest = clean($('.profile-latest a').first().text());

  return {
    id: comicId,
    title,
    cover,
    author,
    description,
    tags: kind ? [kind] : [],
    status: '',
    meta: latest,
  };
}

async function chapters(id, offset = 0) {
  const comicId = String(id || '').replace(/[^\d]/g, '');
  if (!comicId) throw new Error('作品 id 無效');
  // 先在詳情頁找到最新一話的連結，再從該話頁取完整目錄
  const detailHtml = await request(`${BASE}/comic/${comicId}.html`, 300_000);
  const $d = cheerio.load(detailHtml);
  const latestHref = $d('.profile-latest a').first().attr('href') || '';
  if (!latestHref) return { items: [], total: 0 };
  const readHtml = await request(absolute(latestHref), 120_000);
  const $r = cheerio.load(readHtml);

  const all = [];
  $r('.drawer-list a').each((i, el) => {
    const href = $r(el).attr('href') || '';
    const chapterId = (href.match(/\/chapter\/\d+-(\d+)/) || [])[1] || '';
    const title = clean($r(el).text());
    if (!chapterId || !title) return;
    all.push({ id: chapterId, title, comicId });
  });
  const start = Math.max(0, Number(offset) || 0);
  return { items: all.slice(start, start + 200), total: all.length };
}

async function read(comicId, chapterId) {
  const cid = String(comicId || '').replace(/[^\d]/g, '');
  const chid = String(chapterId || '').replace(/[^\d]/g, '');
  if (!cid || !chid) throw new Error('章節參數無效');
  const html = await request(`${BASE}/chapter/${cid}-${chid}.html`, 0);

  const base = html.match(/var\s+imgBaseUrl\s*=\s*'([^']+)'\s*\+\s*\(\s*'([^']*)'/);
  const total = html.match(/var\s+totalPages\s*=\s*parseInt\('(\d+)'\)/);
  if (!base || !total) {
    if (/ Cloudflare|Just a moment|驗證/.test(html)) throw new Error('來源觸發風控驗證，本章暫時取不到圖片');
    throw new Error('本章沒有解析到圖片');
  }
  const prefix = base[1] + base[2];
  const n = Math.max(1, Math.min(600, Number(total[1]) || 0));
  const images = [];
  for (let i = 1; i <= n; i += 1) {
    images.push(`/api/manga-online/manhuaku/image?u=${encodeURIComponent(`${prefix}/${i}.webp`)}`);
  }

  const $ = cheerio.load(html);
  let title = clean($('title').first().text()).replace(/[-_]\s*漫畫庫\s*$/i, '').slice(0, 80);
  return { images, title };
}

function isImageHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'manhuaku.com.cn' || host.endsWith('.manhuaku.com.cn');
}

/** 圖片代理：第三方圖床對站外 Referer 有風控 */
async function fetchImage(rawUrl) {
  let target;
  try { target = new URL(String(rawUrl || '')); }
  catch { throw new Error('圖片地址無效'); }
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('圖片地址無效');
  if (!isImageHost(target.hostname)) throw new Error('圖片域名不在白名單');

  const response = await fetch(target, {
    headers: {
      'User-Agent': HEADERS['User-Agent'],
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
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
  key: 'manhuaku',
  label: '漫畫庫',
  description: '分類齊全、站內搜索可用，在線閱讀；圖片經本站代理',
  categories,
  list,
  detail,
  chapters,
  read,
  fetchImage,
  isImageHost,
};
