import { computed, ref } from 'vue';
import type { SiteThemeConfig, SiteThemeId, ThemeNavItem } from '../api';
import { SITE_THEME_META, DEFAULT_THEMES_CONFIG } from './siteThemesConfig';
import { useSettings } from './useSettings';

/**
 * 双站点主题外壳：
 * - personal 个人网站（原有网址 / 导航 / 配置原样保留）
 * - hub      娱乐中心（小说/漫画/视频/短剧/直播，大气简单）
 *
 * 只切换「外壳」：Logo / 导航 / 首页 / 配色 / 页脚 / 悬浮组件。页面网址不变，
 * 进入娱乐类页面时自动套用 hub 外壳。配置来自 useSettings().themeConfig（与后台同源）。
 */

/** 娱乐类路径前缀：进入这些页面自动切到 hub 外壳 */
const HUB_PATH_PREFIXES = [
  '/hub', '/favorites', '/novel', '/manga', '/video', '/resources', '/parse', '/anime',
  '/shortdrama', '/orange-drama', '/huangguo-drama', '/live', '/games', '/hub-links',
];

const { themeConfig } = useSettings();

const active = ref<SiteThemeId>('personal');

function isThemeId(v: unknown): v is SiteThemeId {
  return v === 'personal' || v === 'hub';
}

function persist(id: SiteThemeId) {
  try { localStorage.setItem('site-theme', id); } catch { /* ignore */ }
}

function restore(): SiteThemeId {
  try {
    const saved = localStorage.getItem('site-theme');
    return isThemeId(saved) ? saved : 'personal';
  } catch { return 'personal'; }
}

/** 当前完整配置（后台配置优先，缺失回退默认） */
const config = computed(() => themeConfig.value ?? DEFAULT_THEMES_CONFIG);
const current = computed<SiteThemeConfig>(() => config.value[active.value] ?? DEFAULT_THEMES_CONFIG[active.value]);
const isHub = computed(() => active.value === 'hub');

function setActive(id: SiteThemeId) {
  if (!isThemeId(id)) return;
  active.value = id;
  persist(id);
}

function toggle() {
  setActive(active.value === 'personal' ? 'hub' : 'personal');
}

/** 按路径推断外壳；null 表示中性（后台不套外壳，沿用当前） */
function themeForPath(path: string): SiteThemeId | null {
  if (path.startsWith('/admin')) return null;
  for (const prefix of HUB_PATH_PREFIXES) {
    if (path === prefix || path.startsWith(prefix + '/')) return 'hub';
  }
  return 'personal';
}

/** 路由变化时自动同步外壳（用户主动切换后在同一主题内跳转不会被打断） */
function syncFromPath(path: string) {
  const inferred = themeForPath(path);
  if (inferred && inferred !== active.value) setActive(inferred);
}

/** 当前主题导航项 */
function navItems(): ThemeNavItem[] {
  return current.value.nav?.length ? current.value.nav : DEFAULT_THEMES_CONFIG[active.value].nav;
}

export function useSiteThemes() {
  return {
    config,
    active,
    current,
    isHub,
    SITE_THEME_META,
    setActive,
    toggle,
    syncFromPath,
    themeForPath,
    navItems,
    /** 初始化：恢复上次选择 */
    init() {
      active.value = restore();
    },
  };
}
