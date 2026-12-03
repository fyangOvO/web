<script lang="ts">
import { computed, defineComponent, watch } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import { useAdminBanners } from '../../composables/admin/useAdminBanners';
import { useAdminSettings } from '../../composables/admin/useAdminSettings';
import { useBannerImageFallback } from '../../composables/useBannerImage';
import { BANNER_KIND_OPTIONS } from '../../composables/useBannerKinds';
import {
  GRADIENT_FROM_OPTIONS,
  GRADIENT_VIA_OPTIONS,
  GRADIENT_TO_OPTIONS,
  parseBannerGradient,
  composeBannerGradient,
} from '../../composables/useBannerGradients';

/** 后台独立页面：banners，轮播 CRUD + 首页轮播全局配置。 */
export default defineComponent({
  components: { AppIcon, ToggleSwitch, },
  name: 'AdminBannersPage',
  setup() {
    const banners = useAdminBanners();
    const settings = useAdminSettings();
    const imageFallback = useBannerImageFallback();
    watch(() => banners.bannerForm.value.image, () => imageFallback.reset('form'));

    // 渐层背景：三段下拉选，仍写回原本的 gradient 字段
    const gradientParts = computed(() =>
      parseBannerGradient(String(banners.bannerForm.value.gradient || '')),
    );
    function optionsWithCurrent(base: { value: string; label: string }[], current: string) {
      if (current && !base.some((o) => o.value === current)) {
        return [{ value: current, label: `当前值：${current}` }, ...base];
      }
      return base;
    }
    const gradientFromOptions = computed(() =>
      optionsWithCurrent(GRADIENT_FROM_OPTIONS, gradientParts.value.from),
    );
    const gradientViaOptions = computed(() =>
      optionsWithCurrent(GRADIENT_VIA_OPTIONS, gradientParts.value.via),
    );
    const gradientToOptions = computed(() =>
      optionsWithCurrent(GRADIENT_TO_OPTIONS, gradientParts.value.to),
    );
    function setGradientPart(part: 'from' | 'via' | 'to', value: string) {
      banners.bannerForm.value.gradient = composeBannerGradient({
        ...gradientParts.value,
        [part]: value,
      });
    }
    const gradientFrom = computed({
      get: () => gradientParts.value.from,
      set: (v: string) => setGradientPart('from', v),
    });
    const gradientVia = computed({
      get: () => gradientParts.value.via,
      set: (v: string) => setGradientPart('via', v),
    });
    const gradientTo = computed({
      get: () => gradientParts.value.to,
      set: (v: string) => setGradientPart('to', v),
    });

    return {
      gradientFrom,
      gradientVia,
      gradientTo,
      gradientFromOptions,
      gradientViaOptions,
      gradientToOptions,
      resolveBannerImage: imageFallback.resolve,
      markBannerFailed: imageFallback.markFailed,
      banners: banners.banners,
      bannerFormOpen: banners.bannerFormOpen,
      bannerEditingId: banners.bannerEditingId,
      bannerForm: banners.bannerForm,
      bannerErr: banners.bannerErr,
      bannerLoading: banners.bannerLoading,
      openBannerForm: banners.openBannerForm,
      saveBanner: banners.saveBanner,
      toggleBannerVisible: banners.toggleBannerVisible,
      removeBanner: banners.removeBanner,
      handleBannerImageUpload: banners.handleBannerImageUpload,
      bannerVideoUploading: banners.bannerVideoUploading,
      handleBannerVideoUpload: banners.handleBannerVideoUpload,
      settingsSaving: settings.settingsSaving,
      toggleSetting: settings.toggleSetting,
      showCarousel: settings.showCarousel,
      carouselPaginate: settings.carouselPaginate,
      carouselInterval: settings.carouselInterval,
      carouselShowKind: settings.carouselShowKind,
      updateSettings: settings.updateSettings,
      kindOptions: BANNER_KIND_OPTIONS,
      AppIcon,
      ToggleSwitch,
    };
  },
});
</script>

