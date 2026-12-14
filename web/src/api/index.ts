import axios from 'axios';
import type {
  Profile,
  Skill,
  Project,
  Post,
  TimelineItem,
  Message,
  ContactMessage,
  Note,
  Comment,
  FriendLink,
  SiteStats,
  NavLinkItem,
  NavLinksData,
  MapInfo,
} from '../types';
import type { Plan, PlanCategory } from '../data/plans';
import { attachGlobalLoading } from '../composables/useGlobalLoading';

export type { Profile };

export const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
});

// 统一把后端返回的 /uploads/xxx 转成 /api/uploads/xxx（绕开 nginx 正则 location 优先级问题）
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
api.interceptors.response.use((r) => {
  if (r.data && typeof r.data === 'object') r.data = rewriteUploadsUrl(r.data);
  return r;
});
attachGlobalLoading(api);

export async function getProfile(): Promise<Profile> {
  return (await api.get('/profile')).data;
}

/* ---------------- 拾句（今日诗词 / 一言） ---------------- */

export interface PoemData {
  content: string;
  origin: string;
  author: string;
  category: string;
}

export interface HitokotoData {
  text: string;
  from: string;
  fromWho: string;
  type: string;
}

/** 今日诗词；force=true 跳过后端缓存，用于「换一首」 */
export async function getVersePoem(force = false): Promise<PoemData> {
  return (await api.get('/verse/poem', { params: force ? { refresh: '1' } : {} })).data;
}

/** 一言，c 为空表示全部分类 */
export async function getHitokoto(c?: string): Promise<HitokotoData> {
  return (await api.get('/verse/hitokoto', { params: c ? { c } : {} })).data;
}

export async function getSkills(): Promise<Skill[]> {
  return (await api.get('/skills')).data;
}

export async function getProjects(featured = false): Promise<Project[]> {
  return (await api.get('/projects', { params: featured ? { featured: 1 } : {} })).data;
}

export async function getPosts(limit?: number, category?: 'blog' | 'essay'): Promise<Post[]> {
  return (
    await api.get('/posts', {
      params: { limit: limit ?? undefined, category: category ?? undefined },
    })
  ).data;
}

export async function getPostsByTag(tag: string, category?: 'blog' | 'essay'): Promise<Post[]> {
  return (
    await api.get('/posts', {
      params: { tag, category: category ?? undefined },
    })
  ).data;
}

export async function getPost(id: string): Promise<Post> {
  return (await api.get(`/posts/${id}`)).data;
}

export async function getFriendLinks(): Promise<FriendLink[]> {
  return (await api.get('/friend-links')).data;
}

export async function applyFriendLink(data: {
  name: string;
  url: string;
  desc?: string;
  website?: string;
}): Promise<{ ok: boolean; pending: boolean }> {
  return (await api.post('/friend-links/apply', data)).data;
}

export async function getStats(): Promise<SiteStats> {
  return (await api.get('/stats')).data;
}

export async function getNavLinks(): Promise<NavLinksData> {
  return (await api.get('/nav-links')).data;
}

export async function getMapInfo(): Promise<MapInfo> {
  return (await api.get('/map')).data;
}

export async function adminGetFriendLinks(): Promise<FriendLink[]> {
  return (await adminApi.get('/friend-links')).data;
}

export async function adminCreateFriendLink(data: {
  name: string;
  url: string;
  desc?: string;
  visible?: boolean;
}): Promise<FriendLink> {
  return (await adminApi.post('/friend-links', data)).data;
}

export async function adminUpdateFriendLink(
  id: string,
  patch: Partial<{ name: string; url: string; desc: string; visible: boolean }>
): Promise<FriendLink> {
  return (await adminApi.patch(`/friend-links/${id}`, patch)).data;
}

export async function adminDeleteFriendLink(id: string): Promise<{ ok: boolean }> {
  return (await adminApi.delete(`/friend-links/${id}`)).data;
}

export async function getTimeline(): Promise<TimelineItem[]> {
  return (await api.get('/timeline')).data;
}

export async function getMessages(): Promise<Message[]> {
  return (await api.get('/messages')).data;
}

export async function postMessage(payload: {
  name: string;
  content: string;
  website?: string;
}): Promise<Message> {
  return (await api.post('/messages', payload)).data;
}

export async function postContact(payload: {
  name: string;
  email: string;
  message: string;
  website?: string;
}): Promise<{ ok: boolean }> {
  return (await api.post('/contact', payload)).data;
}

/* ================= 后台管理 API（/api/admin，需 token） ================= */

let adminToken = '';
try {
  const raw = localStorage.getItem('admin_token');
  adminToken = raw && /^[0-9a-f]{32,}$/.test(raw) ? raw : '';
  if (raw && !adminToken) {
    console.warn('[admin] 本地存储的 token 格式异常，已忽略（请重新登录）');
    localStorage.removeItem('admin_token');
  }
} catch {
  /* ignore */
}

