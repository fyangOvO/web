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
              内置 {{ visibleCompanionSkins.length }} 款精细矢量化身，发色 / 服饰 / 耳朵均按造型独立绘制。点右上角 × 可移除不需要的造型。
            </p>
            <div class="flex flex-wrap gap-2.5">
              <div
                v-for="sk in visibleCompanionSkins"
                :key="sk.key"
                class="group relative"
              >
              <button
                type="button"
                class="group w-[104px] rounded-2xl border p-2 text-center transition-all"
                :class="
                  companionSkin === sk.key
                    ? 'border-transparent shadow-md ring-2'
                    : 'border-slate-200 bg-white ui-border-accent-hover dark:border-slate-600 dark:bg-slate-800'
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
                <button
                  type="button"
                  class="absolute -right-1.5 -top-1.5 hidden size-5 place-items-center rounded-full bg-rose-500 text-xs font-bold text-white shadow group-hover:grid"
                  :title="`移除造型：${sk.label}`"
                  @click.stop="toggleCompanionStyleHidden(sk.key)"
                >×</button>
              </div>
            </div>
            <!-- 当前造型说明（矢量造型时显示） -->
            <p v-if="!COMPANION_STYLES.some((s) => s.key === companionSkin)" class="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {{ getCompanionSkin(companionSkin).desc }}
            </p>
          </div>

          <!-- 美术风格造型（图片型） -->
          <div class="mb-6">
            <div class="mb-2 flex items-center justify-between">
              <label class="block text-sm font-medium">美术风格造型</label>
              <button
                v-if="hiddenCompanionStyleLabels.length"
                type="button"
                class="text-xs text-sky-500 hover:underline"
                @click="restoreCompanionStyles"
              >恢復已移除（{{ hiddenCompanionStyleLabels.length }}）</button>
            </div>
            <p class="mb-3 text-xs text-slate-500 dark:text-slate-400">
              当前 {{ visibleCompanionStyles.length }} 个角色化身，点击即保存、前台实时生效。标「動作組」的角色有多段可配置动作；标「動圖」的只有单段循环动作。点右上角 × 可移除造型。
            </p>
            <div class="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
              <div v-for="st in visibleCompanionStyles" :key="st.key" class="group relative">
              <button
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
                <span class="block px-1 py-1 text-xs font-medium text-slate-700 dark:text-slate-200">{{ st.label }}</span>
                <span
                  v-if="st.actions"
                  class="mb-1 block text-[10px] font-medium text-violet-500"
                  :title="st.desc"
                >動作組</span>
                <span v-else-if="st.animated" class="mb-1 block text-[10px] font-medium text-sky-500">動圖</span>
              </button>
                <button
                  type="button"
                  class="absolute -right-1.5 -top-1.5 hidden size-5 place-items-center rounded-full bg-rose-500 text-xs font-bold text-white shadow group-hover:grid"
                  :title="`移除造型：${st.label}`"
                  @click.stop="toggleCompanionStyleHidden(st.key)"
                >×</button>
              </div>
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
                    : 'border-slate-200 bg-white text-slate-600 ui-border-accent-hover ui-hover-accent dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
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
                      : 'border-slate-200 bg-white text-slate-600 ui-border-accent-hover ui-hover-accent dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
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

          <!-- 動作組配置：仅动作组角色显示 -->
          <div v-if="companionHasActions" class="mb-6 rounded-2xl border border-violet-200 bg-violet-50/40 p-4 dark:border-violet-800/50 dark:bg-violet-900/10">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <label class="block text-sm font-medium">動作組配置</label>
                <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  前台点击看板娘弹出动作菜单，点选项才播放对应动图并显示气泡文字；待机动作平时循环，不进菜单。
                </p>
              </div>
              <button type="button" class="btn-primary ui-btn--compact" @click="submitCompanionActions">
                <AppIcon name="check" class="size-3.5" />
                保存動作組
              </button>
            </div>

            <div class="space-y-2.5">
              <div
                v-for="(act, idx) in actionForm"
                :key="act.key"
                class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/70"
              >
                <div class="flex items-center gap-2">
                  <span class="flex flex-col gap-0.5">
                    <button type="button" class="text-xs text-slate-400 hover:text-slate-700 disabled:opacity-30" :disabled="idx === 0" title="上移" @click="moveCompanionAction(act.key, -1)">▲</button>
                    <button type="button" class="text-xs text-slate-400 hover:text-slate-700 disabled:opacity-30" :disabled="idx === actionForm.length - 1" title="下移" @click="moveCompanionAction(act.key, 1)">▼</button>
                  </span>
                  <div class="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-700">
                    <img v-if="act.image" :src="act.image" :alt="act.label" class="size-full object-contain" />
                    <AppIcon v-else name="image" class="size-5 text-slate-400" />
                  </div>
                  <span v-if="act.isIdle" class="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-600 dark:bg-violet-900/40 dark:text-violet-300">待機</span>
                  <div class="min-w-0 flex-1 space-y-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <input v-model="act.label" class="ui-field !w-28 !py-1 text-xs" placeholder="動作名稱" maxlength="16" />
                      <label class="btn-ghost ui-btn--compact cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          class="hidden"
                          @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) uploadCompanionActionImage(act.key, f); (e.target as HTMLInputElement).value = ''; }"
                        />
                        <AppIcon name="image" class="size-3.5" />
                        {{ act.image ? '換圖' : '傳動圖' }}
                      </label>
                      <ToggleSwitch :model-value="act.enabled" :title="act.enabled ? '啟用中' : '已停用'" @update:model-value="act.enabled = $event" />
                      <button type="button" class="ml-auto text-xs text-rose-500 hover:underline" @click="removeCompanionAction(act.key)">刪除</button>
                    </div>
                    <input
                      v-model="act.bubble"
                      class="ui-field !py-1 text-xs"
                      placeholder="點擊此動作時顯示的氣泡文字（留空用內置對話）"
                      maxlength="80"
                    />
                  </div>
                </div>
              </div>
            </div>

            <button type="button" class="btn-ghost ui-btn--compact mt-3" @click="addCompanionAction">
              <AppIcon name="plus" class="size-3.5" />
              新增動作
            </button>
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
