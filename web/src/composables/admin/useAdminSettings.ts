import { ref, watch } from 'vue';
import type { AlbumLayout, AlbumPhotoSettings, NotesLayout, SiteSettings, AdminPageLink, CompanionAction } from '../../api';
import { DEFAULT_ALBUM_LAYOUT, DEFAULT_NOTES_LAYOUT, useSettings } from '../useSettings';
import { DEFAULT_FX_BACKGROUNDS, resolveFxConfig, type FxBackgroundsConfig } from '../useBackgroundTemplates';
import {
  ADMIN_PAGE_CATALOG,
  DEFAULT_ADMIN_PAGE_LINKS,
  resolveAdminPageLinks,
} from '../useAdminPageLinks';
import {
  ADMIN_QUICK_LINKS,
  DEFAULT_ADMIN_QUICK_LINKS,
  resolveAdminQuickLinks,
} from './useAdminQuickLinks';
import { setLang, type SupportedLang } from '../useI18n';
import { showToast } from './adminToast';
import { loggedIn } from './useAdminCore';
import { is401 } from './useAdminData';

/* ---------------- 相冊版面配置（由 AdminAlbumPage 遷入） ---------------- */

/** 相冊牆擺放風格 */
export const WALL_LAYOUT_OPTIONS: { value: AlbumLayout['wall']['layout']; label: string; desc: string }[] = [
  { value: 'grid', label: '整齊網格', desc: '等高卡片整齊對齊，最規整' },
  { value: 'masonry', label: '瀑布流', desc: '卡片高度隨封面比例變化，錯落自然' },
  { value: 'tilt', label: '錯落貼牆', desc: '網格基礎上加輕微旋轉，像貼在牆上' },
];

/** 相冊內照片擺放風格 */
export const PHOTO_LAYOUT_OPTIONS: { value: AlbumLayout['photos']['layout']; label: string; desc: string }[] = [
  { value: 'masonry', label: '瀑布流', desc: '保留原圖比例，錯落排布' },
  { value: 'grid', label: '等寬網格', desc: '等寬排列，可統一裁剪比例' },
];

export const WALL_COL_OPTIONS: { value: AlbumLayout['wall']['columns']; label: string }[] = [
  { value: 'auto', label: '自適應' },
  { value: 2, label: '2 列' },
  { value: 3, label: '3 列' },
  { value: 4, label: '4 列' },
  { value: 5, label: '5 列' },
];

export const PHOTO_COL_OPTIONS: { value: AlbumLayout['photos']['columns']; label: string }[] = [
  { value: 'auto', label: '自適應' },
  { value: 2, label: '2 列' },
  { value: 3, label: '3 列' },
  { value: 4, label: '4 列' },
  { value: 5, label: '5 列' },
  { value: 6, label: '6 列' },
];

export const WALL_SIZE_OPTIONS: { value: AlbumLayout['wall']['size']; label: string }[] = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
];

export const PHOTO_GAP_OPTIONS: { value: AlbumLayout['photos']['gap']; label: string }[] = [
  { value: 'sm', label: '緊湊' },
  { value: 'md', label: '適中' },
  { value: 'lg', label: '寬鬆' },
];

