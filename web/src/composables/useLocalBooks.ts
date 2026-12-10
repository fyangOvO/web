import { computed, ref, watch } from 'vue';
import JSZip from 'jszip';
import type { NovelBook, NovelChapter, NovelChapterMeta } from '../api/novel';

/**
 * 本地导入书籍：TXT / EPUB 全部在浏览器本机解析，不上传、不请求任何外部内容源。
 * 只保存用户自己拥有的文件；章节 id 统一 c001 格式以复用现有阅读进度逻辑。
 */

export interface LocalBook {
  id: string;
  title: string;
  author: string;
  category: string;
  desc: string;
  words: number;
  chapterCount: number;
  cover: string;
  rating: number;
  tags: string[];
  chapters: { id: string; title: string; content: string }[];
  createdAt: number;
}

const KEY = 'novel:local-books:v1';
const MAX_BOOKS = 20;
/** 单章上限：防止一章塞满 localStorage */
const MAX_CHAPTER_CHARS = 120_000;

function load(): LocalBook[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.slice(0, MAX_BOOKS) : [];
  } catch {
    return [];
  }
}

const books = ref<LocalBook[]>(load());

watch(books, (value) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // 超出配额时，保留最近导入的少量书，尽量不丢全部数据
    try {
      const trimmed = value.slice(0, Math.max(1, Math.floor(value.length / 2)));
      localStorage.setItem(KEY, JSON.stringify(trimmed));
      books.value = trimmed;
    } catch { /* 隐私模式静默忽略 */ }
  }
}, { deep: true });

function isLocalId(id: string): boolean {
  return String(id || '').startsWith('local-');
}

function chapterId(index: number): string {
  return `c${String(index + 1).padStart(3, '0')}`;
}

function cleanText(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
}

/** 从 HTML 里提取可读正文，去掉 script/style */
function htmlToText(html: string): string {
  return cleanText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<\/(p|div|h[1-6]|li|br)>/gi, '\n')
      .replace(/<br\s*\/?\s*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n) || 32))
      .replace(/\n{3,}/g, '\n\n'),
  );
}

const CHAPTER_RE = /^\s*(第[零一二三四五六七八九十百千万两\d〇]+[回章节篇部卷集][^\n]{0,60}|Chapter\s+\d+[^\n]{0,60}|CHAPTER\s+\d+[^\n]{0,60})\s*$/im;

/** 按章节标题切分；识别不到标题时按固定长度切段，保证目录与进度可用 */
function splitChapters(text: string, fallbackTitle: string): { title: string; content: string }[] {
  const body = cleanText(text);
  if (!body) return [];

  const lines = body.split('\n');
  const marks: number[] = [];
  lines.forEach((line, index) => {
    if (CHAPTER_RE.test(line.trim())) marks.push(index);
  });

  const chapters: { title: string; content: string }[] = [];
  if (marks.length > 0) {
    if (marks[0] > 0) {
      chapters.push({ title: '开篇', content: lines.slice(0, marks[0]).join('\n').trim() });
    }
    for (let i = 0; i < marks.length; i += 1) {
      const start = marks[i];
      const end = i + 1 < marks.length ? marks[i + 1] : lines.length;
      chapters.push({
        title: lines[start].trim().slice(0, 80),
        content: lines.slice(start + 1, end).join('\n').trim(),
      });
    }
  } else {
    // 无章节标题：每段 6000 字，标题用「第N节」
    const size = 6000;
    for (let i = 0; i < body.length; i += size) {
      chapters.push({
        title: `${fallbackTitle} · 第${Math.floor(i / size) + 1}节`,
        content: body.slice(i, i + size),
      });
    }
  }

  return chapters
    .filter((c) => c.content)
    .map((c) => ({ title: c.title, content: c.content.slice(0, MAX_CHAPTER_CHARS) }));
}

