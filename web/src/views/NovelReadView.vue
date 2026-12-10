<script setup lang="ts">
/** 小说阅读页：目录抽屉、字号/行距/宽度/主题、上一章下一章、本地书架进度。 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import {
  getNovelChapter,
  getNovelChapters,
  getNovelDetail,
  type NovelBook,
  type NovelChapter,
  type NovelChapterMeta,
} from '../api/novel';
import { useBookshelf } from '../composables/useBookshelf';
import { useLocalBooks } from '../composables/useLocalBooks';

const localBooks = useLocalBooks();

const route = useRoute();
const router = useRouter();
const { has, get, toggle, toggleBookmark, progress, readerSettings } = useBookshelf();

const bookId = computed(() => String(route.params.id || ''));
const chapterId = computed(() => String(route.params.chapterId || 'c001'));
const book = ref<NovelBook | null>(null);
const chapters = ref<NovelChapterMeta[]>([]);
const chapter = ref<NovelChapter | null>(null);
const isBookmarked = computed(() => Boolean(get(bookId.value)?.bookmarks?.some((item) => item.chapterId === chapterId.value)));
const loading = ref(true);
const error = ref('');
const catalogOpen = ref(false);
const settingsOpen = ref(false);

const THEMES = [
  { key: 'paper', label: '纸张', bg: '#fdfcf7', text: '#2c2c2c' },
  { key: 'sepia', label: '米黄', bg: '#f4e9d4', text: '#4a3b2a' },
  { key: 'green', label: '护眼', bg: '#e3eede', text: '#2f4230' },
  { key: 'dark', label: '夜间', bg: '#14171d', text: '#c9d1dc' },
] as const;

const themeStyle = computed(() => {
  const t = THEMES.find((x) => x.key === readerSettings.value.theme) || THEMES[0];
  return { backgroundColor: t.bg, color: t.text };
});

/** 正文开头常带「第X回」和一行回目名，与页面 h1 重复，渲染时去掉 */
const bodyText = computed(() => {
  const raw = chapter.value?.content || '';
  const lines = raw.split('\n');
  const titleKey = (chapter.value?.title || '').replace(/\s/g, '');
  if (lines.length && /^\s*第[一二三四五六七八九十百零〇\d]+回/.test(lines[0])) lines.shift();
  while (lines.length && !lines[0].trim()) lines.shift();
  if (lines.length && titleKey && lines[0].replace(/\s/g, '') === titleKey) lines.shift();
  const rest = lines.join('\n').trim();
  return rest || raw;
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    if (localBooks.isLocalId(bookId.value)) {
      // 本地导入书籍：全部从浏览器 localStorage 读取，不发任何网络请求
      const local = localBooks.get(bookId.value);
      if (!local) throw new Error('local book not found');
      book.value = localBooks.asNovelBook(local);
      chapters.value = localBooks.chapterList(bookId.value) || [];
      chapter.value = localBooks.chapter(bookId.value, chapterId.value);
      if (!chapter.value && chapters.value.length) {
        // 章节 id 失效时回退到第一章，不打断阅读
        const first = chapters.value[0];
        chapter.value = localBooks.chapter(bookId.value, first.id);
        if (chapter.value) {
          void router.replace({ name: 'novel-read', params: { id: bookId.value, chapterId: first.id } });
        }
      }
      if (!chapter.value) throw new Error('chapter not found');
    } else {
      if (!book.value || book.value.id !== bookId.value) book.value = await getNovelDetail(bookId.value);
      if (!chapters.value.length) chapters.value = await getNovelChapters(bookId.value);
      chapter.value = await getNovelChapter(bookId.value, chapterId.value);
    }
    progress(bookId.value, chapterId.value, chapter.value?.title || '', chapters.value.length);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    error.value = '章节加载失败，请检查地址或稍后重试';
  } finally {
    loading.value = false;
  }
}

