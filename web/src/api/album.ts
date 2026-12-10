import axios from 'axios';
import { getAdminToken, sentTokenOf, notifyAdminUnauthorized, type AlbumLayout } from './index';
import { attachGlobalLoading } from '../composables/useGlobalLoading';

const api = axios.create({ baseURL: '/api' });

function rewriteUploadsUrl(obj: unknown): unknown {
  if (!obj) return obj;
  if (typeof obj === 'string') return obj.replace(/^\/uploads\//, '/api/uploads/');
  if (Array.isArray(obj)) return obj.map(rewriteUploadsUrl);
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) out[k] = rewriteUploadsUrl(v);
    return out;
  }
  return obj;
}
api.interceptors.response.use((r) => { if (r.data && typeof r.data === 'object') r.data = rewriteUploadsUrl(r.data); return r; });
attachGlobalLoading(api);

export interface AlbumCategory {
  id: string;
  title: string;
  cover: string;
  desc: string;
  sort: number;
  /** 該分類是否有密碼保護（由後端返回，不暴露密碼哈希） */
  hasPassword?: boolean;
  /** 該分類下的照片數量（由後端統計返回） */
  photoCount?: number;
  /** 分類級獨立版面配置（可選；未設置時使用全局配置） */
  layout?: AlbumLayout;
}

export interface AlbumPhoto {
  id: string;
  categoryId: string;
  url: string;
  caption: string;
  sort: number;
  /** 原圖寬度（ PhotoSwipe 必需；後台上傳時由 sharp 寫入） */
  width?: number;
  /** 原圖高度（PhotoSwipe 必需；後台上傳時由 sharp 寫入） */
  height?: number;
  /** 400px 寬 webp 縮略圖（列表頁使用，減少首屏流量） */
  thumbUrl?: string;
}

/* ================= 公開 API（需密碼 cookie） ================= */

export async function verifyAlbumPassword(password: string): Promise<boolean> {
  const r = await api.post('/album/verify', { password }, { withCredentials: true });
  return r.status === 200;
}

/** 驗證某個有密碼保護的相冊分類 */
export async function verifyCategoryPassword(categoryId: string, password: string): Promise<boolean> {
  const r = await api.post(`/album/categories/${categoryId}/verify`, { password }, { withCredentials: true });
  return r.status === 200;
}

export async function getAlbumCategories(): Promise<AlbumCategory[]> {
  const r = await api.get('/album/categories', { withCredentials: true });
  return r.data;
}

export async function getAlbumCategory(id: string): Promise<AlbumCategory> {
  const r = await api.get(`/album/categories/${id}`, { withCredentials: true });
  return r.data;
}

export async function getAlbumPhotos(categoryId: string): Promise<AlbumPhoto[]> {
  const r = await api.get(`/album/categories/${categoryId}/photos`, { withCredentials: true });
  return r.data;
}

/* ================= 後台管理 API（需 admin token） ================= */

// token 统一从 api/index.ts 读取（模块级单例），避免登录后本模块的快照 token 过期导致 401
const adminApi = axios.create({ baseURL: '/api/admin', timeout: 15000 });
adminApi.interceptors.request.use((config) => {
  const token = getAdminToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
adminApi.interceptors.response.use(
  (r) => { if (r.data && typeof r.data === 'object') r.data = rewriteUploadsUrl(r.data); return r; },
  (error) => {
    if ((error as { response?: { status?: number } })?.response?.status === 401) {
      notifyAdminUnauthorized(sentTokenOf(error));
    }
    return Promise.reject(error);
  },
);
attachGlobalLoading(adminApi);

export async function adminGetAlbumCategories(): Promise<AlbumCategory[]> {
  const r = await adminApi.get('/album/categories');
  return r.data;
}

export async function adminCreateAlbumCategory(data: {
  title: string;
  cover?: string;
  desc?: string;
  sort?: number;
  password?: string;
  passwordConfirm?: string;
  layout?: AlbumLayout | null;
}): Promise<AlbumCategory> {
  const r = await adminApi.post('/album/categories', data);
  return r.data;
}

export async function adminUpdateAlbumCategory(
  id: string,
  patch: Omit<Partial<AlbumCategory>, 'layout'> & {
    layout?: AlbumLayout | null;
    password?: string;
    passwordConfirm?: string;
    clearPassword?: boolean;
  }
): Promise<AlbumCategory> {
  const r = await adminApi.put(`/album/categories/${id}`, patch);
  return r.data;
}

export async function adminDeleteAlbumCategory(id: string): Promise<{ ok: boolean }> {
  const r = await adminApi.delete(`/album/categories/${id}`);
  return r.data;
}

export async function adminGetAlbumPhotos(categoryId: string): Promise<AlbumPhoto[]> {
  const r = await adminApi.get(`/album/categories/${categoryId}/photos`);
  return r.data;
}

export async function adminUploadAlbumPhotos(categoryId: string, files: File[]): Promise<AlbumPhoto[]> {
  const fd = new FormData();
  fd.append('categoryId', categoryId);
  files.forEach((f) => fd.append('images', f));
  const r = await adminApi.post('/album/upload', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return r.data;
}

export async function adminDeleteAlbumPhoto(id: string): Promise<{ ok: boolean }> {
  const r = await adminApi.delete(`/album/photos/${id}`);
  return r.data;
}

export async function adminUpdateAlbumPhoto(id: string, patch: Partial<Pick<AlbumPhoto, 'caption' | 'sort' | 'categoryId'>>): Promise<AlbumPhoto> {
  const r = await adminApi.put(`/album/photos/${id}`, patch);
  return r.data;
}
