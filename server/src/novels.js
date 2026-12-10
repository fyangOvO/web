'use strict';

/**
 * 内置小说书库：公版经典作品的章节数据。
 * 元数据放在 server/data/novels/<id>.json，正文按章节拆成独立 txt 文件，
 * 列表接口只读轻量元数据，避免每次请求加载整本全文。
 */
const fs = require('fs');
const path = require('path');

const NOVEL_DIR = path.join(__dirname, '..', 'data', 'novels');
const CHAPTER_DIR = path.join(NOVEL_DIR, 'chapters');
const META_CACHE = new Map();

/** 正版找书入口：只给官方平台搜索页，不提供任何采集内容 */
const PLATFORMS = {
  weread: { label: '微信读书', url: (t) => `https://weread.qq.com/web/search/books?keyword=${encodeURIComponent(t)}` },
  qidian: { label: '起点中文网', url: (t) => `https://www.qidian.com/search?kw=${encodeURIComponent(t)}` },
  douban: { label: '豆瓣读书', url: (t) => `https://book.douban.com/subject_search?search_text=${encodeURIComponent(t)}` },
};

function decorate(book) {
  const { chapters, platforms, ...rest } = book;
  return {
    ...rest,
    chapterCount: Array.isArray(chapters) ? chapters.length : 0,
    externalOnly: Boolean(book.externalOnly),
    official: Array.isArray(platforms)
      ? platforms
          .map((key) => PLATFORMS[key])
          .filter(Boolean)
          .map((p) => ({ label: p.label, url: p.url(String(book.title || '')) }))
      : [],
    chapters: undefined,
  };
}

/** 只允许 [a-z0-9-]，杜绝路径穿越 */
function safeId(raw) {
  return /^[a-z0-9-]{1,40}$/.test(String(raw || '')) ? String(raw) : '';
}

function readMeta(id) {
  const cached = META_CACHE.get(id);
  if (cached) return cached;
  const file = path.join(NOVEL_DIR, `${id}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    META_CACHE.set(id, data);
    return data;
  } catch {
    return null;
  }
}

function allBooks() {
  if (!fs.existsSync(NOVEL_DIR)) return [];
  return fs.readdirSync(NOVEL_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => readMeta(f.slice(0, -5)))
    .filter(Boolean)
    .map(decorate);
}

function list({ category, q, sort } = {}) {
  let books = allBooks();
  if (category && category !== 'all') books = books.filter((b) => b.category === category);
  if (q) {
    const kw = String(q).trim().toLowerCase().slice(0, 40);
    books = books.filter((b) =>
      [b.title, b.author, b.desc, ...(b.tags || [])].join(' ').toLowerCase().includes(kw));
  }
  if (sort === 'words') books.sort((a, b) => b.words - a.words);
  else if (sort === 'rating') books.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else books.sort((a, b) => b.chapterCount - a.chapterCount);
  return books;
}

function categories() {
  const counts = new Map();
  for (const b of allBooks()) counts.set(b.category, (counts.get(b.category) || 0) + 1);
  return [
    { key: 'all', label: '全部', count: allBooks().length },
    ...[...counts.entries()].map(([key, count]) => ({ key, label: key, count })),
  ];
}

function detail(id) {
  const book = readMeta(safeId(id));
  if (!book) return null;
  return decorate(book);
}

function chapterList(id) {
  const book = readMeta(safeId(id));
  if (!book) return null;
  return (book.chapters || []).map((c, i) => ({ id: c.id, title: c.title, chars: c.chars, index: i + 1 }));
}

function chapter(id, chapterId) {
  const bid = safeId(id);
  const cid = safeId(chapterId);
  if (!bid || !cid) return null;
  const book = readMeta(bid);
  if (!book || !(book.chapters || []).some((c) => c.id === cid)) return null;
  const file = path.join(CHAPTER_DIR, `${bid}-${cid}.txt`);
  if (!fs.existsSync(file)) return null;
  const meta = book.chapters.find((c) => c.id === cid);
  return {
    bookId: bid,
    chapterId: cid,
    title: meta.title,
    bookTitle: book.title,
    author: book.author,
    content: fs.readFileSync(file, 'utf8'),
    prev: (() => {
      const i = book.chapters.findIndex((c) => c.id === cid);
      return i > 0 ? { id: book.chapters[i - 1].id, title: book.chapters[i - 1].title } : null;
    })(),
    next: (() => {
      const i = book.chapters.findIndex((c) => c.id === cid);
      return i >= 0 && i < book.chapters.length - 1
        ? { id: book.chapters[i + 1].id, title: book.chapters[i + 1].title }
        : null;
    })(),
  };
}

module.exports = { list, categories, detail, chapterList, chapter, allBooks };
