'use strict';

/**
 * 嘟嘟噜二次元理想乡（dudulu.moe）目录适配器。
 *
 * 站点是 Next.js 应用，前端调自己的 /api/v2/* 公开接口：
 *   /api/v2/search?q=            关键词搜索
 *   /api/v2/anime/filter?...     按题材/年份/形态/状态筛选（游标分页）
 *   /api/v2/anime/filter/options 筛选项字典
 *   /api/v2/anime/{id}           作品详情（含外部观看站外链）
 *
 * 本站只取「目录元数据 + 站外观看入口」，不解析、不代理、不存储任何播放地址与视频流，
 * 与 /anime 页面「只展示元数据、站内不播放」的既有策略一致。
 */

const legado = require('./legado');

const BASE = 'https://dudulu.moe';
const HOSTS = ['dudulu.moe', 'www.dudulu.moe'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_BODY = 8_000_000;
const LABEL = '嘟嘟噜动漫';

/** 常用题材做成静态分类芯片，避免每次进页面都要先拉一次 options。 */
const GENRES = [
  '全部', '热血', '战斗', '奇幻', '冒险', '恋爱', '搞笑', '日常',
  '校园', '治愈', '科幻', '悬疑', '机战', '运动', '音乐', '百合', '后宫', '美食', '恐怖',
];

const SORTS = [
  { key: 'default', label: '综合' },
  { key: 'rating', label: '口碑' },
  { key: 'year', label: '最新' },
];

const cache = new Map();

function cacheGet(key, ttl) {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < ttl ? hit.value : null;
}

function cacheSet(key, value) {
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}

/** 所有出站请求都过公网校验，并且只允许本站域，防止被拼参数拿去 SSRF。 */
async function fetchJson(pathname, params = {}, { ttl = 60_000 } = {}) {
  const url = new URL(pathname, BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  if (!HOSTS.includes(url.hostname.toLowerCase())) throw new Error('嘟嘟噜来源域名无效');

  const cached = cacheGet(url.href, ttl);
  if (cached) return cached;

  await legado.assertPublicHost(url.href);
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: {
      'User-Agent': UA,
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      Referer: `${BASE}/`,
    },
  });
  if (response.status >= 300 && response.status < 400) throw new Error('嘟嘟噜接口发生跳转，已拒绝跟随');
  if (!response.ok) throw new Error(`嘟嘟噜返回 HTTP ${response.status}`);

  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > MAX_BODY) throw new Error('嘟嘟噜响应内容过大');

  let json;
  try {
    json = JSON.parse(body.toString('utf8'));
  } catch {
    throw new Error('嘟嘟噜返回内容不是有效 JSON');
  }
  if (Number(json.code) !== 0) throw new Error(String(json.message || '嘟嘟噜接口返回异常'));
  return cacheSet(url.href, json.data);
}

function absoluteUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    const resolved = new URL(value, BASE);
    return resolved.protocol === 'https:' || resolved.protocol === 'http:' ? resolved.href : '';
  } catch {
    return '';
  }
}

function clampInt(raw, min, max, fallback) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function mapMeta(raw) {
  return [
    raw.year ? `${raw.year}年` : '',
    String(raw.type || ''),
    String(raw.status || ''),
    Number(raw.totalEp) > 0 ? `全${raw.totalEp}集` : '',
    Number(raw.rating) > 0 ? `评分 ${raw.rating}` : '',
  ].filter(Boolean).join(' · ').slice(0, 180);
}

/** 统一成 videoCatalog 的 CatalogItem 形状，前端卡片无需为这个源写分支。 */
function mapItem(raw) {
  const id = String(raw.id || '').trim();
  if (!id) return null;
  const title = String(raw.title || raw.titleJp || '').trim();
  if (!title) return null;
  return {
    id,
    title: title.slice(0, 200),
    cover: absoluteUrl(raw.cover),
    detailUrl: `${BASE}/anime/${id}`,
    meta: mapMeta(raw),
    sourceLabel: LABEL,
    // 以下字段 videoCatalog 的条目没有，但卡片/详情里能派上用场
    summary: String(raw.summary || '').trim().slice(0, 600),
    tags: Array.isArray(raw.tags) ? raw.tags.map((tag) => String(tag)).filter(Boolean).slice(0, 12) : [],
    score: Number(raw.rating) || 0,
  };
}

function mapList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map(mapItem).filter(Boolean);
}

function sourceDescriptor() {
  return {
    id: 'dudulu',
    label: LABEL,
    home: BASE,
    minSearchInterval: 0,
    categories: GENRES.map((name) => ({ name, path: name === '全部' ? '' : name })),
  };
}

