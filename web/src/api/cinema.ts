import { api } from './index';

/** 院线电影条目：只有公开资料 + 官方预告，不含正片地址 */
export interface CinemaItem {
  id: string;
  title: string;
  en: string;
  poster: string;
  score: number;
  wish: number;
  actors: string;
  director: string;
  categories: string[];
  release: string;
  duration: number;
  version: string;
  showInfo: string;
  pubDesc: string;
}

export interface CinemaList {
  items: CinemaItem[];
  updatedAt?: string;
}

export interface CinemaTrailer {
  url: string;
  cover: string;
  title: string;
}

export interface CinemaDetail {
  id: string;
  title: string;
  en: string;
  poster: string;
  score: number;
  scoreCount: number;
  wish: number;
  categories: string[];
  directors: string[];
  actors: string[];
  release: string;
  duration: number;
  language: string;
  pubDesc: string;
  tagline: string;
  /** 剧情简介，已按自然段切好 */
  synopsis: string[];
  photos: string[];
  trailer: CinemaTrailer | null;
  url: string;
}

export async function getCinemaHot(): Promise<CinemaList> {
  return (await api.get('/cinema/hot')).data;
}

export async function getCinemaComing(): Promise<CinemaList> {
  return (await api.get('/cinema/coming')).data;
}

export async function searchCinema(q: string): Promise<CinemaList> {
  return (await api.get('/cinema/search', { params: { q } })).data;
}

export async function getCinemaDetail(id: string): Promise<CinemaDetail> {
  return (await api.get(`/cinema/detail/${id}`)).data;
}
