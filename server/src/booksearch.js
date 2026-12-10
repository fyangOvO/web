'use strict';

/**
 * 合法公开书目 API 聚合层。
 *
 * 边界（重要）：
 * - 只请求下面白名单里的官方公开书目接口；
 * - 只读取并结构化返回「书名 / 作者 / 封面 / 简介 / 出版年 / 官方页面链接」等元数据；
 * - 不请求、不解析、不转发任何第三方站点的正文；不执行 CSS/XPath/正则/JS 抓取规则；
 * - 通道仅用于「找到书 → 跳正版平台」，真正的阅读请走正版渠道或本站公版书库。
 *
 * 上游：
 * - Open Library  https://openlibrary.org/search.json      （公开、免费、无需密钥）
 * - Google Books  https://www.googleapis.com/books/v1/...  （公开、免费额度、无需密钥）
 * - Gutendex      https://gutendex.com/books                （Project Gutenberg 公版书目元数据）
 */

const PROVIDERS = {
  openlibrary: {
    label: 'Open Library',
    method: 'GET',
    encoding: 'UTF-8',
    buildUrl(q, limit) {
      const fields = 'key,title,author_name,first_publish_year,cover_i,subject';
      return `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}&fields=${fields}`;
    },
    parse(json) {
      const docs = Array.isArray(json && json.docs) ? json.docs : [];
      return docs.map((d) => {
        const key = String(d.key || '');
        const coverId = d.cover_i;
        return normalize({
          id: `ol-${key.replace(/^\/works\//, '').replace(/[^\w-]/g, '') || Math.random().toString(36).slice(2)}`,
          title: str(d.title),
          author: Array.isArray(d.author_name) ? d.author_name.slice(0, 3).join('、') : '',
          cover: Number.isFinite(coverId) ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : '',
          desc: Array.isArray(d.subject) ? d.subject.slice(0, 5).join(' · ') : '',
          year: Number(d.first_publish_year) || null,
          source: 'openlibrary',
          sourceLabel: 'Open Library',
          link: key ? `https://openlibrary.org${key}` : '',
        });
      });
    },
  },
  googlebooks: {
    label: 'Google Books',
    method: 'GET',
    encoding: 'UTF-8',
    buildUrl(q, limit, offset = 0) {
      return `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${limit}&startIndex=${offset}`;
    },
    parse(json) {
      const items = Array.isArray(json && json.items) ? json.items : [];
      return items.map((it) => {
        const v = (it && it.volumeInfo) || {};
        const ids = v.industryIdentifiers;
        const isbn = Array.isArray(ids) && ids.length ? String(ids[0].identifier || '') : '';
        return normalize({
          id: `gb-${String(it.id || isbn || '').replace(/[^\w-]/g, '').slice(0, 40) || Math.random().toString(36).slice(2)}`,
          title: str(v.title),
          author: Array.isArray(v.authors) ? v.authors.slice(0, 3).join('、') : '',
          cover: thumb(v.imageLinks),
          desc: str(v.description).slice(0, 400),
          year: parseIntYear(v.publishedDate),
          source: 'googlebooks',
          sourceLabel: 'Google Books',
          link: str(v.infoLink) || str(v.canonicalVolumeLink),
        });
      });
    },
  },
  gutendex: {
    label: 'Gutenberg 公版书目',
    method: 'GET',
    encoding: 'UTF-8',
    buildUrl(q) {
      return `https://gutendex.com/books?search=${encodeURIComponent(q)}`;
    },
    parse(json) {
      const results = Array.isArray(json && json.results) ? json.results : [];
      return results.map((b) => normalize({
        id: `gd-${String(b.id || '').replace(/[^\w-]/g, '')}`,
        title: str(b.title),
        author: Array.isArray(b.authors) && b.authors.length ? b.authors[0].name : '',
        cover: str(b.formats && (b.formats['image/jpeg'] || b.formats['image/png'])),
        desc: Array.isArray(b.subjects) ? b.subjects.slice(0, 5).join(' · ') : '',
        year: b.first_published || null,
        source: 'gutendex',
        sourceLabel: 'Gutenberg 公版书目',
        link: str(b.texts && b.texts.length ? b.texts[0].url : ''),
        /** 公版书官方页面跳转（Gutendex 的 texts[0].url 是 Gutenberg 站内纯文本页） */
      }));
    },
  },
};

function str(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function thumb(links) {
  if (!links || typeof links !== 'object') return '';
  return str(links.thumbnail || links.smallThumbnail || '').replace(/^http:\/\//i, 'https://');
}

function parseIntYear(value) {
  const match = String(value || '').match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function normalize(item) {
  return {
    id: String(item.id || '').slice(0, 60),
    title: str(item.title).slice(0, 160),
    author: str(item.author).slice(0, 120),
    cover: str(item.cover).slice(0, 500),
    desc: str(item.desc).slice(0, 400),
    year: Number.isFinite(item.year) ? item.year : null,
    source: item.source,
    sourceLabel: item.sourceLabel,
    link: str(item.link).slice(0, 500),
  };
}

/** 只有书名非空的结果才算有效；封面仅放行 https 图片，避免 mixed content 与伪协议 */
function sanitizeResults(list) {
  const seen = new Set();
  return list.filter((b) => {
    if (!b.title || seen.has(b.id)) return false;
    seen.add(b.id);
    if (b.cover && !/^https:\/\//i.test(b.cover)) b.cover = '';
    if (b.link && !/^https:\/\//i.test(b.link)) b.link = '';
    return true;
  });
}

const cache = new Map();
const CACHE_TTL = 10 * 60 * 1000;

function cacheKey(provider, q, limit, offset) {
  return `${provider}|${q.toLowerCase()}|${limit}|${offset}`;
}

/**
 * 搜索书目元数据。
 * @param {object} opts { provider, q, limit, offset }
 * @returns {Promise<{books:Array, provider:string, sourceLabel:string, error?:string}>}
 */
async function searchBooks({ provider, q, limit, offset } = {}) {
  const name = Object.prototype.hasOwnProperty.call(PROVIDERS, provider) ? provider : 'openlibrary';
  const conf = PROVIDERS[name];
  const safeLimit = Math.max(1, Math.min(20, Number(limit) || 8));
  const safeOffset = Math.max(0, Math.min(100, Number(offset) || 0));

  const key = cacheKey(name, q, safeLimit, safeOffset);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    return { books: hit.books, provider: name, sourceLabel: conf.label };
  }

  const url = conf.buildUrl(q, safeLimit, safeOffset);
  // 硬校验：只允许这几个官方域名，杜绝配置注入后打任意站点
  const host = new URL(url).hostname;
  const allowed = ['openlibrary.org', 'www.googleapis.com', 'gutendex.com'];
  if (!allowed.includes(host)) throw new Error('provider host not allowed');

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'personal-site/1.0 (public bibliographic metadata)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  const json = await response.json();
  const books = sanitizeResults(conf.parse(json)).slice(0, safeLimit);

  cache.set(key, { at: Date.now(), books });
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  return { books, provider: name, sourceLabel: conf.label };
}

function providers() {
  return Object.entries(PROVIDERS).map(([key, conf]) => ({
    key,
    label: conf.label,
    method: conf.method,
    encoding: conf.encoding,
  }));
}

module.exports = { searchBooks, providers, PROVIDER_KEYS: Object.keys(PROVIDERS) };
