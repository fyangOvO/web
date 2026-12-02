<script lang="ts">
import { computed, defineComponent } from 'vue';
import type { AlbumLayout } from '../../api';
import {
  BACKGROUND_TEMPLATES,
  SITE_BACKGROUND_OPTIONS,
  getBackgroundTemplate,
} from '../../composables/useBackgroundTemplates';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import { useAdminSettings } from '../../composables/admin/useAdminSettings';
import { MUSIC_SKINS } from '../../composables/useMusicSkin';
import { COMPANION_SKINS, getCompanionSkin } from '../../composables/useCompanionSkin';
import { COMPANION_STYLES, resolveCompanionStyleUrl } from '../../composables/useCompanionStyles';
import { FONT_PRESETS } from '../../composables/useFontLoader';

/** 后台独立页面：settings，只暴露本页模板需要的状态。 */
export default defineComponent({
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  name: 'AdminSettingsPage',
  setup() {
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
  },
});
</script>

<template>
  <section class="admin-page">
        <h2 class="mb-4 font-semibold">站点设置</h2>
        <div class="space-y-5">
          <!-- 云雾特效按钮 -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <div class="flex items-center justify-between">
              <div>
                <p class="font-medium">云雾特效按钮</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">开启后全站按钮变为 WebGL 液态玻璃胶囊</p>
              </div>
              <ToggleSwitch
                :model-value="fancyButtons"
                :disabled="settingsSaving"
                @update:model-value="toggleSetting('fancyButtons')"
              />
            </div>
          </div>

          <!-- ===== 点击效果 ===== -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <div class="mb-3 flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <AppIcon name="sparkle" class="size-4" :style="{ color: 'var(--accent-1)' }" />
                <p class="font-semibold">点击页面效果</p>
              </div>
              <div class="flex items-center gap-2.5">
                <span class="text-xs font-medium" :class="clickEffectEnabled ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'">
                  {{ clickEffectEnabled ? '已开启' : '已关闭' }}
                </span>
                <ToggleSwitch
                  :model-value="clickEffectEnabled"
                  @update:model-value="toggleClickEffect(!clickEffectEnabled)"
                />
              </div>
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              点击页面任意位置触发的粒子动画，可调节形态、大小与灯光
            </p>
            <!-- 关闭时的提示 -->
            <div
              v-if="!clickEffectEnabled"
              class="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <AppIcon name="alert-circle" class="mt-px size-3.5 shrink-0" />
              <span>当前已关闭，前台点击不会出现粒子。下方参数会保留，重新开启即恢复原样。</span>
            </div>

            <!-- 参数区：关闭时置灰且禁用交互 -->
            <div
              class="transition-opacity duration-200"
              :class="clickEffectEnabled ? 'opacity-100' : 'pointer-events-none opacity-45'"
              :aria-disabled="!clickEffectEnabled"
            >
            <!-- 形态：卡片选择 -->
            <div class="mt-4">
              <label class="mb-2 flex items-center gap-1.5 text-xs font-medium">
                <AppIcon name="wand" class="size-3.5" />
                粒子形态
              </label>
              <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  v-for="opt in CLICK_EFFECT_OPTIONS"
                  :key="opt.value"
                  type="button"
                  :disabled="settingsSaving"
                  :title="opt.desc"
                  class="flex items-center gap-2 rounded-xl border-0 px-3 py-2.5 text-left transition-all ring-1 ring-inset disabled:opacity-50"
                  :class="
                    clickEffect === opt.value
                      ? 'text-white shadow-sm ring-transparent'
                      : 'ring-slate-200 hover:ring-slate-300 dark:ring-slate-600 dark:hover:ring-slate-500'
                  "
                  :style="
                    clickEffect === opt.value
                      ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }
                      : undefined
                  "
                  @click="setClickEffect(opt.value)"
                >
                  <AppIcon :name="opt.icon" class="size-4 shrink-0" />
                  <span class="min-w-0">
                    <span class="block truncate text-xs font-medium">{{ opt.label }}</span>
                    <span class="block truncate text-[10px] opacity-70">{{ opt.desc }}</span>
                  </span>
                </button>
              </div>
            </div>

            <!-- 自定义图片上传 -->
            <div v-if="clickEffect === 'custom'" class="mt-3">
              <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 transition-colors hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:text-slate-300 dark:hover:text-cyan-400">
                <input type="file" accept="image/*" class="hidden" :disabled="settingsSaving"
                  @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleClickImageUpload(f); }" />
                <AppIcon name="upload" class="size-4" />
                {{ customClickImage ? '更换图片（≤2MB）' : '上传图片（建议 64×64px，≤2MB）' }}
              </label>
              <div v-if="customClickImage" class="mt-2 flex items-center gap-2">
                <img :src="customClickImage" alt="预览" class="h-8 w-8 rounded border border-slate-200 object-contain dark:border-slate-600" />
                <button type="button" class="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-600" :disabled="settingsSaving"
                  @click="updateSettings({ customClickImage: '', clickEffect: 'hearts' })">
                  <AppIcon name="trash" class="size-3.5" />
                  移除
                </button>
              </div>
            </div>

            <div class="my-4 border-t border-slate-200 dark:border-slate-700" />

            <!-- 粒子大小 -->
            <div>
              <div class="flex items-center justify-between text-xs">
                <label class="inline-flex items-center gap-1.5 font-medium">
                  <AppIcon name="maximize" class="size-3.5" />
                  粒子大小
                </label>
                <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ clickEffectSize.toFixed(2) }}×</span>
              </div>
              <input
                type="range"
                min="0.4"
                max="3"
                step="0.05"
                :value="clickEffectSize"
                class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                :disabled="settingsSaving"
                @input="(e) => { clickEffectSize = Number((e.target as HTMLInputElement).value); }"
                @change="(e) => saveClickOption({ clickEffectSize: Number((e.target as HTMLInputElement).value) })"
              />
              <div class="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>0.4× {{ $t('admin.effectSizeFine') }}</span><span>1× {{ $t('admin.effectSizeDefault') }}</span><span>3× {{ $t('admin.effectSizeExaggerated') }}</span>
              </div>
            </div>

            <!-- 灯光样式 -->
            <div class="mt-5">
              <label class="mb-2 flex items-center gap-1.5 text-xs font-medium">
                <AppIcon name="lightbulb" class="size-3.5" />
                灯光样式
              </label>
              <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  v-for="g in GLOW_OPTIONS"
                  :key="g.value"
                  type="button"
                  :disabled="settingsSaving"
                  :title="g.desc"
                  class="rounded-xl border-0 px-3 py-2 text-left transition-all ring-1 ring-inset disabled:opacity-50"
                  :class="
                    clickEffectGlow === g.value
                      ? 'ring-2 ring-[rgb(var(--accent-1-rgb))]'
                      : 'ring-slate-200 hover:ring-slate-300 dark:ring-slate-600 dark:hover:ring-slate-500'
                  "
                  @click="saveClickOption({ clickEffectGlow: g.value }, '灯光样式已更新')"
                >
                  <span class="flex items-center gap-1.5">
                    <span
                      class="size-3 shrink-0 rounded-full"
                      :style="{
                        background: 'rgb(var(--accent-1-rgb))',
                        boxShadow:
                          g.value === 'none' ? 'none'
                          : g.value === 'soft' ? '0 0 4px rgba(var(--accent-1-rgb), .6)'
                          : g.value === 'strong' ? '0 0 8px rgba(var(--accent-1-rgb), .9)'
                          : '0 0 6px rgba(var(--accent-1-rgb), 1), 0 0 14px rgba(var(--accent-1-rgb), .7)',
                      }"
                    />
                    <span class="text-xs font-medium">{{ g.label }}</span>
                    <AppIcon
                      v-if="clickEffectGlow === g.value"
                      name="check"
                      class="ml-auto size-3"
                      :style="{ color: 'rgb(var(--accent-1-rgb))' }"
                    />
                  </span>
                  <span class="mt-0.5 block text-[10px] text-slate-400">{{ g.desc }}</span>
                </button>
              </div>
            </div>

            <!-- 发光强度（选「无发光」时隐藏，因为无意义） -->
            <div v-if="clickEffectGlow !== 'none'" class="mt-4">
              <div class="flex items-center justify-between text-xs">
                <label class="inline-flex items-center gap-1.5 font-medium">
                  <AppIcon name="sun" class="size-3.5" />
                  发光强度
                </label>
                <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ clickEffectGlowIntensity }}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                :value="clickEffectGlowIntensity"
                class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                :disabled="settingsSaving"
                @input="(e) => { clickEffectGlowIntensity = Number((e.target as HTMLInputElement).value); }"
                @change="(e) => saveClickOption({ clickEffectGlowIntensity: Number((e.target as HTMLInputElement).value) })"
              />
              <div class="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>{{ $t('admin.glowSoft') }}</span><span>{{ $t('admin.glowStrong') }}</span>
              </div>
            </div>

            <!-- 多彩 -->
            <div class="mt-5 flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
              <div class="min-w-0">
                <p class="flex items-center gap-1.5 text-xs font-medium">
                  <AppIcon name="palette" class="size-3.5" />
                  多彩配色
                </p>
                <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {{ clickEffectMulticolor ? '随机彩虹色，活泼' : '仅用站点主题色，统一克制' }}
                </p>
              </div>
              <ToggleSwitch
                :model-value="clickEffectMulticolor"
                :disabled="settingsSaving"
                @update:model-value="(v) => saveClickOption({ clickEffectMulticolor: v }, '配色已更新')"
              />
            </div>
            </div>
            <!-- /参数区 -->
          </div>

          <!-- ===== 音乐播放器配置 ===== -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <p class="mb-4 font-semibold">音乐播放器</p>

            <div class="space-y-4">
              <!-- 开关 -->
              <div class="flex items-center justify-between">
                <div>
                  <p class="font-medium">启用音乐播放器</p>
                  <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">开启后页面右侧靠壁显示音乐悬浮球（admin 页面自动隐藏）</p>
                </div>
                <ToggleSwitch
                  :model-value="musicEnabled"
                  :disabled="settingsSaving"
                  @update:model-value="toggleSetting('musicEnabled')"
                />
              </div>

              <div class="border-t border-slate-200 dark:border-slate-700" />

              <!-- 皮肤选择 -->
              <div>
                <p class="font-medium">播放器皮肤</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  面板展开时的视觉风格，共 {{ MUSIC_SKINS.length }} 款内置 + 自定义图片
                </p>
                <div class="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                  <button
                    v-for="sk in MUSIC_SKINS"
                    :key="sk.key"
                    type="button"
                    :disabled="settingsSaving"
                    :title="sk.desc"
                    class="group overflow-hidden rounded-xl border text-left transition-all disabled:opacity-50"
                    :class="
                      musicSkin === sk.key
                        ? 'border-transparent ring-2 ring-[rgb(var(--accent-1-rgb))]'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500'
                    "
                    @click="updateSettings({ musicSkin: sk.key } as any)"
                  >
                    <!-- 缩略预览 -->
                    <span
                      class="relative flex h-16 w-full items-end justify-between gap-1 p-2"
                      :style="{
                        ...sk.preview,
                        ...(sk.isImage && musicSkinBg
                          ? { backgroundImage: `url(${musicSkinBg})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                          : {}),
                      }"
                    >
                      <!-- 模拟面板元素 -->
                      <span class="flex flex-col gap-1">
                        <span class="block h-1.5 w-8 rounded-full bg-current opacity-35" />
                        <span class="block h-1.5 w-12 rounded-full bg-current opacity-25" />
                      </span>
                      <span
                        class="grid size-4 shrink-0 place-items-center rounded-full text-[8px]"
                        :style="{ background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }"
                      >
                        <span class="text-white">&#9654;</span>
                      </span>
                      <!-- 选中角标 -->
                      <span
                        v-if="musicSkin === sk.key"
                        class="absolute right-1 top-1 grid size-4 place-items-center rounded-full text-white"
                        :style="{ background: 'rgb(var(--accent-1-rgb))' }"
                      >
                        <AppIcon name="check" class="size-2.5" />
                      </span>
                    </span>
                    <span class="block bg-white px-2 py-1.5 dark:bg-slate-800">
                      <span class="block truncate text-xs font-medium text-slate-700 dark:text-slate-200">{{ sk.label }}</span>
                    </span>
                  </button>
                </div>
              </div>

              <!-- 自定义皮肤：上传图片 + 调节 -->
              <div v-if="musicSkin === 'custom'" class="rounded-xl border border-dashed border-slate-300 p-4 dark:border-slate-600">
                <label class="mb-1.5 block font-medium">自定义背景图片</label>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">上传一张图片作为音乐面板的背景（≤2MB，建议 600×900 以上竖图）</p>
                <div class="mt-3 flex flex-wrap items-center gap-3">
                  <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 transition-colors hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:text-slate-300 dark:hover:text-cyan-400">
                    <input
                      type="file"
                      accept="image/*"
                      class="hidden"
                      :disabled="settingsSaving"
                      @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleMusicSkinUpload(f); }"
                    />
                    <AppIcon name="upload" class="size-4" />
                    {{ musicSkinBg ? '更换图片' : '上传图片' }}
                  </label>
                  <div v-if="musicSkinBg" class="flex items-center gap-2">
                    <img :src="musicSkinBg" alt="皮肤预览" class="h-12 w-16 rounded border border-slate-200 object-cover dark:border-slate-600" />
                    <button type="button" class="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-600" :disabled="settingsSaving"
                      @click="updateSettings({ musicSkinBg: '' })">
                      <AppIcon name="trash" class="size-3.5" />
                      移除
                    </button>
                  </div>
                </div>

                <!-- 蒙层不透明度 -->
                <div class="mt-4">
                  <div class="flex items-center justify-between text-xs">
                    <label class="inline-flex items-center gap-1.5 font-medium">
                      <AppIcon name="eye" class="size-3.5" />
                      蒙层不透明度
                    </label>
                    <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ musicSkinOpacity }}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    :value="musicSkinOpacity"
                    class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                    :disabled="settingsSaving"
                    @change="updateSettings({ musicSkinOpacity: Number(($event.target as HTMLInputElement).value) })"
                  />
                  <p class="mt-1 text-[11px] text-slate-400">越低越透出图片，越高文字越清晰</p>
                </div>

                <!-- 面板模糊度 -->
                <div class="mt-4">
                  <div class="flex items-center justify-between text-xs">
                    <label class="inline-flex items-center gap-1.5 font-medium">
                      <AppIcon name="sparkle" class="size-3.5" />
                      面板模糊度
                    </label>
                    <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ musicSkinBlur }}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="40"
                    step="1"
                    :value="musicSkinBlur"
                    class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                    :disabled="settingsSaving"
                    @change="updateSettings({ musicSkinBlur: Number(($event.target as HTMLInputElement).value) })"
                  />
                  <p class="mt-1 text-[11px] text-slate-400">毛玻璃程度，0 为完全清晰</p>
                </div>
              </div>
            </div>
          </div>

          <!-- 背景效果選擇 -->
          <div class="mt-6 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-700 dark:bg-slate-800/40">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="font-medium">背景效果</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  選擇網站全局動態背景，顏色跟隨主題。點選即保存，下方為真實效果預覽。
                </p>
              </div>
              <div class="flex items-center gap-2">
                <span
                  class="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600"
                >
                  <span class="size-1.5 rounded-full bg-[rgb(var(--accent-1-rgb))]" />
                  當前：{{ currentBg.label }}
                </span>
                <a href="/" target="_blank" rel="noopener" class="btn-ghost ui-btn--xs ui-btn--square">
                  <AppIcon name="external" class="size-3.5" />
                  前台預覽
                </a>
              </div>
            </div>

            <!-- 真實背景預覽窗：直接渲染選中的背景組件 -->
            <div
              class="relative mt-4 h-36 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950"
            >
              <component :is="ActiveBgPreview" v-if="ActiveBgPreview" :key="backgroundType" />
              <div v-else class="grid h-full place-items-center text-xs text-slate-400 dark:text-slate-500">
                純淨底色 · 無動態效果
              </div>
              <div
                class="pointer-events-none absolute bottom-2 left-2 rounded-md bg-white/85 px-2 py-1 text-[11px] font-medium text-slate-600 shadow-sm backdrop-blur-sm dark:bg-slate-900/80 dark:text-slate-300"
              >
                {{ currentBg.label }} · {{ currentBg.desc }}
              </div>
            </div>

            <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
              <button
                v-for="bg in BACKGROUND_OPTIONS"
                :key="bg.key"
                type="button"
                :disabled="settingsSaving"
                :title="`${bg.label} — ${bg.desc}`"
                class="flex flex-col items-start gap-1 rounded-xl border-0 px-3 py-2.5 text-left transition-all ring-1 ring-inset disabled:opacity-50"
                :class="
                  backgroundType === bg.key
                    ? 'text-white shadow-sm ring-transparent'
                    : 'bg-white text-slate-600 ring-slate-200 hover:ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600 dark:hover:ring-slate-500'
                "
                :style="backgroundType === bg.key ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' } : {}"
                @click="updateSettings({ backgroundType: bg.key } as any)"
              >
                <span class="flex items-center gap-1.5 text-xs font-medium">
                  <AppIcon :name="bg.icon" class="size-3.5 shrink-0" />
                  <span class="truncate">{{ bg.label }}</span>
                </span>
                <span
                  class="w-full truncate text-[10px] leading-tight"
                  :class="backgroundType === bg.key ? 'text-white/75' : 'text-slate-400 dark:text-slate-500'"
                >
                  {{ bg.desc }}
                </span>
              </button>
            </div>
          </div>

          <!-- /fx 備用首頁背景模板 -->
          <div class="mt-6 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-700 dark:bg-slate-800/40">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="font-medium">備用首頁 /fx 背景模板</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  勾選啟用哪些背景、用箭頭調整輪播順序；保存後 /fx 立即生效，不影響主站背景。
                </p>
              </div>
              <a href="/fx" target="_blank" rel="noopener" class="btn-ghost ui-btn--xs ui-btn--square">
                <AppIcon name="external" class="size-3.5" />
                打開 /fx
              </a>
            </div>

            <div class="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white px-3 py-2.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-600">
              <label class="text-xs font-medium text-slate-600 dark:text-slate-300">輪播間隔</label>
              <input
                type="number"
                min="3000"
                max="60000"
                step="1000"
                class="ui-field"
                style="width: 6.5rem"
                :value="fxBackgroundsForm.interval"
                @input="fxBackgroundsForm.interval = Math.min(60000, Math.max(3000, Number(($event.target as HTMLInputElement).value) || 9000))"
              />
              <span class="text-xs text-slate-400">毫秒（3～60 秒）</span>
              <div class="ml-auto flex gap-2">
                <button
                  type="button"
                  class="btn-ghost ui-btn--xs"
                  :disabled="fxBackgroundsSaving"
                  @click="resetFxBackgrounds"
                >
                  還原默認
                </button>
                <button
                  type="button"
                  class="btn-primary ui-btn--xs"
                  :disabled="fxBackgroundsSaving"
                  @click="saveFxBackgrounds"
                >
                  {{ fxBackgroundsSaving ? '保存中…' : '保存配置' }}
                </button>
              </div>
            </div>

            <p class="mt-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
              已啟用 · {{ enabledFxTemplates.length }} 個（順序即輪播順序）
            </p>
            <div class="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <div
                v-for="(t, i) in enabledFxTemplates"
                :key="t.key"
                class="flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-600"
              >
                <span class="grid size-6 shrink-0 place-items-center rounded-md bg-[rgb(var(--accent-1-rgb))]/10 text-[11px] font-semibold text-[rgb(var(--accent-1-rgb))]">
                  {{ i + 1 }}
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <AppIcon :name="t.icon" class="size-3.5 shrink-0" />
                    <span class="truncate">{{ t.short }}</span>
                    <span class="truncate text-[10px] text-slate-400">{{ t.sub }}</span>
                  </div>
                  <div class="truncate text-[10px] text-slate-400">{{ t.desc }}</div>
                </div>
                <div class="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    title="上移"
                    class="grid size-6 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-700"
                    :disabled="i === 0"
                    @click="moveFxBackground(t.key, -1)"
                  >
                    <AppIcon name="chevron-up" class="size-3" />
                  </button>
                  <button
                    type="button"
                    title="下移"
                    class="grid size-6 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-700"
                    :disabled="i === enabledFxTemplates.length - 1"
                    @click="moveFxBackground(t.key, 1)"
                  >
                    <AppIcon name="chevron-down" class="size-3" />
                  </button>
                  <button
                    type="button"
                    title="停用"
                    class="grid size-6 place-items-center rounded-md text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/10"
                    @click="toggleFxBackground(t.key)"
                  >
                    <AppIcon name="x" class="size-3" />
                  </button>
                </div>
              </div>
            </div>

            <p class="mt-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
              未啟用 · {{ disabledFxTemplates.length }} 個（點擊加入）
            </p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button
                v-for="t in disabledFxTemplates"
                :key="t.key"
                type="button"
                :title="t.desc"
                class="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] text-slate-500 ring-1 ring-slate-200 transition-colors hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-600"
                @click="toggleFxBackground(t.key)"
              >
                <AppIcon :name="t.icon" class="size-3" />
                {{ t.short }}
              </button>
            </div>
          </div>

          <!-- 相冊版面配置（由相冊管理頁遷入） -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 class="flex items-center gap-1.5 font-semibold">
                  <AppIcon name="sliders" class="size-4" />
                  相冊版面配置
                </h3>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  控制前台相冊牆、相冊卡片與相冊內照片的擺放效果
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <a
                  href="/album"
                  target="_blank"
                  rel="noopener"
                  class="btn-ghost ui-btn--xs ui-btn--square"
                >
                  <AppIcon name="external" class="size-3.5" />
                  前台預覽
                </a>
                <button
                  type="button"
                  class="btn-ghost ui-btn--xs ui-btn--square"
                  @click="resetAlbumLayout"
                >
                  還原默認
                </button>
                <button
                  type="button"
                  class="btn-primary ui-btn--square ui-btn--compact"
                  :disabled="albumLayoutSaving"
                  @click="saveAlbumLayout"
                >
                  <AppIcon :name="albumLayoutSaving ? 'refresh-cw' : 'check'" class="size-3.5" />
                  {{ albumLayoutSaving ? '保存中…' : '保存配置' }}
                </button>
              </div>
            </div>

            <div class="grid gap-4 lg:grid-cols-2">
              <!-- 相册墙（相册列表页） -->
              <div class="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-900/30">
                <h4 class="mb-3 text-sm font-medium text-slate-800 dark:text-slate-100">相冊牆（相冊列表頁）</h4>

                <div class="mb-3">
                  <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">擺放風格</label>
                  <UiSegmented
                    :options="WALL_LAYOUT_OPTIONS"
                    :model-value="albumLayoutForm.wall.layout"
                    aria-label="擺放風格"
                    @update:model-value="albumLayoutForm.wall.layout = $event as AlbumLayout['wall']['layout']"
                  />
                  <p class="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                    {{ WALL_LAYOUT_OPTIONS.find((o) => o.value === albumLayoutForm.wall.layout)?.desc }}
                  </p>
                </div>

                <div class="mb-3">
                  <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">列數</label>
                  <UiSegmented
                    :options="WALL_COL_OPTIONS"
                    :model-value="albumLayoutForm.wall.columns"
                    aria-label="列數"
                    @update:model-value="albumLayoutForm.wall.columns = $event as AlbumLayout['wall']['columns']"
                  />
                </div>

                <div class="mb-3">
                  <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">卡片尺寸</label>
                  <UiSegmented
                    :options="WALL_SIZE_OPTIONS"
                    :model-value="albumLayoutForm.wall.size"
                    aria-label="卡片尺寸"
                    @update:model-value="albumLayoutForm.wall.size = $event as AlbumLayout['wall']['size']"
                  />
                </div>

                <div v-if="albumLayoutForm.wall.layout === 'tilt'" class="mb-3">
                  <label class="mb-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>錯落角度</span>
                    <span class="font-medium text-slate-700 dark:text-slate-200">{{ albumLayoutForm.wall.tilt }}°</span>
                  </label>
                  <input
                    v-model.number="albumLayoutForm.wall.tilt"
                    type="range"
                    min="0"
                    max="10"
                    step="1"
                    class="w-full"
                    style="accent-color: var(--accent-1)"
                  />
                </div>

                <div class="flex flex-wrap gap-x-5 gap-y-2 pt-1">
                  <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <ToggleSwitch v-model="albumLayoutForm.wall.showCount" />
                    顯示照片數量
                  </label>
                  <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <ToggleSwitch v-model="albumLayoutForm.wall.showDesc" />
                    顯示相冊描述
                  </label>
                </div>
              </div>

              <!-- 相册内照片（公共组件） -->
              <AlbumLayoutEditor v-model="albumLayoutForm.photos" mode="global" />
            </div>
          </div>
        </div>

        <!-- 看板娘設置 -->
        <div class="glass mt-6 rounded-3xl p-6 md:p-8">
          <h3 class="mb-1 flex items-center gap-2 font-semibold">
            <span
              class="grid size-7 place-items-center rounded-lg text-white"
              style="background: linear-gradient(135deg, var(--accent-1), var(--accent-2));"
            >
              <AppIcon name="heart" class="size-4" />
            </span>
            看板娘
          </h3>
          <p class="mb-5 text-xs text-slate-500 dark:text-slate-400">
            網頁右下角的可愛陪伴角色。可自定義造型、待機動畫與她會說的話。
          </p>

          <!-- 啟用開關 -->
          <div class="mb-6 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/40">
            <div>
              <div class="text-sm font-medium">啟用看板娘</div>
              <div class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">關閉後前台頁面不再顯示</div>
            </div>
            <ToggleSwitch
              :model-value="companionEnabled"
              @update:model-value="updateSettings({ companionEnabled: !companionEnabled } as any)"
            />
          </div>

          <!-- 造型選擇 -->
          <div class="mb-6">
            <label class="mb-2 block text-sm font-medium">角色造型</label>
            <p class="mb-3 text-xs text-slate-500 dark:text-slate-400">
              内置 {{ COMPANION_SKINS.length }} 款精细矢量化身，发色 / 服饰 / 耳朵均按造型独立绘制。
            </p>
            <div class="flex flex-wrap gap-2.5">
              <button
                v-for="sk in COMPANION_SKINS"
                :key="sk.key"
                type="button"
                class="group w-[104px] rounded-2xl border p-2 text-center transition-all"
                :class="
                  companionSkin === sk.key
                    ? 'border-transparent shadow-md ring-2'
                    : 'border-slate-200 bg-white hover:border-cyan-400 dark:border-slate-600 dark:bg-slate-800'
                "
                :style="
                  companionSkin === sk.key
                    ? { '--tw-ring-color': `rgb(var(--accent-1-rgb))` }
                    : {}
                "
                @click="updateSettings({ companionSkin: sk.key } as any)"
              >
                <!-- 迷你造型預覽：用同一套 CSS 变量画一个头 -->
                <span
                  class="mx-auto mb-1.5 grid h-14 w-14 place-items-center overflow-hidden rounded-xl"
                  :style="{ background: companionSkin === sk.key ? 'linear-gradient(135deg, rgba(var(--accent-1-rgb),.14), rgba(var(--accent-2-rgb),.14))' : 'rgba(148,163,184,.12)' }"
                >
                  <svg viewBox="0 0 40 40" class="size-11" aria-hidden="true">
                    <!-- 耳朵 -->
                    <template v-if="sk.key === 'cat' || sk.key === 'fox'">
                      <path d="M10 13 L9 4 L16 10 Z" :fill="sk.hair" />
                      <path d="M30 13 L31 4 L24 10 Z" :fill="sk.hair" />
                    </template>
                    <template v-else-if="sk.key === 'bunny'">
                      <ellipse cx="15" cy="9" rx="3.4" ry="9" :fill="sk.hair" />
                      <ellipse cx="25" cy="9" rx="3.4" ry="9" :fill="sk.hair" />
                      <ellipse cx="15" cy="9" rx="1.6" ry="5.5" :fill="sk.earInner" />
                      <ellipse cx="25" cy="9" rx="1.6" ry="5.5" :fill="sk.earInner" />
                    </template>
                    <template v-else-if="sk.key === 'bear' || sk.key === 'panda'">
                      <circle cx="11" cy="12" r="4.6" :fill="sk.hair" />
                      <circle cx="29" cy="12" r="4.6" :fill="sk.hair" />
                      <circle cx="11" cy="12" r="2.1" :fill="sk.earInner" />
                      <circle cx="29" cy="12" r="2.1" :fill="sk.earInner" />
                    </template>
                    <template v-else>
                      <ellipse cx="8.5" cy="21" rx="2" ry="2.8" :fill="sk.skin" />
                      <ellipse cx="31.5" cy="21" rx="2" ry="2.8" :fill="sk.skin" />
                    </template>
                    <!-- 後髮 -->
                    <path d="M6 21 C6 9 12 3 20 3 C28 3 34 9 34 21 C34 27 32 31 29 33 C30 27 29 22 27 19 C23 16 17 16 13 19 C11 22 10 27 11 33 C8 31 6 27 6 21 Z" :fill="sk.hairShade" />
                    <!-- 臉 -->
                    <ellipse cx="20" cy="21.5" rx="11.5" ry="12" :fill="sk.skin" />
                    <!-- 前髮 -->
                    <path d="M8.5 19 C8 10.5 13 5 20 5 C27 5 32 10.5 31.5 19 C30.5 14 28 10.5 25.5 8.5 C24 12.5 21 15 17.5 15.5 C20 12.5 21.5 9.5 22 6.5 C18 10.5 13 12.5 8.5 19 Z" :fill="sk.hair" />
                    <!-- 眼睛 -->
                    <ellipse cx="15.5" cy="21.5" rx="2.3" ry="2.8" :fill="sk.eye" />
                    <ellipse cx="24.5" cy="21.5" rx="2.3" ry="2.8" :fill="sk.eye" />
                    <circle cx="14.7" cy="20.5" r="0.9" fill="#fff" opacity="0.95" />
                    <circle cx="23.7" cy="20.5" r="0.9" fill="#fff" opacity="0.95" />
                    <!-- 腮紅 -->
                    <ellipse cx="12.5" cy="26" rx="2.7" ry="1.7" :fill="sk.blush" opacity="0.55" />
                    <ellipse cx="27.5" cy="26" rx="2.7" ry="1.7" :fill="sk.blush" opacity="0.55" />
                    <!-- 鼻子（走獸） -->
                    <path v-if="sk.key !== 'default'" d="M18.7 25 C19.2 24 20.8 24 21.3 25 C20.8 26.2 19.2 26.2 18.7 25 Z" :fill="sk.earInner" />
                  </svg>
                </span>
                <span class="block text-xs font-medium text-slate-700 dark:text-slate-200">{{ sk.label }}</span>
                <span v-if="sk.followsTheme" class="block text-[10px] text-slate-400">跟随主题</span>
              </button>
            </div>
            <!-- 当前造型说明（矢量造型时显示） -->
            <p v-if="!COMPANION_STYLES.some((s) => s.key === companionSkin)" class="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {{ getCompanionSkin(companionSkin).desc }}
            </p>
          </div>

          <!-- 美术风格造型（图片型，试点 12 种） -->
          <div class="mb-6">
            <label class="mb-2 block text-sm font-medium">美术风格造型</label>
            <p class="mb-3 text-xs text-slate-500 dark:text-slate-400">
              {{ COMPANION_STYLES.length }} 种游戏美术风格化身，每种由对应风格的角色图呈现。点击即保存，前台实时生效。
            </p>
            <div class="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
              <button
                v-for="st in COMPANION_STYLES"
                :key="st.key"
                type="button"
                :title="st.desc"
                class="group overflow-hidden rounded-xl border-0 text-center transition-all ring-1 ring-inset disabled:opacity-50"
                :class="
                  companionSkin === st.key
                    ? 'shadow-md ring-transparent'
                    : 'bg-white ring-slate-200 hover:ring-slate-300 dark:bg-slate-800 dark:ring-slate-600 dark:hover:ring-slate-500'
                "
                :style="companionSkin === st.key ? { background: 'linear-gradient(135deg, rgba(var(--accent-1-rgb),.16), rgba(var(--accent-2-rgb),.16))' } : {}"
                @click="updateSettings({ companionSkin: st.key } as any)"
              >
                <span
                  class="mx-auto mt-2 grid h-20 w-full place-items-center overflow-hidden rounded-lg"
                  :style="{ background: 'linear-gradient(135deg, rgba(var(--accent-1-rgb),.08), rgba(var(--accent-2-rgb),.08))' }"
                >
                  <img
                    :src="resolveCompanionStyleUrl(st.key)"
                    :alt="st.label"
                    class="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                    draggable="false"
                  />
                </span>
                <span class="block px-1 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">{{ st.label }}</span>
              </button>
            </div>
            <p v-if="COMPANION_STYLES.some((s) => s.key === companionSkin)" class="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {{ COMPANION_STYLES.find((s) => s.key === companionSkin)?.desc }}
            </p>
          </div>

          <!-- 图片型造型 -->
          <div class="mb-6">
            <label class="mb-2 block text-sm font-medium">图片造型</label>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="sk in ([
                  { key: 'avatar', label: '个人头像', icon: 'user' },
                  { key: 'custom', label: '自定义图片', icon: 'image' },
                ] as const)"
                :key="sk.key"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-all"
                :class="
                  companionSkin === sk.key
                    ? 'border-transparent text-white shadow-md'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                "
                :style="companionSkin === sk.key ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' } : {}"
                @click="updateSettings({ companionSkin: sk.key } as any)"
              >
                <AppIcon :name="sk.icon" class="size-3.5" />
                <span>{{ sk.label }}</span>
              </button>
            </div>
          </div>

          <!-- 自定義圖片 -->
          <div v-if="companionSkin === 'custom'" class="mb-6 rounded-2xl border border-dashed border-slate-300 p-4 dark:border-slate-600">
            <label class="mb-2 block text-sm font-medium">自定義圖片（≤2MB）</label>
            <div class="flex items-center gap-4">
              <div
                class="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
              >
                <img
                  v-if="companionCustomImage"
                  :src="companionCustomImage"
                  alt="自定義看板娘"
                  class="h-full w-full object-contain"
                />
                <span v-else class="text-xs text-slate-400">預覽</span>
              </div>
              <div class="flex-1 space-y-2">
                <label class="btn-primary ui-btn--square ui-btn--compact cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    class="hidden"
                    @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleCompanionImageUpload(f); (e.target as HTMLInputElement).value = ''; }"
                  />
                  上傳圖片
                </label>
                <button
                  v-if="companionCustomImage"
                  type="button"
                  class="ml-2 inline-flex items-center gap-1 text-xs text-rose-500 hover:underline"
                  @click="clearCompanionImage"
                >
                  <AppIcon name="refresh-cw" class="size-3.5" />
                  清除並恢復預設
                </button>
              </div>
            </div>
          </div>

          <!-- 待機動畫 -->
          <div class="mb-6">
            <label class="mb-2 block text-sm font-medium">待機動畫</label>
            <div class="flex flex-wrap gap-2">
              <template v-for="anim in ([
                { key: 'bob', label: '上下浮動' },
                { key: 'sway', label: '左右輕擺' },
                { key: 'breathe', label: '呼吸縮放' },
                { key: 'none', label: '無動畫' },
                { key: 'custom', label: '自定義動圖' },
              ] as const)" :key="anim.key">
                <button
                  type="button"
                  class="rounded-lg border px-3 py-1.5 text-sm transition-all"
                  :class="
                    companionIdleAnim === anim.key
                      ? 'border-transparent text-white shadow-md'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  "
                  :style="companionIdleAnim === anim.key ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' } : {}"
                  @click="updateSettings({ companionIdleAnim: anim.key } as any)"
                >
                  {{ anim.label }}
                </button>
              </template>
            </div>

            <!-- 自定義動圖上傳區 -->
            <div
              v-if="companionIdleAnim === 'custom'"
              class="mt-3 rounded-2xl border border-dashed border-slate-300 p-4 dark:border-slate-600"
            >
              <div class="flex items-center gap-4">
                <div
                  class="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
                >
                  <img
                    v-if="companionIdleAnimImage"
                    :src="companionIdleAnimImage"
                    alt="自定義待機動圖預覽"
                    class="h-full w-full object-contain"
                  />
                  <span v-else class="text-xs text-slate-400">預覽</span>
                </div>
                <div class="flex-1 space-y-2">
                  <label class="btn-primary ui-btn--square ui-btn--compact cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      class="hidden"
                      @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleCompanionIdleImageUpload(f); (e.target as HTMLInputElement).value = ''; }"
                    />
                    上傳動圖
                  </label>
                  <button
                    v-if="companionIdleAnimImage"
                    type="button"
                    class="ml-2 inline-flex items-center gap-1 text-xs text-rose-500 hover:underline"
                    @click="clearCompanionIdleImage"
                  >
                    <AppIcon name="refresh-cw" class="size-3.5" />
                    清除並恢復預設
                  </button>
                  <p class="mt-1 text-xs text-slate-400">支援 GIF / APNG / WebP 動圖，最大 8MB</p>
                </div>
              </div>
            </div>
          </div>

          <!-- 自定義語氣泡 -->
          <div>
            <label class="mb-2 block text-sm font-medium">自定義語氣泡內容</label>
            <p class="mb-2 text-xs text-slate-500 dark:text-slate-400">每行一條，最多 30 條。留空則使用內置對話。</p>
            <textarea
              ref="companionSaysInput"
              rows="4"
              class="ui-field"
              :value="companionSays.join('\n')"
              placeholder="今天也要開心哦～&#10;摸摸頭 🐾"
            />
            <div class="mt-2 flex justify-end">
              <button
                type="button"
                class="btn-primary ui-btn--compact"
                @click="saveCompanionSays($refs.companionSaysInput as HTMLTextAreaElement)"
              >
                <AppIcon name="check" class="size-4" />
                保存語氣泡
              </button>
            </div>
          </div>
        </div>

        <!-- 語言設置 -->
        <div class="glass rounded-3xl p-6 md:p-8">
          <h3 class="mb-1 flex items-center gap-2 font-semibold">
            <AppIcon name="globe" class="size-5" />
            站點語言
          </h3>
          <p class="mb-5 text-xs text-slate-500 dark:text-slate-400">
            選擇網站顯示語言，所有頁面即時生效。
          </p>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              v-for="l in languageOptions"
              :key="l.key"
              type="button"
              class="group flex items-center gap-3 rounded-xl border p-3 text-left transition-all hover:shadow-md"
              :class="
                siteLanguage === l.key
                  ? 'border-transparent text-white shadow-md'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
              "
              :style="
                siteLanguage === l.key
                  ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }
                  : {}
              "
              @click="changeLanguage(l.key)"
            >
              <span class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-xl dark:bg-slate-700">
                {{ l.flag }}
              </span>
              <span class="flex-1">
                <span class="block text-sm font-medium">{{ l.label }}</span>
                <span class="mt-0.5 block truncate text-[11px] text-slate-400">
                  {{ l.key }}
                </span>
              </span>
              <svg
                v-if="siteLanguage === l.key"
                class="h-5 w-5 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
            </button>
          </div>
        </div>

        <!-- 字體設置 -->
        <div class="glass rounded-3xl p-6 md:p-8">
          <h3 class="mb-1 flex items-center gap-2 font-semibold">
            <span class="text-lg">🔤</span> 站點字體
          </h3>
          <p class="mb-5 text-xs text-slate-500 dark:text-slate-400">
            網站所有頁面（代碼塊等寬字體除外）的字體，選擇後即時生效。
          </p>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button
              v-for="f in FONT_PRESETS"
              :key="f.key"
              type="button"
              class="group flex items-center gap-3 rounded-xl border p-3 text-left transition-all hover:shadow-md"
              :class="
                siteFont === f.key
                  ? 'border-transparent text-white shadow-md'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
              "
              :style="
                siteFont === f.key
                  ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }
                  : {}
              "
              @click="updateSettings({ siteFont: f.key } as any)"
            >
              <!-- 字體預覽（用 font-family 即時預覽） -->
              <span
                class="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-xl dark:bg-slate-700"
                :style="{ fontFamily: f.family }"
              >
                Aa
              </span>
              <span class="flex-1">
                <span class="block text-sm font-medium" :style="{ fontFamily: f.family }">
                  {{ f.label }}
                </span>
                <span class="mt-0.5 block truncate text-[11px] text-slate-400">
                  {{ f.googleName || '純系統字體' }}
                </span>
              </span>
              <svg
                v-if="siteFont === f.key"
                class="h-5 w-5 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
            </button>
          </div>

          <div class="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            💡 提示：前 7 款為藝術中文書法 / 手寫字體，選擇後全站即時生效；Google Fonts 字體需聯網加載，首次載入後由瀏覽器緩存。
          </div>
        </div>
  </section>
</template>
