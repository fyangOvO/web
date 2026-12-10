'use strict';

/**
 * 「ONE · 一个」影视频道：韩寒 ONE App 的公开接口（v3.wufazhuce.com）。
 * 只做两件事：
 *   1. 影评图文列表 + 电影资料（导演/主演/剧照/简介）
 *   2. 正文按块解析成纯文本段落，前端不用 v-html，杜绝 HTML 注入面
 *
 * 上游是 HTTP 明文，必须经后端代理，避免前端混合内容与 CORS 问题。
 * 所有字段都过白名单后再返回，不透传上游原始对象。
 */
const BASE = 'http://v3.wufazhuce.com:8000/api';
const CACHE_TTL = 30 * 60 * 1000;
const cache = new Map();

async function request(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'Mozilla/5.0 (personal-site one-movie/1.0)',
        accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error('upstream ' + res.status);
    const json = await res.json();
    if (json && json.res !== 0 && json.res !== undefined) throw new Error('upstream res=' + json.res);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function cached(url, ttl = CACHE_TTL) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.data);
  return request(url).then((data) => {
    cache.set(url, { data, at: Date.now() });
    if (cache.size > 120) cache.delete(cache.keys().next().value);
    return data;
  });
}

/** 图片统一升级到 https，避免 https 站点出现混合内容；非该域名的直接丢弃 */
function imgUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.hostname !== 'image.wufazhuce.com') return '';
    return `https://${u.hostname}${u.pathname}`.slice(0, 300);
  } catch {
    return '';
  }
}

/** 站内正文/分享链接只允许 m.wufazhuce.com，其余当作无效 */
function pageUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.hostname !== 'm.wufazhuce.com' && u.hostname !== 'wufazhuce.com') return '';
    return `https://${u.hostname}${u.pathname}`.slice(0, 300);
  } catch {
    return '';
  }
}

const ENTITIES = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&hellip;': '…',
  '&mdash;': '—',
  '&ldquo;': '“',
  '&rdquo;': '”',
  '&lsquo;': '‘',
  '&rsquo;': '’',
};

