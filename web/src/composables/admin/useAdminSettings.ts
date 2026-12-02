import { ref, watch } from 'vue';
import type { AlbumLayout, AlbumPhotoSettings } from '../../api';
import { DEFAULT_ALBUM_LAYOUT, useSettings } from '../useSettings';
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

/** 分段按鈕的選中 / 未選中樣式 */
export function segClass(active: boolean): string {
  return active
    ? 'border-transparent text-white shadow-sm'
    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300';
}
export function segStyle(active: boolean): { background: string } | undefined {
  return active ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' } : undefined;
}

/** 表單副本：改動先存本地，點「保存配置」才寫回後台（模塊級單例） */
const albumLayoutForm = ref<AlbumLayout>({
  wall: { ...DEFAULT_ALBUM_LAYOUT.wall },
  photos: { ...DEFAULT_ALBUM_LAYOUT.photos },
});
const albumLayoutSaving = ref(false);
let albumLayoutWatched = false;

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
    companionEnabled,
    companionSkin,
    companionIdleAnim,
    companionIdleAnimImage,
    companionCustomImage,
    companionSays,
    siteFont,
    siteLanguage,
    navItems,
    albumLayout,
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

  async function toggleSetting(
    key: 'fancyButtons' | 'showCarousel' | 'carouselPaginate' | 'musicEnabled',
  ) {
    const map: Record<string, boolean> = {
      fancyButtons: fancyButtons.value,
      showCarousel: showCarousel.value,
      carouselPaginate: carouselPaginate.value,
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
    { value: 'custom', label: '自定义图片', icon: 'image', desc: '上传图案' },
  ] as const;

  /** 发光样式预设 */
  const GLOW_OPTIONS = [
    { value: 'none', label: '无发光', desc: '纯色扁平，性能最好' },
    { value: 'soft', label: '柔和余光', desc: '淡淡一层光晕，日常推荐' },
    { value: 'strong', label: '强光', desc: '明显光晕，夜里醒目' },
    { value: 'neon', label: '霓虹描边', desc: '描边 + 外发光，赛博感' },
  ] as const;

  async function setClickEffect(effect: 'hearts' | 'burst' | 'sparkle' | 'custom') {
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
    CLICK_EFFECT_OPTIONS,
    GLOW_OPTIONS,
    updateSettings,
    fancyButtons,
    showCarousel,
    carouselPaginate,
    carouselInterval,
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
    companionEnabled,
    companionSkin,
    companionIdleAnim,
    companionIdleAnimImage,
    companionCustomImage,
    companionSays,
    siteFont,
    siteLanguage,
    navItems,
    albumLayout,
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
    segClass,
    segStyle,
  };
}
