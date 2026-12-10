import { api } from './index';

/** 影视资料条目：只有元数据，不含片源 */
export interface ShowItem {
  id: number;
  name: string;
  year: string;
  premiered: string;
  ended: string;
  status: string;
  rating: number;
  genres: string[];
  language: string;
  runtime: number;
  image: string;
  imageLarge: string;
  summary: string;
  network: string;
  country: string;
  officialSite: string;
  url: string;
}

export interface ShowEpisode {
  id: number;
  name: string;
  number: number;
  airdate: string;
  runtime: number;
  summary: string;
}

export interface ShowSeason {
  season: number;
  episodes: ShowEpisode[];
}

export interface ShowCast {
  name: string;
  character: string;
  image: string;
}

export interface ShowDetail extends ShowItem {
  seasons: ShowSeason[];
  cast: ShowCast[];
  episodeCount: number;
}

export async function getShowHighlights(): Promise<ShowItem[]> {
  return (await api.get('/shows/highlights')).data;
}

export async function searchShows(q: string): Promise<ShowItem[]> {
  return (await api.get('/shows/search', { params: { q } })).data;
}

export async function getShowDetail(id: number): Promise<ShowDetail> {
  return (await api.get(`/shows/detail/${id}`)).data;
}