<template>
  <section class="admin-page">
        <!-- 全局配置 -->
        <div class="glass mb-5 rounded-2xl p-5">
          <h3 class="mb-3 flex items-center gap-2 text-sm font-semibold">
            <AppIcon name="settings" class="size-4 text-cyan-500" />
            全局配置
          </h3>
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <p class="font-medium text-sm">首页轮播显示</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">关闭后首页不再展示精选文章轮播</p>
              </div>
              <ToggleSwitch
                :model-value="showCarousel"
                :disabled="settingsSaving"
                @update:model-value="toggleSetting('showCarousel')"
              />
            </div>

            <div class="border-t border-slate-200 dark:border-slate-700" />

            <div class="flex items-center justify-between">
              <div>
                <p class="font-medium text-sm">分页器与导航</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">开启后显示顶部进度条、底部圆点指示器和左右箭头</p>
              </div>
              <ToggleSwitch
                :model-value="carouselPaginate"
                :disabled="settingsSaving"
                @update:model-value="toggleSetting('carouselPaginate')"
              />
            </div>

            <div class="border-t border-slate-200 dark:border-slate-700" />

            <div class="flex items-center justify-between">
              <div>
                <p class="font-medium text-sm">分类标签显示</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">关闭后所有轮播都不显示左上角「博客/小说/…」标签；单张轮播也可在编辑里单独关闭</p>
              </div>
              <ToggleSwitch
                :model-value="carouselShowKind"
                :disabled="settingsSaving"
                @update:model-value="toggleSetting('carouselShowKind')"
              />
            </div>

            <div class="border-t border-slate-200 dark:border-slate-700" />

            <div>
              <label class="mb-1.5 block font-medium text-sm">自动切换间隔</label>
              <div class="flex items-center gap-3">
                <input
                  type="range"
                  :value="carouselInterval"
                  min="2000"
                  max="15000"
                  step="500"
                  :disabled="settingsSaving"
                  class="flex-1 accent-cyan-500"
                  @input="(e) => { const v = Number((e.target as HTMLInputElement).value); updateSettings({ carouselInterval: v }); }"
                />
                <span class="w-16 text-right font-mono text-xs text-slate-500 dark:text-slate-400">
                  {{ carouselInterval / 1000 }} 秒
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="mb-4 flex items-center justify-between">
          <div>
            <h2 class="font-semibold">轮播项列表</h2>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              管理首页轮播项，每张图可独立配置标题、副标题、描述文字及样式
            </p>
          </div>
          <button
            type="button"
            class="btn-primary ui-btn--square ui-btn--compact"
            @click="openBannerForm()"
          >
            <AppIcon name="plus" class="size-4" />
            新增轮播项
          </button>
        </div>

        <!-- 轮播图列表 -->
        <div v-if="!banners.length" class="glass rounded-3xl p-10 text-center">
          <AppIcon name="image" class="mx-auto size-10 text-slate-300" />
          <p class="mt-3 text-sm text-slate-500 dark:text-slate-400">暂无轮播项，点击「新增轮播项」开始添加</p>
        </div>

        <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div
            v-for="b in [...banners].sort((a, b) => a.sort - b.sort)"
            :key="b.id"
            class="glass overflow-hidden rounded-2xl"
          >
            <!-- 预览图 -->
            <div class="relative h-40 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
              <img
                :src="resolveBannerImage(b.id, b.image)"
                :alt="b.title"
                class="h-full w-full object-cover"
                @error="markBannerFailed(b.id)"
              />
              <div class="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />

              <!-- 状态标签 -->
              <div class="absolute left-3 top-3 flex gap-2">
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="b.visible ? 'bg-emerald-500/90 text-white' : 'bg-slate-500/70 text-white'"
                >
                  {{ b.visible ? '显示' : '隐藏' }}
                </span>
                <span class="rounded-full bg-black/40 px-2 py-0.5 text-xs text-white">
                  排序 {{ b.sort }}
                </span>
              </div>

              <!-- 操作按钮 -->
              <div class="absolute right-3 top-3 flex gap-2">
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/60"
                  title="编辑"
                  @click="openBannerForm(b)"
                >
                  <AppIcon name="edit" class="size-4" />
                </button>
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg bg-black/40 text-white backdrop-blur-sm transition hover:bg-red-500/80"
                  title="删除"
                  @click="removeBanner(b)"
                >
                  <AppIcon name="trash" class="size-4" />
                </button>
              </div>

              <!-- 标题预览 -->
              <div class="absolute inset-x-0 bottom-0 p-3">
                <p class="truncate text-sm font-semibold text-white">{{ b.title }}</p>
                <p v-if="b.subtitle" class="mt-0.5 truncate text-xs text-white/75">{{ b.subtitle }}</p>
              </div>
            </div>

            <!-- 底部信息 -->
            <div class="flex items-center justify-between px-4 py-2.5 text-xs">
              <span class="text-slate-500 dark:text-slate-400">
                {{ b.kind }} · 跳转 {{ b.to }}
              </span>
              <button
                type="button"
                class="text-cyan-600 transition hover:text-cyan-700 dark:text-cyan-400"
                @click="toggleBannerVisible(b)"
              >
                {{ b.visible ? '隐藏' : '显示' }}
              </button>
            </div>
          </div>
        </div>

        <!-- 轮播图编辑表单弹窗 -->
        <div
          v-if="bannerFormOpen"
          class="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          @click.self="bannerFormOpen = false"
        >
          <div class="modal-surface max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl p-6 shadow-2xl">
            <div class="flex items-center justify-between">
              <h4 class="flex items-center gap-2 text-base font-bold">
                <AppIcon :name="bannerEditingId ? 'pen' : 'plus'" class="size-4 text-cyan-600 dark:text-cyan-400" />
                {{ bannerEditingId ? '编辑轮播项' : '新增轮播项' }}
              </h4>
              <button
                type="button"
                class="grid size-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                @click="bannerFormOpen = false"
              >
                <AppIcon name="x" class="size-5" />
              </button>
            </div>

            <form @submit.prevent="saveBanner">
              <!-- 基本信息 -->
              <div class="space-y-4">
                <div class="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">主标题</label>
                    <input
                      v-model="bannerForm.title"
                      type="text"
                      maxlength="80"
                      placeholder="主标题"
                      class="ui-field"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">分类类型</label>
                    <select
                      v-model="bannerForm.kind"
                      class="ui-field"
                    >
                      <option
                        v-for="opt in kindOptions"
                        :key="opt.value"
                        :value="opt.value"
                      >
                        {{ opt.label }}
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label class="mb-1 block text-xs text-slate-500">副标题</label>
                  <input
                    v-model="bannerForm.subtitle"
                    type="text"
                    maxlength="200"
                    placeholder="副标题"
                    class="ui-field"
                  />
                </div>

                <div>
                  <label class="mb-1 block text-xs text-slate-500">描述文字</label>
                  <textarea
                    v-model="bannerForm.desc"
                    rows="2"
                    maxlength="300"
                    placeholder="描述文字（可选）"
                    class="w-full resize-none rounded-lg border border-slate-300 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>

                <div class="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">跳转链接</label>
                    <input
                      v-model="bannerForm.to"
                      type="text"
                      maxlength="200"
                      placeholder="/posts 或 https://..."
                      class="ui-field"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">排序（小的在前）</label>
                    <input
                      v-model.number="bannerForm.sort"
                      type="number"
                      min="0"
                      max="999"
                      class="ui-field"
                    />
                  </div>
                </div>

                <!-- 图片上传 -->
                <div>
                  <label class="mb-1 block text-xs text-slate-500">背景图片</label>
                  <div class="flex items-center gap-3">
                    <div class="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800">
                      <img
                        :src="resolveBannerImage('form', bannerForm.image)"
                        class="h-full w-full object-cover"
                        alt="轮播图预览"
                        @error="markBannerFailed('form')"
                      />
                    </div>
                    <div class="flex-1">
                      <label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700">
                        <AppIcon name="upload" class="size-3.5" />
                        上传图片
                        <input type="file" accept="image/*" class="hidden" @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleBannerImageUpload(f); }" />
                      </label>
                      <p class="mt-1 text-xs text-slate-400">支持 jpg / png / webp / gif（gif 自動播放），≤ 5MB</p>
                    </div>
                  </div>
                </div>

                <!-- 视频背景（可选，存在时优先于图片） -->
                <div>
                  <label class="mb-1 block text-xs text-slate-500">背景视频 <span class="text-slate-400">（可选，优先级高于图片）</span></label>
                  <div class="flex items-center gap-3">
                    <div class="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800">
                      <video
                        v-if="bannerForm.video"
                        :src="bannerForm.video"
                        muted
                        loop
                        playsinline
                        class="h-full w-full object-cover"
                      />
                      <span v-else class="text-xs text-slate-400">无视频</span>
                    </div>
                    <div class="flex-1 space-y-1.5">
                      <div class="flex flex-wrap items-center gap-2">
                        <label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700">
                          <AppIcon name="upload" class="size-3.5" />
                          {{ bannerVideoUploading ? '上传中…' : '上传视频' }}
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            class="hidden"
                            :disabled="bannerVideoUploading"
                            @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleBannerVideoUpload(f); }"
                          />
                        </label>
                        <button
                          v-if="bannerForm.video"
                          type="button"
                          class="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs text-rose-500 transition-colors hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-900/20"
                          @click="bannerForm.video = ''"
                        >
                          <AppIcon name="x" class="size-3.5" />
                          移除视频
                        </button>
                      </div>
                      <p class="text-xs text-slate-400">支持 mp4 / webm / mov，≤ 50MB，移动端静音循环</p>
                    </div>
                  </div>
                </div>

                <div>
                  <label class="mb-1 block text-xs text-slate-500">渐变背景（无图片和视频时显示）</label>
                  <div class="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label class="mb-1 block text-[11px] text-slate-400">起始色</label>
                      <select v-model="gradientFrom" class="ui-field">
                        <option
                          v-for="opt in gradientFromOptions"
                          :key="opt.value"
                          :value="opt.value"
                        >
                          {{ opt.label }}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label class="mb-1 block text-[11px] text-slate-400">过渡色</label>
                      <select v-model="gradientVia" class="ui-field">
                        <option
                          v-for="opt in gradientViaOptions"
                          :key="opt.value"
                          :value="opt.value"
                        >
                          {{ opt.label }}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label class="mb-1 block text-[11px] text-slate-400">结束色</label>
                      <select v-model="gradientTo" class="ui-field">
                        <option
                          v-for="opt in gradientToOptions"
                          :key="opt.value"
                          :value="opt.value"
                        >
                          {{ opt.label }}
                        </option>
                      </select>
                    </div>
                  </div>
                  <p class="mt-1 text-xs text-slate-400">当前：{{ bannerForm.gradient }}</p>
                </div>
              </div>

              <!-- 文字显示开关 -->
              <div class="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
                <h4 class="mb-3 flex items-center gap-2 text-sm font-bold"><AppIcon name="sliders" class="size-4 text-cyan-600 dark:text-cyan-400" />文字显示开关</h4>
                <div class="flex flex-wrap gap-4">
                  <label class="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" v-model="bannerForm.showKind" class="accent-cyan-500" />
                    显示分类标签（博客/随笔/...）
                  </label>
                  <label class="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" v-model="bannerForm.showTitle" class="accent-cyan-500" />
                    显示主标题
                  </label>
                  <label class="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" v-model="bannerForm.showSubtitle" class="accent-cyan-500" />
                    显示副标题
                  </label>
                  <label class="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" v-model="bannerForm.showDesc" class="accent-cyan-500" />
                    显示描述文字
                  </label>
                  <label class="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" v-model="bannerForm.visible" class="accent-cyan-500" />
                    前台显示
                  </label>
                </div>
              </div>

              <!-- 主标题样式 -->
              <div class="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
                <h4 class="mb-3 flex items-center gap-2 text-sm font-bold"><AppIcon name="type" class="size-4 text-cyan-600 dark:text-cyan-400" />主标题样式</h4>
                <div class="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">字号 ({{ bannerForm.titleSize }}px)</label>
                    <input
                      v-model.number="bannerForm.titleSize"
                      type="range"
                      min="14"
                      max="120"
                      class="w-full accent-cyan-500"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">字重</label>
                    <select
                      v-model="bannerForm.titleWeight"
                      class="ui-field"
                    >
                      <option value="normal">常规</option>
                      <option value="medium">中等</option>
                      <option value="semibold">半粗</option>
                      <option value="bold">粗体</option>
                      <option value="900">特粗</option>
                    </select>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">颜色</label>
                    <div class="flex items-center gap-2">
                      <input
                        type="color"
                        v-model="bannerForm.titleColor"
                        class="h-10 w-12 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700"
                      />
                      <input
                        v-model="bannerForm.titleColor"
                        type="text"
                        class="flex-1 rounded-lg border border-slate-300 bg-slate-50/80 px-2 py-1.5 text-xs outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 副标题样式 -->
              <div class="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
                <h4 class="mb-3 flex items-center gap-2 text-sm font-bold"><AppIcon name="type" class="size-4 text-cyan-600 dark:text-cyan-400" />副标题样式</h4>
                <div class="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">字号 ({{ bannerForm.subtitleSize }}px)</label>
                    <input
                      v-model.number="bannerForm.subtitleSize"
                      type="range"
                      min="12"
                      max="48"
                      class="w-full accent-cyan-500"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">颜色</label>
                    <div class="flex items-center gap-2">
                      <input
                        type="color"
                        :value="String(bannerForm.subtitleColor).replace(/^rgba?\([^)]+\)$/, '#ffffff')"
                        @input="(e) => (bannerForm.subtitleColor = (e.target as HTMLInputElement).value)"
                        class="h-10 w-12 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700"
                      />
                      <input
                        v-model="bannerForm.subtitleColor"
                        type="text"
                        class="flex-1 rounded-lg border border-slate-300 bg-slate-50/80 px-2 py-1.5 text-xs outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 描述文字样式 -->
              <div class="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
                <h4 class="mb-3 flex items-center gap-2 text-sm font-bold"><AppIcon name="align-left" class="size-4 text-cyan-600 dark:text-cyan-400" />描述文字样式</h4>
                <div class="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">字号 ({{ bannerForm.descSize }}px)</label>
                    <input
                      v-model.number="bannerForm.descSize"
                      type="range"
                      min="10"
                      max="36"
                      class="w-full accent-cyan-500"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">颜色</label>
                    <div class="flex items-center gap-2">
                      <input
                        type="color"
                        :value="String(bannerForm.descColor).replace(/^rgba?\([^)]+\)$/, '#ffffff')"
                        @input="(e) => (bannerForm.descColor = (e.target as HTMLInputElement).value)"
                        class="h-10 w-12 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700"
                      />
                      <input
                        v-model="bannerForm.descColor"
                        type="text"
                        class="flex-1 rounded-lg border border-slate-300 bg-slate-50/80 px-2 py-1.5 text-xs outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 位置控制 -->
              <div class="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
                <h4 class="mb-3 flex items-center gap-2 text-sm font-bold"><AppIcon name="move" class="size-4 text-cyan-600 dark:text-cyan-400" />位置控制</h4>
                <div class="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">水平位置</label>
                    <select
                      v-model="bannerForm.textPosition"
                      class="ui-field"
                    >
                      <option value="left">左对齐</option>
                      <option value="center">居中</option>
                      <option value="right">右对齐</option>
                    </select>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">文字对齐</label>
                    <select
                      v-model="bannerForm.textAlign"
                      class="ui-field"
                    >
                      <option value="left">左对齐</option>
                      <option value="center">居中</option>
                      <option value="right">右对齐</option>
                    </select>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">垂直偏移 ({{ bannerForm.textOffsetY }}vh)</label>
                    <input
                      v-model.number="bannerForm.textOffsetY"
                      type="range"
                      min="-30"
                      max="30"
                      class="w-full accent-cyan-500"
                    />
                  </div>
                </div>
              </div>

              <p v-if="bannerErr" class="mt-4 text-xs text-red-500">{{ bannerErr }}</p>

              <div class="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                <button type="button" class="btn-ghost ui-btn--sm" @click="bannerFormOpen = false">
                  <AppIcon name="close" class="size-3.5" />
                  取消
                </button>
                <button type="submit" class="btn-primary ui-btn--sm" :disabled="bannerLoading">
                  <AppIcon name="check" class="size-3.5" />
                  {{ bannerLoading ? '保存中...' : '保存' }}
                </button>
              </div>
            </form>
          </div>
        </div>
  </section>
</template>
