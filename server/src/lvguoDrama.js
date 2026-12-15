'use strict';

const BASE = 'https://www.lvguodj.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36';
let token = '', tokenAt = 0;
async function request(path, options = {}) {
  const res = await fetch(new URL(path, BASE), { ...options, headers: { 'User-Agent': UA, Accept: 'application/json', ...(options.headers || {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`绿果短剧 HTTP ${res.status}`);
  return res.json();
}
async function ageToken(force = false) {
  if (!force && token && Date.now() - tokenAt < 25 * 86400000) return token;
  const data = await request('/api/v1/age/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  token = String(data?.data?.token || ''); tokenAt = Date.now();
  if (!token) throw new Error('绿果短剧年龄确认未返回 token');
  return token;
}
async function list({ page = 1, category = '', q = '', sort = 'recommend' } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: '18' });
  if (q) params.set('q', q); else if (['recommend','latest','hot','newest'].includes(sort)) params.set('sort', sort); else if (category) params.set('category', category);
  const json = await request(`/api/v1/dramas?${params}`);
  return { items: (json?.data || []).map(x => ({ id: String(x.id), slug: String(x.id), title: String(x.title || ''), cover: String(x.cover_url || ''), channel: String(x.category || ''), episodes: Number(x.total_episodes || x.episode_count) || 0, heat: 0 })), page: Number(json?.page) || Number(page), hasMore: (Number(json?.page)||Number(page)) * (Number(json?.limit)||18) < (Number(json?.total)||0) };
}
async function detail(id) {
  const [dj, ej] = await Promise.all([request(`/api/v1/dramas/${encodeURIComponent(id)}`), request(`/api/v1/dramas/${encodeURIComponent(id)}/episodes`)]);
  const d = dj?.data || {}, eps = ej?.data || d.episodes || [];
  return { slug: String(id), title: String(d.title || ''), description: String(d.description || d.intro || ''), poster: String(d.cover_url || ''), totalEpisodes: Number(d.total_episodes) || eps.length, episodes: eps.map((e,i) => ({ number: Number(e.number)||i+1, title: String(e.title || `第 ${i+1} 集`), id: String(e.id) })) };
}
async function play(id, episodeId, force = false) {
  const tok = await ageToken(force);
  const json = await request(`/api/v1/dramas/${encodeURIComponent(id)}/episodes/${encodeURIComponent(episodeId)}/play-url`, { headers: { 'X-Age-Token': tok } });
  if (json?.data?.url) return { url: String(json.data.url).replace(/&amp;/g,'&'), format: /\.m3u8/i.test(json.data.url) ? 'm3u8' : 'mp4' };
  if (!force) { token=''; return play(id, episodeId, true); }
  throw new Error('绿果短剧没有返回播放地址');
}
module.exports = { BASE, list, detail, play };
