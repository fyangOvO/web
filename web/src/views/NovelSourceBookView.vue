<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import { getLegadoBook, getLegadoChapter, type LegadoBookResponse } from '../api/novel';
import { useBookshelf } from '../composables/useBookshelf';

const route = useRoute();
const router = useRouter();
const { has, toggle, get, progress, toggleBookmark, readerSettings } = useBookshelf();
const sourceId = computed(() => String(route.query.sourceId || ''));
const bookUrl = computed(() => String(route.query.bookUrl || ''));
const bookData = ref<LegadoBookResponse | null>(null);
const chapterText = ref('');
const loading = ref(false);
const chapterLoading = ref(false);
const error = ref('');
const chapterError = ref('');
const currentChapterId = computed(() => String(route.query.chapter || ''));
const currentChapter = computed(() => bookData.value?.chapters.find((item) => item.id === currentChapterId.value) || null);
const shelfId = computed(() => `source:${sourceId.value}:${bookUrl.value}`);
const shelfItem = computed(() => get(shelfId.value));
const bookmarked = computed(() => Boolean(shelfItem.value?.bookmarks?.some((item) => item.chapterId === currentChapterId.value)));

function ensureInShelf() {
  if (!bookData.value || has(shelfId.value)) return;
  toggle({
    id: shelfId.value, title: bookData.value.book.title, author: bookData.value.book.author,
    category: bookData.value.book.category || bookData.value.book.sourceName,
    desc: bookData.value.book.desc, words: 0, chapterCount: bookData.value.chapters.length,
    cover: bookData.value.book.cover, rating: 0, tags: [],
    sourceId: sourceId.value, bookUrl: bookUrl.value,
  });
}

async function loadBook() {
  if (!sourceId.value || !bookUrl.value) { error.value = '來源書籍參數不完整，請回搜索結果重新進入'; return; }
  loading.value = true; error.value = '';
  try {
    bookData.value = await getLegadoBook(sourceId.value, bookUrl.value);
    const stored = get(shelfId.value);
    if (!currentChapterId.value && stored?.chapterId) {
      await router.replace({ name: 'novel-source-book', query: { ...route.query, chapter: stored.chapterId } });
    }
    ensureInShelf();
    await loadChapter();
  } catch (e) {
    error.value = errorMessage(e, '書籍詳情或目錄解析失敗');
  } finally { loading.value = false; }
}

function errorMessage(errorValue: unknown, fallback: string) {
  const response = (errorValue as { response?: { data?: { error?: string } } })?.response?.data?.error;
  return response || (errorValue instanceof Error ? errorValue.message : fallback);
}

async function loadChapter() {
  if (!currentChapter.value) { chapterText.value = ''; return; }
  chapterLoading.value = true; chapterError.value = '';
  try {
    const result = await getLegadoChapter(sourceId.value, currentChapter.value.url);
    chapterText.value = result.content;
    progress(shelfId.value, currentChapter.value.id, currentChapter.value.title, bookData.value?.chapters.length || 1);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  } catch (e) {
    chapterError.value = errorMessage(e, '正文规则解析失败');
  } finally { chapterLoading.value = false; }
}

function readChapter(id: string) {
  void router.push({ name: 'novel-source-book', query: { ...route.query, chapter: id } });
}

function markBookmark() {
  if (!currentChapter.value || !bookData.value) return;
  ensureInShelf();
  toggleBookmark(shelfId.value, currentChapter.value.id, currentChapter.value.title);
}

function goAdjacent(delta: number) {
  const chapters = bookData.value?.chapters || [];
  const index = chapters.findIndex((item) => item.id === currentChapterId.value);
  const next = chapters[index + delta];
  if (next) readChapter(next.id);
}

watch(() => [route.query.sourceId, route.query.bookUrl], () => { void loadBook(); });
watch(() => route.query.chapter, () => { if (bookData.value) void loadChapter(); });
onMounted(() => { void loadBook(); });
</script>

