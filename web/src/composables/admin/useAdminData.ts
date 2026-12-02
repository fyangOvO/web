import { ref } from 'vue';
import {
  adminGetPosts,
  adminGetProjects,
  adminGetNotes,
  adminGetMessages,
  adminGetContacts,
  adminGetComments,
  adminGetFriendLinks,
  adminGetBanners,
  adminGetPlans,
  getPlansSeedState,
  getProfile,
  type Banner,
} from '../../api';
import { adminGetAlbumCategories } from '../../api/album';
import type { Plan } from '../../data/plans';
import type { Post, Project, Message, ContactMessage, Note, Comment, FriendLink, Profile } from '../../types';
import type { AlbumCategory } from '../../api/album';
import { showToast } from './adminToast';

/** 后台跨页共享的数据键：每个键对应一个独立的加载入口 */
export type DataKey =
  | 'posts'
  | 'projects'
  | 'notes'
  | 'messages'
  | 'contacts'
  | 'comments'
  | 'friendLinks'
  | 'albumCategories'
  | 'banners'
  | 'plans';

const ALL_KEYS: DataKey[] = [
  'posts',
  'projects',
  'notes',
  'messages',
  'contacts',
  'comments',
  'friendLinks',
  'albumCategories',
  'banners',
  'plans',
];

/* ---------------- 模块级单例数据 ---------------- */
export const loading = ref(false);
export const posts = ref<Post[]>([]);
export const projects = ref<Project[]>([]);
export const notes = ref<Note[]>([]);
export const messages = ref<Message[]>([]);
export const contacts = ref<ContactMessage[]>([]);
export const comments = ref<Comment[]>([]);
export const friendLinks = ref<FriendLink[]>([]);
export const albumCategories = ref<AlbumCategory[]>([]);
export const banners = ref<Banner[]>([]);
export const planItems = ref<Plan[]>([]);
export const planSeeded = ref(false);
/** 计划列表的加载态：由单键加载统一维护，页面直接读同一份 */
export const planLoading = ref(false);
export const profile = ref<Profile | null>(null);

/** 已成功加载过的键；force=true 时忽略缓存 */
const loadedKeys = new Set<DataKey>();
/** 同一键的并发请求去重 */
const pending = new Map<DataKey, Promise<void>>();

export function is401(e: unknown): boolean {
  return (e as { response?: { status?: number } })?.response?.status === 401;
}

/** 从接口异常里取后端返回的错误文案 */
export function errMsg(e: unknown, fallback: string): string {
  const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
  return typeof msg === 'string' && msg ? msg : fallback;
}

/**
 * 只加载一个数据键；重复调用共享同一个 Promise。
 * 默认 force=true：CRUD 写完必须重新拉取，只有显式传 false 时才走已加载缓存。
 */
export function refresh(key: DataKey, force = true): Promise<void> {
  if (!force && loadedKeys.has(key)) return Promise.resolve();
  const running = pending.get(key);
  if (running) return running;
  const task = loadKey(key).finally(() => {
    pending.delete(key);
  });
  pending.set(key, task);
  return task;
}

async function loadKey(key: DataKey): Promise<void> {
  if (key === 'plans') planLoading.value = true;
  try {
    switch (key) {
      case 'posts':
        posts.value = await adminGetPosts();
        break;
      case 'projects':
        projects.value = await adminGetProjects();
        break;
      case 'notes':
        notes.value = await adminGetNotes();
        break;
      case 'messages':
        messages.value = await adminGetMessages();
        break;
      case 'contacts':
        contacts.value = await adminGetContacts();
        break;
      case 'comments':
        comments.value = await adminGetComments();
        break;
      case 'friendLinks':
        friendLinks.value = await adminGetFriendLinks();
        break;
      case 'albumCategories':
        albumCategories.value = await adminGetAlbumCategories().catch(() => []);
        break;
      case 'banners':
        banners.value = await adminGetBanners().catch(() => []);
        break;
      case 'plans': {
        const [list, state] = await Promise.all([
          adminGetPlans(),
          getPlansSeedState().catch(() => ({ seeded: false, count: 0 })),
        ]);
        planItems.value = list;
        planSeeded.value = state.seeded;
        break;
      }
    }
    loadedKeys.add(key);
  } catch (e) {
    // 401 不登出：token 刚写入就被清会造成「瞬间被踢」，由会话校验统一处理
    if (is401(e)) {
      if (key !== 'plans') showToast('登录状态异常，请刷新页面重试');
      return;
    }
    showToast(key === 'plans' ? '计划加载失败' : '数据加载失败');
  } finally {
    if (key === 'plans') planLoading.value = false;
  }
}

/** 首次登录 / 会话恢复：强制刷新所有跨页数据 */
export async function loadAll(): Promise<void> {
  loading.value = true;
  try {
    await Promise.all(ALL_KEYS.map((key) => refresh(key, true)));
  } finally {
    loading.value = false;
  }
}

/** 加载个人资料；资料表单由 useAdminProfile 的 watch 同步 */
export async function loadProfile(): Promise<void> {
  try {
    profile.value = await getProfile();
  } catch {
    /* 忽略：资料接口不可用时保留上次内容 */
  }
}

export function useAdminData() {
  return {
    loading,
    posts,
    projects,
    notes,
    messages,
    contacts,
    comments,
    friendLinks,
    albumCategories,
    banners,
    planItems,
    planSeeded,
    planLoading,
    profile,
    loadAll,
    refresh,
    loadProfile,
    is401,
    errMsg,
  };
}
