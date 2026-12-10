'use strict';

/**
 * 影视资料：TVMaze 公开元数据 API（无需 Key）。
 * 只返回剧名、海报、评分、简介、季集与演员等资料，不提供任何片源或播放地址。
 * 上层只拿到白名单字段，不把上游原始对象透传给前端。
 */
const BASE = 'https://api.tvmaze.com';
const CACHE_TTL = 6 * 60 * 60 * 1000;
const cache = new Map();

async function request(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'user-agent': 'personal-site-shows/1.0', accept: 'application/json' },
    });
    if (!res.ok) throw new Error('upstream ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function cached(url, ttl = CACHE_TTL) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.data);
  return request(url).then((data) => {
    cache.set(url, { data, at: Date.now() });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return data;
  });
}

/** 简介是 HTML 片段，去掉标签与常见实体，避免前端 v-html 引入注入面 */
function stripHtml(input) {
  return String(input || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString().slice(0, 500) : '';
  } catch {
    return '';
  }
}

function ymd(date) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

function mapShow(s) {
  const premiered = String(s.premiered || '').slice(0, 10);
  return {
    id: Number(s.id) || 0,
    name: String(s.name || '').slice(0, 120),
    year: premiered.slice(0, 4),
    premiered,
    ended: String(s.ended || '').slice(0, 10),
    status: String(s.status || '').slice(0, 40),
    rating: Number(s.rating?.average) || 0,
    genres: Array.isArray(s.genres) ? s.genres.slice(0, 6).map(String) : [],
    language: String(s.language || '').slice(0, 40),
    runtime: Number(s.runtime) || 0,
    image: safeUrl(s.image?.medium || ''),
    imageLarge: safeUrl(s.image?.original || ''),
    summary: stripHtml(s.summary).slice(0, 600),
    network: String(s.network?.name || s.webChannel?.name || '').slice(0, 80),
    country: String(s.network?.country?.code || '').slice(0, 8),
    officialSite: safeUrl(s.officialSite || ''),
    url: safeUrl(s.url || ''),
  };
}

/**
 * 本周播出：拉 7 天美国排期，去重后只保留有海报且评分 ≥7 的剧集。
 * 按评分降序，作为资料库的默认首屏。
 */
async function highlights() {
  const start = new Date();
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getTime());
    d.setDate(d.getDate() + i);
    days.push(ymd(d));
  }

  const lists = await Promise.all(
    days.map((d) =>
      cached(`${BASE}/schedule?country=US&date=${d}`, 30 * 60 * 1000).catch(() => []),
    ),
  );

  const seen = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const show = entry?.show;
      if (!show || !show.id || seen.has(show.id)) continue;
      if (!show.image?.medium) continue;
      if (!(Number(show.rating?.average) >= 7)) continue;
      seen.set(show.id, mapShow(show));
    }
  }

  return [...seen.values()].sort((a, b) => b.rating - a.rating).slice(0, 24);
}

async function search(keyword) {
  const q = String(keyword || '').trim().slice(0, 60);
  if (!q) return [];
  const json = await cached(`${BASE}/search/shows?q=${encodeURIComponent(q)}`, 30 * 60 * 1000);
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(json) ? json : []) {
    const show = item?.show;
    if (!show || !show.id || seen.has(show.id)) continue;
    seen.add(show.id);
    out.push(mapShow(show));
  }
  return out.slice(0, 24);
}

async function detail(id) {
  const sid = String(id || '').replace(/[^0-9]/g, '').slice(0, 10);
  if (!sid) return null;

  let raw;
  try {
    raw = await cached(`${BASE}/shows/${sid}?embed[]=episodes&embed[]=cast`);
  } catch {
    return null;
  }

  const base = mapShow(raw);
  if (!base.id) return null;

  const episodes = Array.isArray(raw._embedded?.episodes) ? raw._embedded.episodes : [];
  const bySeason = new Map();
  for (const ep of episodes) {
    const season = Number(ep.season) || 0;
    if (!bySeason.has(season)) bySeason.set(season, []);
    bySeason.get(season).push({
      id: Number(ep.id) || 0,
      name: String(ep.name || '').slice(0, 120),
      number: Number(ep.number) || 0,
      airdate: String(ep.airdate || '').slice(0, 10),
      runtime: Number(ep.runtime) || 0,
      summary: stripHtml(ep.summary).slice(0, 160),
    });
  }

  const seasons = [...bySeason.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, list]) => ({
      season,
      episodes: list.sort((a, b) => a.number - b.number).slice(0, 80),
    }));

  const seenCast = new Set();
  const cast = (Array.isArray(raw._embedded?.cast) ? raw._embedded.cast : [])
    .slice(0, 24)
    .map((c) => ({
      name: String(c.person?.name || '').slice(0, 80),
      character: String(c.character?.name || '').slice(0, 80),
      image: safeUrl(c.person?.image?.medium || ''),
    }))
    // 同一演员常因多角色重复出现，按人去重，保留第一个角色名
    .filter((c) => {
      if (!c.name || seenCast.has(c.name)) return false;
      seenCast.add(c.name);
      return true;
    })
    .slice(0, 12);

  return {
    ...base,
    summary: stripHtml(raw.summary).slice(0, 2000),
    seasons,
    cast,
    episodeCount: episodes.length,
  };
}

module.exports = { highlights, search, detail };