function fileNameTitle(name: string): string {
  return name.replace(/\.(txt|epub)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || '未命名书籍';
}

async function parseTxt(file: File): Promise<{ title: string; chapters: { title: string; content: string }[] }> {
  const text = await file.text();
  const chapters = splitChapters(text, fileNameTitle(file.name));
  return { title: fileNameTitle(file.name), chapters };
}

function opfText(files: Record<string, Uint8Array>): string {
  const decoder = new TextDecoder('utf-8');
  return decoder.decode(files['META-INF/container.xml'] || new Uint8Array());
}

/** 解析 EPUB：container.xml → OPF spine → HTML 章节。只读取本机文件，不发网络请求。 */
async function parseEpub(file: File): Promise<{ title: string; author: string; chapters: { title: string; content: string }[] }> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const files: Record<string, Uint8Array> = {};
  const promises: Promise<void>[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir || /\/$/.test(path)) return;
    if (!/\.(xml|opf|html?|xhtml)$/i.test(path)) return;
    promises.push(entry.async('uint8array').then((buf) => { files[path] = buf; }));
  });
  await Promise.all(promises);

  const container = opfText(files);
  const opfMatch = container.match(/full-path=["']([^"']+\.opf)["']/i);
  const opfPath = opfMatch ? opfMatch[1] : Object.keys(files).find((p) => /\.opf$/i.test(p)) || '';
  if (!opfPath || !files[opfPath]) throw new Error('EPUB 结构无效：找不到 OPF 文件');

  const decoder = new TextDecoder('utf-8');
  const opf = decoder.decode(files[opfPath]);
  const titleMatch = opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  const authorMatch = opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
  const title = cleanText(titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '') : fileNameTitle(file.name)).slice(0, 80);
  const author = cleanText(authorMatch ? authorMatch[1].replace(/<[^>]+>/g, '') : '').slice(0, 80);

  const manifest = new Map<string, string>();
  const manifestRe = /<item\b[^>]*id=["']([^"']+)["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = manifestRe.exec(opf))) manifest.set(m[1], m[2]);

  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const spineMatch = opf.match(/<spine\b[\s\S]*?<\/spine>/i);
  const ids: string[] = [];
  if (spineMatch) {
    const itemRe = /<itemref\b[^>]*idref=["']([^"']+)["'][^>]*>/gi;
    while ((m = itemRe.exec(spineMatch[0]))) ids.push(m[1]);
  }

  const chapters: { title: string; content: string }[] = [];
  for (const id of ids) {
    const href = manifest.get(id);
    if (!href) continue;
    const path = `${base}${href}`.replace(/\.\//g, '').replace(/\/{2,}/g, '/');
    const buf = files[path];
    if (!buf) continue;
    const content = htmlToText(decoder.decode(buf));
    if (!content) continue;
    const heading = content.split('\n').find((l) => l.trim()) || `第${chapters.length + 1}节`;
    chapters.push({ title: heading.slice(0, 80), content: content.slice(0, MAX_CHAPTER_CHARS) });
    if (chapters.length >= 1000) break;
  }

  return { title, author, chapters };
}

async function importFile(file: File): Promise<LocalBook> {
  const name = file.name.toLowerCase();
  let parsed: { title: string; author?: string; chapters: { title: string; content: string }[] };
  if (name.endsWith('.epub')) parsed = await parseEpub(file);
  else if (name.endsWith('.txt')) parsed = await parseTxt(file);
  else throw new Error('仅支持 TXT 或 EPUB 文件');

  if (!parsed.chapters.length) throw new Error('文件里没有可读取的正文');

  const now = Date.now();
  return {
    id: `local-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: parsed.title,
    author: parsed.author || '本地导入',
    category: '本地',
    desc: '由本机文件导入，内容仅保存在此浏览器中。',
    words: parsed.chapters.reduce((sum, c) => sum + c.content.length, 0),
    chapterCount: parsed.chapters.length,
    cover: '',
    rating: 0,
    tags: ['本地导入'],
    chapters: parsed.chapters.map((c, index) => ({ id: chapterId(index), title: c.title, content: c.content })),
    createdAt: now,
  };
}

function add(book: LocalBook) {
  books.value = [book, ...books.value.filter((b) => b.id !== book.id)].slice(0, MAX_BOOKS);
}

function remove(id: string) {
  books.value = books.value.filter((b) => b.id !== id);
}

function get(id: string): LocalBook | undefined {
  return books.value.find((b) => b.id === id);
}

function asNovelBook(book: LocalBook): NovelBook {
  return {
    id: book.id,
    title: book.title,
    author: book.author,
    category: book.category,
    desc: book.desc,
    words: book.words,
    chapterCount: book.chapterCount,
    cover: book.cover,
    rating: book.rating,
    tags: book.tags,
  };
}

function chapterList(id: string): NovelChapterMeta[] | null {
  const book = get(id);
  if (!book) return null;
  return book.chapters.map((c, index) => ({
    id: c.id,
    title: c.title,
    chars: c.content.length,
    index: index + 1,
  }));
}

function chapter(id: string, cid: string): NovelChapter | null {
  const book = get(id);
  if (!book) return null;
  const index = book.chapters.findIndex((c) => c.id === cid);
  if (index < 0) return null;
  const current = book.chapters[index];
  return {
    id: current.id,
    title: current.title,
    chars: current.content.length,
    index: index + 1,
    bookId: book.id,
    bookTitle: book.title,
    author: book.author,
    content: current.content,
    prev: index > 0 ? { id: book.chapters[index - 1].id, title: book.chapters[index - 1].title } : null,
    next: index + 1 < book.chapters.length ? { id: book.chapters[index + 1].id, title: book.chapters[index + 1].title } : null,
  };
}

export function useLocalBooks() {
  return {
    books: computed(() => books.value),
    count: computed(() => books.value.length),
    isLocalId, add, remove, get, importFile, asNovelBook, chapterList, chapter,
  };
}
