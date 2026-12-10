'use strict';

const cheerio = require('cheerio');
const legado = require('./legado');

const PUBLISH_PAGE = 'https://cgdj1.com/';
const DEFAULT_LINE = 'https://11.mbghlkyl.cc';
const TIMEOUT_MS = 10000;

function normalizeLine(raw) {
  const url = new URL(String(raw || DEFAULT_LINE).trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('线路必须是 HTTP 或 HTTPS 地址');
  return `${url.protocol}//${url.host}`;
}

async function fetchText(rawUrl, line) {
  const url = new URL(rawUrl, `${normalizeLine(line)}/`);
  await legado.assertPublicHost(url.href);
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PersonalSite/1.0)', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const next = new URL(response.headers.get('location') || '', url);
    if (next.hostname !== url.hostname) throw new Error('來源重新導向到其他主機，已拒絕');
    return fetchText(next.href, line);
  }
  if (!response.ok) throw new Error(`來源返回 HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 5_000_000) throw new Error('頁面超過 5 MB');
  return { text: new TextDecoder('utf-8').decode(bytes), url: response.url || url.href, bytes: bytes.length, status: response.status };
}

function payload(html) {
  const $ = cheerio.load(html);
  const raw = $('#__NUXT_DATA__').text();
  if (!raw) throw new Error('找不到網站頁面資料');
  try { return JSON.parse(raw); } catch { throw new Error('網站頁面資料格式錯誤'); }
}

function deref(data, value) {
  return typeof value === 'number' && value >= 0 && value < data.length ? data[value] : value;
}

function scalar(data, value) {
  const v = deref(data, value);
  return v === null || v === undefined || typeof v === 'object' ? '' : String(v).trim();
}

function recordsFromPayload(data) {
  const found = [];
  for (const rowRef of data) {
    const row = deref(data, rowRef);
    if (!row || typeof row !== 'object' || Array.isArray(row) || row.slug === undefined || row.title === undefined || row.cover === undefined) continue;
    const slug = scalar(data, row.slug);
    const title = scalar(data, row.title);
    if (!slug || !title) continue;
    const coverObj = deref(data, row.cover);
    const cover = coverObj && typeof coverObj === 'object' ? scalar(data, coverObj.url) || scalar(data, coverObj.fallback_url) : scalar(data, row.cover);
    const lineObj = deref(data, row.line);
    const channel = lineObj && typeof lineObj === 'object' ? scalar(data, lineObj.name) : scalar(data, row.channel);
    const playRoute = scalar(data, row.play_route) || `/play/${slug}/1`;
    found.push({ slug, title, cover, channel, episodes: Number(scalar(data, row.total_episodes) || scalar(data, row.total_episode_count)) || 0,
      heat: Number(scalar(data, row.heat_7d) || scalar(data, row.real_heat_7d) || scalar(data, row.heat)) || 0,
      detailRoute: scalar(data, row.detail_route) || scalar(data, row.route) || `/drama/${slug}`, playRoute });
  }
  return [...new Map(found.map((item) => [item.slug, item])).values()];
}

// 【已註釋】前台「橙果短劇來源與線路」面板已註釋，以下線路抓取/測速邏輯不再使用
// async function publisherLines() {
//   const page = await fetchText(PUBLISH_PAGE, DEFAULT_LINE);
//   const $ = cheerio.load(page.text);
//   const lines = [];
//   $('a[href]').each((_, node) => {
//     const label = $(node).text().replace(/\s+/g, ' ').trim();
//     if (!/线路\s*\d*/.test(label)) return;
//     try {
//       const url = normalizeLine($(node).attr('href'));
//       if (!lines.includes(url)) lines.push(url);
//     } catch { /* ignore non-http links */ }
//   });
//   if (!lines.length) throw new Error('发布页暂未列出可识别线路');
//   return lines.slice(0, 12);
// }
//
// async function testLine(line) {
//   const url = normalizeLine(line);
//   const started = Date.now();
//   try {
//     await legado.assertPublicHost(url);
//     const response = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0', 'User-Agent': 'Mozilla/5.0' }, redirect: 'manual', signal: AbortSignal.timeout(5000) });
//     const reader = response.body?.getReader();
//     let bytes = 0;
//     if (reader) { const first = await reader.read(); bytes = first.value?.byteLength || 0; await reader.cancel(); }
//     return { url, ok: response.ok, status: response.status, elapsedMs: Date.now() - started, bytes, error: response.ok ? '' : `HTTP ${response.status}` };
//   } catch (error) { return { url, ok: false, elapsedMs: Date.now() - started, bytes: 0, error: error.name === 'TimeoutError' ? '連線逾時' : error.message }; }
// }
//
// async function fastestLine() {
//   const lines = await publisherLines();
//   const results = await Promise.all(lines.map(testLine));
//   const available = results.filter((row) => row.ok).sort((a, b) => a.elapsedMs - b.elapsedMs);
//   return { lines: results, selected: available[0]?.url || '', error: available.length ? '' : '發布頁線路都無法連線' };
// }

async function search({ line = DEFAULT_LINE, q = '', category = '', page = 1 } = {}) {
  const base = normalizeLine(line);
  const keyword = String(q).trim().slice(0, 80);
  const path = category ? category : keyword ? `/search/${encodeURIComponent(keyword)}` : '/browse';
  const pagePath = Number(page) > 1 ? `${path.replace(/\/$/, '')}/page-${Math.max(1, Math.min(100, Number(page)))}` : path;
  const result = await fetchText(pagePath, base);
  const items = recordsFromPayload(payload(result.text));
  return { items, page: Number(page) || 1, line: base, status: result.status };
}

async function categories(line = DEFAULT_LINE) {
  const result = await fetchText('/browse', line);
  const html = result.text;
  const $ = cheerio.load(html);
  const output = [{ label: '推薦', route: '/browse' }];
  $('a[href]').each((_, node) => {
    const label = $(node).text().replace(/\s+/g, ' ').trim();
    const href = $(node).attr('href') || '';
    if (!label || !/^\/(?:tag\/|yuanchuang|aiduanju|zhenren|mogai|manju)/.test(href)) return;
    if (!output.some((item) => item.route === href)) output.push({ label, route: href });
  });
  return output.slice(0, 80);
}

async function detail(slug, line = DEFAULT_LINE) {
  const safeSlug = String(slug || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 100);
  if (!safeSlug) throw new Error('短劇網址無效');
  const result = await fetchText(`/drama/${safeSlug}`, line);
  const data = payload(result.text);
  const drama = data.map((value) => deref(data, value)).find((value) => value && typeof value === 'object' && !Array.isArray(value) && value.slug !== undefined && value.episodes !== undefined && value.media === undefined);
  if (!drama) throw new Error('無法解析短劇詳情');
  const episodes = deref(data, drama.episodes) || [];
  const list = Array.isArray(episodes) ? episodes.map((ref) => deref(data, ref)).filter((row) => row && typeof row === 'object').map((row) => ({ number: Number(scalar(data, row.number)) || 0, title: scalar(data, row.title) })).filter((row) => row.number > 0).sort((a, b) => a.number - b.number) : [];
  const poster = deref(data, drama.cover);
  return { slug: safeSlug, title: scalar(data, drama.title), description: scalar(data, drama.intro), poster: poster && typeof poster === 'object' ? scalar(data, poster.url) || scalar(data, poster.fallback_url) : '', episodes: list, totalEpisodes: Number(scalar(data, drama.total_episode_count)) || list.length };
}

async function play(slug, episode, line = DEFAULT_LINE) {
  const safeSlug = String(slug || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 100);
  const number = Math.max(1, Math.min(5000, Number(episode) || 1));
  const result = await fetchText(`/play/${safeSlug}/${number}`, line);
  const data = payload(result.text);
  const item = data.map((value) => deref(data, value)).find((value) => value && typeof value === 'object' && !Array.isArray(value) && value.media !== undefined && value.episode !== undefined && value.drama !== undefined);
  if (!item) throw new Error('播放頁沒有影片資料');
  const media = deref(data, item.media);
  const episodeData = deref(data, item.episode);
  const actualNumber = Number(scalar(data, episodeData?.number)) || number;
  const src = scalar(data, media?.source_url) || scalar(data, media?.h265_url);
  if (!src || !/^https?:\/\//i.test(src)) throw new Error('此集尚未提供可播放的影片地址');
  return { slug: safeSlug, number: actualNumber, title: scalar(data, episodeData?.title), url: src, poster: scalar(data, media?.poster_url) || scalar(data, media?.poster_fallback_url), format: scalar(data, media?.format) };
}

module.exports = { DEFAULT_LINE, PUBLISH_PAGE, normalizeLine, /* 已註釋：publisherLines, testLine, fastestLine, */ search, categories, detail, play };
