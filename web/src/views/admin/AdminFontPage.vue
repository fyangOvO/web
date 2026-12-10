<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminFontPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">站点字体</h2>
    <div class="space-y-5">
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
                  : 'border-slate-200 bg-white text-slate-700 ui-border-accent-hover dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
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
    </div>
  </section>
</template>
