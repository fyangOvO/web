'use strict';

/**
 * 视频数据源：PeerTube 联邦网络的 SepiaSearch 搜索索引。
 * 公开只读、无需 API Key；搜索必须带关键词，空关键词会返回空列表。
 * 上层只拿到映射后的安全字段，不把上游原始对象透传给前端。
 */
const SEPIA_BASE = 'https://sepiasearch.org/api/v1/search';
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();

const CATEGORIES = [
  { key: 'music', label: '音乐', keyword: 'music' },
  { key: 'travel', label: '旅行', keyword: 'travel' },
  { key: 'tech', label: '科技', keyword: 'technology' },
  { key: 'game', label: '游戏', keyword: 'gaming' },
  { key: 'nature', label: '自然', keyword: 'nature' },
  { key: 'life', label: '生活', keyword: 'cooking' },
  { key: 'art', label: '艺术', keyword: 'art' },
  { key: 'science', label: '科学', keyword: 'science' },
];

async function request(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'user-agent': 'personal-site-video/1.0', accept: 'application/json' },
    });
    if (!res.ok) throw new Error('upstream ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function cached(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL) return Promise.resolve(hit.data);
  return request(url).then((data) => {
    cache.set(url, { data, at: Date.now() });
    if (cache.size > 150) cache.delete(cache.keys().next().value);
    return data;
  });
}

function mapVideo(x) {
  const host = String(x.channel?.host || '').replace(/[^a-zA-Z0-9.\-]/g, '').slice(0, 120);
  const shortId = String(x.shortUUID || '');
  return {
    id: String(x.uuid || ''),
    shortId,
    title: String(x.name || '未命名视频').slice(0, 200),
    desc: String(x.description || x.truncatedDescription || '').replace(/<[^>]+>/g, '').slice(0, 500),
    duration: Number(x.duration) || 0,
    views: Number(x.views) || 0,
    likes: Number(x.likes) || 0,
    cover: String(x.thumbnailUrl || ''),
    author: String(x.channel?.displayName || x.channel?.name || '未知 UP').slice(0, 80),
    avatar: String(x.channel?.avatars?.[0]?.url || ''),
    host,
    embedUrl: String(x.embedUrl || (host && shortId ? `https://${host}/videos/embed/${shortId}` : '')),
    sourceUrl: String(x.url || ''),
    publishedAt: String(x.publishedAt || ''),
    category: String(x.category?.label || ''),
    nsfw: x.nsfw === true,
  };
}

function clean(list, count) {
  const seen = new Set();
  return list
    .map(mapVideo)
    .filter((v) => v.id && v.embedUrl && !v.nsfw)
    .filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    })
    .slice(0, count);
}

async function search(keyword, { count = 24, sort = '-views' } = {}) {
  const q = String(keyword || '').trim().slice(0, 60);
  if (!q) return [];
  const url = `${SEPIA_BASE}/videos?search=${encodeURIComponent(q)}&count=${count}&sort=${encodeURIComponent(sort)}`;
  const json = await cached(url);
  return clean(Array.isArray(json.data) ? json.data : [], count);
}

/** 首页推荐：并发取多个分类的热门，去重后按播放量排序 */
async function recommend() {
  const lists = await Promise.all(
    CATEGORIES.map((c) => search(c.keyword, { count: 12 }).catch(() => [])),
  );
  const seen = new Set();
  return lists
    .flat()
    .filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    })
    .sort((a, b) => b.views - a.views)
    .slice(0, 30);
}

/** 播放详情：优先用已知实例域名查询，必要时先向 SepiaSearch 反查所在实例 */
async function detail(uuid, hostHint) {
  const id = String(uuid || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64);
  if (!id) return null;
  const hint = String(hostHint || '').replace(/[^a-zA-Z0-9.\-]/g, '').slice(0, 120);
  let hosts = hint ? [hint] : [];

  if (!hosts.length) {
    try {
      const json = await cached(`${SEPIA_BASE}/videos?search=${encodeURIComponent(id)}&count=5`);
      const match = (json.data || []).find((x) => x.uuid === id);
      if (match?.channel?.host) hosts.push(match.channel.host);
    } catch { /* 反查失败时下方返回 null */ }
  }

  for (const host of hosts) {
    try {
      const raw = await request(`https://${host}/api/v1/videos/${encodeURIComponent(id)}`);
      const base = mapVideo(raw);
      if (!base.id) continue;
      return {
        ...base,
        desc: String(raw.description || base.desc).replace(/<[^>]+>/g, '').slice(0, 2000),
        embedUrl: String(raw.embedUrl || `https://${host}/videos/embed/${base.shortId}`),
      };
    } catch { /* 镜像可能下线，尝试下一个 */ }
  }
  return null;
}

module.exports = { CATEGORIES, search, recommend, detail };
