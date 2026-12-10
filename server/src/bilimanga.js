'use strict';

/**
 * 嗶哩漫畫（www.bilimanga.net）來源適配器。
 *
 * 對應站長提供的 Legado 書源規則，但改用 cheerio 在服務端解析，
 * 不執行任何書源 JavaScript：
 *   - 列表：/filter/{order}_{tagid}_{isfull}_{anime}_{rgroupid}_{sortid}_{update}_{page}_...html
 *   - 詳情：/detail/{id}.html
 *   - 目錄：/read/{id}/catalog（li.chapter-li）
 *   - 正文：/read/{id}/{chapter}.html（必須帶 night=0 Cookie，否則只回桌面殼頁）
 *
 * 站內搜索 /search.html 有圖形驗證碼風控，機器無法提交；搜索時返回提示，
 * 讓用戶改用分類瀏覽或另一個來源。
 *
 * 本模塊實現 mangaOnline.js 註釋中定義的 provider 契約（categories/list/detail/
 * chapters/read/fetchImage/isImageHost），由 mangaOnline.js 註冊後供路由與前端按 key 調用。
 */
const cheerio = require('cheerio');

const BASE = 'https://www.bilimanga.net';
const IMAGE_HOSTS = new Set(['i.motiezw.com', 'www.bilimanga.net', 'bilimanga.net']);

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-Hant,zh;q=0.9,en;q=0.8',
  'sec-ch-ua': '"Chromium";v="131", "Google Chrome";v="131", "Not_A Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  'Upgrade-Insecure-Requests': '1',
  Referer: `${BASE}/`,
  // 章節頁對非閱讀態請求只回 6KB 殼頁，帶上站內 night=0 才會給完整圖片列表
  Cookie: 'night=0',
};

/** 分類 / 排序入口：key 為顯示名稱，模板裡的 {page} 由請求替換 */
const EXPLORE = [
  ['最近更新', 'lastupdate_0_0_0_0_0_0_0_{page}_0_0_0'],
  ['最新上架', 'postdate_0_0_0_0_0_0_0_{page}_0_0_0'],
  ['連載中', 'lastupdate_0_1_0_0_0_0_0_{page}_0_0_0'],
  ['已完結', 'lastupdate_0_2_0_0_0_0_0_{page}_0_0_0'],
  ['奇幻冒險', 'lastupdate_0_0_0_0_1_0_0_{page}_0_0_0'],
  ['戰鬥熱血', 'lastupdate_0_0_0_0_2_0_0_{page}_0_0_0'],
  ['懸疑驚悚', 'lastupdate_0_0_0_0_3_0_0_{page}_0_0_0'],
  ['校園青春', 'lastupdate_0_0_0_0_4_0_0_{page}_0_0_0'],
  ['愛情浪漫', 'lastupdate_0_0_0_0_5_0_0_{page}_0_0_0'],
  ['職場都市', 'lastupdate_0_0_0_0_6_0_0_{page}_0_0_0'],
  ['歷史文化', 'lastupdate_0_0_0_0_7_0_0_{page}_0_0_0'],
  ['科幻未來', 'lastupdate_0_0_0_0_8_0_0_{page}_0_0_0'],
  ['奇異幻想', 'lastupdate_0_0_0_0_9_0_0_{page}_0_0_0'],
  ['治癒溫馨', 'lastupdate_0_0_0_0_10_0_0_{page}_0_0_0'],
  ['末日生存', 'lastupdate_0_0_0_0_11_0_0_{page}_0_0_0'],
  ['日本漫畫', 'lastupdate_0_0_0_1_0_0_0_{page}_0_0_0'],
  ['韓國漫畫', 'lastupdate_0_0_0_2_0_0_0_{page}_0_0_0'],
  ['港台漫畫', 'lastupdate_0_0_0_3_0_0_0_{page}_0_0_0'],
  ['歐美漫畫', 'lastupdate_0_0_0_4_0_0_0_{page}_0_0_0'],
  ['大陸漫畫', 'lastupdate_0_0_0_5_0_0_0_{page}_0_0_0'],
  ['異世界', 'lastupdate_3_0_0_0_0_0_0_{page}_0_0_0'],
  ['戰鬥題材', 'lastupdate_9_0_0_0_0_0_0_{page}_0_0_0'],
  ['校園日常', 'lastupdate_16_0_0_0_0_0_0_{page}_0_0_0'],
  ['戀愛', 'lastupdate_24_0_0_0_0_0_0_{page}_0_0_0'],
  ['百合', 'lastupdate_26_0_0_0_0_0_0_{page}_0_0_0'],
  ['後宮', 'lastupdate_28_0_0_0_0_0_0_{page}_0_0_0'],
  ['歡樂', 'lastupdate_52_0_0_0_0_0_0_{page}_0_0_0'],
  ['黑暗', 'lastupdate_63_0_0_0_0_0_0_{page}_0_0_0'],
];

