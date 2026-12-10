import { api } from './index';

/** 影視站目錄：按名稱搜尋、按分類瀏覽。只含清單元數據，不含播放地址。 */

export interface VideoSiteCategory {
  key: string;
  label: string;
}

export interface VideoSite {
  key: string;
  label: string;
  note: string;
  categories: VideoSiteCategory[];
}

export interface VideoSiteItem {
  id: string;
  title: string;
  cover: string;
  remarks: string;
  /** 詳情頁網址，交給 /video-resolver/parse 解析 */
  url: string;
}

export interface VideoSiteSearchResult {
  site: string;
  siteLabel: string;
  query: string;
  items: VideoSiteItem[];
  note: string;
}

export interface VideoSiteListResult {
  site: string;
  siteLabel: string;
  category: string;
  categoryLabel: string;
  page: number;
  hasMore: boolean;
  items: VideoSiteItem[];
  note: string;
}

export function getVideoSites() {
  return api.get<{ sites: VideoSite[] }>('/video-resolver/sites').then((r) => r.data.sites);
}

export function searchVideoSite(q: string, site = '') {
  return api
    .get<VideoSiteSearchResult>('/video-resolver/search', { params: { q, ...(site ? { site } : {}) } })
    .then((r) => r.data);
}

export function getVideoSiteList(cat: string, site = '') {
  return api
    .get<VideoSiteListResult>('/video-resolver/list', { params: { cat, ...(site ? { site } : {}) } })
    .then((r) => r.data);
}
