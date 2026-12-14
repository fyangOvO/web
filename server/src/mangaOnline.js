'use strict';

/**
 * 漫畫在線閱讀的多來源註冊表。
 *
 * 每個 provider 只需實現同一組方法，路由與前端都按 provider key 調用：
 *   categories()                       -> [{ key, label }]
 *   list({ category, q, page })        -> { items, hasMore, page, notice? }
 *   detail(id)                         -> { id, title, cover, author, description, tags, status, meta }
 *   chapters(id, offset)               -> { items: [{ id, title, comicId }], total }
 *   read(comicId, chapterId)           -> { images: [string], title }
 *   fetchImage(rawUrl)                 -> { buffer, contentType }
 *   isImageHost(hostname)              -> boolean
 *
 * 新增來源：寫一個模塊 + 在 PROVIDERS 裡註冊，前端 tab 會自動出現。
 * 注意：provider 的圖片一律走本站代理 /api/manga-online/{key}/image，
 * 瀏覽器不直連第三方圖床（避免 Referer 風控與混合內容）。
 */

const copy4000 = require('./copyManga');
const bilimanga = require('./bilimanga');
const baozimh = require('./baozimh');
const manhuaku = require('./manhuaku');

/** 統一的列表卡片形狀，前端只認這一套字段 */
function normalizeCard(card) {
  return {
    id: String(card.id || ''),
    title: String(card.title || ''),
    cover: String(card.cover || ''),
    author: String(card.author || ''),
    description: String(card.description || ''),
    tags: Array.isArray(card.tags) ? card.tags.slice(0, 8) : [],
    kind: String(card.kind || ''),
    status: String(card.status || ''),
    rating: Number(card.rating) || 0,
    updated: String(card.updated || ''),
  };
}

/* ---------------- CopyManga（api.copy4000.com） ---------------- */

function copyImageHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'mangafunb.fun' || host.endsWith('.mangafunb.fun') || host.endsWith('.copy4000.com');
}

const copy4000Provider = {
  key: 'copy4000',
  label: 'CopyManga',
  description: '題材分類齊全，支持站內搜索',
  categories: () => copy4000.categories(),
  async list({ category = 'all', q = '', page = 1 } = {}) {
    const data = await copy4000.list({ category, q, page });
    return {
      items: (data.items || []).map(normalizeCard),
      hasMore: Boolean(data.hasMore),
      page: Number(data.page) || 1,
    };
  },
  async detail(id) {
    const data = await copy4000.detail(id);
    const authors = Array.isArray(data.authors) ? data.authors.map((a) => a?.name || a).filter(Boolean) : [];
    const themes = Array.isArray(data.themes) ? data.themes.map((t) => t?.name || t).filter(Boolean) : [];
    return {
      id: String(data.id || id),
      title: String(data.title || ''),
      cover: String(data.cover || ''),
      author: authors.join('、'),
      description: String(data.description || ''),
      tags: themes.slice(0, 8),
      status: '',
      meta: '',
    };
  },
  async chapters(id, offset = 0) {
    const data = await copy4000.chapters(id, offset);
    return { items: data.items || [], total: Number(data.total) || 0 };
  },
  async read(comicId, chapterId) {
    const data = await copy4000.read(comicId, chapterId);
    return {
      title: String(data.title || ''),
      images: (data.images || []).map((url) => `/api/manga-online/copy4000/image?u=${encodeURIComponent(url)}`),
    };
  },
  isImageHost: copyImageHost,
  async fetchImage(rawUrl) {
    const target = new URL(rawUrl);
    if (!['http:', 'https:'].includes(target.protocol) || !copyImageHost(target.hostname)) {
      throw new Error('圖片域名不在白名單');
    }
    const response = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        Referer: 'https://www.copy4000.com/',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`圖片來源回應 HTTP ${response.status}`);
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'image/jpeg',
    };
  },
};

/* ---------------- 註冊表：順序即前端 tab 順序，第一個為默認 ---------------- */

// 順序 = tab 順序；第一個（CopyManga）作為默認來源，因為它的站內搜索可用
const PROVIDERS = [copy4000Provider, bilimanga, baozimh, manhuaku];
const BY_KEY = new Map(PROVIDERS.map((provider) => [provider.key, provider]));

/** 后台「通用配置页」创建的漫画源在运行时注册到这里，重启后由 index.js 重新装载 */
const DYNAMIC = new Map();

function registerProvider(provider) {
  if (provider && provider.key) DYNAMIC.set(provider.key, provider);
}

function unregisterProvider(key) {
  DYNAMIC.delete(String(key || ''));
}

function getProvider(key) {
  const id = String(key || '');
  return BY_KEY.get(id) || DYNAMIC.get(id) || null;
}

/** 給前端用的來源清單（不含實現細節）；動態註冊的通用源排在內置源之後 */
function listProviders() {
  const dynamic = [...DYNAMIC.values()].map((provider) => ({
    key: provider.key,
    label: provider.label,
    description: provider.description || '',
  }));
  return [...PROVIDERS.map((provider) => ({
    key: provider.key,
    label: provider.label,
    description: provider.description || '',
  })), ...dynamic];
}

module.exports = { listProviders, getProvider, PROVIDERS, registerProvider, unregisterProvider };
