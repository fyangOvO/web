<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminLanguagePage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">站点语言</h2>
    <div class="space-y-5">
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
                  : 'border-slate-200 bg-white text-slate-700 ui-border-accent-hover dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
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
    </div>
  </section>
</template>
