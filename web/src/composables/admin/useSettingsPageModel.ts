import { computed, ref, watch } from 'vue';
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
import {
  COMPANION_STYLES,
  hasCompanionActions,
  resolveCompanionActions,
  resolveCompanionStyleUrl,
  type CompanionAction,
} from '../useCompanionStyles';
import { FONT_PRESETS } from '../useFontLoader';
import { showToast } from './adminToast';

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

  /* ---- 看板娘动作组：后台可编辑的动作列表 ---- */
  const actionSkinKey = computed(() => settings.companionSkin.value);
  const companionHasActions = computed(() => hasCompanionActions(actionSkinKey.value));
  /** 当前角色的动作编辑草稿（深拷贝，点保存才写入 settings） */
  const actionForm = ref<CompanionAction[]>([]);
  function reloadActionForm() {
    actionForm.value = resolveCompanionActions(actionSkinKey.value, settings.companionActionConfigs.value);
  }
  watch([actionSkinKey, settings.companionActionConfigs], reloadActionForm, { immediate: true });

  function addCompanionAction() {
    const n = actionForm.value.length + 1;
    actionForm.value = [
      ...actionForm.value.map((a) => ({ ...a })),
      { key: `custom-${Date.now().toString(36)}`, label: `動作${n}`, image: '', bubble: '', enabled: true },
    ];
  }
  function removeCompanionAction(key: string) {
    actionForm.value = actionForm.value.filter((a) => a.key !== key).map((a) => ({ ...a }));
  }
  function moveCompanionAction(key: string, delta: number) {
    const list = actionForm.value.map((a) => ({ ...a }));
    const i = list.findIndex((a) => a.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    actionForm.value = list;
  }
  /** 上传动图：转 data URL 存进草稿（≤8MB，与自定义待机图一致） */
  function uploadCompanionActionImage(key: string, file: File, onDone?: (ok: boolean, msg: string) => void) {
    if (!file.type.startsWith('image/')) return onDone?.(false, '請上傳圖片文件');
    if (file.size > 8 * 1024 * 1024) return onDone?.(false, '動圖不能超過 8MB');
    const reader = new FileReader();
    reader.onload = () => {
      actionForm.value = actionForm.value.map((a) =>
        a.key === key ? { ...a, image: reader.result as string } : { ...a },
      );
      showToast('圖片已載入，別忘了保存動作組');
      onDone?.(true, '圖片已載入，別忘了保存');
    };
    reader.readAsDataURL(file);
  }
  async function submitCompanionActions() {
    const valid = actionForm.value.filter((a) => a.label.trim()).map((a) => ({
      ...a,
      label: a.label.trim().slice(0, 16),
      bubble: a.bubble.trim().slice(0, 80),
    }));
    if (!valid.length) {
      showToast('至少保留一個動作');
      return;
    }
    await settings.saveCompanionActions(actionSkinKey.value, valid);
  }

  /** 造型选择器：隐藏掉后台删除的内置项 */
  const visibleCompanionSkins = computed(() =>
    COMPANION_SKINS.filter((s) => !settings.companionHiddenStyles.value.includes(s.key)),
  );
  const visibleCompanionStyles = computed(() =>
    COMPANION_STYLES.filter((s) => !settings.companionHiddenStyles.value.includes(s.key)),
  );
  const hiddenCompanionStyleLabels = computed(() => {
    const hidden = new Set(settings.companionHiddenStyles.value);
    return [
      ...COMPANION_SKINS.filter((s) => hidden.has(s.key)).map((s) => s.label),
      ...COMPANION_STYLES.filter((s) => hidden.has(s.key)).map((s) => s.label),
    ];
  });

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
    saveCompanionActions: settings.saveCompanionActions,
    toggleCompanionStyleHidden: settings.toggleCompanionStyleHidden,
    restoreCompanionStyles: settings.restoreCompanionStyles,
    companionActionConfigs: settings.companionActionConfigs,
    companionHiddenStyles: settings.companionHiddenStyles,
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
    /* 看板娘动作组 + 造型删除 */
    companionHasActions,
    actionForm,
    addCompanionAction,
    removeCompanionAction,
    moveCompanionAction,
    uploadCompanionActionImage,
    submitCompanionActions,
    visibleCompanionSkins,
    visibleCompanionStyles,
    hiddenCompanionStyleLabels,
    FONT_PRESETS,
    AppIcon,
    ToggleSwitch,
  };
}
