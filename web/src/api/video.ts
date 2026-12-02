import { api } from './index';

export interface VideoItem {
  id: string;
  shortId: string;
  title: string;
  desc: string;
  duration: number;
  views: number;
  likes: number;
  cover: string;
  author: string;
  avatar: string;
  host: string;
  embedUrl: string;
  sourceUrl: string;
  publishedAt: string;
  category: string;
  nsfw: boolean;
}

export interface VideoCategory {
  key: string;
  label: string;
  keyword: string;
}

export interface DanmakuItem {
  id: string;
  videoId: string;
  text: string;
  color: string;
  time: number;
  date: string;
}

export interface VideoComment {
  id: string;
  videoId: string;
  name: string;
  content: string;
  date: string;
  visible: boolean;
}

export async function getVideoCategories(): Promise<VideoCategory[]> {
  return (await api.get('/videos/categories')).data;
}

export async function searchVideos(q: string, sort = '-views'): Promise<VideoItem[]> {
  return (await api.get('/videos/search', { params: { q, sort } })).data;
}

export async function getVideoRanking(): Promise<VideoItem[]> {
  return (await api.get('/videos/ranking')).data;
}

export async function getVideoDetail(id: string, host?: string): Promise<VideoItem> {
  return (await api.get(`/videos/detail/${encodeURIComponent(id)}`, { params: host ? { host } : {} })).data;
}

export async function getDanmaku(videoId: string): Promise<DanmakuItem[]> {
  return (await api.get('/videos/danmaku', { params: { videoId } })).data;
}

export async function postDanmaku(payload: {
  videoId: string;
  text: string;
  color: string;
  time: number;
}): Promise<DanmakuItem> {
  return (await api.post('/videos/danmaku', payload)).data;
}

export async function getVideoComments(videoId: string): Promise<VideoComment[]> {
  return (await api.get('/videos/comments', { params: { videoId } })).data;
}

export async function postVideoComment(payload: {
  videoId: string;
  name: string;
  content: string;
  website?: string;
}): Promise<VideoComment> {
  return (await api.post('/videos/comments', payload)).data;
}
