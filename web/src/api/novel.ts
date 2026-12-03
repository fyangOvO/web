import { api } from './index';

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
