import type { AdminPageLink } from '../api';

/**
 * 前台页面登记表：新增页面/路由时在这里加一条，后台「页面导航」配置页会自动列出，
 * 用户勾选后即可出现在后台侧栏。这样新页面不会再漏掉导航关联。
 */
export const ADMIN_PAGE_CATALOG: Omit<AdminPageLink, 'enabled'>[] = [
  { key: 'home', label: '个人主页', icon: 'home', path: '/' },
  { key: 'fx', label: '炫酷首页', icon: 'sparkle', path: '/fx' },
  { key: 'video', label: '视频研究所', icon: 'play', path: '/video' },
  { key: 'novel', label: '小说阅读室', icon: 'book', path: '/novel' },
  { key: 'novel-shelf', label: '我的书架', icon: 'book', path: '/novel/shelf' },
  { key: 'about', label: '关于我', icon: 'user', path: '/about' },
  { key: 'projects', label: '项目作品', icon: 'layers', path: '/projects' },
  { key: 'blog', label: '博客文章', icon: 'book', path: '/blog' },
  { key: 'essay', label: '随笔', icon: 'pen', path: '/essay' },
  { key: 'notes', label: '图文', icon: 'camera', path: '/notes' },
  { key: 'album', label: '私密相册', icon: 'image', path: '/album' },
  { key: 'nav', label: '网址导航', icon: 'compass', path: '/nav' },
  { key: 'guestbook', label: '留言板', icon: 'message', path: '/guestbook' },
  { key: 'contact', label: '联系我', icon: 'mail', path: '/contact' },
  { key: 'verse', label: '拾句', icon: 'star', path: '/verse' },
  { key: 'plans', label: '计划', icon: 'calendar', path: '/plans' },
];

/** 图标必须来自 AppIcon 已实现的名称，避免配置页选出空白图标。 */
export const ADMIN_LINK_ICONS = [
  'home', 'sparkle', 'play', 'user', 'layers', 'book', 'pen', 'camera',
  'image', 'compass', 'message', 'mail', 'star', 'calendar', 'globe', 'link',
  'music', 'rocket', 'heart', 'code', 'grid', 'zap', 'box', 'type',
];

/** 首次使用就带新页面入口，老配置里没有的页面会自动补上。 */
const DEFAULT_ENABLED_KEYS = new Set(['fx', 'video', 'novel', 'novel-shelf']);

export function isDefaultEnabledPage(key: string): boolean {
  return DEFAULT_ENABLED_KEYS.has(key);
}

export const DEFAULT_ADMIN_PAGE_LINKS: AdminPageLink[] = ADMIN_PAGE_CATALOG.map((page) => ({
  ...page,
  enabled: isDefaultEnabledPage(page.key),
}));

/** 已保存配置优先；登记表里尚未保存过的页面补到末尾，保证新增页面一定出现。 */
export function resolveAdminPageLinks(raw?: AdminPageLink[] | null): AdminPageLink[] {
  const saved = Array.isArray(raw) ? raw : [];
  const result = saved.map((item) => ({ ...item }));
  const known = new Set(result.map((item) => item.key));
  for (const page of ADMIN_PAGE_CATALOG) {
    if (known.has(page.key)) continue;
    result.push({ ...page, enabled: isDefaultEnabledPage(page.key) });
  }
  return result.slice(0, 40);
}
