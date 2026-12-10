<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { Note, Profile } from '../types';
import {
  adminLogin,
  adminUploadNoteImages,
  adminCreateNote,
  adminUpdateNote,
  setAdminToken,
  getProfile,
} from '../api';
import AppIcon from './ui/AppIcon.vue';
import { useI18n } from '../composables/useI18n';

const { $t, $tFmt } = useI18n();
const props = withDefaults(defineProps<{ note?: Note | null }>(), { note: null });
const emit = defineEmits<{ saved: []; cancel: [] }>();

const MAX_IMAGES = 9;
const MAX_SIZE = 8 * 1024 * 1024;
const isEdit = !!props.note;

interface ImageItem {
  key: string;
  url: string;
  file: File | null;
  isNew: boolean;
}

let itemKey = 0;
const nextKey = () => `img-${Date.now()}-${itemKey++}`;
// 用一个有序列表同时承载已有图片与新图片，封面永远是第 0 张
const items = ref<ImageItem[]>((props.note?.images ?? []).map((url) => ({ key: nextKey(), url, file: null, isNew: false })));
const title = ref(props.note?.title ?? '');
const content = ref(props.note?.content ?? '');
const tags = ref<string[]>([...(props.note?.tags ?? [])]);
const tagInput = ref('');
// 留空时后端会回退到个人资料里的姓名
const author = ref(props.note?.author ?? '');
const profile = ref<Profile | null>(null);

const busy = ref(false);
const err = ref('');
// 前台编辑每次打开都重新验证密码，不复用 localStorage 里的旧令牌
const needLogin = ref(true);
const password = ref('');
const loginErr = ref('');

const totalCount = computed(() => items.value.length);
const coverUrl = computed(() => items.value[0]?.url ?? '');
const previewAuthor = computed(
  () => author.value.trim() || props.note?.author || profile.value?.name || $t('common.author'),
);

const fileInput = ref<HTMLInputElement | null>(null);
const draggingIndex = ref<number | null>(null);
const dragOverIndex = ref<number | null>(null);
const isDroppingFile = ref(false);

function pickImage() {
  fileInput.value?.click();
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  addFiles(Array.from(input.files ?? []));
  input.value = '';
}

function addFiles(list: File[]) {
  err.value = '';
  for (const file of list) {
    if (!file.type.startsWith('image/')) continue;
    if (totalCount.value >= MAX_IMAGES) {
      err.value = $tFmt('notes.editor.imageCount', { current: MAX_IMAGES, max: MAX_IMAGES });
      break;
    }
    if (file.size > MAX_SIZE) {
      err.value = $tFmt('notes.editor.fileTooLarge', { name: file.name });
      continue;
    }
    items.value.push({ key: nextKey(), url: URL.createObjectURL(file), file, isNew: true });
  }
}

function onFileDrop(e: DragEvent) {
  isDroppingFile.value = false;
  addFiles(Array.from(e.dataTransfer?.files ?? []));
}

function removeImage(i: number) {
  const [item] = items.value.splice(i, 1);
  if (item?.isNew) URL.revokeObjectURL(item.url);
}

function setCover(i: number) {
  if (i <= 0 || i >= items.value.length) return;
  const [item] = items.value.splice(i, 1);
  items.value.unshift(item);
}

