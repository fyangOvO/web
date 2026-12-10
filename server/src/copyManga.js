'use strict';

// CopyManga API adapter. Requests are serialized and cached to avoid triggering source rate limits.
const BASE = 'https://api.copy4000.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let queue = Promise.resolve();
let lastRequest = 0;
const cache = new Map();
async function request(path, params = {}, cacheMs = 45_000) {
  const url = new URL(path, BASE);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const key = url.href;
  const old = cache.get(key);
  if (old && Date.now() - old.time < cacheMs) return old.value;
  let release; const previous = queue; queue = new Promise((resolve) => { release = resolve; }); await previous;
  try {
    const delay = Math.max(0, 900 - (Date.now() - lastRequest)); if (delay) await new Promise((r) => setTimeout(r, delay));
    lastRequest = Date.now();
    const response = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7', platform: '1', version: '9.9.9', Referer: 'https://www.copy4000.com/' }, signal: AbortSignal.timeout(18_000) });
    if (!response.ok) throw new Error(`漫畫來源回應 HTTP ${response.status}`);
    const value = await response.json(); cache.set(key, { time: Date.now(), value }); return value;
  } finally { release(); }
}
function items(data) { return data?.results?.list || data?.results?.comic || data?.results?.comics || []; }
async function categories() {
  const data = await request('/api/v3/theme/comic/count', { free_type: 1, limit: 500, offset: 0, _update: true }, 600_000);
  return [{ key: 'all', label: '全部題材' }, ...(data?.results?.list || []).map((x) => ({ key: String(x.path_word || ''), label: String(x.name || '') })).filter((x) => x.key && x.label)];
}
async function list({ category = 'all', q = '', page = 1 } = {}) {
  const limit = 21, offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const data = q ? await request('/api/v3/search/comic', { platform: 1, q: String(q).slice(0, 80), limit: 20, offset, q_type: '', _update: true })
    : await request('/api/v3/comics', { ordering: '-datetime_updated', limit, offset, free_type: 1, theme: category === 'all' ? '' : category, _update: true });
  const rows = items(data);
  return { items: rows.map((x) => ({ id: String(x.path_word || x.uuid || ''), title: String(x.name || ''), cover: String(x.cover || ''), author: Array.isArray(x.author) ? x.author.map((a) => a.name).join('、') : String(x.author || ''), description: String(x.brief || ''), status: '', heat: Number(x.popular) || 0, updated: String(x.datetime_updated || ''), raw: x })).filter((x) => x.id && x.title), hasMore: rows.length >= (q ? 20 : limit), page: Math.max(1, Number(page) || 1) };
}
async function detail(id) {
  const data = await request(`/api/v3/comic2/${encodeURIComponent(id)}`, { platform: 1, _update: true });
  // 上游 /comic2 把作品本体放在 results.comic，分组在 results.groups；
  // 旧写法直接取 results 会拿到 is_banned/is_vip 这些标志位，标题封面简介全空。
  const results = data?.results || {};
  const c = results.comic || results;
  return { id, title: String(c.name || ''), cover: String(c.cover || ''), description: String(c.brief || ''), authors: c.author || [], themes: c.theme || [], groups: c.groups || results.groups || {} };
}
async function chapters(id, offset = 0) {
  const data = await request(`/api/v3/comic/${encodeURIComponent(id)}/group/default/chapters`, { limit: 100, offset }, 60_000);
  const r = data?.results || {};
  return { items: (r.list || []).map((x) => ({ id: String(x.uuid || ''), title: String(x.name || ''), comicId: String(x.comic_path_word || id) })).filter((x) => x.id), total: Number(r.total) || Number(r.list?.[0]?.count) || 0 };
}
async function read(comicId, chapterId) {
  const data = await request(`/api/v3/comic/${encodeURIComponent(comicId)}/chapter2/${encodeURIComponent(chapterId)}`, { in_mainland: true, platform: 1 }, 30_000);
  const ch = data?.results?.chapter || {}; let imgs = ch.contents || []; const words = ch.words || [];
  if (!imgs.length) { const walk = (o) => { if (!o || typeof o !== 'object') return; if (typeof o.url === 'string') imgs.push(o); for (const k in o) walk(o[k]); }; walk(data); }
  if (imgs.length && words.length === imgs.length) { const seen = new Set(); const valid = words.every((n) => Number.isInteger(n) && n >= 0 && n < imgs.length && !seen.has(n) && (seen.add(n), true)); if (valid) { const ordered = []; imgs.forEach((img, i) => { ordered[words[i]] = img; }); imgs = ordered; } }
  return { images: imgs.map((x) => String(x?.url || '')).filter((u) => /^https?:\/\//i.test(u)), title: String(ch.name || '') };
}
module.exports = { categories, list, detail, chapters, read };