export function setAdminToken(token: string) {
  adminToken = token;
  try {
    if (token) localStorage.setItem('admin_token', token);
    else localStorage.removeItem('admin_token');
  } catch {
    /* ignore */
  }
}

export function getAdminToken() {
  return adminToken;
}

/** 会话失效监听：任一 adminApi 收到 401 时，通知 UI 回到登录界面 */
type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onAdminUnauthorized(fn: UnauthorizedListener): () => void {
  unauthorizedListeners.add(fn);
  return () => unauthorizedListeners.delete(fn);
}

/**
 * 服务端判定 token 失效：清 token + 通知 UI。
 * 用「请求携带的 token」与「当前 token」比对做指纹校验，
 * 避免登录瞬间旧请求的 401 把刚写入的新 token 误清掉（瞬间被踢）。
 */
export function notifyAdminUnauthorized(sentToken: string): void {
  if (!sentToken || sentToken !== adminToken) return;
  adminToken = '';
  try {
    localStorage.removeItem('admin_token');
  } catch {
    /* ignore */
  }
  unauthorizedListeners.forEach((fn) => fn());
}

/** 从 axios 错误里取出本次请求携带的 Bearer token */
export function sentTokenOf(error: unknown): string {
  const headers = (error as { config?: { headers?: Record<string, unknown> } })?.config?.headers;
  const auth = headers?.Authorization ?? headers?.authorization;
  const raw = typeof auth === 'string' ? auth : '';
  return raw.startsWith('Bearer ') ? raw.slice(7) : '';
}

const adminApi = axios.create({ baseURL: '/api/admin', timeout: 15000 });

adminApi.interceptors.request.use((config) => {
  if (adminToken) config.headers.Authorization = `Bearer ${adminToken}`;
  return config;
});
adminApi.interceptors.response.use(
  (r) => {
    if (r.data && typeof r.data === 'object') r.data = rewriteUploadsUrl(r.data);
    return r;
  },
  (error) => {
    if ((error as { response?: { status?: number } })?.response?.status === 401) {
      notifyAdminUnauthorized(sentTokenOf(error));
    }
    return Promise.reject(error);
  },
);
attachGlobalLoading(adminApi);

export async function adminLogin(password: string): Promise<{ token: string }> {
  return (await api.post('/admin/login', { password })).data;
}

export async function adminMe(): Promise<{ ok: boolean }> {
  return (await adminApi.get('/me')).data;
}

export async function adminLogout(): Promise<{ ok: boolean }> {
  return (await adminApi.post('/logout')).data;
}

