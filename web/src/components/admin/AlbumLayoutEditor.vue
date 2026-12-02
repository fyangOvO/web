<script setup lang="ts">
/**
 * AlbumLayoutEditor —— 相冊「相冊內照片」版面配置編輯器。
 * 全局配置（設置頁）與分類級獨立配置（分類編輯彈窗）共用同一套表單。
 */
import type { AlbumPhotoSettings } from '../../api';
import AppIcon from '../ui/AppIcon.vue';
import ToggleSwitch from '../ui/ToggleSwitch.vue';
import {
  ALBUM_PHOTO_PRESETS,
  PHOTO_COL_OPTIONS,
  PHOTO_GAP_OPTIONS,
  PHOTO_LAYOUT_OPTIONS,
  PHOTO_RATIO_OPTIONS,
  isPresetActive,
  segClass,
  segStyle,
} from '../../composables/admin/useAdminSettings';

/** 一鍵套用預設：整組 emit 新物件，之後仍可單項微調。 */
function applyPreset(preset: (typeof ALBUM_PHOTO_PRESETS)[number]): void {
  emit('update:modelValue', { ...preset.settings });
}

const props = defineProps<{
  modelValue: AlbumPhotoSettings;
  mode?: 'global' | 'category';
}>();

const emit = defineEmits<{ 'update:modelValue': [value: AlbumPhotoSettings] }>();

/** 以新物件 emit，保持 v-model 單向數據流。 */
function update<K extends keyof AlbumPhotoSettings>(key: K, value: AlbumPhotoSettings[K]): void {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
</script>

<template>
  <div class="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-900/30">
    <h4 class="mb-1 text-sm font-medium text-slate-800 dark:text-slate-100">相冊內照片</h4>
    <p v-if="mode === 'category'" class="mb-3 text-[11px] text-slate-400">
      僅套用於此分類，不跟隨全局配置
    </p>
    <div v-else class="mb-3" />

    <!-- 快速預設：一鍵填入整套參數 -->
    <div class="mb-4 rounded-lg border border-cyan-200/70 bg-cyan-50/50 p-3 dark:border-cyan-800/50 dark:bg-cyan-950/20">
      <label class="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
        <AppIcon name="sparkles" class="size-3.5 text-cyan-500" />
        快速預設（點一下套用，之後仍可微調）
      </label>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="preset in ALBUM_PHOTO_PRESETS"
          :key="preset.key"
          type="button"
          :title="preset.desc"
          class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
          :class="segClass(isPresetActive(modelValue, preset))"
          :style="segStyle(isPresetActive(modelValue, preset))"
          @click="applyPreset(preset)"
        >
          {{ preset.label }}
        </button>
      </div>
      <p class="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
        {{ ALBUM_PHOTO_PRESETS.find((p) => isPresetActive(modelValue, p))?.desc || '目前為自定義配置' }}
      </p>
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">擺放風格</label>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in PHOTO_LAYOUT_OPTIONS"
          :key="opt.value"
          type="button"
          class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
          :class="segClass(modelValue.layout === opt.value)"
          :style="segStyle(modelValue.layout === opt.value)"
          @click="update('layout', opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
      <p class="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
        {{ PHOTO_LAYOUT_OPTIONS.find((o) => o.value === modelValue.layout)?.desc }}
      </p>
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">列數</label>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in PHOTO_COL_OPTIONS"
          :key="String(opt.value)"
          type="button"
          class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
          :class="segClass(modelValue.columns === opt.value)"
          :style="segStyle(modelValue.columns === opt.value)"
          @click="update('columns', opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">間距</label>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in PHOTO_GAP_OPTIONS"
          :key="opt.value"
          type="button"
          class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
          :class="segClass(modelValue.gap === opt.value)"
          :style="segStyle(modelValue.gap === opt.value)"
          @click="update('gap', opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">
        裁剪比例
        <span v-if="modelValue.layout !== 'grid'">（僅等寬網格生效）</span>
      </label>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in PHOTO_RATIO_OPTIONS"
          :key="opt.value"
          type="button"
          class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40"
          :class="segClass(modelValue.ratio === opt.value)"
          :style="segStyle(modelValue.ratio === opt.value)"
          :disabled="modelValue.layout !== 'grid'"
          @click="update('ratio', opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div class="pt-1">
      <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <ToggleSwitch :model-value="modelValue.rounded" @update:model-value="update('rounded', $event)" />
        照片圓角
      </label>
    </div>
  </div>
</template>
