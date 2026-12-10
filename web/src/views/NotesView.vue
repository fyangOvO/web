<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getNotes, getProfile, likeNote, getNoteComments, postNoteComment } from '../api';
import type { Note, Comment, Profile } from '../types';
import NoteComposer from '../components/NoteComposer.vue';
import AppIcon from '../components/ui/AppIcon.vue';
import AvatarBadge from '../components/ui/AvatarBadge.vue';
import { useI18n } from '../composables/useI18n';
import { useSettings } from '../composables/useSettings';

const { $t, $tFmt, lang } = useI18n();
const { notesLayout } = useSettings();

const notes = ref<Note[]>([]);
const profile = ref<Profile | null>(null);
const activeTag = ref('');
const loading = ref(true);
const composerOpen = ref(false);
const editTarget = ref<Note | null>(null);
const detail = ref<Note | null>(null);
const liked = ref<Set<string>>(new Set());
const toast = ref('');

// 评论
const comments = ref<Comment[]>([]);
const commentBusy = ref(false);
const commentErr = ref('');
const cf = ref({ name: '', content: '', website: '' });

function showToast(msg: string) {
  toast.value = msg;
  window.setTimeout(() => (toast.value = ''), 2200);
}

const tags = computed(() => {
  const map = new Map<string, number>();
  notes.value.forEach((n) => (n.tags || []).forEach((t) => map.set(t, (map.get(t) ?? 0) + 1)));
  return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
});

const filtered = computed(() =>
  activeTag.value ? notes.value.filter((n) => (n.tags || []).includes(activeTag.value)) : notes.value
);

// 版面类必须用字面量，Tailwind 才能扫描到；列数/间距/比例全部由后台配置控制
const columnClasses: Record<string, string> = {
  auto: 'columns-2 md:columns-3 xl:columns-4',
  2: 'columns-2',
  3: 'columns-2 md:columns-3',
  4: 'columns-2 md:columns-3 xl:columns-4',
};
const gridColumnClasses: Record<string, string> = {
  auto: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4',
  2: 'grid-cols-2',
  3: 'grid-cols-2 md:grid-cols-3',
  4: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4',
};
const gapClasses: Record<string, string> = { sm: 'gap-2', md: 'gap-4', lg: 'gap-6' };
const ratioClasses: Record<string, string> = {
  original: '',
  square: 'aspect-square',
  '4:3': 'aspect-[4/3]',
  '3:4': 'aspect-[3/4]',
  '16:9': 'aspect-video',
};

const layoutClass = computed(() => {
  const cfg = notesLayout.value;
  const cols = String(cfg.columns);
  if (cfg.layout === 'grid') {
    return ['grid', gridColumnClasses[cols] ?? gridColumnClasses.auto, gapClasses[cfg.gap] ?? 'gap-4'].join(' ');
  }
  return [columnClasses[cols] ?? columnClasses.auto, gapClasses[cfg.gap] ?? 'gap-4'].join(' ');
});
const cardClass = computed(() => (notesLayout.value.layout === 'grid' ? '' : 'mb-4 break-inside-avoid'));
const coverClass = computed(() => {
  const cfg = notesLayout.value;
  if (cfg.layout === 'grid' && cfg.ratio === 'original') return 'aspect-[3/4]';
  return ratioClasses[cfg.ratio] ?? '';
});
const authorAvatar = computed(() => profile.value?.avatar || '');
function authorName(note: Note) {
  if (note.author && note.author !== '林一舟') return note.author;
  return profile.value?.name || note.author || '作者';
}

async function load() {
  loading.value = true;
  try {
    notes.value = await getNotes();
  } catch {
    showToast($t('notes.loadError'));
  } finally {
    loading.value = false;
  }
}

async function loadProfile() {
  try {
    profile.value = await getProfile();
  } catch {
    // 头像/署名回退到笔记自身字段，不影响列表展示
  }
}

// 同一篇图文在请求返回前只允许提交一次，避免快速双击绕过去重
const pendingLikes = new Set<string>();