/** 修改后台密码：旧密码 + 新密码，新密码以 scrypt 哈希写入 db.json.adminPassword */
export async function adminChangePassword(payload: {
  oldPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return (await adminApi.post('/change-password', payload)).data;
}

/* ---------- 站点设置 ---------- */

/* ---------------- 相冊版面配置 ---------------- */

/** 相冊牆（相冊列表頁）的擺放風格 */
export type AlbumWallLayout = 'grid' | 'masonry' | 'tilt';
/** 相冊內照片的擺放風格 */
export type AlbumPhotoLayout = 'masonry' | 'grid';
/** 列數：auto 表示依螢幕寬度自適應 */
export type AlbumCols = 'auto' | number;
/** 卡片尺寸 */
export type AlbumSize = 'sm' | 'md' | 'lg';
/** 元素間距 */
export type AlbumGap = 'sm' | 'md' | 'lg';
/** 等寬網格模式下的裁剪比例 */
export type AlbumRatio = 'original' | 'square' | '4:3' | '3:4' | '16:9';

export interface AlbumWallSettings {
  layout: AlbumWallLayout;
  columns: AlbumCols;
  size: AlbumSize;
  /** 錯落旋轉角度（度），僅 tilt 風格生效 */
  tilt: number;
  /** 是否顯示照片數量角標 */
  showCount: boolean;
  /** 是否顯示相冊描述 */
  showDesc: boolean;
}

export interface AlbumPhotoSettings {
  layout: AlbumPhotoLayout;
  columns: AlbumCols;
  gap: AlbumGap;
  /** 僅 grid 佈局生效；original 表示保留原圖比例 */
  ratio: AlbumRatio;
  rounded: boolean;
}

export interface AlbumLayout {
  wall: AlbumWallSettings;
  photos: AlbumPhotoSettings;
}

/** 图文笔记版面配置 */
export interface NotesLayout {
  layout: 'masonry' | 'grid';
  columns: 'auto' | 2 | 3 | 4;
  gap: 'sm' | 'md' | 'lg';
  ratio: 'original' | 'square' | '4:3' | '3:4' | '16:9';
  showAuthor: boolean;
  showLikes: boolean;
  showDate: boolean;
}

/** 后台侧栏可配置的前台页面入口（路径仅允许站内地址） */
export interface AdminPageLink {
  key: string;
  label: string;
  icon: string;
  path: string;
  enabled: boolean;
  /** 隐藏入口：直链仍可访问，仅从导航/页脚/后台侧栏移除 */
  hidden?: boolean;
  /** 进入拦截：开启后需输入本页独立密码才放行 */
  locked?: boolean;
  /** 该页面独立密码（后台设置，前端校验） */
  password?: string;
}

/** 自定义来源：用户自行填写的正版平台搜索地址模板，站点只保存链接并做 {keyword} 替换 */
export interface CustomSource {
  id: string;
  name: string;
  /** 搜索地址模板，可用 {keyword} 作关键词占位符 */
  url: string;
  /** 适用页面：manga 漫画 / novel 小说 / video 影视 / shortdrama 短剧 */
  scopes: ('manga' | 'novel' | 'video' | 'shortdrama')[];
  /** AppIcon 名称 */
  icon: string;
  enabled: boolean;
  /** Legado request fields; rules are retained as text but never executed here. */
  method?: 'GET' | 'POST';
  body?: string;
  charset?: string;
  /** 管理后台的可选细分类 */
  sourceType?: string;
}

/** 看板娘动作组中的单个动作（后台可配置） */
export interface CompanionAction {
  key: string;
  label: string;
  /** 完整 URL（/api/uploads/... 或 data URL） */
  image: string;
  /** 触发时的气泡文字，空则用内置语气池 */
  bubble: string;
  enabled: boolean;
  /** 待机动作常驻循环，不出现在点击列表 */
  isIdle?: boolean;
}

export interface SiteSettings {
  customSources: CustomSource[];
  fancyButtons: boolean;
  showCarousel: boolean;
  carouselPaginate: boolean;
  carouselInterval: number;
  /** 輪播左上角分類標籤總開關（false 時全部輪播都不顯示分類標籤） */
  carouselShowKind: boolean;
  /** 点击页面效果总开关（false 时前台完全不挂载粒子层） */
  clickEffectEnabled: boolean;
  clickEffect: 'hearts' | 'burst' | 'sparkle' | 'firework' | 'petal' | 'confetti' | 'ripple' | 'custom';
  customClickImage: string;
  /** 点击粒子大小倍率 0.5~2.5（1 = 原始尺寸） */
  clickEffectSize: number;
  /** 点击粒子的发光样式 */
  clickEffectGlow: 'none' | 'soft' | 'strong' | 'neon';
  /** 粒子发光强度 0~100 */
  clickEffectGlowIntensity: number;
  /** 是否使用多色（关闭则只用主题色） */
  clickEffectMulticolor: boolean;
  musicEnabled: boolean;
  /** 播放器皮肤 key（见 composables/useMusicSkin.ts 的 MUSIC_SKINS） */
  musicSkin:
    | 'default' | 'glass' | 'frosted' | 'light' | 'midnight'
    | 'dark' | 'sunset' | 'neon' | 'paper' | 'custom';
  musicSkinBg: string;
  /** 自定义图片皮肤的蒙层不透明度 0~100 */
  musicSkinOpacity: number;
  /** 面板模糊度 0~40px */
  musicSkinBlur: number;
  backgroundType: string;
  /** /fx 备用首页的背景模板配置（启用顺序 + 轮播间隔） */
  fxBackgrounds: { enabled: string[]; interval: number };
  /** 后台侧栏显示的前台页面入口 */
  adminPageLinks: AdminPageLink[];
  /** 后台顶部「常用」概览卡显示的功能 key */
  adminQuickLinks: string[];
  /** 隐藏视频站入口（页脚/导航/后台侧栏），直链仍可访问 */
  videoHidden: boolean;
  // 看板娘
  companionEnabled: boolean;
  companionSkin: 'default' | 'cat' | 'bunny' | 'bear' | 'panda' | 'fox' | 'avatar' | 'custom' | 'style-pixel8' | 'style-pixel16' | 'style-hd2d' | 'style-ink' | 'style-cyber' | 'style-rubber' | 'style-chibi' | 'style-lowpoly' | 'style-clay' | 'style-comic' | 'style-wuxia' | 'style-storybook' | 'style-mage' | 'style-cyber-blade';
  companionIdleAnim: 'bob' | 'sway' | 'breathe' | 'none' | 'custom';
  companionIdleAnimImage: string;
  companionCustomImage: string;
  companionSays: string[];
  /** 看板娘动作组配置（按角色 key 存动作列表） */
  companionActionConfigs?: Record<string, CompanionAction[]>;
  /** 后台删除的内置造型 key */
  companionHiddenStyles?: string[];
  // 字体
  siteFont: string;
  // 语言
  siteLanguage: 'zh-Hant' | 'zh-Hans' | 'en';
  // 导航栏
  navItems: { to: string; label: string; icon?: string; hidden?: boolean }[] | null;
  // 相冊版面配置
  albumLayout: AlbumLayout;
  // 图文笔记版面配置
  notesLayout: NotesLayout;
  // 双站点主题配置（个人网站 / 娱乐中心）
  themeConfig?: ThemesConfig;
}

/** ===== 双站点主题配置 ===== */
export type SiteThemeId = 'personal' | 'hub';
/** 导航项：visible=false 时前台隐藏，但仍保留配置 */
export interface ThemeNavItem { to: string; label: string; icon?: string; visible?: boolean }

/** 媒体资源：url 可为上传的 /uploads/... 或外链 http(s)。
 *  type 留空时按 url 扩展名自动推断（图片/GIF → image，mp4/webm → video）。 */
export interface ThemeMedia { url: string; type?: 'image' | 'video' }

/** 娱乐中心首页板块卡片：文字、封面、跳转、显隐均可单独配置 */
export interface HubCardConfig {
  key: string;
  title: string;
  subtitle: string;
  icon: string;
  path: string;
  media?: ThemeMedia;
  visible?: boolean;
  links: { label: string; to: string }[];
}

/** 娱乐中心首页可配置项：背景媒体 + 英雄区文字 + 板块卡片 */
export interface HubHomeConfig {
  /** 单张背景（旧字段，保留兼容）；配置了 backgrounds 时优先用数组轮播 */
  background?: ThemeMedia;
  /** 多张背景轮播（图片 / GIF / 视频混合），按顺序自动切换 */
  backgrounds?: ThemeMedia[];
  /** 背景模糊度（px，0-24），0 为不模糊；仅作用于首页背景媒体 */
  backgroundBlur?: number;
  heroBadge?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  cards?: HubCardConfig[];
}

export interface SiteThemeConfig {
  key: SiteThemeId;
  name: string;
  short: string;
  home: string;
  tagline: string;
  colorKey: 'light' | 'dark' | 'sunset' | 'forest' | 'grape';
  nav: ThemeNavItem[];
  pageKeys: string[];
  /** 为 true 时隐藏整条顶部导航栏（仅 hub 主题使用；personal 保留原有配置不变） */
  hideNavbar?: boolean;
  /** 仅 hub 主题使用；personal 保留原有配置不变 */
  hubHome?: HubHomeConfig;
}
export interface ThemesConfig { personal: SiteThemeConfig; hub: SiteThemeConfig }

/** 公开获取站点设置（前台页面读取） */
export async function getSettings(): Promise<SiteSettings> {
  return (await api.get('/settings')).data;
}

/** 管理端获取站点设置 */
export async function adminGetSettings(): Promise<SiteSettings> {
  return (await adminApi.get('/settings')).data;
}

/** 管理端更新站点设置 */
export async function adminUpdateSettings(payload: Partial<SiteSettings>): Promise<{ ok: boolean }> {
  return (await adminApi.put('/settings', payload)).data;
}

/** 管理端下載允許站點內的公開書源 JSON（服務端校驗來源主機、重定向和文件大小） */
export async function adminFetchSourceJson(url: string): Promise<{ text: string; finalUrl: string; bytes: number }> {
  return (await adminApi.post('/source-import-url', { url })).data;
}

export async function adminImportLegadoSources(sources: Record<string, unknown>[]): Promise<{ imported: number; total: number }> {
  return (await adminApi.post('/legado-sources/import', { sources })).data;
}

export async function adminListLegadoSources(): Promise<{ id: string; name: string; url: string; enabled?: boolean; kind?: 'book' | 'subscription'; method?: string; status?: string; reason?: string; canSearch?: boolean }[]> {
  return (await adminApi.get('/legado-sources')).data;
}

export async function adminToggleLegadoSource(id: string, enabled: boolean): Promise<void> {
  await adminApi.patch(`/legado-sources/${encodeURIComponent(id)}`, { enabled });
}

export async function adminDeleteLegadoSource(id: string): Promise<void> {
  await adminApi.delete(`/legado-sources/${encodeURIComponent(id)}`);
}

export async function adminTestLegadoSource(id: string, q: string): Promise<{
  ok: boolean; elapsedMs: number; count: number; error?: string; results: unknown[];
}> {
  return (await adminApi.post(`/legado-sources/${encodeURIComponent(id)}/test`, { q }, { timeout: 15000 })).data;
}

export async function adminTestSourceLink(url: string): Promise<{ ok: boolean; status?: number; elapsedMs: number; error?: string }> {
  return (await adminApi.post('/source-link-test', { url }, { timeout: 12000 })).data;
}

/* ---- 通用源配置：后台按统一适配器规则配置的 HTML 抓取源 ---- */

export interface GenericSourceCategory {
  key: string;
  label: string;
  /** 分类路径，填入 listUrl 的 {category} 变量；可为空 */
  path?: string;
}

export interface GenericSourceConfig {
  id?: string;
  compatibility?: 'legado-8k' | 'legado-acfun' | 'legado-x15';
  kind: 'gallery' | 'manga' | 'video' | 'shortdrama' | 'live';
  name: string;
  origin: string;
  enabled?: boolean;
  siteHosts?: string[];
  imageHosts?: string[];
  categories: GenericSourceCategory[];
  /** 支持 {origin} {category} {page} 变量 */
  listUrl: string;
  searchUrl?: string;
  list?: { item?: string; title?: string; link?: string; cover?: string; meta?: string; pagination?: string };
  detail?: { title?: string; image?: string };
  manga?: { chapterItem?: string; chapterLink?: string; readImage?: string };
  playback?: { url?: string };
  createdAt?: string;
  updatedAt?: string;
}

export interface GenericSourceTestResult {
  ok: boolean;
  elapsedMs?: number;
  count?: number;
  hasMore?: boolean;
  sample?: { id: string; title: string; url: string; cover: string; category: string; meta: string }[];
  error?: string;
}

export async function adminListGenericSources(): Promise<GenericSourceConfig[]> {
  return (await adminApi.get('/generic-sources')).data;
}

export async function adminSaveGenericSource(config: GenericSourceConfig): Promise<GenericSourceConfig> {
  return (await adminApi.post('/generic-sources', config, { timeout: 20000 })).data;
}

export async function adminDeleteGenericSource(id: string): Promise<void> {
  await adminApi.delete(`/generic-sources/${encodeURIComponent(id)}`);
}

export async function adminTestGenericSource(id: string, config?: GenericSourceConfig, category?: string): Promise<GenericSourceTestResult> {
  return (await adminApi.post(`/generic-sources/${encodeURIComponent(id)}/test`, { config, category }, { timeout: 25000 })).data;
}

export async function getGenericMediaSources(kind: 'video' | 'shortdrama' | 'live'): Promise<{ id: string; label: string; home: string; compatibility?: string }[]> {
  return (await api.get(`/generic-media/${kind}/sources`)).data;
}
export async function getGenericMediaCategories(kind: 'video' | 'shortdrama' | 'live', source: string): Promise<GenericSourceCategory[]> {
  return (await api.get(`/generic-media/${kind}/categories`, { params: { source } })).data;
}
export async function getGenericMediaList(kind: 'video' | 'shortdrama' | 'live', params: { source: string; category?: string; page?: number }): Promise<{ items: { id: string; title: string; url: string; cover: string; category: string; meta: string }[]; page: number; hasMore: boolean }> {
  return (await api.get(`/generic-media/${kind}/list`, { params })).data;
}
export async function searchGenericMedia(kind: 'video' | 'shortdrama' | 'live', params: { source: string; q: string; page?: number }): Promise<{ items: { id: string; title: string; url: string; cover: string; category: string; meta: string }[]; page: number; hasMore: boolean }> {
  return (await api.get(`/generic-media/${kind}/search`, { params })).data;
}
export async function getGenericMediaDetail(kind: 'video' | 'shortdrama' | 'live', params: { source: string; url: string }): Promise<{ id: string; title: string; url: string; cover: string; description: string; sources: { label: string; url: string }[] }> {
  return (await api.get(`/generic-media/${kind}/detail`, { params })).data;
}
export async function playGenericMedia(kind: 'video' | 'shortdrama' | 'live', params: { source: string; url: string; line?: number }): Promise<{ url: string; type: string }> {
  return (await api.get(`/generic-media/${kind}/play`, { params })).data;
}

export async function adminGetPosts(): Promise<Post[]> {
  return (await adminApi.get('/posts')).data;
}

export async function adminCreatePost(payload: Partial<Post>): Promise<Post> {
  return (await adminApi.post('/posts', payload)).data;
}

export async function adminUpdatePost(id: string, payload: Partial<Post>): Promise<Post> {
  return (await adminApi.put(`/posts/${id}`, payload)).data;
}

export async function adminDeletePost(id: string): Promise<void> {
  await adminApi.delete(`/posts/${id}`);
}

export async function adminGetProjects(): Promise<Project[]> {
  return (await adminApi.get('/projects')).data;
}

export async function adminCreateProject(payload: Partial<Project>): Promise<Project> {
  return (await adminApi.post('/projects', payload)).data;
}

export async function adminUpdateProject(id: string, payload: Partial<Project>): Promise<Project> {
  return (await adminApi.put(`/projects/${id}`, payload)).data;
}

export async function adminDeleteProject(id: string): Promise<void> {
  await adminApi.delete(`/projects/${id}`);
}

export async function adminGetMessages(): Promise<Message[]> {
  return (await adminApi.get('/messages')).data;
}

export async function adminToggleMessage(id: string, visible: boolean): Promise<Message> {
  return (await adminApi.patch(`/messages/${id}`, { visible })).data;
}

export async function adminDeleteMessage(id: string): Promise<void> {
  await adminApi.delete(`/messages/${id}`);
}

export async function adminGetContacts(): Promise<ContactMessage[]> {
  return (await adminApi.get('/contact-messages')).data;
}

export async function adminMarkContactRead(id: string, read: boolean): Promise<ContactMessage> {
  return (await adminApi.patch(`/contact-messages/${id}`, { read })).data;
}

export async function adminDeleteContact(id: string): Promise<void> {
  await adminApi.delete(`/contact-messages/${id}`);
}

export async function adminUpdateProfile(payload: Partial<Profile>): Promise<Profile> {
  return (await adminApi.put('/profile', payload)).data;
}

/* ================= 图文笔记 API ================= */

export async function getNotes(tag?: string): Promise<Note[]> {
  return (await api.get('/notes', { params: tag ? { tag } : undefined })).data;
}

export async function likeNote(id: string, action: 'like' | 'unlike'): Promise<{ likes: number }> {
  return (await api.post(`/notes/${id}/like`, { action })).data;
}

export async function adminGetNotes(): Promise<Note[]> {
  return (await adminApi.get('/notes')).data;
}

export async function adminUploadNoteImages(files: File[]): Promise<{ urls: string[] }> {
  const fd = new FormData();
  files.forEach((f) => fd.append('images', f));
  return (await adminApi.post('/notes/upload', fd)).data;
}

export async function adminUploadImage(file: File): Promise<{ url: string }> {
  const fd = new FormData();
  fd.append('file', file);
  return (await adminApi.post('/upload/image', fd)).data;
}

/** 后台上传轮播视频（mp4 / webm / mov），≤ 50MB */
export async function adminUploadBannerVideo(file: File): Promise<{ url: string }> {
  const fd = new FormData();
  fd.append('file', file);
  return (await adminApi.post('/upload/video', fd)).data;
}

export async function adminCreateNote(payload: Partial<Note>): Promise<Note> {
  return (await adminApi.post('/notes', payload)).data;
}

export async function adminUpdateNote(id: string, payload: Partial<Note>): Promise<Note> {
  return (await adminApi.put(`/notes/${id}`, payload)).data;
}

export async function adminToggleNote(id: string, visible: boolean): Promise<Note> {
  return (await adminApi.patch(`/notes/${id}`, { visible })).data;
}

/** 后台图文手动排序：items 里传完整列表的最新顺序 */
export async function adminReorderNotes(items: { id: string; sort: number }[]): Promise<void> {
  await adminApi.put('/notes/reorder', { items });
}

export async function adminDeleteNote(id: string): Promise<void> {
  await adminApi.delete(`/notes/${id}`);
}

/* ================= 评论 API ================= */

export async function getNoteComments(noteId: string): Promise<Comment[]> {
  return (await api.get(`/notes/${noteId}/comments`)).data;
}

export async function postNoteComment(
  noteId: string,
  payload: { name: string; content: string; website?: string }
): Promise<Comment> {
  return (await api.post(`/notes/${noteId}/comments`, payload)).data;
}

export async function adminGetComments(): Promise<Comment[]> {
  return (await adminApi.get('/comments')).data;
}

export async function adminToggleComment(id: string, visible: boolean): Promise<Comment> {
  return (await adminApi.patch(`/comments/${id}`, { visible })).data;
}

export async function adminDeleteComment(id: string): Promise<void> {
  await adminApi.delete(`/comments/${id}`);
}

/* ============== Admin Nav CRUD ============== */

export async function adminGetNavLinks(): Promise<NavLinksData> {
  const { data } = await adminApi.get<NavLinksData>('/nav-links');
  return data;
}

export async function adminCreateNavCategory(name: string): Promise<string[]> {
  const { data } = await adminApi.post<{ data: string[] }>('/nav-categories', { name });
  return data.data;
}

export async function adminRenameNavCategory(oldName: string, newName: string): Promise<NavLinksData> {
  const { data } = await adminApi.put<{ data: NavLinksData }>(
    `/nav-categories/${encodeURIComponent(oldName)}`,
    { name: newName },
  );
  return data.data;
}

export async function adminDeleteNavCategory(name: string): Promise<NavLinksData> {
  const { data } = await adminApi.delete<{ data: NavLinksData }>(
    `/nav-categories/${encodeURIComponent(name)}`,
  );
  return data.data;
}

export async function adminCreateNavLink(link: Omit<NavLinkItem, 'id'>): Promise<NavLinkItem> {
  const { data } = await adminApi.post<{ data: NavLinkItem }>('/nav-links', link);
  return data.data;
}

export async function adminUpdateNavLink(id: string, patch: Partial<NavLinkItem>): Promise<NavLinkItem> {
  const { data } = await adminApi.put<{ data: NavLinkItem }>(`/nav-links/${id}`, patch);
  return data.data;
}

export async function adminDeleteNavLink(id: string): Promise<void> {
  await adminApi.delete(`/nav-links/${id}`);
}

export async function adminReorderNavLinks(links: { id: string; sort: number; category?: string }[]): Promise<void> {
  await adminApi.put('/nav-links/batch-reorder', { links });
}

/* ---------------- 轮播图（banners）管理 ---------------- */

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  desc: string;
  to: string;
  image: string;
  /** 背景视频（mp4/webm/mov），存在时优先于 image 播放。 */
  video?: string;
  gradient: string;
  kind: string;
  sort: number;
  visible: boolean;
  /** 前台是否显示左上角「博客/随笔/...」分类标签。默认 true。 */
  showKind?: boolean;
  showTitle: boolean;
  showSubtitle: boolean;
  showDesc: boolean;
  titleSize: number;
  titleWeight: string;
  titleColor: string;
  subtitleSize: number;
  subtitleColor: string;
  descSize: number;
  descColor: string;
  textPosition: string;
  textAlign: string;
  textOffsetY: number;
}

