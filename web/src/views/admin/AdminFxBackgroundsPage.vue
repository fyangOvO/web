<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminFxBackgroundsPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">FX 背景模板</h2>
    <div class="space-y-5">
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
    </div>
  </section>
</template>
