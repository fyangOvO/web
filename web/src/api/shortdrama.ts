import { api } from './index';

export interface ShortDramaOfficial {
  label: string;
  url: string;
}

export interface ShortDramaItem {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  category: string;
  desc: string;
  year: number;
  episodes: number;
  status: '连载中' | '已完结';
  rating: number;
  heat: number;
  tags: string[];
  official: ShortDramaOfficial[];
}

export interface ShortDramaCategory {
  key: string;
  label: string;
  count: number;
}

export interface ShortDramaSubscriptionFeed { sourceId: string; sourceName: string; ok: boolean; error?: string; articles: { id: string; title: string; link: string; date: string; image: string; description: string }[] }

export interface DramaProviderItem { slug: string; title: string; cover: string; channel: string; episodes: number; heat: number; detailRoute: string; playRoute: string }
export interface DramaProviderDetail { slug: string; title: string; description: string; poster: string; episodes: { number: number; title: string }[]; totalEpisodes: number }
export interface DramaProviderPlayback { slug: string; number: number; title: string; url: string; poster: string; format: string }
export interface DramaProviderLine { url: string; ok: boolean; status?: number; elapsedMs: number; bytes: number; error?: string }

export interface LvguoDramaItem { id: string; slug: string; title: string; cover: string; channel: string; episodes: number; heat: number }
export interface LvguoDramaDetail { slug: string; title: string; description: string; poster: string; totalEpisodes: number; episodes: { number: number; title: string; id: string }[] }
export async function listLvguoDramas(params: { page?: number; category?: string; q?: string; sort?: string } = {}): Promise<{items: LvguoDramaItem[];page:number;hasMore:boolean}> { return (await api.get('/shortdrama/lvguo/list',{params,timeout:20000})).data; }
export async function getLvguoDramaDetail(id: string): Promise<LvguoDramaDetail> { return (await api.get(`/shortdrama/lvguo/detail/${encodeURIComponent(id)}`,{timeout:20000})).data; }
export async function playLvguoDramaEpisode(id: string, episodeId: string): Promise<{url:string;format:string}> { return (await api.get(`/shortdrama/lvguo/play/${encodeURIComponent(id)}/${encodeURIComponent(episodeId)}`,{timeout:20000})).data; }
export async function listX15ShortDramas(params:{category?:string;page?:number;q?:string}={}) { return (await api.get(params.q?'/shortdrama/x15/search':'/shortdrama/x15/list',{params,timeout:25000})).data; }
export async function getX15ShortDramaCategories():Promise<{key:string;label:string}[]> { return (await api.get('/shortdrama/x15/categories')).data; }
export async function getX15ShortDramaDetail(url:string) { return (await api.get('/shortdrama/x15/detail',{params:{url},timeout:25000})).data; }
export async function playX15ShortDrama(url:string,line=0):Promise<{url:string;type:string}> { return (await api.get('/shortdrama/x15/play',{params:{url,line},timeout:25000})).data; }

export async function getDramaProviderLines(): Promise<{ lines: string[]; publishPage: string }> {
  return (await api.get('/shortdrama/provider/lines', { timeout: 15000 })).data;
}
export async function getFastestDramaProviderLine(): Promise<{ lines: DramaProviderLine[]; selected: string; error?: string }> {
  return (await api.post('/shortdrama/provider/lines/fastest', {}, { timeout: 20000 })).data;
}
export async function testDramaProviderLine(line: string): Promise<DramaProviderLine> {
  return (await api.post('/shortdrama/provider/lines/test', { line }, { timeout: 8000 })).data;
}
export async function getDramaProviderCategories(line: string): Promise<{ label: string; route: string }[]> {
  return (await api.get('/shortdrama/provider/categories', { params: { line }, timeout: 15000 })).data;
}
export async function searchDramaProvider(params: { line: string; q?: string; category?: string; page?: number }): Promise<{ items: DramaProviderItem[]; page: number }> {
  return (await api.get('/shortdrama/provider/search', { params, timeout: 20000 })).data;
}
export async function getDramaProviderDetail(slug: string, line: string): Promise<DramaProviderDetail> {
  return (await api.get(`/shortdrama/provider/detail/${encodeURIComponent(slug)}`, { params: { line }, timeout: 20000 })).data;
}
export async function getDramaProviderPlayback(slug: string, episode: number, line: string): Promise<DramaProviderPlayback> {
  return (await api.get(`/shortdrama/provider/play/${encodeURIComponent(slug)}/${episode}`, { params: { line }, timeout: 20000 })).data;
}