export async function adminGetBanners(): Promise<Banner[]> {
  return (await adminApi.get('/banners')).data;
}

export async function adminCreateBanner(data: Partial<Banner>): Promise<Banner> {
  return (await adminApi.post('/banners', data)).data;
}

export async function adminUpdateBanner(id: string, data: Partial<Banner>): Promise<Banner> {
  return (await adminApi.put(`/banners/${id}`, data)).data;
}

export async function adminPatchBanner(id: string, patch: { visible?: boolean; sort?: number }): Promise<Banner> {
  return (await adminApi.patch(`/banners/${id}`, patch)).data;
}

export async function adminDeleteBanner(id: string): Promise<{ ok: boolean }> {
  return (await adminApi.delete(`/banners/${id}`)).data;
}

/* ---------------- 计划（Plan） ---------------- */

/** 公开：已发布的计划列表（按 sort 升序） */
export async function getPlans(): Promise<Plan[]> {
  return (await api.get('/plans')).data;
}

/** 公开：单个计划详情 */
export async function getPlan(id: string): Promise<Plan> {
  return (await api.get(`/plans/${id}`)).data;
}

export async function adminGetPlans(): Promise<Plan[]> {
  return (await adminApi.get('/plans')).data;
}

export async function adminCreatePlan(data: Partial<Plan>): Promise<Plan> {
  return (await adminApi.post('/plans', data)).data;
}

