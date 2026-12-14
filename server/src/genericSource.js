'use strict';

/**
 * 通用 HTML 源适配器引擎。
 *
 * 与 server/src 下手写适配器遵循同一套规则，配置页只需按模板填写：
 *   - 安全层：强制 HTTPS、站点/图片 host 白名单、UA 常量、15s 超时、60s 缓存、8MB 上限
 *   - 列表契约：list() -> { items, page, hasMore, nextUrl }
 *   - 卡片字段：{ id, title, url, cover, category, meta }（漫画源额外映射 normalizeCard 字段）
 *   - 分类契约：categories() -> [{ key, label }]
 *
 * 配置 schema（存 db.json 的 genericSources 数组）：
 *   {
 *     id, kind: 'gallery' | 'manga' | 'video' | 'shortdrama' | 'live', name, origin, enabled,
 *     siteHosts:  ['www.example.com'],          // 站点白名单（origin 的 host 自动包含）
 *     imageHosts: ['img.example.com'],          // 图片 CDN 白名单（origin 自动包含）
 *     categories: [{ key, label, path }],       // path 拼在 origin 后；key=latest 可为空 path
 *     listUrl: '{origin}/{category}page/{page}/',// 模板变量 {origin} {category} {page}
 *     list: { item, title, link, cover, coverAttr, meta, pagination },
 *     detail: { title, image, imageAttr },
 *     manga: { author, description, chapterItem, chapterLink, readImage }, // 仅 kind=manga
 *   }
 *
 * 选择器表达式统一为：CSS 选择器，可带 @attr 后缀取属性，缺省取文本。
 */

const cheerio = require('cheerio');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const CACHE_MS = 60_000;
const FETCH_TIMEOUT = 15_000;
const MAX_BYTES = 8_000_000;
const MAX_ITEMS = 60;
const MAX_PAGE = 500;
const MAX_EPISODES = 200;

const cache = new Map();

/* ---------------- 配置校验（校验 → 处理 → 提交 三步中的第一步） ---------------- */

