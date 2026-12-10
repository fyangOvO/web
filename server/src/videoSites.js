/**
 * 影視站目錄：按名稱搜尋、按分類瀏覽。
 *
 * 這裡只抓「作品清單」（片名/封面/備註/詳情頁網址），不碰播放地址；
 * 播放地址一律交給 videoResolver.parse() 在用戶點開時才解析。
 *
 * 目前只接奈飛工廠（蘋果 CMS / dsn2 模板），但站點描述做成表，
 * 之後要加別的蘋果 CMS 站只要往 SITES 裡塞一條。
 */
const cheerio = require('cheerio');
const legado = require('./legado');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const FETCH_TIMEOUT = 15_000;
const MAX_BODY = 3_000_000;
const CACHE_TTL = 120_000;
const MAX_ITEMS = 120;

const cache = new Map();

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

function stripTags(input) {
  return String(input || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 出站抓取：只允許公網 HTTP(S)，帶逾時與體積上限（與 videoResolver 同一套約束） */
async function safeGet(rawUrl) {
  await legado.assertPublicHost(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(rawUrl, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) {
      const error = new Error(`來源站回應 ${res.status}，可能暫時限制訪問`);
      error.status = 502;
      throw error;
    }
    const text = (await res.text()).slice(0, MAX_BODY);
    return { text, url: res.url || rawUrl, contentType: res.headers.get('content-type') || '' };
  } catch (error) {
    if (error.status) throw error;
    const reason = error.name === 'AbortError' || error.name === 'TimeoutError'
      ? '來源站回應逾時（15 秒），該站可能較慢或屏蔽了伺服器請求'
      : `無法連線來源站（${error.cause?.code || error.name}），該站可能屏蔽了伺服器請求`;
    const wrapped = new Error(reason);
    wrapped.status = 502;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 站點表 ---------------- */

/**
 * 每個站點描述它的搜尋與分類入口。
 * suggest: 蘋果 CMS 的 ajax 建議接口（JSON，最穩）；沒有時退回 HTML 搜尋頁。
 */
const SITES = [
  {
    key: 'netflixgc',
    label: '奈飛工廠',
    base: 'https://www.netflixgc.com',
    note: '蘋果 CMS / dsn2 模板，Netflix 影劇動漫為主',
    suggest: (q) => `/index.php/ajax/suggest?mid=1&wd=${encodeURIComponent(q)}`,
    searchPage: (q) => `/vodsearch/-------------.html?wd=${encodeURIComponent(q)}`,
    categories: [
      { key: '1', label: '電影' },
      { key: '2', label: '連續劇' },
      { key: '3', label: '漫劇' },
      { key: '23', label: '綜藝' },
      { key: '24', label: '紀錄片' },
      { key: '57', label: '直播' },
    ],
    categoryPage: (cat) => `/vodtype/${encodeURIComponent(cat)}.html`,
  },
];

function findSite(key) {
  const site = SITES.find((s) => s.key === key) || SITES[0];
  if (!site) {
    const error = new Error('沒有可用的影視站');
    error.status = 503;
    throw error;
  }
  return site;
}

function sites() {
  return SITES.map((s) => ({ key: s.key, label: s.label, note: s.note, categories: s.categories }));
}

function absolute(base, href) {
  if (!href) return '';
  try { return new URL(href, base).href; } catch { return ''; }
}

/** 從詳情頁網址取出作品 id（蘋果 CMS 的 /voddetail/{id}.html） */
function idOf(url) {
  const m = String(url || '').match(/\/voddetail\/(\d+)\.html/i);
  return m ? m[1] : '';
}

/** 卡片清單解析：同時吃 dsn2 的 .public-list-box 與搜尋頁的 .vod-detail 兩種結構 */
function extractCards(html, base) {
  const $ = cheerio.load(html);
  const items = [];
  const seen = new Set();

  function push(href, title, cover, remarks) {
    const url = absolute(base, href);
    const id = idOf(url);
    if (!id || seen.has(id) || !title) return;
    seen.add(id);
    items.push({
      id,
      title: stripTags(title).slice(0, 80),
      cover: cover || '',
      remarks: stripTags(remarks).slice(0, 30),
      url,
    });
  }

  // 1. 分類頁：.public-list-box
  $('.public-list-box').each((_, el) => {
    const box = $(el);
    const link = box.find('a.public-list-exp').first();
    const href = link.attr('href') || box.find('a[href*="/voddetail/"]').first().attr('href');
    const title =
      link.attr('title') ||
      box.find('a.time-title').attr('title') ||
      box.find('a.time-title').text() ||
      box.find('img').attr('alt');
    const cover = box.find('img').attr('data-src') || box.find('img').attr('src') || '';
    const remarks = box.find('.public-prt').text() || box.find('.public-list-subtitle').text();
    push(href, title, cover, remarks);
  });

  // 2. 搜尋頁：.search-list .vod-detail
  if (!items.length) {
    $('.search-list .vod-detail, .vod-detail').each((_, el) => {
      const box = $(el);
      const link = box.find('a[href*="/voddetail/"]').first();
      const href = link.attr('href');
      const title = box.find('.slide-info-title').text() || box.find('img').attr('alt') || link.attr('title');
      const cover = box.find('img').attr('data-src') || box.find('img').attr('src') || '';
      const remarks = box.find('.slide-info-remarks').first().text();
      push(href, title, cover, remarks);
    });
  }

  return items.slice(0, MAX_ITEMS);
}

/** 按名稱搜尋：先走 ajax 建議接口，拿不到再退回 HTML 搜尋頁 */
async function search(rawKey, rawQuery) {
  const site = findSite(rawKey);
  const q = String(rawQuery || '').trim().slice(0, 40);
  if (!q) return { site: site.key, siteLabel: site.label, query: q, items: [], note: '' };

  const key = `${site.key}:search:${q}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const items = [];
  const seen = new Set();
  let note = '';

  if (site.suggest) {
    try {
      const page = await safeGet(site.base + site.suggest(q));
      const data = JSON.parse(page.text);
      for (const row of Array.isArray(data?.list) ? data.list : []) {
        const id = String(row?.id || '');
        const title = stripTags(row?.name || '');
        if (!id || !title || seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          title: title.slice(0, 80),
          cover: String(row.pic || ''),
          remarks: '',
          url: `${site.base}/voddetail/${id}.html`,
        });
        if (items.length >= MAX_ITEMS) break;
      }
    } catch { /* 接口失效就退回 HTML 搜尋頁 */ }
  }

  if (!items.length && site.searchPage) {
    try {
      const page = await safeGet(site.base + site.searchPage(q));
      for (const item of extractCards(page.text, page.url)) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
    } catch (error) {
      note = error.message || '搜尋失敗';
    }
  }

  if (!items.length && !note) note = '沒有找到相符的作品，換個關鍵字試試（站點以簡體片名為主）';

  const result = { site: site.key, siteLabel: site.label, query: q, items, note };
  if (items.length) cacheSet(key, result);
  return result;
}

/**
 * 分類瀏覽：抓分類頁，取卡片清單。
 *
 * 這個模板的分類頁（/vodtype/{tid}.html）一次吐出全部分頁的作品（實測 128 張卡），
 * 加 ?page= 或 /vodtype/{tid}-2.html 都是同一頁，所以不做翻頁，一次給完。
 */
async function list(rawKey, rawCat) {
  const site = findSite(rawKey);
  const cat = String(rawCat || (site.categories[0] && site.categories[0].key) || '1');
  const key = `${site.key}:list:${cat}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const res = await safeGet(site.base + site.categoryPage(cat));
  const items = extractCards(res.text, res.url);
  const label = (site.categories.find((c) => c.key === cat) || {}).label || '全部';

  const result = {
    site: site.key,
    siteLabel: site.label,
    category: cat,
    categoryLabel: label,
    page: 1,
    hasMore: false,
    items,
    note: items.length ? '' : '這個分類暫時沒有取到作品',
  };
  if (items.length) cacheSet(key, result);
  return result;
}

function categories(rawKey) {
  const site = findSite(rawKey);
  return { site: site.key, siteLabel: site.label, categories: site.categories };
}

/* ---------------- 頻率限制 ---------------- */

/**
 * 目錄接口比解析輕得多（一次抓一頁 HTML），節流放寬到 300ms，
 * 否則前端「搜尋 → 點分類 → 點下一頁」很容易被自己的節流擋住。
 */
const lastCall = new Map();
const MIN_INTERVAL = 300;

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

module.exports = { sites, search, list, categories, throttle };
