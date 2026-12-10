import { api } from './index';

/** 「ONE · 一个」影视频道的影评图文条目 */
export interface OneMovieItem {
  id: string;
  movieId: string;
  title: string;
  subtitle: string;
  forward: string;
  cover: string;
  author: string;
  date: string;
  likes: number;
  shareUrl: string;
}

export interface OneMovieList {
  items: OneMovieItem[];
  /** 空字符串表示没有下一页 */
  nextCursor: string;
}

/** 正文块：后端已解析成纯文本，前端只用插值渲染，不碰 HTML */
export interface OneBlock {
  type: 'p' | 'h' | 'quote' | 'li';
  text: string;
}

export interface OneStory {
  id: string;
  title: string;
  blocks: OneBlock[];
}

export interface OneInfoRow {
  label: string;
  value: string;
}

export interface OneMovieDetail {
  id: string;
  title: string;
  poster: string;
  cover: string;
  photos: string[];
  score: number;
  info: OneInfoRow[];
  synopsis: string;
  storyAuthors: string;
  readNum: number;
  pageUrl: string;
  stories: OneStory[];
}

export async function getOneMovies(cursor = ''): Promise<OneMovieList> {
  return (await api.get('/one/movies', { params: { cursor: cursor || '0' } })).data;
}

export async function getOneMovie(id: string): Promise<OneMovieDetail> {
  return (await api.get(`/one/movie/${id}`)).data;
}
