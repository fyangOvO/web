<script setup lang="ts">
/**
 * AlbumLayoutEditor —— 相冊「相冊內照片」版面配置編輯器。
 * 全局配置（設置頁）與分類級獨立配置（分類編輯彈窗）共用同一套表單。
 */
import { computed } from 'vue';
import type { AlbumPhotoSettings } from '../../api';
import AppIcon from '../ui/AppIcon.vue';
import ToggleSwitch from '../ui/ToggleSwitch.vue';
import UiSegmented from '../ui/UiSegmented.vue';
import {
  ALBUM_PHOTO_PRESETS,
  PHOTO_COL_OPTIONS,
  PHOTO_GAP_OPTIONS,
  PHOTO_LAYOUT_OPTIONS,
  PHOTO_RATIO_OPTIONS,
  isPresetActive,
} from '../../composables/admin/useAdminSettings';

const props = defineProps<{
  modelValue: AlbumPhotoSettings;
  mode?: 'global' | 'category';
}>();

const emit = defineEmits<{ 'update:modelValue': [value: AlbumPhotoSettings] }>();

/** 快速預設的選項：5 個字段無法用 === 比較，交由 activeValue 覆蓋高亮判定。 */
const presetOptions = computed(() =>
  ALBUM_PHOTO_PRESETS.map((p) => ({ value: p.key, label: p.label, desc: p.desc })),
);
const activePresetKey = computed(
  () => ALBUM_PHOTO_PRESETS.find((p) => isPresetActive(props.modelValue, p))?.key ?? null,
);

/** 一鍵套用預設：按 key 查找，整組 emit 新物件，之後仍可單項微調。 */
function applyPresetByKey(key: string | number): void {
  const preset = ALBUM_PHOTO_PRESETS.find((p) => p.key === key);
  if (preset) emit('update:modelValue', { ...preset.settings });
}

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
      <UiSegmented
        :options="presetOptions"
        :active-value="activePresetKey"
        aria-label="快速預設"
        @update:model-value="applyPresetByKey"
      />
      <p class="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
        {{ ALBUM_PHOTO_PRESETS.find((p) => isPresetActive(modelValue, p))?.desc || '目前為自定義配置' }}
      </p>
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">擺放風格</label>
      <UiSegmented
        :options="PHOTO_LAYOUT_OPTIONS"
        :model-value="modelValue.layout"
        aria-label="擺放風格"
        @update:model-value="update('layout', $event as AlbumPhotoSettings['layout'])"
      />
      <p class="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
        {{ PHOTO_LAYOUT_OPTIONS.find((o) => o.value === modelValue.layout)?.desc }}
      </p>
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">列數</label>
      <UiSegmented
        :options="PHOTO_COL_OPTIONS"
        :model-value="modelValue.columns"
        aria-label="列數"
        @update:model-value="update('columns', $event as AlbumPhotoSettings['columns'])"
      />
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">間距</label>
      <UiSegmented
        :options="PHOTO_GAP_OPTIONS"
        :model-value="modelValue.gap"
        aria-label="間距"
        @update:model-value="update('gap', $event as AlbumPhotoSettings['gap'])"
      />
    </div>

    <div class="mb-3">
      <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">
        裁剪比例
        <span v-if="modelValue.layout !== 'grid'">（僅等寬網格生效）</span>
      </label>
      <UiSegmented
        :options="PHOTO_RATIO_OPTIONS"
        :model-value="modelValue.ratio"
        :disabled="modelValue.layout !== 'grid'"
        aria-label="裁剪比例"
        @update:model-value="update('ratio', $event as AlbumPhotoSettings['ratio'])"
      />
    </div>

    <div class="pt-1">
      <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <ToggleSwitch :model-value="modelValue.rounded" @update:model-value="update('rounded', $event)" />
        照片圓角
      </label>
    </div>
  </div>
</template>