function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object') { errors.push('配置必须是对象'); return errors; }
  if (!['gallery', 'manga', 'video', 'shortdrama', 'live'].includes(config.kind)) errors.push('kind 类型无效');
  if (!String(config.name || '').trim()) errors.push('缺少源名称 name');
  const origin = String(config.origin || '').trim();
  if (!/^https:\/\/[\w.-]+(?::\d{1,5})?\/?$/.test(origin.replace(/\/+$/, '') + '/') || !origin.startsWith('https://')) {
    errors.push('origin 必须是合法 HTTPS 站点首页地址');
  } else {
    try { new URL(origin); } catch { errors.push('origin 不是合法 URL'); }
  }
  const cats = Array.isArray(config.categories) ? config.categories : [];
  if (!cats.length) errors.push('至少需要一个分类 categories');
  if (cats.some((c) => !c || !String(c.key || '').trim() || !String(c.label || '').trim())) {
    errors.push('每个分类需要 key 和 label');
  }
  if (!String(config.listUrl || '').trim()) errors.push('缺少列表页地址模板 listUrl');
  const list = config.list || {};
  if (!String(list.item || '').trim()) errors.push('缺少列表卡片选择器 list.item');
  if (!String(list.link || '').trim()) errors.push('缺少详情链接选择器 list.link');
  if (!String(list.cover || '').trim()) errors.push('缺少封面选择器 list.cover');
  if (config.kind === 'manga') {
    const manga = config.manga || {};
    if (!String(manga.chapterItem || '').trim()) errors.push('漫画源缺少章节选择器 manga.chapterItem');
    if (!String(manga.readImage || '').trim()) errors.push('漫画源缺少正文图片选择器 manga.readImage');
  }
  if (['video', 'shortdrama', 'live'].includes(config.kind)) {
    if (config.compatibility === 'legado-acfun') {
      const raw = result.html;
      const candidates = [...raw.matchAll(/(?:backupUrl|url|playUrl)\s*["']?\s*[:=]\s*["']((?:https?:)?[^"']{5,500})["']/gi)]
        .map((m) => String(m[1]).replace(/\\\//g, '/')).filter((u) => /(?:360p|480p|720p|1080p|\.m3u8|\.mp4)/i.test(u));
      const sources = [...new Set(candidates)].slice(0, 12).map((u, i) => {
        try { const target = new URL(u, result.url); return { label: (u.match(/\d{3,4}p/i) || [])[0] || `线路 ${i + 1}`, url: target.href }; } catch { return null; }
      }).filter(Boolean);
      return { id: url, title, url, cover: imageUrl(config, pick($, $.root(), detail.image || 'meta[property="og:image"]@content'), result.url), description: '', episodes: [], sources };
    }
    const playback = config.playback || {};
    if (!String(playback.url || '').trim()) errors.push('影视/短剧/直播源需要 playback.url 选择器');
  }
  return errors;
}

/* ---------------- 安全层（与手写适配器同一模式） ---------------- */

function originOf(config) {
  return String(config.origin || '').replace(/\/+$/, '');
}

function siteHosts(config) {
  const hosts = new Set([new URL(originOf(config)).hostname.toLowerCase()]);
  for (const host of Array.isArray(config.siteHosts) ? config.siteHosts : []) {
    const value = String(host || '').trim().toLowerCase();
    if (value) hosts.add(value);
  }
  return hosts;
}

function imageHosts(config) {
  const hosts = siteHosts(config);
  for (const host of Array.isArray(config.imageHosts) ? config.imageHosts : []) {
    const value = String(host || '').trim().toLowerCase();
    if (value) hosts.add(value);
  }
  return hosts;
}

function siteUrl(config, raw, base) {
  const url = new URL(String(raw || ''), base || `${originOf(config)}/`);
  if (url.protocol !== 'https:' || !siteHosts(config).has(url.hostname.toLowerCase())) {
    throw new Error(`地址不在 ${config.name || '该源'} 的站点白名单内`);
  }
  if (url.username || url.password) throw new Error('来源地址包含非法凭据');
  if (url.port && !['443', '58015'].includes(url.port)) throw new Error('来源地址端口不在允许范围');
  return url;
}

function imageUrl(config, raw, base) {
  if (!raw) return '';
  try {
    const url = new URL(String(raw), base || `${originOf(config)}/`);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || !imageHosts(config).has(host)) return '';
    if (url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}

async function fetchHtml(config, rawUrl) {
  const url = siteUrl(config, rawUrl);
  const key = url.href;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
    headers: { 'User-Agent': UA, Referer: `${originOf(config)}/`, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' },
  });
  if (!response.ok) throw new Error(`${config.name || '来源'} 返回 HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`${config.name || '来源'} 页面超过 ${MAX_BYTES / 1_000_000} MB`);
  const value = { html: bytes.toString('utf8'), url: response.url || key };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 250) cache.delete(cache.keys().next().value);
  return value;
}

async function fetchText(config, rawUrl, headers = {}) {
  const url = siteUrl(config, rawUrl);
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT), headers: { 'User-Agent': UA, Referer: `${originOf(config)}/`, Accept: 'text/html,application/json,*/*;q=0.8', ...headers } });
  if (!response.ok) throw new Error(`${config.name || '来源'} 返回 HTTP ${response.status}`);
  const text = await response.text();
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error(`${config.name || '来源'} 页面过大`);
  return { text, url: response.url || url.href };
}

function isK8(config) { return config && config.compatibility === 'legado-8k'; }
function isX15(config) { return config && config.compatibility === 'legado-x15'; }

function x15ParseItems(html, config) {
  const $ = cheerio.load(html), items = [], seen = new Set();
  $('.stui-vodlist__box').each((_, el) => {
    const box = $(el), href = box.find('a[href*="/vod/play/id/"]').first().attr('href') || '';
    const id = (href.match(/\/vod\/play\/id\/(\d+)/i) || [])[1];
    const title = box.find('h4.text-title a').first().text().trim() || box.find('.stui-vodlist__thumb').attr('title') || '';
    if (!id || !title || seen.has(id)) return;
    seen.add(id);
    items.push({ id, title, url: new URL(href, config.origin).href, cover: imageUrl(config, box.find('img').first().attr('data-original') || box.find('img').first().attr('src') || '', config.origin), category: '', meta: `ID ${id}` });
  });
  return items.slice(0, MAX_ITEMS);
}

async function x15Fetch(config, path) {
  const hosts = [originOf(config), ...(config.siteHosts || []).map((h) => /^https?:/.test(h) ? h : `https://${h}:58015`)].filter((v, i, a) => a.indexOf(v) === i);
  let last;
  for (const host of hosts) {
    try { return await fetchHtml(config, `${host}${path}`); } catch (error) { last = error; }
  }
  throw last || new Error('X15 所有线路均不可用');
}

function parseK8Channels(html) {
  const $ = cheerio.load(html), channels = [], seen = new Set();
  $('nav.row a[href*="/video/type/"]').each((_, el) => {
    const href = $(el).attr('href') || '', m = href.match(/\/video\/type\/(\d+)\.html/);
    const label = $(el).text().trim();
    if (m && label && !seen.has(m[1])) { seen.add(m[1]); channels.push({ key: m[1], label }); }
  });
  return channels;
}

async function k8Categories(config) {
  const home = await fetchHtml(config, `${originOf(config)}/`);
  const channels = parseK8Channels(home.html);
  const channel = channels[0]?.key || '913';
  const page = await fetchHtml(config, `${originOf(config)}/video/type/${channel}.html`);
  const $ = cheerio.load(page.html), categories = [{ key: channel, label: channels[0]?.label || '全部' }], seen = new Set([channel]);
  $('div.sort a[href*="/video/type/"]').each((_, el) => {
    const m = String($(el).attr('href') || '').match(/\/video\/type\/(\d+)\.html/), label = $(el).text().trim();
    if (m && label && label !== '所有分类' && !seen.has(m[1])) { seen.add(m[1]); categories.push({ key: m[1], label }); }
  });
  return categories;
}

async function x15Categories(config) {
  return ['全站最新','國產','無碼','有碼','歐美','動漫','情色','獵奇'].map((label, key) => ({ key: String(key), label, path: `/index.php/vod/type/id/${key}/page/{page}.html` }));
}

/* ---------------- 选择器求值：'.sel@attr' 取属性，否则取文本 ---------------- */

/** 拆出 CSS 选择器与属性名；集合类选择器（详情图片/章节/正文）需要单独取 attr */
function splitExpr(expr) {
  const raw = String(expr || '').trim();
  const at = raw.lastIndexOf('@');
  return at > 0
    ? { selector: raw.slice(0, at).trim(), attr: raw.slice(at + 1).trim() }
    : { selector: raw, attr: '' };
}

/** 节点属性值：显式指定 attr 时只读它，否则按懒加载属性优先级读取 */
function attrValue(node, attr) {
  if (!node.attribs) return '';
  if (attr) return node.attribs[attr] || '';
  return node.attribs['data-original'] || node.attribs['data-src'] || node.attribs.src || '';
}

function pick($, scope, expr, base) {
  const raw = String(expr || '').trim();
  if (!raw || !scope) return '';
  const at = raw.lastIndexOf('@');
  const selector = at > 0 ? raw.slice(0, at).trim() : raw;
  const attr = at > 0 ? raw.slice(at + 1).trim() : '';
  const node = selector ? scope.find(selector).first() : scope;
  if (!node.length) return '';
  if (attr) {
    if (attr === 'href' || attr === 'src') {
      const value = node.attr(attr) || '';
      if (!value) return '';
      try { return new URL(value, base).href; } catch { return value; }
    }
    return node.attr(attr) || '';
  }
  return node.text().trim();
}

/* ---------------- 分类与列表页地址 ---------------- */

function categoriesOf(config) {
  if (isX15(config)) return ['全站最新','國產','無碼','有碼','歐美','動漫','情色','獵奇'].map((label, key) => ({ key: String(key), label }));
  if (isK8(config) && Array.isArray(config.categories) && config.categories.length) return config.categories.map((c) => ({ key: String(c.key), label: String(c.label) }));
  return (Array.isArray(config.categories) ? config.categories : [])
    .filter((c) => c && String(c.key).trim() && String(c.label).trim())
    .map((c) => ({ key: String(c.key).trim(), label: String(c.label).trim() }));
}

function targetUrl(config, category, page) {
  const number = Math.max(1, Math.min(MAX_PAGE, Math.trunc(Number(page) || 1)));
  const cat = categoriesOf(config).find((c) => c.key === category) || { key: '', path: '' };
  const raw = String(config.listUrl || '')
    .replaceAll('{origin}', originOf(config))
    .replaceAll('{category}', String(cat.path || ''))
    .replaceAll('{page}', String(number));
  return siteUrl(config, raw).href;
}

function searchUrl(config, query, page = 1) {
  const template = String(config.searchUrl || '').trim();
  if (!template) throw new Error('该源未配置搜索地址模板');
  return siteUrl(config, template.replaceAll('{origin}', originOf(config)).replaceAll('{keyword}', encodeURIComponent(String(query || ''))).replaceAll('{page}', String(Math.max(1, Number(page) || 1)))).href;
}

/* ---------------- 列表 ---------------- */

async function listOf(config, { category = '', page = 1 } = {}) {
  if (isX15(config)) {
    const p = Math.max(1, Math.min(MAX_PAGE, Number(page) || 1));
    const cat = Math.max(0, Math.min(7, Number(category) || 0));
    const result = await x15Fetch(config, `/index.php/vod/type/id/${cat}/page/${p}.html`);
    return { items: x15ParseItems(result.html, config), page: p, hasMore: true };
  }
  if (isK8(config)) {
    const dynamic = await k8Categories(config);
    config.categories = dynamic.map((c) => ({ ...c, path: c.key }));
  }
  const result = await fetchHtml(config, targetUrl(config, category, page));
  const $ = cheerio.load(result.html);
  const label = categoriesOf(config).find((c) => c.key === category)?.label || config.name || '最新';
  const list = config.list || {};
  const items = [];
  const seen = new Set();
  $(String(list.item || '')).each((_, node) => {
    if (items.length >= MAX_ITEMS) return;
    const card = $(node);
    const cover = imageUrl(config, pick($, card, list.cover, result.url), result.url);
    let url = '';
    try { url = siteUrl(config, pick($, card, list.link, result.url), result.url).href; } catch { return; }
    if (seen.has(url)) return;
    seen.add(url);
    const title = pick($, card, list.title) || card.text().trim().slice(0, 60) || '未命名';
    items.push({
      id: url,
      title: title.slice(0, 180),
      url,
      cover,
      category: label,
      meta: pick($, card, list.meta).slice(0, 20),
    });
  });
  let nextUrl = '';
  const nextHref = pick($, $.root(), String(list.pagination || 'a[rel="next"]'), result.url);
  if (nextHref) { try { nextUrl = siteUrl(config, nextHref, result.url).href; } catch { /* 白名单外视为无下一页 */ } }
  return { items, page: Math.max(1, Math.trunc(Number(page) || 1)), hasMore: Boolean(nextUrl), nextUrl };
}

async function searchOf(config, query, page = 1) {
  if (isX15(config)) {
    const q = encodeURIComponent(String(query || '').trim()), p = Math.max(1, Number(page) || 1);
    const result = await x15Fetch(config, `/index.php/vod/search/page/${p}/wd/${q}.html`);
    return { items: x15ParseItems(result.html, config), page: p, hasMore: true };
  }
  if (isK8(config)) {
    const q = encodeURIComponent(String(query || '').trim());
    const p = Math.max(1, Number(page) || 1);
    const path = p > 1 ? `/video/search/${q}/n/${p}.html` : `/video/search/${q}.html`;
    const result = await fetchHtml(config, `${originOf(config)}${path}`), $ = cheerio.load(result.html), items = [];
    $(String(config.list?.item || 'div.column-list div.list')).each((_, node) => {
      const card = $(node), raw = card.find('a').first().attr('href') || '';
      let url = ''; try { url = siteUrl(config, raw, result.url).href; } catch { return; }
      items.push({ id: url, title: (card.find('a').first().attr('title') || card.text()).trim().slice(0, 180), url, cover: imageUrl(config, card.find('img').first().attr('src') || '', result.url), category: '搜索', meta: '' });
    });
    return { items: items.slice(0, MAX_ITEMS), page: p, hasMore: p < 20 };
  }
  const result = await fetchHtml(config, searchUrl(config, query, page));
  const $ = cheerio.load(result.html);
  const list = config.list || {}, items = [], seen = new Set();
  $(String(list.item || '')).each((_, node) => {
    if (items.length >= MAX_ITEMS) return;
    const card = $(node); let url = '';
    try { url = siteUrl(config, pick($, card, list.link, result.url), result.url).href; } catch { return; }
    if (seen.has(url)) return; seen.add(url);
    const imageExpr = list.cover || '';
    const coverRaw = pick($, card, imageExpr, result.url);
    let cover = ''; try { const u = new URL(coverRaw, result.url); if (u.protocol === 'https:' && imageHosts(config).has(u.hostname.toLowerCase())) cover = u.href; } catch {}
    items.push({ id: url, title: (pick($, card, list.title) || card.text().trim() || '未命名').slice(0, 180), url, cover, category: '搜索', meta: pick($, card, list.meta).slice(0, 30) });
  });
  return { items, page: Math.max(1, Number(page) || 1), hasMore: false };
}

/* ---------------- 详情：图集取 images，漫画取元信息 ---------------- */

async function detailOf(config, rawUrl) {
  const url = siteUrl(config, rawUrl).href;
  const result = await fetchHtml(config, url);
  const $ = cheerio.load(result.html);
  const detail = config.detail || {};
  const title = (pick($, $.root(), detail.title || 'h1') || $('title').first().text().trim() || '未命名').slice(0, 180);
  if (['video', 'shortdrama', 'live'].includes(config.kind)) {
    if (isX15(config)) {
      const m = result.html.match(/var\s+player_data\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i);
      let player = {}; try { player = m ? JSON.parse(m[1]) : {}; } catch {}
      const direct = String(player.url || '').replace(/\\\//g, '/');
      const episodes = x15ParseItems(result.html, config).map((item) => ({ ...item, url: item.url }));
      const image = $('meta[property="og:image"]').attr('content') || $('img').first().attr('src') || '';
      return { id: url, title: $('title').text().trim() || title, url, cover: imageUrl(config, image, result.url), description: '', episodes, sources: direct ? [{ label: '默认线路', url: direct }] : [] };
    }
    if (isK8(config)) {
      const playHref = $('a[href*="/video/play/"]').first().attr('href') || '';
      const episodes = [];
      if (playHref) {
        const playPage = await fetchHtml(config, new URL(playHref, result.url).href), $p = cheerio.load(playPage.html);
        $p('a[href*="/number-"]').each((_, el) => {
          const href = $p(el).attr('href') || '', label = $p(el).text().trim();
          if (href && label && episodes.length < MAX_EPISODES) episodes.push({ title: label, url: new URL(href, playPage.url).href, id: new URL(href, playPage.url).href });
        });
      }
      return { id: url, title, url, cover: imageUrl(config, $('meta[property="og:image"]').attr('content') || '', result.url), description: $('div.detail-txt').text().trim().slice(0, 500), episodes, sources: [] };
    }
    const playback = config.playback || {};
    const { selector, attr } = splitExpr(playback.url || 'video source@src');
    const urls = [];
    $(selector).each((_, node) => {
      const raw = attrValue(node, attr || 'src');
      if (!raw) return;
      try {
        const parsed = new URL(raw, result.url);
        if (['https:', 'http:'].includes(parsed.protocol) && siteHosts(config).has(parsed.hostname.toLowerCase())) urls.push({ label: node.attribs?.label || node.attribs?.title || `线路 ${urls.length + 1}`, url: parsed.href });
      } catch { /* ignore invalid playback url */ }
    });
    const cover = imageUrl(config, pick($, $.root(), detail.image || 'meta[property="og:image"]@content'), result.url);
    return { id: url, title, url, cover, description: pick($, $.root(), detail.description || 'meta[name="description"]@content').slice(0, 500), sources: urls.slice(0, 12) };
  }
  if (config.kind === 'manga') {
    const manga = config.manga || {};
    const image = imageUrl(config, pick($, $.root(), detail.image || 'meta[property="og:image"]@content'), result.url);
    return {
      id: url,
      title,
      cover: image,
      author: pick($, $.root(), manga.author).slice(0, 60),
      description: pick($, $.root(), manga.description).slice(0, 300),
      tags: [],
      status: '',
      meta: '',
    };
  }
  const seen = new Set();
  const images = [];
  const skip = Array.isArray(detail.skipContains) ? detail.skipContains : ['lazy.gif'];
  const { selector: imgSelector, attr: imgAttr } = splitExpr(detail.image || 'img');
  $(imgSelector).each((_, node) => {
    const src = imageUrl(config, attrValue(node, imgAttr), result.url);
    if (src && !seen.has(src) && !skip.some((word) => src.includes(word))) { seen.add(src); images.push(src); }
  });
  return { id: url, title, url, images, meta: `${images.length} 张` };
}

async function k8Playback(config, rawEpisodeUrl, line = 0) {
  const page = await fetchHtml(config, rawEpisodeUrl);
  let match = page.html.match(/player\d*\.html\?id=([^"'&\s]+)/i);
  let playerId = match ? match[1] : '';
  if (!playerId) {
    const direct = page.html.match(/(?:var\s+playUrl\s*=\s*|["']source["']\s*:\s*)["']([^"']+\.m3u8[^"']*)["']/i);
    if (direct) return { url: new URL(direct[1].replace(/\\\//g, '/'), page.url).href, type: 'm3u8' };
    throw new Error('没有从选集页找到播放器 ID 或媒体地址');
  }
  try { playerId = decodeURIComponent(playerId); } catch {}
  const endpoint = `${originOf(config)}/aa/${encodeURIComponent(playerId)}${Number(line) ? `?server=line${Math.min(3, Math.max(1, Number(line)))}` : ''}`;
  const stream = await fetchText(config, endpoint, { 'X-Requested-With': 'XMLHttpRequest' });
  const media = stream.text.trim().replace(/^['"]|['"]$/g, '');
  let target; try { target = new URL(media, stream.url); } catch { throw new Error('播放接口未返回有效地址'); }
  if (!/^https?:$/.test(target.protocol)) throw new Error('播放接口返回了不支持的协议');
  return { url: target.href, type: /\.m3u8(?:[?#]|$)/i.test(target.href) ? 'm3u8' : 'unknown' };
}

async function x15Playback(config, rawUrl, line = 0) {
  const url = siteUrl(config, rawUrl).href, page = await fetchHtml(config, url);
  const match = page.html.match(/var\s+player_data\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i);
  if (!match) throw new Error('未找到 X15 播放数据');
  let data; try { data = JSON.parse(match[1]); } catch { throw new Error('X15 播放数据格式无效'); }
  let stream = String(data.url || '').replace(/\\\//g, '/');
  if (!stream) throw new Error('X15 播放数据没有 url');
  try { stream = new URL(stream, page.url).href; } catch { throw new Error('X15 播放地址格式无效'); }
  if (!/^https?:/i.test(stream)) throw new Error('X15 播放地址协议无效');
  await require('./legado').assertPublicHost(stream);
  // 每个镜像按其站点播放页重新请求，线路索引仅允许落在配置白名单内。
  if (Number(line) > 0) {
    const host = (config.siteHosts || [])[Math.min(Number(line) - 1, (config.siteHosts || []).length - 1)];
    if (!host) throw new Error('线路不存在');
    const candidate = `https://${host}:58015`;
    const alt = await fetchHtml(config, url.replace(originOf(config), candidate));
    const am = alt.html.match(/var\s+player_data\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i);
    if (am) { try { const j = JSON.parse(am[1]); if (j.url) { const altUrl = new URL(String(j.url).replace(/\\\//g, '/'), alt.url).href; if (!/^https?:/i.test(altUrl)) throw new Error('线路播放地址协议无效'); await require('./legado').assertPublicHost(altUrl); return { url: altUrl, type: /\.m3u8(?:[?#]|$)/i.test(altUrl) ? 'm3u8' : 'unknown', line: Number(line) }; } } catch (e) { if (e.message.includes('协议无效')) throw e; } }
  }
  return { url: stream, type: /\.m3u8(?:[?#]|$)/i.test(stream) ? 'm3u8' : 'unknown', line: Number(line) || 0 };
}

/* ---------------- 漫画：章节与正文 ---------------- */

async function chaptersOf(config, rawId, offset = 0) {
  const result = await fetchHtml(config, rawId);
  const $ = cheerio.load(result.html);
  const manga = config.manga || {};
  const all = [];
  const seen = new Set();
  $(String(manga.chapterItem || '')).each((_, node) => {
    const card = $(node);
    let url = '';
    try { url = siteUrl(config, pick($, card, manga.chapterLink || 'a@href'), result.url).href; } catch { return; }
    if (!url || seen.has(url)) return;
    seen.add(url);
    all.push({ id: url, title: (pick($, card, manga.chapterTitle) || card.text().trim() || '未命名章节').slice(0, 80), comicId: rawId });
  });
  const start = Math.max(0, Math.trunc(Number(offset) || 0));
  return { items: all.slice(start, start + 100), total: all.length };
}

async function readOf(config, rawId, rawChapterId) {
  const result = await fetchHtml(config, rawChapterId);
  const $ = cheerio.load(result.html);
  const manga = config.manga || {};
  const seen = new Set();
  const images = [];
  const { selector: imgSelector, attr: imgAttr } = splitExpr(manga.readImage || 'img');
  $(imgSelector).each((_, node) => {
    const src = imageUrl(config, attrValue(node, imgAttr), result.url);
    if (src && !seen.has(src)) { seen.add(src); images.push(src); }
  });
  return {
    title: (pick($, $.root(), (config.detail || {}).title || 'h1') || '未命名章节').slice(0, 120),
    images: images.map((url) => `/api/manga-online/${encodeURIComponent(config.id)}/image?u=${encodeURIComponent(url)}`),
  };
}

/* ---------------- 图片代理 ---------------- */

function isImageHostOf(config, hostname) {
  return imageHosts(config).has(String(hostname || '').toLowerCase());
}

async function fetchImageOf(config, rawUrl) {
  const target = siteUrl(config, rawUrl);
  if (!isImageHostOf(config, target.hostname)) throw new Error('图片域名不在白名单');
  const response = await fetch(target, {
    headers: { 'User-Agent': UA, Referer: `${originOf(config)}/`, Accept: 'image/*,*/*;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  if (!response.ok) throw new Error(`图片来源回应 HTTP ${response.status}`);
  return {
    buffer: Buffer.from(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') || 'image/jpeg',
  };
}

module.exports = {
  UA, CACHE_MS, validateConfig,
  categoriesOf, listOf, searchOf, detailOf, k8Categories, k8Playback, x15Categories, x15Playback, chaptersOf, readOf,
  isImageHostOf, fetchImageOf,
};