function onThumbDragStart(i: number, e: DragEvent) {
  draggingIndex.value = i;
  e.dataTransfer?.setData('text/plain', String(i));
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

function onThumbDragOver(i: number, e: DragEvent) {
  if (draggingIndex.value === null) return;
  e.preventDefault();
  dragOverIndex.value = i;
}

function onThumbDrop(i: number, e: DragEvent) {
  if (draggingIndex.value === null) return;
  e.preventDefault();
  e.stopPropagation();
  const raw = e.dataTransfer?.getData('text/plain');
  const from = Number.isFinite(Number(raw)) && raw ? Number(raw) : draggingIndex.value;
  if (from !== null && from !== i && from < items.value.length) {
    const [item] = items.value.splice(from, 1);
    items.value.splice(i, 0, item);
  }
  resetDrag();
}

function resetDrag() {
  draggingIndex.value = null;
  dragOverIndex.value = null;
}

function addTag(raw: string) {
  for (const part of raw.split(/[，,#\s]+/)) {
    const tag = part.trim().slice(0, 16);
    if (tag && !tags.value.includes(tag) && tags.value.length < 10) tags.value.push(tag);
  }
  tagInput.value = '';
}

function removeTag(i: number) {
  tags.value.splice(i, 1);
}

async function ensureLogin() {
  loginErr.value = '';
  if (!password.value) {
    loginErr.value = $t('notes.editor.pleaseEnterPassword');
    return false;
  }
  try {
    const { token } = await adminLogin(password.value);
    setAdminToken(token);
    needLogin.value = false;
    password.value = '';
    return true;
  } catch (e: any) {
    loginErr.value = e?.response?.data?.error ?? $t('notes.editor.loginFailed');
    return false;
  }
}

async function save() {
  err.value = '';
  loginErr.value = '';
  if (!title.value.trim()) {
    err.value = $t('notes.editor.pleaseEnterTitle');
    return;
  }
  if (!totalCount.value) {
    err.value = $t('notes.editor.pleaseKeepOneImage');
    return;
  }
  busy.value = true;
  try {
    if (!(await ensureLogin())) return;

    const newFiles = items.value.filter((i) => i.isNew && i.file).map((i) => i.file as File);
    const newUrls = newFiles.length ? (await adminUploadNoteImages(newFiles)).urls : [];
    let cursor = 0;
    const images = items.value.map((item) => (item.isNew ? newUrls[cursor++] : item.url));
    const payload = {
      title: title.value.trim(),
      content: content.value.trim(),
      author: author.value.trim(),
      images,
      tags: tags.value,
    };
    if (isEdit) await adminUpdateNote(props.note!.id, payload);
    else await adminCreateNote(payload);
    emit('saved');
  } catch (e: any) {
    err.value = e?.response?.data?.error ?? (isEdit ? $t('notes.editor.saveFailed') : $t('notes.editor.publishFailed'));
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  getProfile()
    .then((p) => (profile.value = p))
    .catch(() => {
      // 预览头像取不到时回退为文字头像，不影响编辑
    });
});

onBeforeUnmount(() => {
  items.value.forEach((item) => {
    if (item.isNew) URL.revokeObjectURL(item.url);
  });
});
</script>

<template>
  <div class="modal-backdrop fixed inset-0 z-50 overflow-y-auto p-3 sm:p-6" @click.self="emit('cancel')">
    <Transition name="modal-pop" appear>
      <div
        class="modal-surface mx-auto my-2 w-full max-w-7xl overflow-hidden rounded-[28px] sm:my-6"
        role="dialog"
        :aria-label="isEdit ? $t('notes.editor.editTitle') : $t('notes.editor.publishTitle')"
      >
        <!-- 头部 -->
        <header class="relative overflow-hidden border-b border-slate-200/70 px-5 py-5 dark:border-slate-700/60 sm:px-8">
          <div class="pointer-events-none absolute -right-10 -top-24 size-64 rounded-full ui-bg-accent-gradient blur-2xl" />
          <div class="relative flex items-start justify-between gap-4">
            <div class="flex items-center gap-3">
              <span class="ui-icon-accent grid size-11 shrink-0 place-items-center rounded-2xl">
                <AppIcon :name="isEdit ? 'edit' : 'sparkle'" class="size-5" />
              </span>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-lg font-bold sm:text-xl">{{ isEdit ? $t('notes.editor.editTitle') : $t('notes.editor.publishTitle') }}</h2>
                  <span class="rounded-full ui-bg-accent-soft ui-text-accent px-2.5 py-0.5 text-[10px] font-bold tracking-widest">
                    NOTE STUDIO
                  </span>
                </div>
                <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ $t('notes.editor.subtitle') }}</p>
              </div>
            </div>
            <button
              type="button"
              class="grid size-9 shrink-0 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              :aria-label="$t('common.close')"
              @click="emit('cancel')"
            >
              <AppIcon name="close" class="size-5" />
            </button>
          </div>
        </header>

        <div class="grid gap-6 px-5 py-5 sm:px-8 sm:py-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <!-- 左：图片与预览 -->
          <section class="min-w-0">
            <div class="flex items-center justify-between gap-3">
              <h3 class="flex items-center gap-2 text-sm font-semibold">
                <AppIcon name="image" class="ui-text-accent size-4" />
                {{ $t('notes.editor.mediaPanel') }}
              </h3>
              <span class="rounded-full ui-bg-accent-soft ui-text-accent px-2.5 py-1 text-xs font-medium">
                {{ $tFmt('notes.editor.imageCount', { current: totalCount, max: MAX_IMAGES }) }}
              </span>
            </div>

            <div class="mt-3 overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-700/70">
              <div v-if="coverUrl" class="group relative aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-slate-800">
                <img :src="coverUrl" :alt="$t('notes.editor.cover')" class="size-full object-cover" />
                <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-4 pb-4 pt-12">
                  <span class="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                    <AppIcon name="star" class="size-3" />
                    {{ $t('notes.editor.cover') }}
                  </span>
                  <p class="mt-2 line-clamp-1 text-sm font-semibold text-white">
                    {{ title || $t('notes.editor.titlePlaceholder') }}
                  </p>
                </div>
              </div>
              <button
                v-else
                type="button"
                class="flex aspect-[16/10] w-full flex-col items-center justify-center gap-3 border-2 border-dashed border-slate-300 text-slate-500 transition-colors hover:ui-border-accent ui-hover-accent-bg dark:border-slate-700"
                :class="isDroppingFile ? 'ui-border-accent ui-bg-accent-soft' : ''"
                @click="pickImage"
                @dragover.prevent="isDroppingFile = true"
                @dragleave.prevent="isDroppingFile = false"
                @drop.prevent="onFileDrop"
              >
                <span class="ui-icon-accent grid size-14 place-items-center rounded-2xl">
                  <AppIcon name="upload" class="size-6" />
                </span>
                <span class="text-sm font-medium">{{ $t('notes.editor.dropHint') }}</span>
                <span class="text-xs text-slate-400">JPG / PNG / WebP / GIF · ≤ 8MB</span>
              </button>
            </div>

            <!-- 缩略图：拖动排序、星标设封面、右上角移除 -->
            <div class="mt-3 flex flex-wrap gap-2.5">
              <div
                v-for="(item, i) in items"
                :key="item.key"
                draggable="true"
                class="group relative size-[76px] shrink-0 cursor-grab overflow-hidden rounded-xl border-2 bg-slate-100 transition-all active:cursor-grabbing dark:bg-slate-800"
                :class="[
                  i === 0 ? 'ui-border-accent' : 'border-transparent hover:ui-border-accent',
                  dragOverIndex === i && draggingIndex !== i ? 'scale-105 ui-border-accent' : '',
                  draggingIndex === i ? 'opacity-50' : '',
                ]"
                @dragstart="onThumbDragStart(i, $event)"
                @dragover="onThumbDragOver(i, $event)"
                @drop="onThumbDrop(i, $event)"
                @dragend="resetDrag"
              >
                <img :src="item.url" :alt="$tFmt('notes.editor.newImage', { n: i + 1 })" class="size-full object-cover" />
                <button
                  v-if="i === 0"
                  type="button"
                  class="absolute left-1 top-1 grid size-5 place-items-center rounded-md bg-black/60 text-amber-300"
                  :aria-label="$t('notes.editor.cover')"
                  @click.stop="setCover(0)"
                >
                  <AppIcon name="star" class="size-3 fill-amber-300" />
                </button>
                <button
                  v-else
                  type="button"
                  class="absolute left-1 top-1 grid size-5 place-items-center rounded-md bg-black/60 text-white/70 transition-colors hover:text-amber-300"
                  :aria-label="$t('notes.editor.setCover')"
                  @click.stop="setCover(i)"
                >
                  <AppIcon name="star" class="size-3" />
                </button>
                <button
                  type="button"
                  class="absolute right-1 top-1 grid size-5 place-items-center rounded-md bg-black/60 text-white opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100"
                  :aria-label="$tFmt('notes.editor.removeImage', { n: i + 1 })"
                  @click.stop="removeImage(i)"
                >
                  <AppIcon name="close" class="size-3" />
                </button>
                <span class="absolute bottom-1 right-1 rounded bg-black/55 px-1 text-[9px] font-semibold text-white">{{ i + 1 }}</span>
              </div>
              <button
                v-if="totalCount < MAX_IMAGES"
                type="button"
                class="grid size-[76px] shrink-0 place-items-center rounded-xl border-2 border-dashed border-slate-300 text-slate-400 transition-colors hover:ui-border-accent ui-hover-accent-bg dark:border-slate-700"
                :aria-label="$t('notes.editor.addImage')"
                @click="pickImage"
              >
                <AppIcon name="plus" class="size-5" />
              </button>
            </div>
            <p class="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400">
              <AppIcon name="spark" class="ui-text-accent size-3.5" />
              {{ $t('notes.editor.dragReorder') }}
            </p>

            <!-- 实时预览 -->
            <div class="mt-5 rounded-2xl ui-bg-accent-gradient p-4">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold ui-text-accent">
                <AppIcon name="eye" class="size-4" />
                {{ $t('notes.editor.preview') }}
                <span class="font-normal text-slate-500 dark:text-slate-400">· {{ $t('notes.editor.previewHint') }}</span>
              </div>
              <div class="mx-auto mt-3 w-full max-w-[230px] overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-slate-900">
                <img v-if="coverUrl" :src="coverUrl" :alt="$t('notes.editor.preview')" class="aspect-[3/4] w-full object-cover" />
                <div v-else class="ui-tone-1 grid aspect-[3/4] w-full place-items-center text-white/70">
                  <AppIcon name="image" class="size-10" />
                </div>
                <div class="p-3">
                  <p class="line-clamp-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                    {{ title || $t('notes.editor.titlePlaceholder') }}
                  </p>
                  <p v-if="content" class="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {{ content }}
                  </p>
                  <div class="mt-2 flex items-center justify-between gap-2">
                    <span class="flex min-w-0 items-center gap-1.5">
                      <span class="ui-icon-accent grid size-6 shrink-0 place-items-center overflow-hidden rounded-full text-[10px]">
                        <img v-if="profile?.avatar" :src="profile.avatar" alt="" class="size-full object-cover" />
                        <span v-else>{{ previewAuthor.slice(0, 1) }}</span>
                      </span>
                      <span class="truncate text-[11px] text-slate-500 dark:text-slate-400">{{ previewAuthor }}</span>
                    </span>
                    <span v-if="tags.length" class="shrink-0 text-[10px] ui-text-accent">#{{ tags[0] }}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 右：内容编辑 -->
          <section class="min-w-0">
            <h3 class="flex items-center gap-2 text-sm font-semibold">
              <AppIcon name="pen" class="ui-text-accent size-4" />
              {{ $t('notes.editor.contentPanel') }}
            </h3>

            <div class="mt-3 space-y-4">
              <div>
                <div class="mb-1.5 flex items-center justify-between">
                  <label class="text-sm font-medium">{{ $t('notes.editor.titleLabel') }}</label>
                  <span class="text-[11px] text-slate-400">{{ $tFmt('notes.editor.titleCount', { n: title.length }) }}</span>
                </div>
                <input
                  v-model="title"
                  type="text"
                  maxlength="60"
                  :placeholder="$t('notes.editor.titlePlaceholder')"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none transition-colors ui-focus-accent dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>

              <div>
                <div class="mb-1.5 flex items-center justify-between">
                  <label class="text-sm font-medium">{{ $t('notes.editor.contentLabel') }}</label>
                  <span class="text-[11px] text-slate-400">{{ $tFmt('notes.editor.contentCount', { n: content.length }) }}</span>
                </div>
                <textarea
                  v-model="content"
                  rows="6"
                  maxlength="1000"
                  :placeholder="$t('notes.editor.contentPlaceholder')"
                  class="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-sm leading-relaxed outline-none transition-colors ui-focus-accent dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>

              <div>
                <label class="mb-1.5 block text-sm font-medium">{{ $t('notes.editor.tagsLabel') }}</label>
                <div class="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-700 dark:bg-slate-800">
                  <span
                    v-for="(tag, i) in tags"
                    :key="tag"
                    class="inline-flex items-center gap-1 rounded-full ui-bg-accent-soft ui-text-accent px-2.5 py-1 text-xs font-medium"
                  >
                    #{{ tag }}
                    <button type="button" :aria-label="$tFmt('notes.editor.removeTag', { name: tag })" @click="removeTag(i)">
                      <AppIcon name="close" class="size-3" />
                    </button>
                  </span>
                  <input
                    v-model="tagInput"
                    type="text"
                    maxlength="16"
                    :placeholder="tags.length ? '' : $t('notes.editor.tagsPlaceholder')"
                    class="min-w-[120px] flex-1 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-slate-400 dark:text-slate-200"
                    @keydown.enter.prevent="addTag(tagInput)"
                  />
                  <button
                    v-if="tagInput.trim()"
                    type="button"
                    class="grid size-7 place-items-center rounded-lg ui-bg-accent-soft ui-text-accent"
                    :aria-label="$t('common.add')"
                    @click="addTag(tagInput)"
                  >
                    <AppIcon name="plus" class="size-4" />
                  </button>
                </div>
                <p class="mt-1.5 text-[11px] text-slate-400">{{ $t('notes.editor.tagAdd') }}</p>
              </div>

              <div>
                <label class="mb-1.5 block text-sm font-medium">{{ $t('notes.editor.authorLabel') }}</label>
                <input
                  v-model="author"
                  type="text"
                  maxlength="20"
                  :placeholder="$t('notes.editor.authorPlaceholder')"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none transition-colors ui-focus-accent dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>

              <p v-if="err" class="flex items-center gap-1.5 text-sm text-red-500">
                <AppIcon name="alert-circle" class="size-4" />
                {{ err }}
              </p>
              <p v-else class="text-xs leading-relaxed text-slate-400">
                {{ isEdit ? $t('notes.editor.editHint') : $t('notes.editor.publishHint') }}
              </p>

              <!-- 未登录：内嵌登录 -->
              <div v-if="needLogin" class="rounded-xl border border-amber-300/60 bg-amber-500/10 p-4">
                <p class="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  <AppIcon name="lock" class="size-3.5" />
                  {{ $t('notes.editor.loginTitle') }} · {{ isEdit ? $t('notes.editor.needLoginEdit') : $t('notes.editor.needLoginPublish') }}
                </p>
                <input
                  v-model="password"
                  type="password"
                  autocomplete="current-password"
                  :placeholder="$t('notes.editor.passwordPlaceholder')"
                  class="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm outline-none focus:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  @keydown.enter="save"
                />
                <p v-if="loginErr" class="mt-1.5 text-xs text-red-500">{{ loginErr }}</p>
              </div>
            </div>
          </section>
        </div>

        <!-- 底部操作栏 -->
        <footer class="sticky bottom-0 flex items-center justify-between gap-3 border-t border-slate-200/70 bg-white/95 px-5 py-4 backdrop-blur dark:border-slate-700/60 dark:bg-slate-900/95 sm:px-8">
          <p class="hidden text-xs text-slate-400 sm:block">{{ $t('notes.editor.hoverToRemove') }}</p>
          <div class="ml-auto flex items-center gap-3">
            <button type="button" class="btn-ghost ui-btn--sm" @click="emit('cancel')">
              <AppIcon name="close" class="size-4" />
              {{ $t('notes.editor.cancel') }}
            </button>
            <button
              type="button"
              class="btn-primary ui-btn--sm disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="busy"
              @click="save"
            >
              <AppIcon v-if="!busy" :name="isEdit ? 'check' : 'send'" class="size-4" />
              {{ busy ? (isEdit ? $t('notes.editor.saving') : $t('notes.editor.publishing')) : isEdit ? $t('notes.editor.saveChanges') : $t('notes.editor.publish') }}
            </button>
          </div>
        </footer>
      </div>
    </Transition>

    <input
      ref="fileInput"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/gif"
      multiple
      class="hidden"
      @change="onFileChange"
    />
  </div>
</template>
