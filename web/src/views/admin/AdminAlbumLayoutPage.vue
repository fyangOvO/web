<script lang="ts">
import { defineComponent } from 'vue';
import type { AlbumLayout } from '../../api';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminAlbumLayoutPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">相册版面</h2>
    <div class="space-y-5">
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
  </section>
</template>
