import type { AdminPageLink } from '../api';

/**
 * 前台页面登记表：新增页面/路由时在这里加一条，后台「页面导航」配置页会自动列出，
 * 用户勾选后即可出现在后台侧栏。这样新页面不会再漏掉导航关联。
 */
export const ADMIN_PAGE_CATALOG: Omit<AdminPageLink, 'enabled'>[] = [
  { key: 'home', label: '个人主页', icon: 'home', path: '/' },
  { key: 'fx', label: '炫酷首页', icon: 'sparkle', path: '/fx' },
  { key: 'hub', label: '娱乐中心', icon: 'sparkle', path: '/hub' },
  { key: 'video', label: '视频研究所', icon: 'play', path: '/video' },
  { key: 'resources', label: '资源站导航', icon: 'database', path: '/resources' },
  { key: 'hub-links', label: '娱乐天地 · 工具与外链', icon: 'grid', path: '/hub-links' },
  { key: 'webparse', label: '网页解析', icon: 'compass', path: '/parse' },
  { key: 'live', label: '直播频道', icon: 'zap', path: '/live' },
  { key: 'live-watch', label: '直播间', icon: 'zap', path: '/live/watch/:id' },
  { key: 'video-watch', label: '正在播放', icon: 'play', path: '/video/watch/:id' },
  { key: 'novel', label: '小说阅读室', icon: 'book', path: '/novel' },
  { key: 'manga', label: '漫画阅读室', icon: 'book', path: '/manga' },
  { key: 'manga-online', label: '漫画在线阅读', icon: 'book', path: '/manga/read-online' },
  { key: 'anime', label: '动漫频道', icon: 'play', path: '/anime' },
  { key: 'shortdrama', label: '短剧剧场', icon: 'play', path: '/shortdrama' },
  { key: 'orange-drama', label: '橙果短剧平台馆', icon: 'play', path: '/orange-drama' },
  { key: 'huangguo-drama', label: '黃果劇場', icon: 'play', path: '/huangguo-drama' },
  { key: 'photo-gallery', label: '图片研究所', icon: 'image', path: '/photo-gallery' },
  { key: 'novel-shelf', label: '我的书架', icon: 'book', path: '/novel/shelf' },
  { key: 'novel-read', label: '正在阅读', icon: 'book', path: '/novel/read/:id/:chapterId' },
  { key: 'novel-source-book', label: '書籍詳情與閱讀', icon: 'book', path: '/novel/source/book' },
  { key: 'about', label: '关于我', icon: 'user', path: '/about' },
  { key: 'projects', label: '项目作品', icon: 'layers', path: '/projects' },
  { key: 'blog', label: '博客文章', icon: 'book', path: '/blog' },
  { key: 'blog-post', label: '文章详情', icon: 'book', path: '/blog/:id' },
  { key: 'essay', label: '随笔', icon: 'pen', path: '/essay' },
  { key: 'essay-post', label: '随笔详情', icon: 'pen', path: '/essay/:id' },
  { key: 'notes', label: '图文', icon: 'camera', path: '/notes' },
  { key: 'nav', label: '网址导航', icon: 'compass', path: '/nav' },
  { key: 'guestbook', label: '留言板', icon: 'message', path: '/guestbook' },
  { key: 'contact', label: '联系我', icon: 'mail', path: '/contact' },
  { key: 'album', label: '私密相册', icon: 'image', path: '/album' },
  { key: 'album-detail', label: '相册详情', icon: 'image', path: '/album/:id' },
  { key: 'verse', label: '拾句', icon: 'star', path: '/verse' },
  { key: 'plans', label: '计划', icon: 'calendar', path: '/plans' },
  { key: 'calendar', label: '日曆', icon: 'calendar', path: '/calendar' },
  { key: 'plan-detail', label: '计划详情', icon: 'calendar', path: '/plans/:id' },
  { key: 'privacy', label: '隐私政策', icon: 'link', path: '/privacy' },
];

/** 图标必须来自 AppIcon 已实现的名称，避免配置页选出空白图标。 */
export const ADMIN_LINK_ICONS = [
  'home', 'sparkle', 'play', 'user', 'layers', 'book', 'pen', 'camera',
  'image', 'compass', 'message', 'mail', 'star', 'calendar', 'globe', 'link',
  'music', 'rocket', 'heart', 'code', 'grid', 'zap', 'box', 'type', 'database',
];

/**
 * 默认启用策略：登记到 ADMIN_PAGE_CATALOG 的路由默认全部启用。
 * 以后新增页面只要在登记表加一条，就自动进页面导航且默认开启，无需手动去后台打开。
 * 个别路由若确实要默认关闭，加入下面的 DEFAULT_DISABLED_KEYS 即可。
 */
const DEFAULT_DISABLED_KEYS = new Set<string>();

export function isDefaultEnabledPage(key: string): boolean {
  return !DEFAULT_DISABLED_KEYS.has(key);
}

export const DEFAULT_ADMIN_PAGE_LINKS: AdminPageLink[] = ADMIN_PAGE_CATALOG.map((page) => ({
  ...page,
  enabled: isDefaultEnabledPage(page.key),
  hidden: false,
  locked: false,
  password: '',
}));

/** 已保存配置优先；登记表里尚未保存过的页面补到末尾，保证新增页面一定出现。 */
export function resolveAdminPageLinks(raw?: AdminPageLink[] | null): AdminPageLink[] {
  const saved = Array.isArray(raw) ? raw : [];
  const result = saved.map((item) => ({
    ...item,
    hidden: item.hidden === true,
    locked: item.locked === true,
    password: typeof item.password === 'string' ? item.password : '',
  }));
  const known = new Set(result.map((item) => item.key));
  for (const page of ADMIN_PAGE_CATALOG) {
    if (known.has(page.key)) continue;
    result.push({
      ...page,
      enabled: isDefaultEnabledPage(page.key),
      hidden: false,
      locked: false,
      password: '',
    });
  }
  return result.slice(0, 40);
}