export async function adminUpdatePlan(id: string, data: Partial<Plan>): Promise<Plan> {
  return (await adminApi.put(`/plans/${id}`, data)).data;
}

export async function adminPatchPlan(
  id: string,
  patch: { visible?: boolean; sort?: number }
): Promise<Plan> {
  return (await adminApi.patch(`/plans/${id}`, patch)).data;
}

export async function adminDeletePlan(id: string): Promise<{ ok: boolean }> {
  return (await adminApi.delete(`/plans/${id}`)).data;
}

/**
 * 上传 Markdown / HTML 计划文档 → 后端解析成计划草稿（不落库）。
 * 前端拿到草稿后预填编辑弹窗，确认后再调 adminCreatePlan 保存。
 */
export async function adminParsePlanFile(
  file: File,
  category?: PlanCategory
): Promise<{ plan: Plan; filename: string; size: number }> {
  const fd = new FormData();
  fd.append('file', file);
  if (category) fd.append('category', category);
  return (await adminApi.post('/plans/parse', fd)).data;
}

/** 把前端内置的计划一键导入数据库（首次启用后台管理时用） */
export async function adminImportBuiltinPlans(
  items: Plan[]
): Promise<{ ok: boolean; added: number; skipped: number; total: number }> {
  return (await adminApi.post('/plans/import-builtin', { plans: items })).data;
}