function toggleLike(n: Note) {
  if (pendingLikes.has(n.id)) return;
  const isLiked = liked.value.has(n.id);
  pendingLikes.add(n.id);
  likeNote(n.id, isLiked ? 'unlike' : 'like')
    .then((r) => {
      n.likes = r.likes;
      // 请求成功后再更新 UI 与本地状态，失败时红心与计数保持一致
      if (isLiked) liked.value.delete(n.id);
      else liked.value.add(n.id);
      try {
        localStorage.setItem('liked_notes', JSON.stringify([...liked.value]));
      } catch {
        /* ignore */
      }
    })
    .catch(() => showToast($t('notes.actionError')))
    .finally(() => pendingLikes.delete(n.id));
}

function onSaved() {
  composerOpen.value = false;
  load();
  showToast($t('notes.publishSuccess'));
}

async function openDetail(n: Note) {
  detail.value = n;
  await loadComments(n.id);
}

async function loadComments(noteId: string) {
  try {
    comments.value = await getNoteComments(noteId);
  } catch {
    comments.value = [];
  }
}

async function submitComment() {
  if (!detail.value) return;
  commentErr.value = '';
  if (!cf.value.name.trim() || !cf.value.content.trim()) {
    commentErr.value = $t('notes.commentNameRequired');
    return;
  }
  commentBusy.value = true;
  try {
    await postNoteComment(detail.value.id, {
      name: cf.value.name.trim(),
      content: cf.value.content.trim(),
      website: cf.value.website,
    });
    cf.value.content = '';
    await loadComments(detail.value.id);
  } catch (e: any) {
    commentErr.value = e?.response?.data?.error ?? $t('notes.commentError');
  } finally {
    commentBusy.value = false;
  }
}

async function onEditSaved() {
  editTarget.value = null;
  await load();
  if (detail.value) {
    detail.value = notes.value.find((n) => n.id === detail.value!.id) ?? null;
  }
  showToast($t('notes.saveSuccess'));
}

function fmtTime(iso: string) {
  try {
    const locale = lang.value === 'en' ? 'en-US' : lang.value === 'zh-Hans' ? 'zh-CN' : 'zh-TW';
    return new Date(iso).toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso.slice(0, 10);
  }
}

onMounted(async () => {
  load();
  loadProfile();
  try {
    liked.value = new Set(JSON.parse(localStorage.getItem('liked_notes') ?? '[]'));
  } catch {
    /* ignore */
  }
});
</script>

