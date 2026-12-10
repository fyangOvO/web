import { api } from './index';

export interface PhotoGalleryCategory { key: string; label: string }
export interface PhotoAlbum { id: string; title: string; url: string; cover: string; category: string }
export interface PhotoAlbumDetail { id: string; title: string; url: string; images: string[] }
export async function getPhotoGalleryCategories(): Promise<PhotoGalleryCategory[]> {
  return (await api.get('/photo-gallery/categories')).data;
}
export async function getPhotoGalleryPage(params: { category: string; page: number; q?: string }): Promise<{ items: PhotoAlbum[]; page: number; hasMore: boolean; nextUrl: string }> {
  return (await api.get('/photo-gallery/list', { params, timeout: 25000 })).data;
}
export async function getPhotoAlbumDetail(url: string): Promise<PhotoAlbumDetail> {
  return (await api.get('/photo-gallery/detail', { params: { url }, timeout: 25000 })).data;
}
