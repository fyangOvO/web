<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminCompanionPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">看板娘</h2>
    <div class="space-y-5">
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
    </div>
  </section>
</template>