<template>
  <div class="shell pb-20 pt-28 md:pt-32">
    <!-- 头部 -->
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-sm font-semibold tracking-widest ui-text-accent">NOTE · {{ $t('nav.notes') }}</p>
        <h1 class="mt-1 text-2xl font-bold md:text-3xl">{{ $t('notes.title') }}</h1>
        <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {{ $t('notes.subtitle') }}
        </p>
      </div>
      <button
        type="button"
        class="btn-primary"
        @click="composerOpen = true"
      >
        <AppIcon name="camera" class="size-4" />
        {{ $t('notes.publish') }}
      </button>
    </div>

    <!-- 标签筛选 -->
    <div class="mt-6 flex flex-wrap gap-2">
      <button
        type="button"
        class="rounded-full px-4 py-1.5 text-sm font-medium transition-all"
        :class="
          activeTag === ''
            ? 'ui-active-gradient'
            : 'glass text-slate-600 ui-hover-accent dark:text-slate-300'
        "
        @click="activeTag = ''"
      >
        {{ $t('common.all') }}
      </button>
      <button
        v-for="t in tags"
        :key="t"
        type="button"
        class="rounded-full px-4 py-1.5 text-sm font-medium transition-all"
        :class="
          activeTag === t
            ? 'ui-active-gradient'
            : 'glass text-slate-600 ui-hover-accent dark:text-slate-300'
        "
        @click="activeTag = t"
      >
        #{{ t }}
      </button>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" :class="['mt-8', layoutClass]">
      <div v-for="i in 6" :key="i" :class="cardClass">
        <div class="skeleton aspect-[3/4] rounded-2xl" />
        <div class="skeleton mt-3 h-4 w-4/5 rounded-md" />
      </div>
    </div>

    <!-- 瀑布流 -->
    <div v-else-if="filtered.length" :class="['mt-8', layoutClass]">
      <article
        v-for="n in filtered"
        :key="n.id"
        :class="['group cursor-pointer', cardClass]"
        @click="openDetail(n)"
      >
        <div class="relative overflow-hidden rounded-2xl bg-slate-100 shadow-sm dark:bg-slate-800">
          <img
            :src="n.images[0]"
            :alt="n.title"
            :class="['w-full object-cover transition-transform duration-500 group-hover:scale-105', coverClass]"
            loading="lazy"
          />
          <span
            v-if="n.images.length > 1"
            class="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white"
          >
            <AppIcon name="layers" class="size-3" />
            {{ n.images.length }}
          </span>
        </div>
        <h3 class="mt-2.5 line-clamp-2 text-sm font-medium leading-snug">{{ n.title }}</h3>
        <p v-if="n.content" class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {{ n.content }}
        </p>
        <div
          v-if="notesLayout.showAuthor || notesLayout.showLikes || notesLayout.showDate"
          class="mt-2.5 flex items-center justify-between gap-2"
        >
          <span v-if="notesLayout.showAuthor || notesLayout.showDate" class="flex min-w-0 items-center gap-1.5">
            <AvatarBadge
              v-if="notesLayout.showAuthor"
              :text="authorName(n)"
              :image="authorAvatar"
              size="sm"
            />
            <span v-if="notesLayout.showAuthor" class="truncate text-xs text-slate-500 dark:text-slate-400">
              {{ authorName(n) }}
            </span>
            <span v-if="notesLayout.showDate" class="text-xs text-slate-400">{{ n.date }}</span>
          </span>
          <button
            v-if="notesLayout.showLikes"
            type="button"
            class="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs text-slate-500 transition-colors hover:text-red-500 dark:text-slate-400"
            :aria-label="liked.has(n.id) ? $t('notes.unlike') : $t('notes.like')"
            @click.stop="toggleLike(n)"
          >
            <AppIcon
              name="heart"
              class="size-4"
              :class="liked.has(n.id) ? 'fill-red-500 stroke-red-500' : ''"
            />
            {{ n.likes }}
          </button>
        </div>
      </article>
    </div>

    <!-- 空状态 -->
    <div v-else class="mt-16 flex flex-col items-center py-16 text-center">
      <span class="grid size-20 place-items-center rounded-3xl ui-bg-accent-gradient ui-text-accent">
        <AppIcon name="camera" class="size-9" />
      </span>
      <p class="mt-5 font-semibold">{{ activeTag ? $t('notes.noNotesTag') : $t('notes.noNotes') }}</p>
      <p class="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{{ $t('notes.publishFirst') }}</p>
      <button
        type="button"
        class="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-red-500 to-orange-500 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-red-500/25 transition-transform hover:scale-105"
        @click="composerOpen = true"
      >
        <AppIcon name="camera" class="size-4" />
        {{ $t('notes.publish') }}
      </button>
    </div>

    <!-- 详情弹窗 -->
    <Teleport to="body">
      <div
        v-if="detail"
        class="modal-backdrop fixed inset-0 z-50 overflow-y-auto p-4"
        @click.self="detail = null"
      >
        <div class="modal-surface mx-auto my-6 w-full max-w-5xl overflow-hidden rounded-3xl shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200/60 px-5 py-3.5 dark:border-slate-800">
            <div class="flex items-center gap-2.5">
              <AvatarBadge :text="authorName(detail)" :image="authorAvatar" size="sm" />
              <div>
                <p class="text-sm font-semibold leading-tight">{{ authorName(detail) }}</p>
                <p class="text-xs text-slate-400">{{ detail.date }}</p>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-full border ui-border-accent ui-bg-accent-soft ui-text-accent px-3.5 py-1.5 text-xs font-semibold transition-colors hover:ui-bg-accent-gradient"
                @click="editTarget = detail"
              >
                <AppIcon name="lock" class="size-3.5" />
                <AppIcon name="edit" class="size-3.5" />
                {{ $t('notes.edit') }}
              </button>
              <button
                type="button"
                class="grid size-9 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                :aria-label="$t('common.close')"
                @click="detail = null"
              >
                <AppIcon name="close" class="size-5" />
              </button>
            </div>
          </div>

          <div class="max-h-[70vh] overflow-y-auto p-5">
            <div v-if="detail.images.length > 1" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <img
                v-for="(img, i) in detail.images"
                :key="img"
                :src="img"
                :alt="`${detail!.title} ${i + 1}`"
                class="aspect-[4/3] w-full rounded-xl object-cover"
                loading="lazy"
              />
            </div>
            <img
              v-else
              :src="detail.images[0]"
              :alt="detail.title"
              class="mx-auto max-h-[60vh] w-full rounded-2xl object-contain"
            />

            <h2 class="mt-4 text-lg font-bold">{{ detail.title }}</h2>
            <div class="mt-2 flex flex-wrap gap-2">
              <span
                v-for="t in detail.tags"
                :key="t"
                class="rounded-full ui-bg-accent-soft ui-text-accent px-2.5 py-1 text-xs font-medium"
              >
                #{{ t }}
              </span>
            </div>
            <p class="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {{ detail.content }}
            </p>

            <button
              type="button"
              class="mt-5 inline-flex items-center gap-1.5 rounded-full border ui-border-accent ui-text-accent px-5 py-2 text-sm font-medium transition-colors hover:ui-bg-accent-soft"
              @click="toggleLike(detail)"
            >
              <AppIcon name="heart" class="size-4" :class="liked.has(detail.id) ? 'fill-red-500 stroke-red-500' : ''" />
              {{ $tFmt('notes.likesCount', { n: detail.likes }) }}
            </button>

            <!-- 评论区 -->
            <div class="mt-8 border-t border-slate-200/70 pt-6 dark:border-slate-800">
              <h3 class="flex items-center gap-2 text-sm font-semibold">
                <AppIcon name="message" class="ui-text-accent size-4" />
                {{ $t('notes.comment') }}
                <span class="rounded-full ui-bg-accent-soft ui-text-accent px-2 py-0.5 text-xs font-medium">{{ comments.length }}</span>
              </h3>

              <div class="mt-4 space-y-4">
                <div v-for="c in comments" :key="c.id" class="flex gap-3">
                  <AvatarBadge :text="c.name" size="sm" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-baseline gap-2">
                      <span class="text-sm font-semibold">{{ c.name }}</span>
                      <span class="text-xs text-slate-400">{{ fmtTime(c.date) }}</span>
                    </div>
                    <p class="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {{ c.content }}
                    </p>
                  </div>
                </div>
                <p v-if="!comments.length" class="py-4 text-center text-xs text-slate-400">
                  {{ $t('notes.noComments') }}
                </p>
              </div>

              <!-- 发表评论 -->
              <div class="mt-5 rounded-2xl border border-slate-200/70 bg-white/40 p-4 dark:border-slate-800 dark:bg-slate-900/40">
                <input
                  v-model="cf.name"
                  type="text"
                  maxlength="20"
                  :placeholder="$t('notes.nicknamePlaceholder')"
                  class="w-full rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-sm outline-none focus:border-red-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                />
                <!-- honeypot -->
                <input
                  v-model="cf.website"
                  type="text"
                  tabindex="-1"
                  autocomplete="off"
                  class="absolute -left-[9999px] h-0 w-0 opacity-0"
                  aria-hidden="true"
                />
                <textarea
                  v-model="cf.content"
                  rows="3"
                  maxlength="300"
                  :placeholder="$t('notes.commentPlaceholder')"
                  class="mt-2 w-full resize-y rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-sm outline-none focus:border-red-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                />
                <div class="mt-2 flex items-center justify-between gap-3">
                  <p v-if="commentErr" class="flex items-center gap-1 text-xs text-red-500">
                    <AppIcon name="alert-circle" class="size-3.5" />
                    {{ commentErr }}
                  </p>
                  <span v-else class="text-xs text-slate-400">{{ $t('notes.commentMax') }}</span>
                  <button
                    type="button"
                    class="btn-primary ui-btn--compact disabled:opacity-60"
                    :disabled="commentBusy"
                    @click="submitComment"
                  >
                    <AppIcon name="send" class="size-3.5" />
                    {{ commentBusy ? $t('notes.commentSending') : $t('notes.postComment') }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 发布弹窗 -->
    <NoteComposer v-if="composerOpen" @saved="onSaved" @cancel="composerOpen = false" />
    <!-- 编辑弹窗 -->
    <NoteComposer v-if="editTarget" :note="editTarget" @saved="onEditSaved" @cancel="editTarget = null" />

    <!-- Toast -->
    <Transition name="toast">
      <div
        v-if="toast"
        class="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-6 py-3 text-sm font-medium text-white shadow-2xl dark:bg-slate-100 dark:text-slate-900"
      >
        {{ toast }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 10px);
}
</style>
