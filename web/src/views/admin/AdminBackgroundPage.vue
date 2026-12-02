<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminBackgroundPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">背景效果</h2>
    <div class="space-y-5">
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
    </div>
  </section>
</template>