function plainText(html) {
  let s = String(html || '');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&[a-zA-Z#0-9]+;/g, (m) => ENTITIES[m.toLowerCase()] ?? ' ');
  return s
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/**
 * 上游正文里的 <img> 已被抽掉，只留下空的 one-img-container 与图片说明。
 * 所以这里按块解析成 [{ type, text }]：空容器和孤立图注直接丢弃。
 */
const BLOCK_RE =
  /<(p|h1|h2|h3|h4|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>|one-image-note-text[^>]*>([\s\S]*?)<\/div>/gi;

/** 段落回流：ONE 的编辑器是一句一个 <p>，直接渲染会碎成诗，按标点合并回自然段 */
const HARD_END = /[。！？…”』」）]$/;

function reflow(blocks) {
  const out = [];
  let buffer = '';

  const flush = () => {
    if (buffer) out.push({ type: 'p', text: buffer });
    buffer = '';
  };

  for (const b of blocks) {
    if (b.type === 'p') {
      if (!buffer) {
        buffer = b.text;
      } else {
        // 中英/数字交界补一个空格，避免「Season 3两年前」这种黏连
        const prev = buffer[buffer.length - 1];
        const next = b.text[0];
        const needSpace = /[A-Za-z0-9]$/.test(prev) || /^[A-Za-z0-9]/.test(next);
        buffer += (needSpace ? ' ' : '') + b.text;
      }
      // 已经攒够一段、且收在完整句末，就在这里断开
      if (buffer.length >= 90 && HARD_END.test(buffer)) flush();
      else if (buffer.length >= 160) flush();
      continue;
    }
    // 遇到标题/引用/列表就把当前段落收掉
    flush();
    out.push(b);
  }
  flush();
  return out;
}

function parseBlocks(html) {
  const source = String(html || '');
  const raw = [];
  let total = 0;

  BLOCK_RE.lastIndex = 0;
  let m;
  while ((m = BLOCK_RE.exec(source)) && raw.length < 400) {
    if (!m[1]) continue; // 图注没有配图，直接跳过
    const tag = m[1].toLowerCase();
    const inner = String(m[2] || '').trim();
    const text = plainText(inner);
    if (!text) continue;

    // 整行加粗的小标题（<p><strong>…</strong></p>）当标题用
    const boldOnly = /^<(strong|b)\b[^>]*>[\s\S]*<\/\1>$/i.test(inner);
    let type = 'p';
    if (tag === 'blockquote') type = 'quote';
    else if (tag === 'li') type = 'li';
    else if (/^h[1-4]$/.test(tag)) type = text.length <= 40 ? 'h' : 'p';
    else if (boldOnly && text.length <= 24) type = 'h';

    if (total + text.length > 20000) break;
    total += text.length;
    raw.push({ type, text: text.slice(0, 4000) });
  }

  // 没有结构化标签时退化成按行切段，保证老文章也能读
  if (!raw.length) {
    const text = plainText(source);
    for (const line of text.split('\n').slice(0, 200)) {
      const t = line.trim();
      if (t) raw.push({ type: 'p', text: t.slice(0, 4000) });
    }
  }

  return reflow(raw).slice(0, 160);
}

function mapListItem(item) {
  const author = item?.author || {};
  return {
    id: String(item?.id || '').slice(0, 20),
    movieId: String(item?.content_id || '').slice(0, 20),
    title: plainText(item?.title).slice(0, 120),
    subtitle: plainText(item?.subtitle).slice(0, 120),
    forward: plainText(item?.forward).slice(0, 240),
    cover: imgUrl(item?.img_url || item?.pic_ipX),
    author: String(author.user_name || '').slice(0, 40),
    date: String(item?.post_date || '').slice(0, 10),
    likes: Number(item?.like_count) || 0,
    shareUrl: pageUrl(item?.share_url),
  };
}

/** 影视列表：cursor 传上一页最后一条的 id，0 表示首屏 */
async function list(cursor) {
  const c = String(cursor || '0').replace(/[^0-9]/g, '').slice(0, 20) || '0';
  const json = await cached(`${BASE}/channel/movie/more/${c}`, 10 * 60 * 1000);
  const data = Array.isArray(json?.data) ? json.data : [];
  const items = data.map(mapListItem).filter((x) => x.id && x.title);
  return {
    items,
    /** 下一页游标：本页最后一条 id；不足 10 条说明到底了 */
    nextCursor: data.length >= 10 && items.length ? items[items.length - 1].id : '',
  };
}

function splitInfo(info) {
  // "导演: 罗维\r\n编剧: ...\r\n主演: ..." → [{ label, value }]
  return String(info || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8)
    .map((line) => {
      const idx = line.indexOf(':');
      if (idx < 0) return { label: '', value: plainText(line).slice(0, 200) };
      return {
        label: plainText(line.slice(0, idx)).slice(0, 20),
        value: plainText(line.slice(idx + 1)).slice(0, 200),
      };
    })
    .filter((x) => x.value);
}

/** 影视详情：资料 + 正文分页内容，一次拿全，前端一个弹窗够用 */
async function detail(movieId) {
  const id = String(movieId || '').replace(/[^0-9]/g, '').slice(0, 12);
  if (!id) return null;

  const [detailJson, storyJson] = await Promise.all([
    cached(`${BASE}/movie/detail/${id}`).catch(() => null),
    cached(`${BASE}/movie/${id}/story/1/0`).catch(() => null),
  ]);

  const d = detailJson?.data;
  if (!d || !d.title) return null;

  const stories = (Array.isArray(storyJson?.data?.data) ? storyJson.data.data : []).map((s) => ({
    id: String(s.id || '').slice(0, 20),
    title: plainText(s.title).slice(0, 160),
    blocks: parseBlocks(s.content),
  }));

  const photos = (Array.isArray(d.photo) ? d.photo : []).map(imgUrl).filter(Boolean).slice(0, 12);

  return {
    id: String(d.id || id).slice(0, 20),
    title: plainText(d.title).slice(0, 120),
    poster: imgUrl(d.poster),
    cover: imgUrl(d.detailcover),
    photos,
    score: Number(d.score) || 0,
    info: splitInfo(d.info),
    synopsis: plainText(d.officialstory).slice(0, 2000),
    storyAuthors: plainText(d.story_authors).slice(0, 120),
    readNum: Number(d.read_num) || 0,
    pageUrl: pageUrl(d.web_url),
    stories,
  };
}

module.exports = { list, detail };
