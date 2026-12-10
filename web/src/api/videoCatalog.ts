import { api } from './index';

export interface CatalogCategory { name: string; path: string }
export interface CatalogSource { id: string; label: string; home: string; minSearchInterval: number; categories: CatalogCategory[] }
export interface CatalogProvider { id: string; label: string; home: string }
/** 侧栏「站外」分组里可选的资源站条目（樱花双站 / 聚合资源站） */
export interface CatalogResource {
  /** 侧栏唯一键，如 sakura:sakura / aggregate:p0 */
  key: string;
  type: 'sakura' | 'aggregate';
  /** 樱花站 sourceId 或聚合站 providerId */
  id: string;
  label: string;
  home: string;
  /** 樱花站为预置分类；聚合站首次搜索后由结果覆盖 */
  categories: CatalogCategory[];
}
export interface CatalogItem {
  id: string;
  title: string;
  cover: string;
  detailUrl: string;
  meta: string;
  sourceLabel: string;
  /** 嘟嘟噜等接口源会带完整简介；樱花站的 HTML 抓取没有，保持可选 */
  summary?: string;
  tags?: string[];
  score?: number;
}
export interface CatalogSearchResult {
  items: CatalogItem[];
  page: number;
  nextUrl?: string;
  /** 游标分页来源（嘟嘟噜）的续页游标；有值就说明还有下一页 */
  nextCursor?: string;
  totalPages?: number;
  categories?: { id: string; name: string }[];
  source: string;
}
/** 资源站详情页解析出的真实播放地址（本站播放器直接播放） */
export interface CatalogPlayUrl {
  url: string;
  type: 'm3u8' | 'mp4' | 'unknown';
  from: string;
  title: string;
  episodes: { url: string; label: string }[];
  source: string;
}

export async function getCatalogSources(): Promise<CatalogSource[]> {
  return (await api.get('/video-catalog/sources')).data;
}
export async function getCatalogProviders(): Promise<CatalogProvider[]> {
  return (await api.get('/video-catalog/providers')).data;
}
export async function searchCatalog(params: { source: string; providerId?: string; q?: string; category?: string; categoryId?: string; page?: number; cursor?: string }): Promise<CatalogSearchResult> {
  return (await api.get('/video-catalog/search', { params, timeout: 25000 })).data;
}
export async function getCatalogPlayUrl(detailUrl: string): Promise<CatalogPlayUrl> {
  return (await api.get('/video-catalog/play-url', { params: { url: detailUrl }, timeout: 25000 })).data;
}