/** 计划库是否已在后台初始化（未初始化时前端用内置数据兜底） */
export async function getPlansSeedState(): Promise<{ seeded: boolean; count: number }> {
  return (await api.get('/plans-seed-state')).data;
}

/* ---------------- 日曆：詳情 / 倒數 / 日程 ---------------- */

export type CalendarTone = 'accent' | 'rose' | 'amber' | 'emerald' | 'violet';

export interface CalendarDayDetail {
  date: string;
  week: string;
  lunarDate: string;
  lunarYear: string;
  zodiac: string;
  starSign: string;
  ganZhi: string;
  pengZu: string;
  taiShen: string;
  yearElement: string;
  monthElement: string;
  dayElement: string;
  season: string;
  jieQi: string;
  nextJieQi: string;
  star: string;
  chongSha: string;
  yi: string;
  ji: string;
  tianShen: string;
  liuYao: string;
  julian: string;
  buddhistYear: string;
  islamicDate: string;
  festivals: string[];
}

export interface CalendarEvent {
  id: string;
  date: string;
  time: string;
  title: string;
  note: string;
  reminder: number;
  tone: CalendarTone;
  done: boolean;
  createdAt: string;
}

export interface CalendarCountdown {
  id: string;
  title: string;
  date: string;
  tone: CalendarTone;
  visible: boolean;
}

