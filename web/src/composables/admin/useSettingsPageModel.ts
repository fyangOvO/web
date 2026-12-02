import { computed } from 'vue';
import {
  BACKGROUND_TEMPLATES,
  SITE_BACKGROUND_OPTIONS,
  getBackgroundTemplate,
} from '../useBackgroundTemplates';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import { useAdminSettings } from './useAdminSettings';
import { MUSIC_SKINS } from '../useMusicSkin';
import { COMPANION_SKINS, getCompanionSkin } from '../useCompanionSkin';
import { COMPANION_STYLES, resolveCompanionStyleUrl } from '../useCompanionStyles';
import { FONT_PRESETS } from '../useFontLoader';

/**
 * 拆分后的各设置页共用同一份状态模型。
 * useAdminSettings 本身是模块级单例，多个页面各自调用不会互相覆盖。
 */
export function useSettingsPageModel() {
  const settings = useAdminSettings();
  const currentBg = computed(
    () =>
      SITE_BACKGROUND_OPTIONS.find((b) => b.key === settings.backgroundType.value) ||
      SITE_BACKGROUND_OPTIONS[0],
  );
  const ActiveBgPreview = computed(
    () => getBackgroundTemplate(settings.backgroundType.value)?.component ?? null,
  );
  const enabledFxTemplates = computed(() =>
    settings.fxBackgroundsForm.value.enabled
      .map((key) => BACKGROUND_TEMPLATES.find((t) => t.key === key))
      .filter((t): t is (typeof BACKGROUND_TEMPLATES)[number] => !!t),
  );
  const disabledFxTemplates = computed(() =>
    BACKGROUND_TEMPLATES.filter((t) => !settings.fxBackgroundsForm.value.enabled.includes(t.key)),
  );
  return {
    BACKGROUND_OPTIONS: SITE_BACKGROUND_OPTIONS,
    enabledFxTemplates,
    disabledFxTemplates,
    currentBg,
    ActiveBgPreview,
    settingsSaving: settings.settingsSaving,
    toggleSetting: settings.toggleSetting,
    languageOptions: settings.languageOptions,
    changeLanguage: settings.changeLanguage,
    CLICK_EFFECT_OPTIONS: settings.CLICK_EFFECT_OPTIONS,
    GLOW_OPTIONS: settings.GLOW_OPTIONS,
    setClickEffect: settings.setClickEffect,
    saveClickOption: settings.saveClickOption,
    toggleClickEffect: settings.toggleClickEffect,
    handleClickImageUpload: settings.handleClickImageUpload,
    handleMusicSkinUpload: settings.handleMusicSkinUpload,
    handleCompanionImageUpload: settings.handleCompanionImageUpload,
    clearCompanionImage: settings.clearCompanionImage,
    handleCompanionIdleImageUpload: settings.handleCompanionIdleImageUpload,
    clearCompanionIdleImage: settings.clearCompanionIdleImage,
    saveCompanionSays: settings.saveCompanionSays,
    updateSettings: settings.updateSettings,
    fancyButtons: settings.fancyButtons,
    clickEffectEnabled: settings.clickEffectEnabled,
    clickEffect: settings.clickEffect,
    customClickImage: settings.customClickImage,
    clickEffectSize: settings.clickEffectSize,
    clickEffectGlow: settings.clickEffectGlow,
    clickEffectGlowIntensity: settings.clickEffectGlowIntensity,
    clickEffectMulticolor: settings.clickEffectMulticolor,
    musicEnabled: settings.musicEnabled,
    musicSkin: settings.musicSkin,
    musicSkinBg: settings.musicSkinBg,
    musicSkinOpacity: settings.musicSkinOpacity,
    musicSkinBlur: settings.musicSkinBlur,
    backgroundType: settings.backgroundType,
    /* /fx 背景模板 */
    fxBackgroundsForm: settings.fxBackgroundsForm,
    fxBackgroundsSaving: settings.fxBackgroundsSaving,
    saveFxBackgrounds: settings.saveFxBackgrounds,
    resetFxBackgrounds: settings.resetFxBackgrounds,
    toggleFxBackground: settings.toggleFxBackground,
    moveFxBackground: settings.moveFxBackground,
    companionEnabled: settings.companionEnabled,
    companionSkin: settings.companionSkin,
    companionIdleAnim: settings.companionIdleAnim,
    companionIdleAnimImage: settings.companionIdleAnimImage,
    companionCustomImage: settings.companionCustomImage,
    companionSays: settings.companionSays,
    siteFont: settings.siteFont,
    siteLanguage: settings.siteLanguage,
    /* 相冊版面配置 */
    albumLayoutForm: settings.albumLayoutForm,
    albumLayoutSaving: settings.albumLayoutSaving,
    saveAlbumLayout: settings.saveAlbumLayout,
    resetAlbumLayout: settings.resetAlbumLayout,
    WALL_LAYOUT_OPTIONS: settings.WALL_LAYOUT_OPTIONS,
    PHOTO_LAYOUT_OPTIONS: settings.PHOTO_LAYOUT_OPTIONS,
    WALL_COL_OPTIONS: settings.WALL_COL_OPTIONS,
    PHOTO_COL_OPTIONS: settings.PHOTO_COL_OPTIONS,
    WALL_SIZE_OPTIONS: settings.WALL_SIZE_OPTIONS,
    PHOTO_GAP_OPTIONS: settings.PHOTO_GAP_OPTIONS,
    PHOTO_RATIO_OPTIONS: settings.PHOTO_RATIO_OPTIONS,
    UiSegmented,
    MUSIC_SKINS,
    COMPANION_SKINS,
    getCompanionSkin,
    COMPANION_STYLES,
    resolveCompanionStyleUrl,
    FONT_PRESETS,
    AppIcon,
    ToggleSwitch,
  };
}
