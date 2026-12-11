import type { HubCardConfig, HubHomeConfig, SiteThemeConfig, SiteThemeId, ThemeMedia, ThemesConfig } from '../api';

/** 娱乐中心首页默认板块（与 HubView 初始视觉一致，后台每项都可覆盖） */
export const DEFAULT_HUB_CARDS: HubCardConfig[] = [
  {
    key: 'novel', title: '小说', subtitle: '多源书城 · 书架 · 沉浸式阅读', icon: 'book', path: '/novel', visible: true,
    links: [
      { label: '多源书城', to: '/novel' },
      { label: '小说阅读室', to: '/novel/classic' },
      { label: '我的书架', to: '/novel/shelf' },
    ],
  },
  {
    key: 'manga', title: '漫画', subtitle: '阅读室 · 在线漫画', icon: 'image', path: '/manga', visible: true,
    links: [
      { label: '漫画阅读室', to: '/manga' },
      { label: '在线漫画', to: '/manga/read-online' },
    ],
  },
  {
    key: 'video', title: '视频', subtitle: '研究所 · 网页解析 · 动漫', icon: 'film', path: '/video', visible: true,
    links: [
      { label: '视频研究所', to: '/video' },
      { label: '资源站', to: '/resources' },
      { label: '网页解析', to: '/parse' },
      { label: '动漫频道', to: '/anime' },
    ],
  },
  {
    key: 'drama', title: '短剧', subtitle: '剧场 · 正版平台入口', icon: 'zap', path: '/shortdrama', visible: true,
    links: [
      { label: '短剧剧场', to: '/shortdrama' },
      { label: '橙果短剧', to: '/orange-drama' },
      { label: '黄果剧场', to: '/huangguo-drama' },
    ],
  },
  {
    key: 'live', title: '直播', subtitle: '直播间 · 赛事 · 游戏直播', icon: 'play', path: '/live', visible: true,
    links: [
      { label: '直播频道', to: '/live' },
    ],
  },
  {
    key: 'favorites', title: '我的收藏', subtitle: '想看清单 · 一站式收藏中心', icon: 'star', path: '/favorites', visible: true,
    links: [
      { label: '全部收藏', to: '/favorites' },
      { label: '我的书架', to: '/novel/shelf' },
    ],
  },
  {
    key: 'games', title: 'game時代遊戲庫', subtitle: '二次元遊戲 · 相簿式卡片', icon: 'gamepad', path: '/games', visible: true,
    links: [
      { label: '遊戲卡片牆', to: '/games' },
    ],
  },
  {
    key: 'ai', title: 'AI 聊天 / 搜索', subtitle: 'AI 助手 · 搜索 · 對接看板娘', icon: 'sparkle', path: '/ai', visible: true,
    links: [
      { label: 'AI 工具卡片', to: '/ai' },
    ],
  },
  {
    key: 'toolbox', title: '工具箱 / 网址导航', subtitle: '新聞 · 閱讀 · 娛樂 · 實用網址', icon: 'tool', path: '/hub-links?tab=toolbox', visible: true,
    links: [
      { label: '工具箱卡片', to: '/hub-links?tab=toolbox' },
    ],
  },
  {
    key: 'adult', title: '娛樂外鏈', subtitle: '精選站點 · 純跳轉官網連結', icon: 'external', path: '/hub-links?tab=adult', visible: true,
    links: [
      { label: '娛樂外鏈', to: '/hub-links?tab=adult' },
    ],
  },
];

/** 娱乐中心的渐变兜底色（无封面媒体时按 key 取用，集中在此便于统一改配色） */
export const HUB_CARD_GRADIENTS: Record<string, string> = {
  novel: 'var(--hub-novel)',
  manga: 'var(--hub-manga)',
  video: 'var(--hub-video)',
  drama: 'var(--hub-drama)',
  live: 'linear-gradient(135deg, #0ea5e9, #8b5cf6)',
  favorites: 'var(--hub-favorites)',
  games: 'linear-gradient(135deg, #7c3aed, #db2777)',
  ai: 'linear-gradient(135deg, #06b6d4, #6366f1)',
  toolbox: 'linear-gradient(135deg, #f59e0b, #ef4444)',
  adult: 'linear-gradient(135deg, #be123c, #7c3aed)',
};