export interface CalendarFestival {
  name: string;
  date: string;
  days: number;
}

export interface CalendarOverview {
  detail: CalendarDayDetail;
  festivals: CalendarFestival[];
  events: CalendarEvent[];
  countdowns: CalendarCountdown[];
}

export async function getCalendarOverview(date?: string): Promise<CalendarOverview> {
  return (await api.get('/calendar/overview', { params: date ? { date } : {} })).data;
}

export async function getCalendarDay(date: string): Promise<CalendarDayDetail> {
  return (await api.get('/calendar/day', { params: { date } })).data;
}

export async function createCalendarEvent(data: Partial<CalendarEvent>): Promise<CalendarEvent> {
  return (await api.post('/calendar/events', data)).data;
}

export async function toggleCalendarEvent(id: string, done: boolean): Promise<CalendarEvent> {
  return (await api.patch(`/calendar/events/${id}`, { done })).data;
}

export async function deleteCalendarEvent(id: string): Promise<{ ok: boolean }> {
  return (await api.delete(`/calendar/events/${id}`)).data;
}

/* ---------------- 访客统计（视图中心） ---------------- */
export interface VisitorDay {
  day: string;
  views: number;
  clicks: number;
  watches: number;
  visitors: number;
}
export interface VisitorIpRow {
  ip: string;
  location: string;
  isp: string;
  browser: string;
  os: string;
  device: string;
  sourceType: string;
  sourceName: string;
  views: number;
  clicks: number;
  watches: number;
  last: number;
}
export interface VisitorLogRow {
  t: number;
  ip: string;
  location: string;
  action: string;
  path: string;
  browser: string;
  os: string;
  device: string;
  sourceType: string;
  sourceName: string;
}
export interface VisitorStatsData {
  days: number;
  series: VisitorDay[];
  totals: { views: number; clicks: number; watches: number; visitors: number };
  topIps: VisitorIpRow[];
  logs: VisitorLogRow[];
  hourly: { hour: number; views: number; clicks: number; watches: number }[];
  breakdown: {
    browser: { name: string; count: number }[];
    os: { name: string; count: number }[];
    device: { name: string; count: number }[];
    source: { name: string; count: number }[];
  };
  geoPending: number;
  updatedAt: number;
}