/**
 * 目录列表。嘟嘟噜是游标分页（page 参数无效），所以对外暴露 nextCursor。
 * 首次请求不传 cursor；之后把上次返回的 nextCursor 带回来即可续页。
 */
async function list({ category = '', sort = 'default', cursor = '', pageSize = 24, year = '', format = '', status = '' } = {}) {
  const genre = String(category || '').trim().slice(0, 20);
  const params = {
    genres: genre && genre !== '全部' ? genre : '',
    sort: SORTS.some((item) => item.key === sort) && sort !== 'default' ? sort : '',
    year: /^\d{4}$/.test(String(year)) ? String(year) : '',
    format: String(format || '').trim().slice(0, 12),
    status: String(status || '').trim().slice(0, 12),
    cursor: String(cursor || '').trim().slice(0, 80),
    direction: cursor ? 'next' : '',
    page_size: clampInt(pageSize, 1, 60, 24),
  };
  const data = await fetchJson('/api/v2/anime/filter', params, { ttl: 120_000 });
  return {
    items: mapList(data?.list),
    nextCursor: String(data?.nextCursor || ''),
    hasMore: Boolean(data?.hasMore),
    source: LABEL,
  };
}

async function search({ q = '', pageSize = 30 } = {}) {
  const keyword = String(q || '').trim().slice(0, 80);
  if (!keyword) return { items: [], nextCursor: '', hasMore: false, source: LABEL };
  const data = await fetchJson('/api/v2/search', { q: keyword }, { ttl: 120_000 });
  // 搜索接口直接回数组
  return {
    items: mapList(Array.isArray(data) ? data : data?.list).slice(0, clampInt(pageSize, 1, 60, 30)),
    nextCursor: '',
    hasMore: false,
    source: LABEL,
  };
}

/** 热门：用默认排序（站点综合权重，口碑/热度混合）取第一页。 */
async function ranking({ pageSize = 12 } = {}) {
  const data = await fetchJson('/api/v2/anime/filter', { page_size: clampInt(pageSize, 1, 30, 12) }, { ttl: 300_000 });
  return mapList(data?.list).slice(0, clampInt(pageSize, 1, 30, 12));
}

async function options() {
  const data = await fetchJson('/api/v2/anime/filter/options', {}, { ttl: 3_600_000 });
  const names = (list) => (Array.isArray(list) ? list.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean) : []);
  return {
    genres: names(data?.genres),
    hotTags: names(data?.hotTags),
    formats: names(data?.formats),
    years: Array.isArray(data?.years) ? data.years.map(Number).filter(Boolean) : [],
    statuses: names(data?.statuses),
    sources: names(data?.sources),
    studios: names(data?.studios),
  };
}

/** 详情：补齐简介、评分、外部观看入口（站外链接，仅展示不代理）。 */
async function detail(rawId) {
  const id = String(rawId || '').trim();
  if (!/^\d{1,9}$/.test(id)) throw new Error('番剧 ID 无效');
  const data = await fetchJson(`/api/v2/anime/${id}`, {}, { ttl: 300_000 });
  if (!data || !data.id) throw new Error('该番剧不存在');
  const base = mapItem(data);
  if (!base) throw new Error('该番剧资料不完整');

  const watchSites = (Array.isArray(data.sites) ? data.sites : [])
    .map((site) => ({
      name: String(site.name || site.desc || '').trim().slice(0, 40),
      url: absoluteUrl(site.url),
      desc: String(site.desc || '').trim().slice(0, 120),
    }))
    .filter((site) => site.name && site.url)
    .slice(0, 20);

  return {
    ...base,
    titleJp: String(data.titleJp || '').slice(0, 200),
    aliasName: String(data.aliasName || '').slice(0, 300),
    summary: String(data.summary || '').trim().slice(0, 3000),
    tags: Array.isArray(data.tags) ? data.tags.map((tag) => String(tag)).slice(0, 20) : base.tags,
    year: Number(data.year) || 0,
    type: String(data.type || ''),
    status: String(data.status || ''),
    seasonKey: String(data.seasonKey || ''),
    airDate: String(data.airDate || ''),
    updateTime: String(data.updateTime || ''),
    updateDay: Number(data.updateDay) || 0,
    totalEp: Number(data.totalEp) || 0,
    currentEp: Number(data.currentEp) || 0,
    studio: String(data.studio || ''),
    rating: Number(data.rating) || 0,
    ratings: {
      bangumi: Number(data.bangumiRating) || 0,
      mal: Number(data.malRating) || 0,
      anidb: Number(data.anidbRating) || 0,
      composite: Number(data.compositeScore) || 0,
      followers: Number(data.followers) || 0,
    },
    watchSites,
  };
}

module.exports = { BASE, LABEL, GENRES, SORTS, sourceDescriptor, list, search, ranking, options, detail };