<template>
  <div class="shell min-h-screen pb-16 pt-24 md:pt-32">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <RouterLink to="/novel" class="btn-ghost ui-btn--sm"><AppIcon name="chevron-left" class="size-4" />返回搜索</RouterLink>
      <RouterLink to="/novel/shelf" class="btn-ghost ui-btn--sm"><AppIcon name="book" class="size-4" />我的书架</RouterLink>
    </div>

    <div v-if="loading && !bookData" class="glass rounded-2xl p-8 text-sm text-slate-500">正在解析书籍详情与目录…</div>
    <div v-else-if="error" class="glass rounded-2xl p-8 text-sm text-rose-500">{{ error }}</div>
    <template v-else-if="bookData">
      <section class="glass rounded-2xl p-5 sm:p-7">
        <div class="flex flex-wrap gap-5">
          <div class="h-48 w-32 shrink-0 overflow-hidden rounded-xl shadow">
            <GeneratedCover :seed="bookData.book.bookUrl || bookData.book.title" :title="bookData.book.title" :image="bookData.book.cover" variant="book" icon="book" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-xs text-slate-400">來源：{{ bookData.book.sourceName }}</p>
            <h1 class="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{{ bookData.book.title }}</h1>
            <p class="mt-2 text-sm text-slate-500">{{ bookData.book.author }} · {{ bookData.book.category }}</p>
            <p class="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-600 dark:text-slate-300">{{ bookData.book.desc || '來源沒有提供簡介' }}</p>
            <p class="mt-3 text-xs text-slate-400">{{ bookData.chapters.length }} 章 · {{ bookData.book.words }}</p>
            <button type="button" class="btn-primary mt-4" :disabled="!bookData.chapters.length" @click="readChapter(currentChapterId || bookData.chapters[0].id)">
              <AppIcon name="book" class="size-4" />{{ currentChapterId ? '繼續閱讀' : '開始閱讀' }}
            </button>
            <span class="ml-2 text-xs text-emerald-600">已加入書架</span>
          </div>
        </div>
        <p v-if="bookData.warnings.length" class="mt-4 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700">詳情欄位提示：{{ bookData.warnings.join('；') }}</p>
      </section>

      <section class="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <article v-if="currentChapter" class="glass min-w-0 rounded-2xl p-5 sm:p-8">
          <div class="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-700">
            <div><p class="text-xs text-slate-400">{{ currentChapter.index }} / {{ bookData.chapters.length }}</p><h2 class="mt-1 text-xl font-semibold">{{ currentChapter.title }}</h2></div>
            <button type="button" class="btn-ghost ui-btn--sm" @click="markBookmark"><AppIcon :name="bookmarked ? 'check' : 'bookmark'" class="size-4" />{{ bookmarked ? '已標記書籤' : '標記書籤' }}</button>
          </div>
          <div v-if="chapterLoading" class="py-8 text-sm text-slate-400">正在解析正文…</div>
          <p v-else-if="chapterError" class="rounded-xl bg-amber-500/10 p-4 text-sm text-amber-700">{{ chapterError }}</p>
          <div v-else class="whitespace-pre-wrap break-words text-justify leading-8 text-slate-800 dark:text-slate-200" :style="{ fontSize: `${readerSettings.fontSize}px`, lineHeight: readerSettings.lineHeight }">{{ chapterText }}</div>
          <div class="mt-8 flex justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            <button type="button" class="btn-ghost ui-btn--sm" :disabled="currentChapter.index <= 1" @click="goAdjacent(-1)">上一章</button>
            <button type="button" class="btn-primary ui-btn--sm" :disabled="currentChapter.index >= bookData.chapters.length" @click="goAdjacent(1)">下一章</button>
          </div>
        </article>

        <aside class="glass max-h-[70vh] overflow-y-auto rounded-2xl p-4">
          <h2 class="mb-3 text-sm font-semibold">目錄 · {{ bookData.chapters.length }} 章</h2>
          <button v-for="item in bookData.chapters" :key="item.id" type="button" class="block w-full truncate rounded-lg px-2.5 py-2 text-left text-xs" :class="currentChapterId === item.id ? 'ui-bg-accent-soft ui-text-accent font-semibold' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'" @click="readChapter(item.id)">{{ item.index }}. {{ item.title }}</button>
        </aside>
      </section>
    </template>
  </div>
</template>