export async function adminGetVisitorStats(opts: { days?: number; full?: boolean; limit?: number } = {}): Promise<VisitorStatsData> {
  return (await adminApi.get('/visitor/stats', {
    params: { days: opts.days ?? 30, full: opts.full ? 1 : 0, limit: opts.limit ?? 100 },
  })).data;
}

export async function adminResetVisitorStats(): Promise<{ ok: boolean }> {
  return (await adminApi.post('/visitor/reset')).data;
}

export async function adminGetCalendar(): Promise<{ events: CalendarEvent[]; countdowns: CalendarCountdown[] }> {
  return (await adminApi.get('/calendar')).data;
}

export async function adminCreateCalendarEvent(data: Partial<CalendarEvent>): Promise<CalendarEvent> {
  return (await adminApi.post('/calendar/events', data)).data;
}

export async function adminUpdateCalendarEvent(id: string, data: Partial<CalendarEvent>): Promise<CalendarEvent> {
  return (await adminApi.put(`/calendar/events/${id}`, data)).data;
}

export async function adminDeleteCalendarEvent(id: string): Promise<{ ok: boolean }> {
  return (await adminApi.delete(`/calendar/events/${id}`)).data;
}

export async function adminCreateCountdown(data: Partial<CalendarCountdown>): Promise<CalendarCountdown> {
  return (await adminApi.post('/calendar/countdowns', data)).data;
}

export async function adminUpdateCountdown(id: string, data: Partial<CalendarCountdown>): Promise<CalendarCountdown> {
  return (await adminApi.put(`/calendar/countdowns/${id}`, data)).data;
}

export async function adminDeleteCountdown(id: string): Promise<{ ok: boolean }> {
  return (await adminApi.delete(`/calendar/countdowns/${id}`)).data;
}

export interface CalendarCell {
  date: string;
  day: number;
  label: string;
  festival: boolean;
  weekend: boolean;
}

export async function getCalendarMonth(year: number, month: number): Promise<CalendarCell[]> {
  return (await api.get('/calendar/month', { params: { year, month } })).data;
}

export async function getCalendarEvents(): Promise<CalendarEvent[]> {
  return (await api.get('/calendar/events')).data;
}

export interface CalendarHistoryEvent {
  year: string;
  title: string;
}

export interface CalendarHistory {
  date: string;
  events: CalendarHistoryEvent[];
  source: 'cache' | 'network' | 'stale';
}

export async function getCalendarHistory(date: string): Promise<CalendarHistory> {
  return (await api.get('/calendar/history', { params: { date } })).data;
}
