'use strict';

/**
 * 内置漫画资料库：人工收录的公开作品信息与正版阅读入口。
 * 不抓取、不代理第三方漫画站内容，不返回任何章节图片或正片地址。
 */
const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'manga.json');

/** 只保留官方平台搜索页；不接任何采集/镜像站 */
const PLATFORMS = {
  bilibili: { label: '哔哩哔哩漫画', url: (t) => `https://manga.bilibili.com/search?keyword=${encodeURIComponent(t)}` },
  qq: { label: '腾讯动漫', url: (t) => `https://ac.qq.com/search?keyword=${encodeURIComponent(t)}` },
  kuaikan: { label: '快看漫画', url: (t) => `https://www.kuaikanmanhua.com/search?q=${encodeURIComponent(t)}` },
  webtoon: { label: 'WEBTOON', url: (t) => `https://www.webtoons.com/zh-hans/search?keyword=${encodeURIComponent(t)}` },
};

let cache = null;
function all() {
  if (cache) return cache;
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  cache = raw.map((m) => {
    const title = String(m.title || '').slice(0, 60);
    const official = Array.isArray(m.platforms)
      ? m.platforms
          .map((key) => PLATFORMS[key])
          .filter(Boolean)
          .map((p) => ({ label: p.label, url: p.url(title) }))
      : [];
    return {
      id: String(m.id || '').slice(0, 60),
      title,
      subtitle: String(m.subtitle || '').slice(0, 80),
      author: String(m.author || '').slice(0, 60),
      category: String(m.category || '其他').slice(0, 20),
      desc: String(m.desc || '').slice(0, 500),
      year: Number(m.year) || 0,
      volumes: Number(m.volumes) || 0,
      status: ['连载中', '已完结'].includes(m.status) ? m.status : '连载中',
      rating: Math.max(0, Math.min(10, Number(m.rating) || 0)),
      heat: Math.max(0, Math.min(100, Number(m.heat) || 0)),
      tags: Array.isArray(m.tags) ? m.tags.filter((x) => typeof x === 'string').slice(0, 6).map((x) => x.slice(0, 20)) : [],
      official,
    };
  }).filter((m) => m.id && m.title);
  return cache;
}

function list({ category, q, sort } = {}) {
  let items = all();
  if (category && category !== 'all') items = items.filter((m) => m.category === category);
  if (q) {
    const kw = String(q).trim().toLowerCase().slice(0, 40);
    items = items.filter((m) =>
      [m.title, m.subtitle, m.author, m.category, m.desc, ...m.tags].join(' ').toLowerCase().includes(kw));
  }
  if (sort === 'rating') items = [...items].sort((a, b) => b.rating - a.rating);
  else if (sort === 'volumes') items = [...items].sort((a, b) => b.volumes - a.volumes);
  else if (sort === 'year') items = [...items].sort((a, b) => b.year - a.year);
  else items = [...items].sort((a, b) => b.heat - a.heat);
  return items;
}

function categories() {
  const counts = new Map();
  for (const m of all()) counts.set(m.category, (counts.get(m.category) || 0) + 1);
  return [
    { key: 'all', label: '全部', count: all().length },
    ...[...counts.entries()].map(([key, count]) => ({ key, label: key, count })),
  ];
}

function detail(id) {
  const key = /^[a-z0-9-]{1,60}$/.test(String(id || '')) ? String(id) : '';
  return all().find((m) => m.id === key) || null;
}

module.exports = { list, categories, detail, all };