const DEFAULT_HUB_HOME: HubHomeConfig = {
  background: { url: '', type: 'image' },
  backgrounds: [],
  backgroundBlur: 0,
  heroBadge: '小说 · 漫画 · 视频 · 短剧 · 直播',
  heroTitle: '随时随地\n开启你的娱乐时间',
  heroSubtitle: '小说、漫画、视频、动漫、短剧、直播，一站式聚合。简洁大气，点开即看。',
  cards: DEFAULT_HUB_CARDS,
};

/** 双主题默认配置：个人网站保留原样，娱乐中心大气简单。 */
export const DEFAULT_THEMES_CONFIG: ThemesConfig = {
  personal: {
    key: 'personal',
    name: '柳絮 · 个人主页',
    short: '序',
    home: '/',
    tagline: '代码、文字与生活的个人角落',
    colorKey: 'light',
    nav: [
      { to: '/', label: '家' },
      { to: '/about', label: '我' },
      { to: '/projects', label: '作' },
      { to: '/blog', label: '文' },
      { to: '/essay', label: '思' },
      { to: '/notes', label: '影' },
    ],
    pageKeys: [],
  },
  hub: {
    key: 'hub',
    name: '娱乐中心',
    short: '乐',
    home: '/hub',
    tagline: '小说 · 漫画 · 视频 · 短剧 · 直播',
    colorKey: 'dark',
    nav: [
      { to: '/hub', label: '首页', visible: true },
      { to: '/novel', label: '小說', visible: true },
      { to: '/manga', label: '漫畫', visible: true },
      { to: '/video', label: '視頻', visible: true },
      { to: '/resources', label: '資源站', visible: true },
      { to: '/anime', label: '動漫', visible: true },
      { to: '/shortdrama', label: '短劇', visible: true },
      { to: '/live', label: '直播', visible: true },
      { to: '/favorites', label: '收藏', visible: true },
    ],
    pageKeys: [],
    hideNavbar: false,
    hubHome: DEFAULT_HUB_HOME,
  },
};

export const SITE_THEME_IDS: SiteThemeId[] = ['personal', 'hub'];

export const SITE_THEME_META: Record<SiteThemeId, { label: string; icon: string; desc: string }> = {
  personal: { label: '个人网站', icon: 'home', desc: '作品集 · 博客 · 生活' },
  hub: { label: '娱乐中心', icon: 'sparkle', desc: '小说 · 漫画 · 视频 · 短剧 · 直播' },
};

const VALID_COLORS = ['light', 'dark', 'sunset', 'forest', 'grape'];

/** 仅放行站内上传路径与安全外链，避免注入 javascript: 等 */
function safeMediaUrl(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim().slice(0, 500);
  return /^(https?:\/\/|\/uploads\/|\/api\/uploads\/)/i.test(s) ? s : '';
}

function normalizeMedia(v: unknown): ThemeMedia {
  const src = (v && typeof v === 'object' ? v : {}) as ThemeMedia;
  return { url: safeMediaUrl(src.url), type: src.type === 'video' ? 'video' : 'image' };
}

