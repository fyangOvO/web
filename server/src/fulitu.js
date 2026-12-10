'use strict';

/**
 * 福利兔（fulitu.cc）图片来源适配器。
 * 只走公开 HTML；图片 CDN 单独白名单。
 *
 * 内容边界：源站带有「萝莉 / 少女 / JK制服 / 死库水」等指向未成年人的分类，
 * 这些分类一律不接入，也不提供任何入口。只暴露下面 ALLOWED 列表里的成人/中性题材。
 */

const cheerio = require('cheerio');
const legado = require('./legado');

const ORIGIN = 'https://www.fulitu.cc';
const ALLOWED_HOSTS = new Set(['www.fulitu.cc', 'fulitu.cc']);
const IMAGE_HOSTS = new Set(['img4.tuwandata.com', 'img1.tuwandata.com', 'img2.tuwandata.com', 'img3.tuwandata.com']);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const CACHE_MS = 60_000;

/** 只保留明确成人或中性的题材；未成年指向的分类不在此列。 */
const ALLOWED = [
  ['latest', '最新', ''],
  ['recommend', '推荐', 'tuijian'],
  ['beauty', '美女', 'mm'],
  ['mature', '御姐', 'yujie'],
  ['blackstock', '黑丝', 'heisi'],
  ['netstock', '网袜', 'wangwa'],
  ['legs', '腿控', 'tuikong'],
  ['collar', '锁骨', 'suogu'],
  ['whitestocking', '白丝', 'baisi'],
  ['feet', '脚控', 'jiaokong'],
  ['sportswear', '运动体操服', 'yundongticaofu'],
  ['bikini', '比基尼', 'bijini'],
  ['stockings', '肉丝', 'rousi'],
  ['cheongsam', '旗袍', 'qipao'],
  ['bunnygirl', '兔女郎', 'tunvlang'],
  ['maid', '女仆', 'nvpu'],
  ['sleepwear', '睡衣', 'shuiyi'],
  ['swimwear', '泳装', 'yongzhuang'],
  ['drama', '追剧', 'zhuiju'],
];
const EXCLUDED = ['loli', 'shaonv', 'jk', 'sikushui', 'juru'];

const cache = new Map();

function siteUrl(raw, base) {
  const url = new URL(String(raw || ''), base || `${ORIGIN}/`);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error('只接受福利兔站点地址');
  }
  if (url.username || url.password) throw new Error('来源地址包含非法凭据');
  return url;
}

async function fetchPage(rawUrl) {
  const url = siteUrl(rawUrl);
  const key = url.href;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Referer: `${ORIGIN}/`,
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
  });
  if (!response.ok) throw new Error(`福利兔返回 HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 8_000_000) throw new Error('福利兔页面超过 8 MB');
  const value = { html: bytes.toString('utf8'), url: response.url || key };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 250) cache.delete(cache.keys().next().value);
  return value;
}

function imageUrl(raw, base) {
  if (!raw) return '';
  try {
    const url = new URL(String(raw), base || `${ORIGIN}/`);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || (!ALLOWED_HOSTS.has(host) && !IMAGE_HOSTS.has(host))) return '';
    if (url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}

function categories() {
  return [
    { key: 'latest', label: '最新' },
    ...[['tuijian', '推荐'], ['mm', '美女'], ['yujie', '御姐'], ['heisi', '黑丝'], ['wangwa', '网袜'],
      ['tuikong', '腿控'], ['suogu', '锁骨'], ['baisi', '白丝'], ['jiaokong', '脚控'],
      ['yundongticaofu', '运动体操服'], ['bijini', '比基尼'], ['rousi', '肉丝'], ['qipao', '旗袍'],
      ['tunvlang', '兔女郎'], ['nvpu', '女仆'], ['shuiyi', '睡衣'], ['yongzhuang', '泳装'], ['zhuiju', '追剧'],
    ].map(([key, label]) => ({ key, label })),
  ];
}

function targetUrl(category, page) {
  const number = Math.max(1, Math.min(200, Math.trunc(Number(page) || 1)));
  if (category === 'latest' || !category) return `${ORIGIN}/page/${number}/`;
  const slug = ALLOWED.find(([key]) => key === category)?.[2];
  if (!slug || EXCLUDED.includes(slug)) throw new Error('该分类未开放');
  return `${ORIGIN}/category/${slug}/${number > 1 ? `page/${number}/` : ''}`;
}

async function list({ category = 'latest', page = 1 } = {}) {
  const result = await fetchPage(targetUrl(category, page));
  const $ = cheerio.load(result.html);
  const label = categories().find((item) => item.key === category)?.label || '最新';
  const items = [];
  const seen = new Set();
  $('.item').each((_, node) => {
    if (items.length >= 60) return;
    const card = $(node);
    const image = card.find('img[data-original]').first();
    const cover = imageUrl(image.attr('data-original'), result.url);
    const href = card.find('a.item-link').first().attr('href') || '';
    let url = '';
    try { url = siteUrl(href, result.url).href; } catch { return; }
    if (!cover || seen.has(url)) return;
    seen.add(url);
    const title = card.find('h2').first().text().trim() || image.attr('alt') || '未命名图集';
    const count = card.find('.item-num').first().text().trim().slice(0, 20);
    items.push({ id: url, title: title.trim().slice(0, 180), url, cover, category: label, meta: count });
  });
  const nextHref = $('a[rel="next"], a.next, .pagination a:contains("»")').first().attr('href') || '';
  let nextUrl = '';
  try { nextUrl = siteUrl(nextHref, result.url).href; } catch { /* 无下一页 */ }
  return { items, page: Math.max(1, Number(page) || 1), hasMore: Boolean(nextUrl), nextUrl };
}

async function detail(rawUrl) {
  const url = siteUrl(rawUrl).href;
  const result = await fetchPage(url);
  const $ = cheerio.load(result.html);
  const title = ($('h1').first().text().trim() || $('h2').first().text().trim() || $('title').first().text().trim() || '未命名图集').slice(0, 180);
  const seen = new Set();
  const images = [];
  $('img[data-original]').each((_, node) => {
    const src = imageUrl($(node).attr('data-original'), result.url);
    if (src && !seen.has(src) && !src.includes('lazy.gif')) { seen.add(src); images.push(src); }
  });
  return { id: url, title, url, images, meta: `${images.length} 张` };
}

module.exports = { ORIGIN, SOURCES: [{ id: 'fulitu', label: '福利兔', home: ORIGIN }], EXCLUDED, categories, list, detail };
