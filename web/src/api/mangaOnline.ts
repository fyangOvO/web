import { api } from './index';

/** 漫畫在線閱讀：後端註冊的多個來源，前端按 tab 切換 */
export interface MangaOnlineProvider {
  key: string;
  label: string;
  description: string;
}

export interface MangaOnlineCard {
  id: string;
  title: string;
  cover: string;
  author: string;
  description: string;
  tags: string[];
  kind: string;
  status: string;
  rating: number;
  updated: string;
}

export interface MangaOnlineDetail {
  id: string;
  title: string;
  alias?: string;
  cover: string;
  author: string;
  description: string;
  tags: string[];
  status?: string;
  year?: string;
  meta?: string;
}

export interface MangaOnlineChapter {
  id: string;
  title: string;
  comicId: string;
}

export interface MangaOnlineListResult {
  items: MangaOnlineCard[];
  hasMore: boolean;
  page: number;
  notice?: string;
}

export async function getMangaOnlineProviders(): Promise<MangaOnlineProvider[]> {
  return (await api.get('/manga-online/providers')).data;
}

export async function getMangaOnlineCategories(provider: string): Promise<{ key: string; label: string }[]> {
  return (await api.get(`/manga-online/${encodeURIComponent(provider)}/categories`, { timeout: 25000 })).data;
}

export async function getMangaOnlineList(
  provider: string,
  params: { category?: string; q?: string; page?: number } = {},
): Promise<MangaOnlineListResult> {
  return (await api.get(`/manga-online/${encodeURIComponent(provider)}/list`, { params, timeout: 30000 })).data;
}

export async function getMangaOnlineDetail(provider: string, id: string): Promise<MangaOnlineDetail> {
  return (await api.get(`/manga-online/${encodeURIComponent(provider)}/detail/${encodeURIComponent(id)}`, { timeout: 30000 })).data;
}

export async function getMangaOnlineChapters(
  provider: string,
  id: string,
  offset = 0,
): Promise<{ items: MangaOnlineChapter[]; total: number }> {
  return (await api.get(`/manga-online/${encodeURIComponent(provider)}/chapters/${encodeURIComponent(id)}`, {
    params: { offset },
    timeout: 30000,
  })).data;
}

export async function getMangaOnlineChapterPages(
  provider: string,
  comicId: string,
  chapterId: string,
): Promise<{ images: string[]; title: string }> {
  return (await api.get(
    `/manga-online/${encodeURIComponent(provider)}/read/${encodeURIComponent(comicId)}/${encodeURIComponent(chapterId)}`,
    { timeout: 45000 },
  )).data;
}
