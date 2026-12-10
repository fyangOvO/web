import { api } from './index';

export interface MangaOfficial {
  label: string;
  url: string;
}

export interface MangaItem {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  category: string;
  desc: string;
  year: number;
  volumes: number;
  status: '连载中' | '已完结';
  rating: number;
  heat: number;
  tags: string[];
  official: MangaOfficial[];
}

export interface MangaCategory {
  key: string;
  label: string;
  count: number;
}

export async function getMangaCategories(): Promise<MangaCategory[]> {
  return (await api.get('/manga/categories')).data;
}

export async function getMangas(params: { q?: string; category?: string; sort?: string } = {}): Promise<MangaItem[]> {
  return (await api.get('/manga/list', { params })).data;
}

export async function getMangaDetail(id: string): Promise<MangaItem> {
  return (await api.get(`/manga/detail/${encodeURIComponent(id)}`)).data;
}
