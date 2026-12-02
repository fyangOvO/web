import { ref } from 'vue';
import { useSettings } from '../useSettings';
import { setLang, type SupportedLang } from '../useI18n';
import { showToast } from './adminToast';
import { loggedIn } from './useAdminCore';
import { is401 } from './useAdminData';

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
  };
}
