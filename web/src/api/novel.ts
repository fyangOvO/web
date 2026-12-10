import { api } from './index';

export interface NovelOfficial {
  label: string;
  url: string;
}

export interface NovelBook {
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
  /** 只有资料卡、无内置全文，阅读需跳正版平台 */
  externalOnly?: boolean;
  official?: NovelOfficial[];
  sourceId?: string;
  bookUrl?: string;
}

export interface NovelCategory {
  key: string;
  label: string;
  count: number;
}

export interface NovelChapterMeta {
  id: string;
  title: string;
  chars: number;
  index?: number;
}

export interface NovelChapter extends NovelChapterMeta {
  bookId: string;
  bookTitle: string;
  author: string;
  content: string;
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
}

export async function getNovelCategories(): Promise<NovelCategory[]> {
  return (await api.get('/novels/categories')).data;
}

export async function getNovels(params: { q?: string; category?: string; sort?: string } = {}): Promise<NovelBook[]> {
  return (await api.get('/novels/list', { params })).data;
}

export async function getNovelDetail(id: string): Promise<NovelBook> {
  return (await api.get(`/novels/detail/${encodeURIComponent(id)}`)).data;
}

export async function getNovelChapters(id: string): Promise<NovelChapterMeta[]> {
  return (await api.get(`/novels/chapters/${encodeURIComponent(id)}`)).data;
}

export async function getNovelChapter(id: string, chapterId: string): Promise<NovelChapter> {
  return (await api.get(`/novels/chapter/${encodeURIComponent(id)}/${encodeURIComponent(chapterId)}`)).data;
}

/** 合法公开书目接口返回的元数据（不含任何正文） */
export interface ExternalBook {
  id: string;
  title: string;
  author: string;
  cover: string;
  desc: string;
  year: number | null;
  source: string;
  sourceLabel: string;
  /** 官方书目页 / 公版书页面，点击跳转到对应平台 */
  link: string;
}

export interface BookSearchSource {
  key: string;
  label: string;
  method: string;
  encoding: string;
}

export interface BookSearchResult {
  books: ExternalBook[];
  provider: string;
  sourceLabel: string;
}

export interface LegadoSearchSource { id: string; name: string; url: string; enabled?: boolean; kind?: 'book' | 'subscription'; method?: string; status?: string; reason?: string; canSearch?: boolean; explore?: boolean }
export interface LegadoSearchResult {
  query: string; page: number; total: number;
  sources: { sourceId: string; sourceName: string; ok: boolean; status?: number; method?: string; elapsedMs: number; count: number; readable?: boolean; readReason?: string; results: { name: string; author: string; coverUrl: string; intro: string; kind: string; lastChapter: string; wordCount: string; bookUrl: string }[]; warnings?: string[]; error?: string }[];
}

export async function getLegadoSearchSources(): Promise<LegadoSearchSource[]> {
  return (await api.get('/novels/legado-sources')).data;
}

export async function searchLegadoSources(payload: { q: string; page?: number; sourceIds?: string[] }): Promise<LegadoSearchResult> {
  return (await api.post('/novels/legado-search', payload, { timeout: 15000 })).data;
}

export interface LegadoBookDetail {
  id: string; sourceId: string; title: string; author: string; category: string; desc: string;
  cover: string; words: string; lastChapter: string; sourceName: string; bookUrl: string; tocUrl: string;
}
export interface LegadoChapterMeta { id: string; index: number; title: string; url: string }
export interface LegadoBookResponse { book: LegadoBookDetail; chapters: LegadoChapterMeta[]; warnings: string[]; source: { name: string; method: string } }
export async function getLegadoBook(sourceId: string, bookUrl: string): Promise<LegadoBookResponse> {
  return (await api.post('/novels/legado-book', { sourceId, bookUrl }, { timeout: 20000 })).data;
}
export async function getLegadoChapter(sourceId: string, chapterUrl: string): Promise<{ content: string; url: string }> {
  return (await api.post('/novels/legado-chapter', { sourceId, chapterUrl }, { timeout: 20000 })).data;
}

export interface LegadoCategory { title: string; url: string }
export interface LegadoCategoriesResponse { sourceId: string; categories: LegadoCategory[]; reason?: string }
export interface LegadoExploreBook { name: string; author: string; coverUrl: string; intro: string; kind: string; lastChapter: string; wordCount: string; bookUrl: string }
export interface LegadoExploreResponse { sourceId: string; categoryUrl: string; page: number; hasMore: boolean; items: LegadoExploreBook[] }

export async function getLegadoCategories(sourceId: string): Promise<LegadoCategoriesResponse> {
  return (await api.get('/novels/legado-categories', { params: { sourceId }, timeout: 12000 })).data;
}

export async function exploreLegadoSource(payload: { sourceId: string; categoryUrl: string; page?: number }): Promise<LegadoExploreResponse> {
  return (await api.post('/novels/legado-explore', payload, { timeout: 20000 })).data;
}

export async function getBookSearchSources(): Promise<BookSearchSource[]> {
  return (await api.get('/novels/search-sources')).data;
}

export async function searchExternalBooks(params: {
  q: string; provider?: string; limit?: number; offset?: number;
}): Promise<BookSearchResult> {
  return (await api.get('/novels/search', { params })).data;
}
