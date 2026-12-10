import { api } from './index';

export interface PhotoGalleryCategory { key: string; label: string }
export interface PhotoSource { id: string; label: string; home: string }
export interface PhotoAlbum { id: string; title: string; url: string; cover: string; category: string; meta?: string }
export interface PhotoAlbumDetail { id: string; title: string; url: string; images: string[]; meta?: string }
export interface MissKonLine { line: string; ms: number; ok: boolean; error?: string }

/** 图集来源：ssimg 是原有站点，其余两个是同一 MissKon 站的不同浏览模式 */
export async function getPhotoGallerySources(): Promise<PhotoSource[]> {
  return (await api.get('/photo-gallery/sources')).data;
}

export async function getPhotoGalleryCategories(source: string): Promise<PhotoGalleryCategory[]> {
  return (await api.get('/photo-gallery/categories', { params: { source } })).data;
}

export async function getPhotoGalleryPage(params: { source: string; line?: string; category: string; page: number; q?: string }): Promise<{ items: PhotoAlbum[]; page: number; hasMore: boolean; nextUrl: string }> {
  return (await api.get('/photo-gallery/list', { params, timeout: 30000 })).data;
}

export async function getPhotoAlbumDetail(source: string, url: string, line?: string): Promise<PhotoAlbumDetail> {
  return (await api.get('/photo-gallery/detail', { params: { source, url, line }, timeout: 30000 })).data;
}

export async function getMisskonLines(): Promise<string[]> {
  return (await api.get('/photo-gallery/misskon/lines', { timeout: 30000 })).data;
}

export async function testMisskonLines(): Promise<MissKonLine[]> {
  return (await api.get('/photo-gallery/misskon/lines/test', { timeout: 120000 })).data;
}

export async function getFastestMisskonLine(): Promise<{ line: string }> {
  return (await api.get('/photo-gallery/misskon/lines/fastest', { timeout: 120000 })).data;
}
