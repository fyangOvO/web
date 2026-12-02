<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import { useAdminAlbum } from '../../composables/admin/useAdminAlbum';
import { loading } from '../../composables/admin/useAdminData';

/** 后台独立页面：album，分类/照片弹层归位到本页。 */
export default defineComponent({
  components: { AppIcon, ToggleSwitch, },
  name: 'AdminAlbumPage',
  setup() {
    return {
      ...useAdminAlbum(),
      loading,
      AppIcon,
      ToggleSwitch,
    };
  },
});
</script>

<template>
  <section class="admin-page">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-semibold">相册分类</h2>
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-90"
            :style="{ background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }"
            @click="openAlbumCatForm()"
          >
            <AppIcon name="plus" class="size-4" />
            新建分类
          </button>
        </div>

        <!-- 版面配置 -->
        <div class="mb-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <AppIcon name="sliders" class="size-4" />
                版面配置
              </h3>
              <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                控制前台相册墙、相册卡片与相册内照片的摆放效果
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <a
                href="/album"
                target="_blank"
                rel="noopener"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300"
              >
                <AppIcon name="external" class="size-3.5" />
                前台预览
              </a>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300"
                @click="resetAlbumLayout"
              >
                还原默认
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
                :style="{ background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }"
                :disabled="albumLayoutSaving"
                @click="saveAlbumLayout"
              >
                <AppIcon :name="albumLayoutSaving ? 'refresh-cw' : 'check'" class="size-3.5" />
                {{ albumLayoutSaving ? '保存中…' : '保存配置' }}
              </button>
            </div>
          </div>

          <div class="grid gap-4 lg:grid-cols-2">
            <!-- 相册墙 -->
            <div class="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-900/30">
              <h4 class="mb-3 text-sm font-medium text-slate-800 dark:text-slate-100">相册墙（相册列表页）</h4>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">摆放风格</label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in WALL_LAYOUT_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
                    :class="segClass(albumLayoutForm.wall.layout === opt.value)"
                    :style="segStyle(albumLayoutForm.wall.layout === opt.value)"
                    @click="albumLayoutForm.wall.layout = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
                <p class="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                  {{ WALL_LAYOUT_OPTIONS.find((o) => o.value === albumLayoutForm.wall.layout)?.desc }}
                </p>
              </div>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">列数</label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in WALL_COL_OPTIONS"
                    :key="String(opt.value)"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
                    :class="segClass(albumLayoutForm.wall.columns === opt.value)"
                    :style="segStyle(albumLayoutForm.wall.columns === opt.value)"
                    @click="albumLayoutForm.wall.columns = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">卡片尺寸</label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in WALL_SIZE_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
                    :class="segClass(albumLayoutForm.wall.size === opt.value)"
                    :style="segStyle(albumLayoutForm.wall.size === opt.value)"
                    @click="albumLayoutForm.wall.size = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div v-if="albumLayoutForm.wall.layout === 'tilt'" class="mb-3">
                <label class="mb-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>错落角度</span>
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
                  显示照片数量
                </label>
                <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <ToggleSwitch v-model="albumLayoutForm.wall.showDesc" />
                  显示相册描述
                </label>
              </div>
            </div>

            <!-- 相册内照片 -->
            <div class="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-900/30">
              <h4 class="mb-3 text-sm font-medium text-slate-800 dark:text-slate-100">相册内照片</h4>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">摆放风格</label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in PHOTO_LAYOUT_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
                    :class="segClass(albumLayoutForm.photos.layout === opt.value)"
                    :style="segStyle(albumLayoutForm.photos.layout === opt.value)"
                    @click="albumLayoutForm.photos.layout = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
                <p class="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                  {{ PHOTO_LAYOUT_OPTIONS.find((o) => o.value === albumLayoutForm.photos.layout)?.desc }}
                </p>
              </div>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">列数</label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in PHOTO_COL_OPTIONS"
                    :key="String(opt.value)"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
                    :class="segClass(albumLayoutForm.photos.columns === opt.value)"
                    :style="segStyle(albumLayoutForm.photos.columns === opt.value)"
                    @click="albumLayoutForm.photos.columns = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">间距</label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in PHOTO_GAP_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all"
                    :class="segClass(albumLayoutForm.photos.gap === opt.value)"
                    :style="segStyle(albumLayoutForm.photos.gap === opt.value)"
                    @click="albumLayoutForm.photos.gap = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div class="mb-3">
                <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">
                  裁剪比例
                  <span v-if="albumLayoutForm.photos.layout !== 'grid'">（仅等宽网格生效）</span>
                </label>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="opt in PHOTO_RATIO_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40"
                    :class="segClass(albumLayoutForm.photos.ratio === opt.value)"
                    :style="segStyle(albumLayoutForm.photos.ratio === opt.value)"
                    :disabled="albumLayoutForm.photos.layout !== 'grid'"
                    @click="albumLayoutForm.photos.ratio = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div class="pt-1">
                <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <ToggleSwitch v-model="albumLayoutForm.photos.rounded" />
                  照片圆角
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- 分类列表 -->
        <div v-if="!albumCurrentCat" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="cat in albumCategories"
            :key="cat.id"
            class="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all hover:shadow-md dark:border-slate-700 dark:bg-slate-800"
          >
            <div class="relative h-36 w-full overflow-hidden bg-slate-100 dark:bg-slate-700">
              <img
                v-if="cat.cover"
                :src="cat.cover"
                :alt="cat.title"
                class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div
                v-else
                class="flex h-full w-full items-center justify-center text-4xl"
                :style="{ background: 'linear-gradient(135deg, rgba(var(--accent-1-rgb), 0.2), rgba(var(--accent-2-rgb), 0.2))' }"
              >
                📷
              </div>
              <button
                type="button"
                class="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100"
                @click="openAlbumPhotos(cat)"
              >
                <span class="inline-flex items-center gap-1.5 rounded-md bg-white/20 px-3 py-1 text-sm backdrop-blur">
                  <AppIcon name="image" class="size-4" />
                  查看照片
                </span>
              </button>
            </div>
            <div class="p-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <h3 class="flex items-center gap-1.5 font-medium text-slate-900 dark:text-white">
                    {{ cat.title }}
                    <span v-if="cat.hasPassword" class="text-xs" title="已设置分类密码">🔒</span>
                  </h3>
                  <p v-if="cat.desc" class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{{ cat.desc }}</p>
                </div>
                <div class="flex gap-1">
                  <button
                    type="button"
                    class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-slate-700"
                    title="编辑"
                    @click.stop="openAlbumCatForm(cat)"
                  >
                    <AppIcon name="edit" class="size-4" />
                  </button>
                  <button
                    type="button"
                    class="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/30"
                    title="删除"
                    @click.stop="removeAlbumCategory(cat)"
                  >
                    <AppIcon name="trash" class="size-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div
            v-if="!albumCategories.length"
            class="col-span-full rounded-xl border-2 border-dashed border-slate-200 p-10 text-center text-sm text-slate-400 dark:border-slate-700"
          >
            暂无相册分类，点击上方「+ 新建分类」开始
          </div>
        </div>

        <!-- 照片管理 -->
        <div
          v-else
          class="album-dropzone relative min-h-[300px] rounded-xl border-2 transition-colors"
          :class="albumDragActive ? 'border-cyan-400 bg-cyan-50/50 dark:bg-cyan-900/20' : 'border-transparent'"
          @dragenter="onAlbumDragEnter"
          @dragover="onAlbumDragEnter"
          @dragleave="onAlbumDragLeave"
          @drop="onAlbumDrop"
        >
          <!-- 拖拽覆盖层 -->
          <Transition name="fade">
            <div
              v-if="albumDragActive"
              class="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl bg-cyan-500/10 backdrop-blur-sm"
            >
              <AppIcon name="upload" class="mb-2 size-10 text-cyan-500" />
              <p class="text-base font-medium text-cyan-600 dark:text-cyan-400">松开鼠标上传图片</p>
              <p class="mt-1 text-xs text-cyan-500/70">支持多张图片，最大 8MB/张</p>
            </div>
          </Transition>

          <div class="mb-4 flex items-center justify-between gap-3">
            <button
              type="button"
              class="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              @click="albumCurrentCat = null; albumPhotos = []"
            >
              <AppIcon name="chevron-left" class="size-4" />
              返回分类
            </button>
            <h3 class="flex-1 text-center font-medium">
              {{ albumCurrentCat.title }} <span class="text-xs text-slate-400">({{ albumPhotos.length }} 张)</span>
            </h3>
            <label
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-90"
              :style="{ background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }"
            >
              <input
                type="file"
                accept="image/*"
                multiple
                class="hidden"
                :disabled="albumUploading"
                @change="(e) => { albumUploadCatId = albumCurrentCat!.id; uploadAlbumPhotos((e.target as HTMLInputElement).files); (e.target as HTMLInputElement).value = ''; }"
              />
              <AppIcon v-if="!albumUploading" name="upload" class="size-4" />
              <span>{{ albumUploading ? '上传中...' : '上传照片' }}</span>
            </label>
          </div>

          <!-- 照片网格 -->
          <div v-if="albumPhotos.length" class="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            <div
              v-for="p in albumPhotos"
              :key="p.id"
              class="group relative overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-700"
            >
              <img
                :src="p.url"
                :alt="p.caption || ''"
                loading="lazy"
                class="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div class="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-2 py-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                <span class="truncate text-xs text-white">{{ p.caption }}</span>
                <div class="flex gap-1">
                  <button
                    type="button"
                    class="rounded p-1 text-white/80 hover:bg-white/20"
                    title="编辑"
                    @click.stop="openPhotoForm(p)"
                  >
                    <AppIcon name="edit" class="size-3.5" />
                  </button>
                  <button
                    type="button"
                    class="rounded p-1 text-white/80 hover:bg-rose-500"
                    title="删除"
                    @click.stop="removePhoto(p)"
                  >
                    <AppIcon name="trash" class="size-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- 空状态：拖拽提示 -->
          <div v-else class="flex flex-col items-center justify-center py-16">
            <div class="mb-3 rounded-full p-4" :style="{ background: 'linear-gradient(135deg, rgba(var(--accent-1-rgb), 0.15), rgba(var(--accent-2-rgb), 0.15))' }">
              <AppIcon name="upload" class="size-8" :style="{ color: 'var(--accent-1)' }" />
            </div>
            <p class="text-sm font-medium text-slate-600 dark:text-slate-300">拖放图片到此处或点击上方按钮上传</p>
            <p class="mt-1 text-xs text-slate-400">支持多张图片同时上传，最大 8MB/张</p>
          </div>
        </div>

        <!-- 相册分类编辑弹窗（从 AdminLayout 归位） -->
        <Transition name="fade">
          <div
            v-if="albumFormOpen"
            class="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
            @click.self="albumFormOpen = false"
          >
            <div class="modal-surface w-full max-w-md rounded-2xl p-6 shadow-2xl">
              <h3 class="mb-4 flex items-center gap-2 border-b border-slate-200/70 pb-4 text-lg font-semibold text-slate-900 dark:border-slate-700/60 dark:text-white">
                <AppIcon :name="albumEditingCat ? 'pen' : 'plus'" class="size-5 text-cyan-600 dark:text-cyan-400" />
                {{ albumEditingCat ? '编辑相册分类' : '新建相册分类' }}
              </h3>
              <form class="space-y-4" @submit.prevent="saveAlbumCategory">
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">标题 *</label>
                  <input
                    v-model="albumForm.title"
                    required
                    maxlength="40"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    placeholder="例如：旅行、美食、日常"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">描述</label>
                  <textarea
                    v-model="albumForm.desc"
                    maxlength="120"
                    rows="2"
                    class="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    placeholder="可选"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">封面</label>
                  <div v-if="albumForm.cover" class="relative mb-2 h-24 w-full overflow-hidden rounded-lg">
                    <img :src="albumForm.cover" class="h-full w-full object-cover" />
                    <button
                      type="button"
                      class="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-xs text-white transition-colors hover:bg-black/80"
                      @click="albumForm.cover = ''"
                    >
                      <AppIcon name="x" class="size-3" />
                      移除
                    </button>
                  </div>
                  <label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500 hover:border-cyan-400 hover:text-cyan-500 dark:border-slate-600 dark:text-slate-400">
                    <input
                      type="file"
                      accept="image/*"
                      class="hidden"
                      @change="handleAlbumCoverUpload"
                    />
                    <AppIcon name="upload" class="size-3.5" />
                    上传封面图片（≤2MB）
                  </label>
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">排序</label>
                  <input
                    v-model.number="albumForm.sort"
                    type="number"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </div>
                <!-- 密码设置 -->
                <div class="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-600">
                  <div class="flex items-center justify-between">
                    <label class="text-xs font-medium text-slate-600 dark:text-slate-300">
                      分類密碼（可選）
                    </label>
                    <div v-if="albumEditingCat?.hasPassword" class="text-xs text-amber-500">
                      🔒 已設置密碼
                    </div>
                  </div>
                  <div v-if="albumEditingCat?.hasPassword" class="mb-1 flex items-center gap-2">
                    <input
                      v-model="albumForm.clearPassword"
                      type="checkbox"
                      id="clearPwd"
                      class="h-3.5 w-3.5 rounded border-slate-300 accent-cyan-500 dark:border-slate-500"
                    />
                    <label for="clearPwd" class="text-xs text-slate-500 dark:text-slate-400">清除密碼保護</label>
                  </div>
                  <input
                    v-model="albumForm.password"
                    type="password"
                    :disabled="albumForm.clearPassword"
                    maxlength="64"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    :placeholder="albumEditingCat ? '留空則保持原密碼不變' : '為該分類設置獨立密碼（可選）'"
                  />
                  <input
                    v-model="albumForm.passwordConfirm"
                    type="password"
                    :disabled="albumForm.clearPassword || !albumForm.password"
                    maxlength="64"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    placeholder="再次輸入密碼確認"
                  />
                </div>
                <div class="mt-5 flex justify-end gap-3 border-t border-slate-200/70 pt-5 dark:border-slate-700/60">
                  <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="albumFormOpen = false">
                    <AppIcon name="close" class="size-3.5" />
                    取消
                  </button>
                  <button type="submit" class="btn-primary !px-5 !py-2 text-xs">
                    <AppIcon name="check" class="size-3.5" />
                    保存
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Transition>

        <!-- 照片编辑弹窗（从 AdminLayout 归位） -->
        <Transition name="fade">
          <div
            v-if="albumPhotoFormOpen"
            class="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
            @click.self="albumPhotoFormOpen = false"
          >
            <div class="modal-surface w-full max-w-sm rounded-2xl p-6 shadow-2xl">
              <h3 class="mb-4 flex items-center gap-2 border-b border-slate-200/70 pb-4 text-lg font-semibold text-slate-900 dark:border-slate-700/60 dark:text-white">
                <AppIcon name="pen" class="size-5 text-cyan-600 dark:text-cyan-400" />
                编辑照片
              </h3>
              <form class="space-y-4" @submit.prevent="savePhotoForm">
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">说明文字</label>
                  <input
                    v-model="albumPhotoForm.caption"
                    maxlength="80"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    placeholder="可选"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">所属分类</label>
                  <select
                    v-model="albumPhotoForm.categoryId"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option v-for="c in albumCategories" :key="c.id" :value="c.id">{{ c.title }}</option>
                  </select>
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">排序</label>
                  <input
                    v-model.number="albumPhotoForm.sort"
                    type="number"
                    class="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-cyan-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </div>
                <div class="mt-5 flex justify-end gap-3 border-t border-slate-200/70 pt-5 dark:border-slate-700/60">
                  <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="albumPhotoFormOpen = false">
                    <AppIcon name="close" class="size-3.5" />
                    取消
                  </button>
                  <button type="submit" class="btn-primary !px-5 !py-2 text-xs">
                    <AppIcon name="check" class="size-3.5" />
                    保存
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Transition>
  </section>
</template>
