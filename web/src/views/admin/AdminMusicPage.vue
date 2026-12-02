<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminMusicPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">音乐播放器</h2>
    <div class="space-y-5">
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <p class="mb-4 font-semibold">音乐播放器</p>

            <div class="space-y-4">
              <!-- 开关 -->
              <div class="flex items-center justify-between">
                <div>
                  <p class="font-medium">启用音乐播放器</p>
                  <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">开启后页面右侧靠壁显示音乐悬浮球（admin 页面自动隐藏）</p>
                </div>
                <ToggleSwitch
                  :model-value="musicEnabled"
                  :disabled="settingsSaving"
                  @update:model-value="toggleSetting('musicEnabled')"
                />
              </div>

              <div class="border-t border-slate-200 dark:border-slate-700" />

              <!-- 皮肤选择 -->
              <div>
                <p class="font-medium">播放器皮肤</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  面板展开时的视觉风格，共 {{ MUSIC_SKINS.length }} 款内置 + 自定义图片
                </p>
                <div class="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                  <button
                    v-for="sk in MUSIC_SKINS"
                    :key="sk.key"
                    type="button"
                    :disabled="settingsSaving"
                    :title="sk.desc"
                    class="group overflow-hidden rounded-xl border text-left transition-all disabled:opacity-50"
                    :class="
                      musicSkin === sk.key
                        ? 'border-transparent ring-2 ring-[rgb(var(--accent-1-rgb))]'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500'
                    "
                    @click="updateSettings({ musicSkin: sk.key } as any)"
                  >
                    <!-- 缩略预览 -->
                    <span
                      class="relative flex h-16 w-full items-end justify-between gap-1 p-2"
                      :style="{
                        ...sk.preview,
                        ...(sk.isImage && musicSkinBg
                          ? { backgroundImage: `url(${musicSkinBg})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                          : {}),
                      }"
                    >
                      <!-- 模拟面板元素 -->
                      <span class="flex flex-col gap-1">
                        <span class="block h-1.5 w-8 rounded-full bg-current opacity-35" />
                        <span class="block h-1.5 w-12 rounded-full bg-current opacity-25" />
                      </span>
                      <span
                        class="grid size-4 shrink-0 place-items-center rounded-full text-[8px]"
                        :style="{ background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }"
                      >
                        <span class="text-white">&#9654;</span>
                      </span>
                      <!-- 选中角标 -->
                      <span
                        v-if="musicSkin === sk.key"
                        class="absolute right-1 top-1 grid size-4 place-items-center rounded-full text-white"
                        :style="{ background: 'rgb(var(--accent-1-rgb))' }"
                      >
                        <AppIcon name="check" class="size-2.5" />
                      </span>
                    </span>
                    <span class="block bg-white px-2 py-1.5 dark:bg-slate-800">
                      <span class="block truncate text-xs font-medium text-slate-700 dark:text-slate-200">{{ sk.label }}</span>
                    </span>
                  </button>
                </div>
              </div>

              <!-- 自定义皮肤：上传图片 + 调节 -->
              <div v-if="musicSkin === 'custom'" class="rounded-xl border border-dashed border-slate-300 p-4 dark:border-slate-600">
                <label class="mb-1.5 block font-medium">自定义背景图片</label>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">上传一张图片作为音乐面板的背景（≤2MB，建议 600×900 以上竖图）</p>
                <div class="mt-3 flex flex-wrap items-center gap-3">
                  <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 transition-colors hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:text-slate-300 dark:hover:text-cyan-400">
                    <input
                      type="file"
                      accept="image/*"
                      class="hidden"
                      :disabled="settingsSaving"
                      @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleMusicSkinUpload(f); }"
                    />
                    <AppIcon name="upload" class="size-4" />
                    {{ musicSkinBg ? '更换图片' : '上传图片' }}
                  </label>
                  <div v-if="musicSkinBg" class="flex items-center gap-2">
                    <img :src="musicSkinBg" alt="皮肤预览" class="h-12 w-16 rounded border border-slate-200 object-cover dark:border-slate-600" />
                    <button type="button" class="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-600" :disabled="settingsSaving"
                      @click="updateSettings({ musicSkinBg: '' })">
                      <AppIcon name="trash" class="size-3.5" />
                      移除
                    </button>
                  </div>
                </div>

                <!-- 蒙层不透明度 -->
                <div class="mt-4">
                  <div class="flex items-center justify-between text-xs">
                    <label class="inline-flex items-center gap-1.5 font-medium">
                      <AppIcon name="eye" class="size-3.5" />
                      蒙层不透明度
                    </label>
                    <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ musicSkinOpacity }}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    :value="musicSkinOpacity"
                    class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                    :disabled="settingsSaving"
                    @change="updateSettings({ musicSkinOpacity: Number(($event.target as HTMLInputElement).value) })"
                  />
                  <p class="mt-1 text-[11px] text-slate-400">越低越透出图片，越高文字越清晰</p>
                </div>

                <!-- 面板模糊度 -->
                <div class="mt-4">
                  <div class="flex items-center justify-between text-xs">
                    <label class="inline-flex items-center gap-1.5 font-medium">
                      <AppIcon name="sparkle" class="size-3.5" />
                      面板模糊度
                    </label>
                    <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ musicSkinBlur }}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="40"
                    step="1"
                    :value="musicSkinBlur"
                    class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                    :disabled="settingsSaving"
                    @change="updateSettings({ musicSkinBlur: Number(($event.target as HTMLInputElement).value) })"
                  />
                  <p class="mt-1 text-[11px] text-slate-400">毛玻璃程度，0 为完全清晰</p>
                </div>
              </div>
            </div>
          </div>
    </div>
  </section>
</template>
