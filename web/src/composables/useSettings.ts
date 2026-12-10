import { ref } from 'vue';
import { getSettings, adminUpdateSettings, type SiteSettings, type AlbumLayout, type NotesLayout, type AdminPageLink, type CustomSource, type ThemesConfig } from '../api';
import { DEFAULT_THEMES_CONFIG, normalizeThemesConfig } from './siteThemesConfig';
import { DEFAULT_FX_BACKGROUNDS, resolveFxConfig, type FxBackgroundsConfig } from './useBackgroundTemplates';
import { resolveAdminPageLinks } from './useAdminPageLinks';
import { DEFAULT_ADMIN_QUICK_LINKS, resolveAdminQuickLinks } from './admin/useAdminQuickLinks';

/** 相冊版面配置默認值（與後端 DEFAULT_ALBUM_LAYOUT 保持一致） */
export const DEFAULT_ALBUM_LAYOUT: AlbumLayout = {
  wall: { layout: 'tilt', columns: 'auto', size: 'md', tilt: 4, showCount: true, showDesc: true },
  photos: { layout: 'masonry', columns: 'auto', gap: 'md', ratio: 'original', rounded: true },
};

/** 图文版面默认值（与后端 DEFAULT_NOTES_LAYOUT 保持一致） */
export const DEFAULT_NOTES_LAYOUT: NotesLayout = {
  layout: 'masonry',
  columns: 'auto',
  gap: 'md',
  ratio: 'original',
  showAuthor: true,
  showLikes: true,
  showDate: false,
};

// 模块级单例状态（所有组件共享同一份）
/** 自定义来源（正版平台搜索地址模板） */
const customSources = ref<CustomSource[]>([]);
const fancyButtons = ref(false);
const showCarousel = ref(true);
const carouselPaginate = ref(true);
const carouselInterval = ref(5000);
/** 輪播左上角分類標籤總開關（後台可統一關閉，單張仍可單獨覆蓋） */
const carouselShowKind = ref(true);
const clickEffectEnabled = ref(true);
const clickEffect = ref<SiteSettings['clickEffect']>('hearts');
const customClickImage = ref('');
const clickEffectSize = ref(1);
const clickEffectGlow = ref<SiteSettings['clickEffectGlow']>('soft');
const clickEffectGlowIntensity = ref(60);
const clickEffectMulticolor = ref(true);
const musicEnabled = ref(true);
const musicSkin = ref<SiteSettings['musicSkin']>('default');
const musicSkinBg = ref('');
const musicSkinOpacity = ref(85);
const musicSkinBlur = ref(12);
const backgroundType = ref('aurora');
// /fx 备用首页背景模板
const fxBackgrounds = ref<FxBackgroundsConfig>({ ...DEFAULT_FX_BACKGROUNDS, enabled: [...DEFAULT_FX_BACKGROUNDS.enabled] });
// 后台侧栏的前台页面入口（登记表里新增的页面会自动补齐）
const adminPageLinks = ref<AdminPageLink[]>(resolveAdminPageLinks());
// 后台顶部「常用」概览卡（可配置，允许空数组）
const adminQuickLinks = ref<string[]>(resolveAdminQuickLinks(DEFAULT_ADMIN_QUICK_LINKS));
// 视频站入口隐藏开关：隐藏后各处导航不展示，直链仍可访问（口子）
const videoHidden = ref(false);
// 看板娘
const companionEnabled = ref(true);
const companionSkin = ref<SiteSettings['companionSkin']>('default');
const companionIdleAnim = ref<SiteSettings['companionIdleAnim']>('bob');
const companionIdleAnimImage = ref('');
const companionCustomImage = ref('');
const companionSays = ref<string[]>([]);
const companionActionConfigs = ref<Record<string, import('../api').CompanionAction[]>>({});
const companionHiddenStyles = ref<string[]>([]);
const siteFont = ref('default');
const siteLanguage = ref<'zh-Hant' | 'zh-Hans' | 'en'>('zh-Hant');
const navItems = ref<{ to: string; label: string; icon?: string; hidden?: boolean }[]>([]);
// 相冊版面配置（相冊牆 + 相冊內照片）
const albumLayout = ref<AlbumLayout>({
  wall: { ...DEFAULT_ALBUM_LAYOUT.wall },
  photos: { ...DEFAULT_ALBUM_LAYOUT.photos },
});
const notesLayout = ref<NotesLayout>({ ...DEFAULT_NOTES_LAYOUT });
// 双站点主题配置（个人网站 / 娱乐中心）
const themeConfig = ref<ThemesConfig>(normalizeThemesConfig(DEFAULT_THEMES_CONFIG));
const loaded = ref(false);
/** 首次加载期间的并发调用复用同一个请求，避免守卫与 App 各拉一次设置 */
let settingsInFlight: Promise<void> | null = null;