export const PHOTO_RATIO_OPTIONS: { value: AlbumLayout['photos']['ratio']; label: string }[] = [
  { value: 'original', label: '原始比例' },
  { value: 'square', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
];

/** 照片版面快速預設：一鍵填入整套參數，仍可再單項微調。 */
export interface AlbumPhotoPreset {
  key: string;
  label: string;
  desc: string;
  settings: AlbumPhotoSettings;
}
export const ALBUM_PHOTO_PRESETS: AlbumPhotoPreset[] = [
  {
    key: 'waterfall',
    label: '瀑布流',
    desc: '保留原圖比例、錯落自然（系統默認）',
    settings: { layout: 'masonry', columns: 'auto', gap: 'md', ratio: 'original', rounded: true },
  },
  {
    key: 'classic',
    label: '經典網格',
    desc: '等寬 4:3、圓角、適中間距，最百搭',
    settings: { layout: 'grid', columns: 4, gap: 'md', ratio: '4:3', rounded: true },
  },
  {
    key: 'gallery',
    label: '大圖展示',
    desc: '2 列 16:9、無圓角，適合舞台大圖',
    settings: { layout: 'grid', columns: 2, gap: 'lg', ratio: '16:9', rounded: false },
  },
  {
    key: 'compact',
    label: '緊湊多列',
    desc: '6 列 1:1 方圖、小間距，適合大量照片',
    settings: { layout: 'grid', columns: 6, gap: 'sm', ratio: 'square', rounded: true },
  },
];

/** 當前參數是否與某個預設完全一致（用於高亮） */
export function isPresetActive(current: AlbumPhotoSettings, preset: AlbumPhotoPreset): boolean {
  return (
    current.layout === preset.settings.layout &&
    current.columns === preset.settings.columns &&
    current.gap === preset.settings.gap &&
    current.ratio === preset.settings.ratio &&
    current.rounded === preset.settings.rounded
  );
}

/** 表單副本：改動先存本地，點「保存配置」才寫回後台（模塊級單例） */
const albumLayoutForm = ref<AlbumLayout>({
  wall: { ...DEFAULT_ALBUM_LAYOUT.wall },
  photos: { ...DEFAULT_ALBUM_LAYOUT.photos },
});
const albumLayoutSaving = ref(false);
let albumLayoutWatched = false;

/** 图文笔记版面：同样先改表单，点「保存配置」才写入后台 */
const notesLayoutForm = ref<NotesLayout>({ ...DEFAULT_NOTES_LAYOUT });
const notesLayoutSaving = ref(false);
let notesLayoutWatched = false;

/** /fx 背景模板：先改本地表單，點保存才寫回後台 */
const fxBackgroundsForm = ref<FxBackgroundsConfig>({
  ...DEFAULT_FX_BACKGROUNDS,
  enabled: [...DEFAULT_FX_BACKGROUNDS.enabled],
});
const fxBackgroundsSaving = ref(false);
let fxBackgroundsWatched = false;

/** 前台页面导航：同样先改表单，点保存才写入站点设置 */
const adminPageLinksForm = ref<AdminPageLink[]>(resolveAdminPageLinks());
const adminPageLinksSaving = ref(false);
let adminPageLinksWatched = false;

/** 顶部「常用」概览卡：先改表单，点保存才写入站点设置 */
const adminQuickLinksForm = ref<string[]>(resolveAdminQuickLinks(DEFAULT_ADMIN_QUICK_LINKS));
const adminQuickLinksSaving = ref(false);
let adminQuickLinksWatched = false;

/**
 * 站点设置的后台写操作包装。
 * 所有 settings ref 直接透传 useSettings() 的单例，保证前台/后台看到同一份值。
 */
export function useAdminSettings() {
  const {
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
    updateSettings,
  } = useSettings();

  const settingsSaving = ref(false);

  /* ---------- 相冊版面配置：設定載入/保存後同步表單 ---------- */
  if (!albumLayoutWatched) {
    watch(
      () => albumLayout.value,
      (v) => {
        albumLayoutForm.value = { wall: { ...v.wall }, photos: { ...v.photos } };
      },
      { immediate: true },
    );
    albumLayoutWatched = true;
  }

  async function saveAlbumLayout() {
    if (albumLayoutSaving.value) return;
    albumLayoutSaving.value = true;
    try {
      await updateSettings({ albumLayout: albumLayoutForm.value });
      showToast('版面配置已保存，重新整理前台即可看到效果');
    } catch {
      showToast('保存失敗，請重試');
    } finally {
      albumLayoutSaving.value = false;
    }
  }

  function resetAlbumLayout() {
    albumLayoutForm.value = {
      wall: { ...DEFAULT_ALBUM_LAYOUT.wall },
      photos: { ...DEFAULT_ALBUM_LAYOUT.photos },
    };
  }

  /* ---------- 图文版面配置 ---------- */
  if (!notesLayoutWatched) {
    watch(
      () => notesLayout.value,
      (v) => { notesLayoutForm.value = { ...v }; },
      { immediate: true },
    );
    notesLayoutWatched = true;
  }

  async function saveNotesLayout() {
    if (notesLayoutSaving.value) return;
    notesLayoutSaving.value = true;
    try {
      await updateSettings({ notesLayout: notesLayoutForm.value });
      showToast('图文版面已保存，刷新前台即可看到效果');
    } catch {
      showToast('保存失败，请重试');
    } finally {
      notesLayoutSaving.value = false;
    }
  }

  function resetNotesLayout() {
    notesLayoutForm.value = { ...DEFAULT_NOTES_LAYOUT };
  }

  if (!fxBackgroundsWatched) {
    watch(
      () => fxBackgrounds.value,
      (v) => {
        fxBackgroundsForm.value = { enabled: [...v.enabled], interval: v.interval };
      },
      { immediate: true },
    );
    fxBackgroundsWatched = true;
  }

  /* ---------- 前台页面导航（后台侧栏入口） ---------- */
  if (!adminPageLinksWatched) {
    watch(
      () => adminPageLinks.value,
      (v) => { adminPageLinksForm.value = resolveAdminPageLinks(v).map((x) => ({ ...x })); },
      { immediate: true },
    );
    adminPageLinksWatched = true;
  }

  function toggleAdminPageLink(key: string) {
    adminPageLinksForm.value = adminPageLinksForm.value.map((item) =>
      item.key === key ? { ...item, enabled: !item.enabled } : { ...item },
    );
  }

  function toggleAdminPageHidden(key: string) {
    adminPageLinksForm.value = adminPageLinksForm.value.map((item) =>
      item.key === key ? { ...item, hidden: !item.hidden } : { ...item },
    );
  }

  function moveAdminPageLink(key: string, delta: number) {
    const list = adminPageLinksForm.value.map((x) => ({ ...x }));
    const i = list.findIndex((x) => x.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    adminPageLinksForm.value = list;
  }

  function updateAdminPageLink(key: string, patch: Partial<Pick<AdminPageLink, 'label' | 'icon' | 'path' | 'locked' | 'password'>>) {
    adminPageLinksForm.value = adminPageLinksForm.value.map((item) =>
      item.key === key ? { ...item, ...patch } : { ...item },
    );
  }

  function addAdminPageLink(label: string, path: string, icon: string): boolean {
    const name = String(label || '').trim().slice(0, 16);
    const href = String(path || '').trim();
    if (!name || !href.startsWith('/') || href.startsWith('//')) return false;
    if (adminPageLinksForm.value.length >= 40) return false;
    adminPageLinksForm.value = [
      ...adminPageLinksForm.value.map((x) => ({ ...x })),
      { key: `custom-${Date.now().toString(36)}`, label: name, icon: icon || 'link', path: href.slice(0, 120), enabled: true, hidden: false, locked: false, password: '' },
    ];
    return true;
  }

  function removeAdminPageLink(key: string) {
    if (ADMIN_PAGE_CATALOG.some((p) => p.key === key)) {
      showToast('登记页面只能停用，不能删除');
      return;
    }
    adminPageLinksForm.value = adminPageLinksForm.value.filter((x) => x.key !== key).map((x) => ({ ...x }));
  }

  function resetAdminPageLinks() {
    adminPageLinksForm.value = resolveAdminPageLinks(DEFAULT_ADMIN_PAGE_LINKS).map((x) => ({ ...x }));
  }

  async function saveAdminPageLinks() {
    if (adminPageLinksSaving.value) return;
    adminPageLinksSaving.value = true;
    try {
      const links = adminPageLinksForm.value.map((x) => ({ ...x }));
      // 两个开关互不干扰：后台可见性由 hidden 决定，不再写回旧的 videoHidden。
      await updateSettings({ adminPageLinks: links });
      showToast('页面导航已保存');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('保存失敗，請重試');
    } finally {
      adminPageLinksSaving.value = false;
    }
  }

  /* ---------- 顶部「常用」概览卡 ---------- */
  if (!adminQuickLinksWatched) {
    watch(
      () => adminQuickLinks.value,
      (v) => { adminQuickLinksForm.value = resolveAdminQuickLinks(v); },
      { immediate: true },
    );
    adminQuickLinksWatched = true;
  }

  function toggleAdminQuickLink(key: string) {
    adminQuickLinksForm.value = adminQuickLinksForm.value.includes(key)
      ? adminQuickLinksForm.value.filter((x) => x !== key)
      : [...adminQuickLinksForm.value, key].slice(0, 8);
  }

  function resetAdminQuickLinks() {
    adminQuickLinksForm.value = resolveAdminQuickLinks(DEFAULT_ADMIN_QUICK_LINKS);
  }

  async function saveAdminQuickLinks() {
    if (adminQuickLinksSaving.value) return;
    adminQuickLinksSaving.value = true;
    try {
      const keys = resolveAdminQuickLinks(adminQuickLinksForm.value);
      adminQuickLinksForm.value = keys;
      await updateSettings({ adminQuickLinks: keys });
      showToast('常用入口已保存');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('保存失敗，請重試');
    } finally {
      adminQuickLinksSaving.value = false;
    }
  }

  function toggleFxBackground(key: string) {
    const list = fxBackgroundsForm.value.enabled;
    if (list.includes(key)) {
      if (list.length === 1) {
        showToast('至少保留一個背景');
        return;
      }
      fxBackgroundsForm.value = { ...fxBackgroundsForm.value, enabled: list.filter((k) => k !== key) };
    } else {
      fxBackgroundsForm.value = { ...fxBackgroundsForm.value, enabled: [...list, key] };
    }
  }

  function moveFxBackground(key: string, delta: number) {
    const list = [...fxBackgroundsForm.value.enabled];
    const i = list.indexOf(key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    fxBackgroundsForm.value = { ...fxBackgroundsForm.value, enabled: list };
  }

  function resetFxBackgrounds() {
    fxBackgroundsForm.value = {
      ...DEFAULT_FX_BACKGROUNDS,
      enabled: [...DEFAULT_FX_BACKGROUNDS.enabled],
    };
  }

  async function saveFxBackgrounds() {
    if (fxBackgroundsSaving.value) return;
    fxBackgroundsSaving.value = true;
    try {
      await updateSettings({ fxBackgrounds: resolveFxConfig(fxBackgroundsForm.value) });
      showToast('/fx 背景模板已保存');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('保存失敗，請重試');
    } finally {
      fxBackgroundsSaving.value = false;
    }
  }

  async function toggleSetting(
    key: 'fancyButtons' | 'showCarousel' | 'carouselPaginate' | 'carouselShowKind' | 'musicEnabled',
  ) {
    const map: Record<string, boolean> = {
      fancyButtons: fancyButtons.value,
      showCarousel: showCarousel.value,
      carouselPaginate: carouselPaginate.value,
      carouselShowKind: carouselShowKind.value,
      musicEnabled: musicEnabled.value,
    };
    const value = !map[key];
    settingsSaving.value = true;
    try {
      await updateSettings({ [key]: value });
      showToast('设置已更新');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('设置保存失败');
    } finally {
      settingsSaving.value = false;
    }
  }

  /** 语言切换 */
  const languageOptions = [
    { key: 'zh-Hant' as SupportedLang, label: '繁體中文', flag: '🇹🇼' },
    { key: 'zh-Hans' as SupportedLang, label: '简体中文', flag: '🇨🇳' },
    { key: 'en' as SupportedLang, label: 'English', flag: '🇺🇸' },
  ];
  async function changeLanguage(lang: SupportedLang) {
    settingsSaving.value = true;
    try {
      await updateSettings({ siteLanguage: lang });
      setLang(lang);
      showToast('語言已切換');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('語言切換失敗');
    } finally {
      settingsSaving.value = false;
    }
  }

  const CLICK_EFFECT_OPTIONS = [
    { value: 'hearts', label: '爱心', icon: 'heart', desc: '柔和飘心' },
    { value: 'burst', label: '炸开圆点', icon: 'circle', desc: '四散弹开' },
    { value: 'sparkle', label: '星星', icon: 'star', desc: '向上迸射' },
    { value: 'firework', label: '烟花绽放', icon: 'zap', desc: '抛射弧线拖尾' },
    { value: 'petal', label: '飘落花瓣', icon: 'spark', desc: '翻面缓缓飘落' },
    { value: 'confetti', label: '庆祝彩带', icon: 'layers', desc: '旋转彩片飘洒' },
    { value: 'ripple', label: '涟漪光环', icon: 'circle-dot', desc: '扩散同心圆环' },
    { value: 'custom', label: '自定义图片', icon: 'image', desc: '上传图案' },
  ] as const;

  /** 发光样式预设 */
  const GLOW_OPTIONS = [
    { value: 'none', label: '无发光', desc: '纯色扁平，性能最好' },
    { value: 'soft', label: '柔和余光', desc: '淡淡一层光晕，日常推荐' },
    { value: 'strong', label: '强光', desc: '明显光晕，夜里醒目' },
    { value: 'neon', label: '霓虹描边', desc: '描边 + 外发光，赛博感' },
  ] as const;

  async function setClickEffect(effect: SiteSettings['clickEffect']) {
    settingsSaving.value = true;
    try {
      const payload: Record<string, unknown> = { clickEffect: effect };
      if (effect !== 'custom') payload.customClickImage = '';
      await updateSettings(payload as any);
      showToast('点击效果已更新');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('设置保存失败');
    } finally {
      settingsSaving.value = false;
    }
  }

  /** 点击效果参数的统一保存入口（避免每个滑块写一遍 try/catch） */
  async function saveClickOption(payload: Record<string, unknown>, tip = '点击效果已更新') {
    settingsSaving.value = true;
    try {
      await updateSettings(payload as any);
      showToast(tip);
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('设置保存失败');
    } finally {
      settingsSaving.value = false;
    }
  }

  /** 点击效果总开关：与音乐/看板娘开关同一套写法 */
  async function toggleClickEffect(next: boolean) {
    settingsSaving.value = true;
    try {
      await updateSettings({ clickEffectEnabled: next } as any);
      showToast(next ? '点击效果已开启' : '点击效果已关闭');
    } catch (e) {
      if (is401(e)) {
        loggedIn.value = false;
        return;
      }
      showToast('设置保存失败');
    } finally {
      settingsSaving.value = false;
    }
  }

  async function handleClickImageUpload(file: File) {
    if (!file.type.startsWith('image/')) {
      showToast('请上传图片文件');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('图片不能超过 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      settingsSaving.value = true;
      try {
        await updateSettings({ customClickImage: reader.result as string, clickEffect: 'custom' });
        showToast('自定义图片已设置');
      } catch (e) {
        if (is401(e)) {
          loggedIn.value = false;
          return;
        }
        showToast('上传失败');
      } finally {
        settingsSaving.value = false;
      }
    };
    reader.readAsDataURL(file);
  }

  /* ---------- 音乐皮肤 / 看板娘 helpers ---------- */
  async function handleMusicSkinUpload(file: File) {
    if (!file.type.startsWith('image/')) {
      showToast('请上传图片');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('图片不能超过 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateSettings({ musicSkinBg: reader.result as string });
    reader.readAsDataURL(file);
  }

  async function handleCompanionImageUpload(file: File) {
    if (!file.type.startsWith('image/')) {
      showToast('請上傳圖片文件');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('圖片不能超過 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await updateSettings({ companionCustomImage: reader.result as string, companionSkin: 'custom' });
        showToast('自定義看板娘已更新');
      } catch {
        showToast('上傳失敗');
      }
    };
    reader.readAsDataURL(file);
  }

  async function clearCompanionImage() {
    try {
      await updateSettings({ companionCustomImage: '', companionSkin: 'default' });
      showToast('已恢復預設造型');
    } catch {
      showToast('操作失敗');
    }
  }

  async function handleCompanionIdleImageUpload(file: File) {
    if (!file.type.startsWith('image/')) {
      showToast('請上傳圖片文件');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('動圖不能超過 8MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await updateSettings({ companionIdleAnimImage: reader.result as string, companionIdleAnim: 'custom' });
        showToast('自定義待機動圖已設置');
      } catch {
        showToast('上傳失敗');
      }
    };
    reader.readAsDataURL(file);
  }

  async function clearCompanionIdleImage() {
    try {
      await updateSettings({ companionIdleAnimImage: '', companionIdleAnim: 'bob' });
      showToast('已恢復預設待機動畫');
    } catch {
      showToast('操作失敗');
    }
  }

  async function saveCompanionSays(input: HTMLTextAreaElement) {
    const arr = input.value
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (arr.length > 30) {
      showToast('最多 30 條');
      return;
    }
    try {
      await updateSettings({ companionSays: arr });
      showToast('語氣泡已保存');
    } catch {
      showToast('保存失敗');
    }
  }

  /** 保存某角色的动作组（其余角色配置原样保留） */
  async function saveCompanionActions(skinKey: string, actions: CompanionAction[]) {
    try {
      await updateSettings({
        companionActionConfigs: { ...companionActionConfigs.value, [skinKey]: actions },
      } as any);
      showToast('動作組已保存');
    } catch {
      showToast('保存失敗');
    }
  }

  /** 后台「删除」内置造型：实际是从选择器隐藏，已保存为该造型的用户不受影响 */
  async function toggleCompanionStyleHidden(key: string) {
    const set = new Set(companionHiddenStyles.value);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    try {
      await updateSettings({ companionHiddenStyles: [...set] } as any);
      showToast(set.has(key) ? '造型已移除' : '造型已恢復');
    } catch {
      showToast('操作失敗');
    }
  }

  async function restoreCompanionStyles() {
    try {
      await updateSettings({ companionHiddenStyles: [] } as any);
      showToast('已恢復全部造型');
    } catch {
      showToast('操作失敗');
    }
  }

  /** 视频入口隐藏开关：隐藏后前台导航/页脚/后台侧栏不再出现，直链仍可访问。 */
  async function saveVideoHidden(hidden: boolean) {
    try {
      await updateSettings({ videoHidden: hidden });
      adminPageLinksForm.value = adminPageLinksForm.value.map((item) =>
        item.key === 'video' ? { ...item, hidden } : { ...item },
      );
      showToast(hidden ? '视频入口已隐藏（直链仍可访问）' : '视频入口已显示');
    } catch {
      showToast('保存失败');
    }
  }

  return {
    settingsSaving,
    toggleSetting,
    languageOptions,
    changeLanguage,
    setClickEffect,
    saveClickOption,
    toggleClickEffect,
    handleClickImageUpload,
    handleMusicSkinUpload,
    handleCompanionImageUpload,
    clearCompanionImage,
    handleCompanionIdleImageUpload,
    clearCompanionIdleImage,
    saveCompanionSays,
    saveCompanionActions,
    toggleCompanionStyleHidden,
    restoreCompanionStyles,
    CLICK_EFFECT_OPTIONS,
    GLOW_OPTIONS,
    updateSettings,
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
    /* 视频入口隐藏开关 */
    saveVideoHidden,
    /* /fx 背景模板配置 */
    fxBackgroundsForm,
    fxBackgroundsSaving,
    saveFxBackgrounds,
    resetFxBackgrounds,
    toggleFxBackground,
    moveFxBackground,
    /* 前台页面导航 */
    adminPageLinksForm,
    adminPageLinksSaving,
    saveAdminPageLinks,
    resetAdminPageLinks,
    toggleAdminPageLink,
    toggleAdminPageHidden,
    moveAdminPageLink,
    updateAdminPageLink,
    addAdminPageLink,
    removeAdminPageLink,
    /* 顶部常用概览卡 */
    ADMIN_QUICK_LINKS,
    adminQuickLinksForm,
    adminQuickLinksSaving,
    toggleAdminQuickLink,
    resetAdminQuickLinks,
    saveAdminQuickLinks,
    /* 相冊版面配置 */
    albumLayoutForm,
    albumLayoutSaving,
    saveAlbumLayout,
    resetAlbumLayout,
    WALL_LAYOUT_OPTIONS,
    PHOTO_LAYOUT_OPTIONS,
    WALL_COL_OPTIONS,
    PHOTO_COL_OPTIONS,
    WALL_SIZE_OPTIONS,
    PHOTO_GAP_OPTIONS,
    PHOTO_RATIO_OPTIONS,
    /* 图文版面配置 */
    notesLayoutForm,
    notesLayoutSaving,
    saveNotesLayout,
    resetNotesLayout,
  };
}