function normalizeHubHome(v: unknown): HubHomeConfig {
  const src = v && typeof v === 'object' ? (v as HubHomeConfig) : {};
  const base: HubHomeConfig = DEFAULT_HUB_HOME;
  const baseCards: HubCardConfig[] = base.cards ?? DEFAULT_HUB_CARDS;
  const cards: HubCardConfig[] = Array.isArray(src.cards)
    ? src.cards.slice(0, 12).map((c, i) => {
        const fallback = DEFAULT_HUB_CARDS[i] || DEFAULT_HUB_CARDS[0];
        return {
          key: typeof c?.key === 'string' && c.key ? c.key.slice(0, 32) : fallback.key,
          title: typeof c?.title === 'string' ? c.title.slice(0, 24) : fallback.title,
          subtitle: typeof c?.subtitle === 'string' ? c.subtitle.slice(0, 60) : fallback.subtitle,
          icon: typeof c?.icon === 'string' ? c.icon.slice(0, 32) : fallback.icon,
          path: typeof c?.path === 'string' && c.path.startsWith('/') ? c.path.slice(0, 120) : fallback.path,
          media: c?.media ? normalizeMedia(c.media) : { url: '', type: 'image' as const },
          visible: c?.visible !== false,
          links: Array.isArray(c?.links)
            ? c.links.slice(0, 8).filter((l) => l && typeof l.to === 'string' && l.to.startsWith('/'))
                .map((l) => ({ label: String(l.label || '').slice(0, 12), to: l.to.slice(0, 120) }))
            : fallback.links,
        };
      })
    : baseCards.map((c) => ({ ...c, links: c.links.map((l) => ({ ...l })) }));
  const backgrounds: ThemeMedia[] = Array.isArray(src.backgrounds)
    ? src.backgrounds.slice(0, 12).map(normalizeMedia).filter((m) => m.url)
    : [];
  return {
    background: src.background ? normalizeMedia(src.background) : { url: '', type: 'image' as const },
    backgrounds,
    backgroundBlur: typeof src.backgroundBlur === 'number' && Number.isFinite(src.backgroundBlur)
      ? Math.max(0, Math.min(24, Math.round(src.backgroundBlur)))
      : base.backgroundBlur,
    heroBadge: typeof src.heroBadge === 'string' ? src.heroBadge.slice(0, 80) : base.heroBadge,
    heroTitle: typeof src.heroTitle === 'string' ? src.heroTitle.slice(0, 80) : base.heroTitle,
    heroSubtitle: typeof src.heroSubtitle === 'string' ? src.heroSubtitle.slice(0, 160) : base.heroSubtitle,
    cards,
  };
}

/** 把后端返回配置与默认值合并，字段齐全、路径合法。 */
export function normalizeThemesConfig(raw: Partial<ThemesConfig> | null | undefined): ThemesConfig {
  const out: ThemesConfig = {
    personal: { ...DEFAULT_THEMES_CONFIG.personal, nav: [...DEFAULT_THEMES_CONFIG.personal.nav] },
    hub: {
      ...DEFAULT_THEMES_CONFIG.hub,
      nav: [...DEFAULT_THEMES_CONFIG.hub.nav],
      hubHome: normalizeHubHome(DEFAULT_HUB_HOME),
    },
  };
  for (const id of SITE_THEME_IDS) {
    const src = raw?.[id];
    if (!src || typeof src !== 'object') continue;
    const base = out[id] as SiteThemeConfig;
    out[id] = {
      ...base,
      key: id,
      name: typeof src.name === 'string' && src.name.trim() ? src.name.slice(0, 30) : base.name,
      short: typeof src.short === 'string' && src.short.trim() ? src.short.slice(0, 4) : base.short,
      home: typeof src.home === 'string' && src.home.startsWith('/') ? src.home : base.home,
      tagline: typeof src.tagline === 'string' ? src.tagline.slice(0, 80) : base.tagline,
      colorKey: VALID_COLORS.includes(src.colorKey) ? src.colorKey : base.colorKey,
      nav: Array.isArray(src.nav)
        ? src.nav
            .filter((n) => n && typeof n.to === 'string' && n.to.startsWith('/') && typeof n.label === 'string')
            .slice(0, 24)
            .map((n) => ({ to: n.to, label: n.label.slice(0, 10), icon: n.icon, visible: n.visible !== false }))
        : base.nav,
      pageKeys: Array.isArray(src.pageKeys)
        ? src.pageKeys.filter((k): k is string => typeof k === 'string').slice(0, 120)
        : base.pageKeys,
      ...(id === 'hub' ? { hideNavbar: src.hideNavbar === true, hubHome: normalizeHubHome(src.hubHome) } : {}),
    };
  }
  return out;
}
