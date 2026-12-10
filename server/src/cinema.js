'use strict';

/**
 * 院线电影：猫眼电影公开网页接口（m.maoyan.com）。
 *
 * 只取「正在热映 / 即将上映 / 搜索 / 电影资料」四类公开信息：
 * 片名、海报、评分、想看人数、导演主演、类型、时长、剧情简介、剧照、官方预告片。
 * 不提供任何正片播放地址，购票观看一律引导到猫眼 / 影院官方渠道。
 *
 * 上游对 UA 与 Referer 敏感，统一由后端带移动端头代理；
 * 所有字段过白名单后才返回，图片与视频地址只放行 pipi.cn（猫眼图床 / 点播 CDN）。
 */
const BASE = 'https://m.maoyan.com';
const CACHE_TTL = 10 * 60 * 1000;
const cache = new Map();

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

async function request(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(BASE + path, {
      signal: controller.signal,
      headers: {
        'user-agent': UA,
        referer: 'https://m.maoyan.com/',
        accept: 'application/json, text/plain, */*',
      },
    });
    if (!res.ok) throw new Error('upstream ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function cached(path, ttl = CACHE_TTL) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.data);
  return request(path).then((data) => {
    cache.set(path, { data, at: Date.now() });
    if (cache.size > 120) cache.delete(cache.keys().next().value);
    return data;
  });
}

/** 图片只允许猫眼图床，统一升 https；其余域名丢弃，避免开放重定向 */
function imgUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (!/(^|\.)pipi\.cn$/.test(u.hostname)) return '';
    return `https://${u.hostname}${u.pathname}${u.search}`.slice(0, 400);
  } catch {
    return '';
  }
}

/** 预告片只放行猫眼点播 CDN 的 mp4 直链 */
function videoUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return '';
    if (!/(^|\.)pipi\.cn$/.test(u.hostname)) return '';
    if (!/\.(mp4|m3u8)$/i.test(u.pathname)) return '';
    return `https://${u.hostname}${u.pathname}${u.search}`.slice(0, 400);
  } catch {
    return '';
  }
}

function text(raw, max = 120) {
  return String(raw == null ? '' : raw)
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function splitList(raw, max = 8) {
  return String(raw || '')
    .split(/[,，/、|]/)
    .map((x) => text(x, 30))
    .filter(Boolean)
    .slice(0, max);
}

function mapItem(m) {
  return {
    id: String(m.id || '').replace(/[^0-9]/g, '').slice(0, 12),
    title: text(m.nm, 80),
    en: text(m.enm, 80),
    poster: imgUrl(m.img),
    score: Number(m.sc) || 0,
    wish: Number(m.wish) || 0,
    actors: text(m.star, 120),
    director: text(m.dir, 60),
    categories: splitList(m.cat, 4),
    release: String(m.rt || '').slice(0, 10),
    duration: Number(m.dur) || 0,
    version: text(m.version, 40),
    showInfo: text(m.showInfo, 60),
    pubDesc: text(m.pubDesc, 60),
  };
}

/** 正在热映 */
async function hot() {
  const json = await cached('/ajax/movieOnInfoList?token=');
  const list = Array.isArray(json?.movieList) ? json.movieList : [];
  const items = list.map(mapItem).filter((x) => x.id && x.title);
  return { items, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') };
}

/** 即将上映 */
async function coming() {
  const json = await cached('/ajax/comingList?ci=1&token=&limit=30');
  const list = Array.isArray(json?.coming) ? json.coming : [];
  const items = list.map(mapItem).filter((x) => x.id && x.title);
  return { items };
}

/** 站内搜索：只取电影结果，剧集/艺人结果不混进来 */
async function search(q) {
  const keyword = text(q, 40);
  if (!keyword) return { items: [] };
  const json = await cached(
    `/ajax/search?kw=${encodeURIComponent(keyword)}&cityId=1&stype=-1`,
    5 * 60 * 1000,
  );
  const list = Array.isArray(json?.movies?.list) ? json.movies.list : [];
  const items = list.map(mapItem).filter((x) => x.id && x.title).slice(0, 20);
  return { items };
}

/** 电影详情：资料 + 简介段落 + 剧照 + 官方预告片 */
async function detail(id) {
  const mid = String(id || '').replace(/[^0-9]/g, '').slice(0, 12);
  if (!mid) return null;

  const json = await cached(`/ajax/detailmovie?movieId=${mid}`, 30 * 60 * 1000);
  const d = json?.detailMovie || json;
  if (!d || !d.nm) return null;

  const photos = (Array.isArray(d.photos) ? d.photos : [])
    .map(imgUrl)
    .filter(Boolean)
    .slice(0, 12);

  const synopsis = String(d.dra || '')
    .split(/\n+/)
    .map((x) => text(x, 600))
    .filter(Boolean)
    .slice(0, 8);

  const trailerSrc = videoUrl(d.videourl);

  return {
    id: mid,
    title: text(d.nm, 80),
    en: text(d.enm, 80),
    poster: imgUrl(d.img),
    score: Number(d.sc) || 0,
    scoreCount: Number(d.snum) || 0,
    wish: Number(d.wish) || 0,
    categories: splitList(d.cat, 6),
    directors: splitList(d.dir, 6),
    actors: splitList(d.star, 10),
    release: String(d.rt || '').slice(0, 10),
    duration: Number(d.dur) || 0,
    language: text(d.oriLang, 40),
    pubDesc: text(d.pubDesc, 60),
    tagline: text(d.scm, 80),
    synopsis,
    photos,
    trailer: trailerSrc
      ? { url: trailerSrc, cover: imgUrl(d.videoImg), title: text(d.videoName, 80) }
      : null,
    url: `https://www.maoyan.com/films/${mid}`,
  };
}

module.exports = { hot, coming, search, detail };