export interface HuangguoItem { slug: string; title: string; cover: string; channel: string; episodes: number; heat: number; detailRoute: string; playRoute: string; type?: 'video' | 'photo' }
export interface HuangguoEpisode { number: number; title: string; vip?: boolean; videoId?: string }
export interface HuangguoDetail { slug: string; id: string; title: string; description: string; poster: string; cover: string; type: 'video' | 'photo'; images?: string[]; episodes: HuangguoEpisode[]; seasons?: { title: string; url: string }[]; totalEpisodes: number; current?: number; videoId?: string; vip?: boolean }
export interface HuangguoPlayback { url: string; line: string; pageUrl: string; videoId: string; expires: number; title: string; poster: string }
export interface HuangguoLine { url: string; ok: boolean; status?: number; elapsedMs: number; bytes: number; error?: string }
export async function getHuangguoLines(): Promise<{ lines: string[]; publishPage: string }> { return (await api.get('/huangguo/lines', { timeout: 20000 })).data; }
export async function getFastestHuangguoLine(): Promise<{ lines: HuangguoLine[]; selected: string; error?: string }> { return (await api.post('/huangguo/lines/fastest', {}, { timeout: 60000 })).data; }
export async function testHuangguoLine(line: string): Promise<HuangguoLine> { return (await api.post('/huangguo/lines/test', { line }, { timeout: 25000 })).data; }
export async function getHuangguoCategories(line: string): Promise<{ label: string; route: string }[]> { return (await api.get('/huangguo/categories', { params: { line } })).data; }
export async function searchHuangguo(params: { line: string; q?: string; category?: string; pageUrl?: string }): Promise<{ items: HuangguoItem[]; hasMore: boolean; nextUrl: string; currentUrl: string }> { return (await api.get('/huangguo/list', { params, timeout: 30000 })).data; }
export async function getHuangguoDetail(url: string, line: string): Promise<HuangguoDetail> { return (await api.get('/huangguo/detail', { params: { url, line }, timeout: 30000 })).data; }
export async function getHuangguoPlayback(videoId: string, line: string): Promise<HuangguoPlayback> { return (await api.get('/huangguo/play', { params: { videoId, line }, timeout: 30000 })).data; }

// 芒果短剧：作为「黄果剧场」内的可切换来源，接口只在服务端处理源站 AES / HLS 签名。
export async function getMangoDramaLines(): Promise<{ lines: string[]; publishPage: string }> {
  return (await api.get('/mangadrama/lines', { timeout: 25000 })).data;
}
export async function getFastestMangoDramaLine(): Promise<{ lines: HuangguoLine[]; selected: string; error?: string }> {
  return (await api.post('/mangadrama/lines/fastest', {}, { timeout: 60000 })).data;
}
export async function testMangoDramaLine(line: string): Promise<HuangguoLine> {
  return (await api.post('/mangadrama/lines/test', { line }, { timeout: 25000 })).data;
}
export async function getMangoDramaCategories(): Promise<{ key: string; label: string }[]> {
  return (await api.get('/mangadrama/categories')).data;
}
export async function searchMangoDrama(params: { line: string; q?: string; category?: string; page?: number | string }): Promise<{ items: HuangguoItem[]; page: number; hasMore: boolean; nextPage: string }> {
  return (await api.get('/mangadrama/list', { params, timeout: 30000 })).data;
}
export async function getMangoDramaDetail(slug: string, line: string): Promise<HuangguoDetail> {
  return (await api.get('/mangadrama/detail', { params: { slug, line }, timeout: 30000 })).data;
}
export async function getMangoDramaPlayback(slug: string, episode: number, line: string): Promise<HuangguoPlayback> {
  return (await api.get('/mangadrama/play', { params: { slug, episode, line }, timeout: 30000 })).data;
}

export async function getShortDramaSubscriptionFeeds(params: { q?: string; sourceIds?: string[] } = {}): Promise<ShortDramaSubscriptionFeed[]> {
  return (await api.get('/shortdrama/subscriptions', { params: { q: params.q, sourceIds: params.sourceIds?.join(',') }, timeout: 60000 })).data;
}

export async function getShortDramaCategories(): Promise<ShortDramaCategory[]> {
  return (await api.get('/shortdrama/categories')).data;
}

export async function getShortDramas(params: { q?: string; category?: string; sort?: string } = {}): Promise<ShortDramaItem[]> {
  return (await api.get('/shortdrama/list', { params })).data;
}

export async function getShortDramaDetail(id: string): Promise<ShortDramaItem> {
  return (await api.get(`/shortdrama/detail/${encodeURIComponent(id)}`)).data;
}