const EXPLORE_MAP = new Map(EXPLORE);
const PAGE_SIZE = 30;

/* ---------------- 請求（排隊 + 短時快取，避免打爆來源） ---------------- */

let queue = Promise.resolve();
let lastRequest = 0;
const cache = new Map();

async function request(url, options = {}, cacheMs = 60_000) {
  const key = `${options.method || 'GET'} ${url}${options.body ? ` ${options.body}` : ''}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < cacheMs) return cached.value;

  let release;
  const previous = queue;
  queue = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    const gap = Math.max(0, 350 - (Date.now() - lastRequest));
    if (gap) await new Promise((r) => setTimeout(r, gap));
    lastRequest = Date.now();
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers: { ...HEADERS, ...(options.headers || {}) },
      body: options.body,
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });
    const html = await response.text();
    if (!response.ok) throw new Error(`嗶哩漫畫回應 HTTP ${response.status}`);
    cache.set(key, { time: Date.now(), value: html });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return html;
  } finally {
    release();
  }
}

/* ---------------- 解析工具 ---------------- */

function absolute(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (value.startsWith('//')) return `https:${value}`;
  if (/^https?:\/\//i.test(value)) return value;
  return new URL(value, BASE).href;
}

/** 章節圖片要經過本站代理：來源對非站內 Referer 一律 403 */
function proxied(url) {
  return `/api/manga-online/bilimanga/image?u=${encodeURIComponent(url)}`;
}

function cleanText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function idFromHref(href) {
  const match = String(href || '').match(/\/detail\/(\d+)\.html/);
  return match ? match[1] : '';
}

function parseListItem($, element) {
  const $li = $(element);
  const href = $li.find('a').first().attr('href') || '';
  const id = idFromHref(href);
  const title = cleanText($li.find('.book-title').first().text());
  if (!id || !title) return null;

  const author = cleanText($li.find('.book-author').first().clone().children('svg').remove().end().text());
  const cover = absolute($li.find('img').first().attr('data-src') || $li.find('img').first().attr('src'));
  const description = cleanText($li.find('.book-desc').first().text());
  const tags = $li.find('.tag-small-group.origin-right em.tag-small.yellow').map((i, el) => cleanText($(el).text())).get()
    .join(' ').split(/\s+/).filter(Boolean).slice(0, 8);
  const status = cleanText($li.find('.tag-small-group.origin-right em.tag-small.red').first().text());
  const kind = cleanText($li.find('.tag-small-group.origin-right em.tag-small.blue').first().text());
  const ratingText = cleanText($li.find('.corner em').first().text());
  const rating = Number(ratingText) || 0;

  return {
    id,
    title,
    cover,
    author,
    description,
    tags,
    kind,
    status: status || '',
    rating,
    updated: '',
  };
}

/* ---------------- 對外接口 ---------------- */

function categories() {
  return [{ key: 'all', label: '全部題材' }, ...EXPLORE.map(([label]) => ({ key: label, label }))];
}

async function list({ category = 'all', q = '', page = 1 } = {}) {
  const pageNo = Math.max(1, Math.min(200, Number(page) || 1));
  const keyword = String(q || '').trim().slice(0, 60);

  if (keyword) {
    const body = new URLSearchParams({ searchkey: keyword, searchtype: 'all' }).toString();
    const html = await request(`${BASE}/search.html`, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: BASE },
    }, 0);
    if (/search_challenge|搜尋驗證|驗證碼/.test(html)) {
      return {
        items: [],
        hasMore: false,
        page: pageNo,
        notice: '嗶哩漫畫的站內搜索有圖形驗證碼風控，機器無法提交；請改用上方分類瀏覽，或切到 CopyManga 搜索。',
      };
    }
    const $ = cheerio.load(html);
    const items = $('.book-ol li').map((i, el) => parseListItem($, el)).get().filter(Boolean);
    return { items, hasMore: items.length >= PAGE_SIZE, page: pageNo };
  }

  const template = EXPLORE_MAP.get(category) || EXPLORE_MAP.get('最近更新');
  const path = template.replace('{page}', String(pageNo));
  const html = await request(`${BASE}/filter/${path}.html`, {}, 120_000);
  const $ = cheerio.load(html);
  const items = $('.book-ol li').map((i, el) => parseListItem($, el)).get().filter(Boolean);
  return { items, hasMore: items.length >= PAGE_SIZE, page: pageNo };
}

async function detail(id) {
  const comicId = String(id || '').replace(/[^\d]/g, '');
  if (!comicId) throw new Error('作品 id 無效');
  const html = await request(`${BASE}/detail/${comicId}.html`, {}, 300_000);
  const $ = cheerio.load(html);

  const titleNode = $('h1.book-title').first();
  const title = cleanText(titleNode.clone().children().remove().end().text()) || cleanText(titleNode.text());
  const alias = cleanText($('h2.backupname').first().text());
  const author = cleanText($('.authorname').first().clone().children('svg').remove().end().text());
  const cover = absolute($('img.book-cover').first().attr('src') || $('img.book-cover').first().attr('data-src'));
  const tags = $('.tag-small-group.origin-left a').map((i, el) => cleanText($(el).text())).get().filter(Boolean).slice(0, 10);
  const meta = cleanText($('.book-meta').first().text());
  const status = /已完[結结]/.test(meta) ? '已完結' : /連載|连载/.test(meta) ? '連載中' : '';
  const year = (meta.match(/(\d{4})\s*年/) || [])[1] || '';

  let description = '';
  const summaryHtml = $('#bookSummary').html() || '';
  const start = summaryHtml.indexOf('<content>');
  const end = summaryHtml.indexOf('</content>');
  if (start >= 0 && end > start) {
    description = cheerio.load(summaryHtml.slice(start + 9, end)).text();
  } else {
    description = $('#bookSummary').text();
  }
  description = cleanText(description).slice(0, 800);

  const tocUrl = absolute($('#btnReadBook').first().attr('href') || `/read/${comicId}/catalog`);
  return {
    id: comicId,
    title,
    alias,
    cover,
    author,
    description,
    tags,
    status,
    year,
    meta,
    tocUrl,
  };
}

async function chapters(id, offset = 0) {
  const comicId = String(id || '').replace(/[^\d]/g, '');
  if (!comicId) throw new Error('作品 id 無效');
  const html = await request(`${BASE}/read/${comicId}/catalog`, {}, 120_000);
  const $ = cheerio.load(html);

  const all = [];
  // 目錄可能分卷：a[href*="/vol_"] 是卷標題，不當章節
  $('.chapter-li').each((i, el) => {
    const $li = $(el);
    const href = $li.find('a').first().attr('href') || '';
    const chapterId = (href.match(/\/read\/\d+\/(\d+)\.html/) || [])[1] || '';
    const title = cleanText($li.find('.chapter-index').first().text()) || cleanText($li.find('a').first().text());
    if (!chapterId || !title) return;
    all.push({ id: chapterId, title, comicId });
  });

  const start = Math.max(0, Number(offset) || 0);
  return { items: all.slice(start, start + 100), total: all.length };
}

async function read(comicId, chapterId) {
  const cid = String(comicId || '').replace(/[^\d]/g, '');
  const chid = String(chapterId || '').replace(/[^\d]/g, '');
  if (!cid || !chid) throw new Error('章節參數無效');
  const html = await request(`${BASE}/read/${cid}/${chid}.html`, {}, 0);

  const seen = new Set();
  const images = [];
  const matches = html.match(/<img\b[^>]*>/gi) || [];
  for (const tag of matches) {
    const src = (tag.match(/data-src\s*=\s*["']([^"']+)["']/i) || tag.match(/(?:^|\s)src\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    if (!src) continue;
    if (src.includes('sloading') || src.startsWith('data:')) continue;
    const url = absolute(src);
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    images.push(proxied(url));
  }

  if (!images.length) {
    if (/不支援桌面|不支持桌面|桌面電腦端/.test(html)) {
      throw new Error('來源只回了桌面殼頁（未帶到閱讀態 Cookie），本章暫時取不到圖片');
    }
    throw new Error('本章沒有解析到圖片');
  }

  const $ = cheerio.load(html);
  // 章節頁沒有獨立的章節標題節點，<title> 形如「新常態 全1冊 第１話_嗶哩漫畫」
  let title = cleanText($('.chapter-title').first().text()) || cleanText($('title').first().text());
  title = title.replace(/_\s*嗶哩漫畫\s*$/i, '').slice(0, 80);
  return { images, title };
}

/** 圖片代理：來源要求站內 Referer，瀏覽器直連會 403 */
async function fetchImage(rawUrl) {
  let target;
  try { target = new URL(String(rawUrl || '')); }
  catch { throw new Error('圖片地址無效'); }
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('圖片地址無效');
  if (!IMAGE_HOSTS.has(target.hostname.toLowerCase())) throw new Error('圖片域名不在白名單');

  const response = await fetch(target, {
    headers: {
      'User-Agent': HEADERS['User-Agent'],
      Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      'Accept-Language': 'zh-Hant,zh;q=0.9',
      'Sec-Fetch-Dest': 'image',
      'Sec-Fetch-Mode': 'no-cors',
      'Sec-Fetch-Site': 'cross-site',
      Referer: `${BASE}/`,
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`圖片來源回應 HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  return { buffer, contentType: response.headers.get('content-type') || 'image/jpeg' };
}

module.exports = {
  key: 'bilimanga',
  label: '嗶哩漫畫',
  description: '站內分類瀏覽 + 在線閱讀；站內搜索有驗證碼，請用分類',
  categories,
  list,
  detail,
  chapters,
  read,
  fetchImage,
};