function goChapter(id: string) {
  if (!id) return;
  catalogOpen.value = false;
  void router.push({ name: 'novel-read', params: { id: bookId.value, chapterId: id } });
}

function goBack() {
  void router.push({ name: 'novel' });
}

function markBookmark() {
  if (!book.value || !chapter.value) return;
  if (!has(bookId.value)) toggle(book.value);
  toggleBookmark(bookId.value, chapterId.value, chapter.value.title);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') { catalogOpen.value = false; settingsOpen.value = false; }
  if (e.altKey && e.key === 'ArrowLeft' && chapter.value?.prev) goChapter(chapter.value.prev.id);
  if (e.altKey && e.key === 'ArrowRight' && chapter.value?.next) goChapter(chapter.value.next.id);
}

watch(() => [route.params.id, route.params.chapterId], () => { void load(); });

onMounted(() => {
  void load();
  window.addEventListener('keydown', onKeydown);
});
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="min-h-screen pb-10 pt-24 md:pt-32" :style="themeStyle">
    <div class="mx-auto px-4" :style="{ maxWidth: `${readerSettings.width + 120}px` }">
      <!-- 顶部工具条 -->
      <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button type="button" class="btn-ghost ui-btn--sm" @click="goBack">
          <AppIcon name="chevron-left" class="size-4" />
          返回书库
        </button>
        <div class="flex items-center gap-2">
          <span class="text-xs opacity-60">{{ book?.title || '小说' }} · {{ chapter?.title || '' }}</span>
          <RouterLink to="/novel/shelf" class="btn-ghost ui-btn--xs">
            <AppIcon name="book" class="size-3.5" />
            我的书架
          </RouterLink>
          <button type="button" class="btn-ghost ui-btn--xs" :title="has(bookId) ? '移出书架' : '加入书架'" @click="book && toggle(book)">
            <AppIcon :name="has(bookId) ? 'check' : 'plus'" class="size-3.5" />
            {{ has(bookId) ? '已在书架' : '加书架' }}
          </button>
          <button type="button" class="btn-ghost ui-btn--xs" :title="isBookmarked ? '移除書籤' : '標記這一章'" @click="markBookmark">
            <AppIcon :name="isBookmarked ? 'check' : 'bookmark'" class="size-3.5" />{{ isBookmarked ? '已標記' : '書籤' }}
          </button>
          <button type="button" class="btn-ghost ui-btn--xs" @click="catalogOpen = !catalogOpen">
            <AppIcon name="list" class="size-3.5" />
            目录
          </button>
          <button type="button" class="btn-ghost ui-btn--xs" @click="settingsOpen = !settingsOpen">
            <AppIcon name="settings" class="size-3.5" />
            设置
          </button>
        </div>
      </div>

      <div v-if="loading" class="animate-pulse space-y-4">
        <div class="h-6 w-1/2 rounded bg-black/10 dark:bg-white/10" />
        <div v-for="i in 8" :key="i" class="h-4 rounded bg-black/5 dark:bg-white/5" />
      </div>
      <div v-else-if="error" class="rounded-2xl border border-dashed border-current/30 px-6 py-16 text-center text-sm opacity-70">
        {{ error }}
        <button type="button" class="btn-ghost ml-2" @click="load">重试</button>
      </div>
      <template v-else-if="chapter">
        <!-- 阅读设置面板 -->
        <div v-if="settingsOpen" class="mb-5 rounded-2xl border border-current/15 bg-black/5 p-5 dark:bg-white/5">
          <div class="grid gap-5 sm:grid-cols-3">
            <label class="block">
              <span class="mb-1.5 block text-xs font-medium">字号 {{ readerSettings.fontSize }}px</span>
              <input v-model.number="readerSettings.fontSize" type="range" min="14" max="28" class="w-full accent-[rgb(var(--accent-1-rgb))]" />
            </label>
            <label class="block">
              <span class="mb-1.5 block text-xs font-medium">行距 {{ readerSettings.lineHeight }}</span>
              <input v-model.number="readerSettings.lineHeight" type="range" min="1.4" max="2.4" step="0.1" class="w-full accent-[rgb(var(--accent-1-rgb))]" />
            </label>
            <label class="block">
              <span class="mb-1.5 block text-xs font-medium">宽度 {{ readerSettings.width }}px</span>
              <input v-model.number="readerSettings.width" type="range" min="560" max="1100" step="20" class="w-full accent-[rgb(var(--accent-1-rgb))]" />
            </label>
          </div>
          <div class="mt-4 flex items-center gap-2">
            <span class="mr-1 text-xs font-medium">阅读主题</span>
            <button
              v-for="t in THEMES"
              :key="t.key"
              type="button"
              class="rounded-lg px-3 py-1.5 text-xs ring-1 transition-all"
              :class="readerSettings.theme === t.key ? 'ring-2 ring-[rgb(var(--accent-1-rgb))] font-semibold' : 'ring-slate-300 dark:ring-slate-600'"
              :style="{ backgroundColor: t.bg, color: t.text }"
              @click="readerSettings.theme = t.key"
            >{{ t.label }}</button>
          </div>
        </div>

        <!-- 目录抽屉 -->
        <div v-if="catalogOpen" class="mb-5 rounded-2xl border border-current/15 bg-black/5 p-5 dark:bg-white/5">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-semibold">目录 · 共 {{ chapters.length }} 回</h2>
            <button type="button" class="btn-ghost ui-btn--xs" @click="catalogOpen = false"><AppIcon name="x" class="size-3.5" />关闭</button>
          </div>
          <div class="grid max-h-80 gap-1 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            <button
              v-for="c in chapters"
              :key="c.id"
              type="button"
              class="truncate rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors"
                :class="c.id === chapterId
                  ? 'bg-[rgb(var(--accent-1-rgb))] text-white'
                  : 'opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10'"
              @click="goChapter(c.id)"
            >{{ c.index }}. {{ c.title }}</button>
          </div>
        </div>

        <!-- 正文 -->
        <article
          class="mx-auto rounded-2xl px-5 py-10 shadow-sm sm:px-10"
          :style="{
            maxWidth: `${readerSettings.width}px`,
            fontSize: `${readerSettings.fontSize}px`,
            lineHeight: readerSettings.lineHeight,
          }"
        >
          <h1 class="mb-2 text-center text-2xl font-bold">{{ chapter.title }}</h1>
          <p class="mb-10 text-center text-xs opacity-50">{{ book?.title }} · {{ book?.author }}</p>
          <div class="novel-content whitespace-pre-wrap break-words text-justify">{{ bodyText }}</div>
        </article>

        <!-- 翻章 -->
        <nav class="mx-auto mt-8 flex items-center justify-between gap-3" :style="{ maxWidth: `${readerSettings.width}px` }">
          <button
            type="button"
            class="btn-ghost ui-btn--sm flex-1 disabled:opacity-40"
            :disabled="!chapter.prev"
            @click="goChapter(chapter.prev?.id || '')"
          >
            <AppIcon name="chevron-left" class="size-4" />
            <span class="truncate">{{ chapter.prev?.title || '已是第一章' }}</span>
          </button>
          <button type="button" class="btn-ghost ui-btn--sm" @click="catalogOpen = true">
            <AppIcon name="list" class="size-4" />
            目录
          </button>
          <button
            type="button"
            class="btn-primary ui-btn--sm flex-1 disabled:opacity-40"
            :disabled="!chapter.next"
            @click="goChapter(chapter.next?.id || '')"
          >
            <span class="truncate">{{ chapter.next?.title || '已是最后一章' }}</span>
            <AppIcon name="chevron-right" class="size-4" />
          </button>
        </nav>
        <p class="mt-4 text-center text-[11px] opacity-40">Alt + ← / → 快速翻章 · Esc 关闭面板</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.novel-content :deep(p) { margin: 0 0 1em; }
</style>
