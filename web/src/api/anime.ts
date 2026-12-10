import { api } from './index';
import type { CatalogItem } from './videoCatalog';

/** 榜单条目：在目录元数据基础上带排名与所属分类，便于详情里复用同分类推荐。 */
export interface AnimeRankItem extends CatalogItem {
  rank: number;
  sourceId: string;
  category: string;
  categoryPath: string;
}

/** 榜单来源的可用性摘要，供前端提示「部分来源不可用」。 */
export interface AnimeRankSource {
  sourceId: string;
  label: string;
  ok: boolean;
  count: number;
  error?: string;
}

export interface AnimeRankingResult {
  items: AnimeRankItem[];
  updatedAt: string;
  partial: boolean;
  sources: AnimeRankSource[];
}

/**
 * 列表/榜单条目统一包装：记录它来自哪个源、哪个分类，
 * 详情弹窗据此从已加载数据里筛出「同分类相关推荐」。
 */
export interface AnimeEntry {
  item: CatalogItem;
  sourceId: string;
  categoryPath: string;
  categoryName: string;
}

/** 只读取服务端聚合好的公开目录元数据，站内不获取任何播放地址。 */
export async function getAnimeRanking(): Promise<AnimeRankingResult> {
  return (await api.get('/anime/ranking', { timeout: 60000 })).data;
}