async function doFetchSettings() {
  try {
    const data = await getSettings();
    customSources.value = Array.isArray(data.customSources) ? data.customSources : [];
    fancyButtons.value = data.fancyButtons;
    showCarousel.value = data.showCarousel;
    carouselPaginate.value = data.carouselPaginate ?? true;
    carouselInterval.value = data.carouselInterval ?? 5000;
    carouselShowKind.value = data.carouselShowKind !== false;
    clickEffectEnabled.value = data.clickEffectEnabled !== false;
    clickEffect.value = data.clickEffect || 'hearts';
    customClickImage.value = data.customClickImage || '';
    clickEffectSize.value = typeof data.clickEffectSize === 'number' ? data.clickEffectSize : 1;
    clickEffectGlow.value = data.clickEffectGlow || 'soft';
    clickEffectGlowIntensity.value =
      typeof data.clickEffectGlowIntensity === 'number' ? data.clickEffectGlowIntensity : 60;
    clickEffectMulticolor.value = data.clickEffectMulticolor !== false;
    musicEnabled.value = data.musicEnabled ?? true;
    musicSkin.value = data.musicSkin || 'default';
    musicSkinBg.value = data.musicSkinBg || '';
    musicSkinOpacity.value = typeof data.musicSkinOpacity === 'number' ? data.musicSkinOpacity : 85;
    musicSkinBlur.value = typeof data.musicSkinBlur === 'number' ? data.musicSkinBlur : 12;
    backgroundType.value = data.backgroundType || 'aurora';
    fxBackgrounds.value = resolveFxConfig(data.fxBackgrounds);
    adminPageLinks.value = resolveAdminPageLinks(data.adminPageLinks);
    adminQuickLinks.value = resolveAdminQuickLinks(data.adminQuickLinks);
    videoHidden.value = data.videoHidden === true;
    companionEnabled.value = data.companionEnabled !== false;
    companionSkin.value = data.companionSkin || 'default';
    companionIdleAnim.value = data.companionIdleAnim || 'bob';
    companionIdleAnimImage.value = data.companionIdleAnimImage || '';
    companionCustomImage.value = data.companionCustomImage || '';
    companionSays.value = Array.isArray(data.companionSays) ? data.companionSays : [];
    companionActionConfigs.value = data.companionActionConfigs || {};
    companionHiddenStyles.value = Array.isArray(data.companionHiddenStyles) ? data.companionHiddenStyles : [];
    siteFont.value = data.siteFont || 'default';
    siteLanguage.value = ['zh-Hant', 'zh-Hans', 'en'].includes(data.siteLanguage) ? data.siteLanguage : 'zh-Hant';
    navItems.value = Array.isArray(data.navItems) ? data.navItems : [];
    if (data.albumLayout) {
      albumLayout.value = {
        wall: { ...DEFAULT_ALBUM_LAYOUT.wall, ...data.albumLayout.wall },
        photos: { ...DEFAULT_ALBUM_LAYOUT.photos, ...data.albumLayout.photos },
      };
    }
    notesLayout.value = { ...DEFAULT_NOTES_LAYOUT, ...(data.notesLayout || {}) };
    themeConfig.value = normalizeThemesConfig(data.themeConfig);
  } catch {
    /* 默认值 */
  } finally {
    loaded.value = true;
  }
}

function fetchSettings(): Promise<void> {
  if (loaded.value) return Promise.resolve();
  if (!settingsInFlight) {
    settingsInFlight = doFetchSettings().finally(() => { settingsInFlight = null; });
  }
  return settingsInFlight;
}

