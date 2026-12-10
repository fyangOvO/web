import { api } from './index';

/** 直播頻道的一個主播卡片 */
export interface LiveModel {
  id: string;
  username: string;
  cover: string;
  avatar: string;
  status: string;
  isLive: boolean;
  viewers: number;
  country: string;
  gender: string;
  isHd: boolean;
  isVr: boolean;
  isNew: boolean;
  isMobile: boolean;
  doPrivate: boolean;
  doP2p: boolean;
  doSpy: boolean;
  topBestPlace: number;
  width: number;
  height: number;
  streamName: string;
  presets: string[];
  hlsPlaylist: string;
}

export interface LiveSection {
  key: string;
  label: string;
  emoji: string;
}

export interface LiveSort {
  key: string;
  label: string;
}

export interface LiveList {
  section: string;
  sort: string;
  page: number;
  items: LiveModel[];
  hasMore: boolean;
}

export interface LiveSearchList {
  q: string;
  page: number;
  items: LiveModel[];
  hasMore: boolean;
}

export interface LiveLine {
  key: string;
  label: string;
  host: string;
}

export interface LivePlaylist {
  key: string;
  label: string;
  url: string;
}

export interface LiveTip {
  activity: string;
  price: number;
}

export interface LiveDetail {
  id: string;
  username: string;
  name: string;
  cover: string;
  avatar: string;
  status: string;
  isLive: boolean;
  viewers: number;
  country: string;
  gender: string;
  age: number;
  ethnicity: string;
  bodyType: string;
  hairColor: string;
  languages: string[];
  tags: string[];
  description: string;
  topic: string;
  topBestPlace: number;
  favoritedCount: number;
  isHd: boolean;
  isVr: boolean;
  isNew: boolean;
  isMobile: boolean;
  doPrivate: boolean;
  doP2p: boolean;
  doSpy: boolean;
  privateRate: number;
  p2pRate: number;
  spyRate: number;
  publicRecordingsRate: number;
  startedAt: string;
  tips: LiveTip[];
  streamName: string;
  presets: string[];
  defaultPreset: string;
  lines: LiveLine[];
  playlists: LivePlaylist[];
  width: number;
  height: number;
}

export interface LiveChatMessage {
  id: string;
  type: string;
  username: string;
  level: number;
  league: string;
  isModel: boolean;
  isAdmin: boolean;
  text: string;
  amount?: number;
}

export function getLiveMeta() {
  return api.get<{ sections: LiveSection[]; sorts: LiveSort[] }>('/live-cam/meta').then((r) => r.data);
}

export function getLiveList(params: { section?: string; sort?: string; page?: number; limit?: number }) {
  return api.get<LiveList>('/live-cam/list', { params }).then((r) => r.data);
}

export function searchLive(q: string, page = 1) {
  return api.get<LiveSearchList>('/live-cam/search', { params: { q, page } }).then((r) => r.data);
}

export function getLiveDetail(id: string) {
  return api.get<LiveDetail>(`/live-cam/detail/${id}`).then((r) => r.data);
}

export function getLiveChat(id: string, limit = 60) {
  return api.get<{ messages: LiveChatMessage[] }>(`/live-cam/chat/${id}`, { params: { limit } }).then((r) => r.data);
}