async function updateSettings(payload: Partial<SiteSettings>) {
  await adminUpdateSettings(payload);
  if (Array.isArray(payload.customSources)) customSources.value = payload.customSources;
  if (typeof payload.fancyButtons === 'boolean') fancyButtons.value = payload.fancyButtons;
  if (typeof payload.showCarousel === 'boolean') showCarousel.value = payload.showCarousel;
  if (typeof payload.carouselPaginate === 'boolean') carouselPaginate.value = payload.carouselPaginate;
  if (typeof payload.carouselInterval === 'number') carouselInterval.value = payload.carouselInterval;
  if (typeof payload.carouselShowKind === 'boolean') carouselShowKind.value = payload.carouselShowKind;
  if (typeof payload.clickEffectEnabled === 'boolean') clickEffectEnabled.value = payload.clickEffectEnabled;
  if (payload.clickEffect) clickEffect.value = payload.clickEffect;
  if (typeof payload.customClickImage === 'string') customClickImage.value = payload.customClickImage;
  if (typeof payload.clickEffectSize === 'number') clickEffectSize.value = payload.clickEffectSize;
  if (payload.clickEffectGlow) clickEffectGlow.value = payload.clickEffectGlow;
  if (typeof payload.clickEffectGlowIntensity === 'number') {
    clickEffectGlowIntensity.value = payload.clickEffectGlowIntensity;
  }
  if (typeof payload.clickEffectMulticolor === 'boolean') {
    clickEffectMulticolor.value = payload.clickEffectMulticolor;
  }
  if (typeof payload.musicEnabled === 'boolean') musicEnabled.value = payload.musicEnabled;
  if (payload.musicSkin) musicSkin.value = payload.musicSkin;
  if (typeof payload.musicSkinBg === 'string') musicSkinBg.value = payload.musicSkinBg;
  if (typeof payload.musicSkinOpacity === 'number') musicSkinOpacity.value = payload.musicSkinOpacity;
  if (typeof payload.musicSkinBlur === 'number') musicSkinBlur.value = payload.musicSkinBlur;
  if (payload.backgroundType) backgroundType.value = payload.backgroundType;
  if (payload.fxBackgrounds) fxBackgrounds.value = resolveFxConfig(payload.fxBackgrounds);
  if (Array.isArray(payload.adminPageLinks)) adminPageLinks.value = resolveAdminPageLinks(payload.adminPageLinks);
  if (Array.isArray(payload.adminQuickLinks)) adminQuickLinks.value = resolveAdminQuickLinks(payload.adminQuickLinks);
  if (typeof payload.videoHidden === 'boolean') videoHidden.value = payload.videoHidden;
  if (typeof payload.companionEnabled === 'boolean') companionEnabled.value = payload.companionEnabled;
  if (payload.companionSkin) companionSkin.value = payload.companionSkin;
  if (payload.companionIdleAnim) companionIdleAnim.value = payload.companionIdleAnim;
  if (typeof payload.companionIdleAnimImage === 'string') companionIdleAnimImage.value = payload.companionIdleAnimImage;
  if (typeof payload.companionCustomImage === 'string') companionCustomImage.value = payload.companionCustomImage;
  if (Array.isArray(payload.companionSays)) companionSays.value = payload.companionSays;
  if (payload.companionActionConfigs && typeof payload.companionActionConfigs === 'object') {
    companionActionConfigs.value = payload.companionActionConfigs;
  }
  if (Array.isArray(payload.companionHiddenStyles)) companionHiddenStyles.value = payload.companionHiddenStyles;
  if (typeof payload.siteFont === 'string') siteFont.value = payload.siteFont;
  if (payload.siteLanguage === 'zh-Hant' || payload.siteLanguage === 'zh-Hans' || payload.siteLanguage === 'en') {
    siteLanguage.value = payload.siteLanguage;
  }
  if (Array.isArray(payload.navItems)) navItems.value = payload.navItems;
  if (payload.albumLayout) {
    albumLayout.value = {
      wall: { ...DEFAULT_ALBUM_LAYOUT.wall, ...payload.albumLayout.wall },
      photos: { ...DEFAULT_ALBUM_LAYOUT.photos, ...payload.albumLayout.photos },
    };
  }
  if (payload.notesLayout) {
    notesLayout.value = { ...DEFAULT_NOTES_LAYOUT, ...payload.notesLayout };
  }
  if (payload.themeConfig) themeConfig.value = normalizeThemesConfig(payload.themeConfig);
}

/** 后台保存双主题配置 */
async function saveThemeConfig(next: ThemesConfig) {
  const normalized = normalizeThemesConfig(next);
  await updateSettings({ themeConfig: normalized });
  themeConfig.value = normalized;
}

export function useSettings() {
  if (!loaded.value) fetchSettings();
  return {
    customSources,
    fancyButtons,
    showCarousel,
    carouselPaginate,
    carouselInterval,
    carouselShowKind,
    clickEffectEnabled,
    clickEffect,
    customClickImage,
    clickEffectSize,
    clickEffectGlow,
    clickEffectGlowIntensity,
    clickEffectMulticolor,
    musicEnabled,
    musicSkin,
    musicSkinBg,
    musicSkinOpacity,
    musicSkinBlur,
    backgroundType,
    fxBackgrounds,
    adminPageLinks,
    adminQuickLinks,
    videoHidden,
    companionEnabled,
    companionSkin,
    companionIdleAnim,
    companionIdleAnimImage,
    companionCustomImage,
    companionSays,
    companionActionConfigs,
    companionHiddenStyles,
    siteFont,
    siteLanguage,
    navItems,
    albumLayout,
    notesLayout,
    themeConfig,
    loaded,
    fetchSettings,
    updateSettings,
    saveThemeConfig,
  };
}
