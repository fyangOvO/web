<script setup lang="ts">
/**
 * 小说阅读首页：内置公版精选书单（西游记/三国演义），支持搜索、分类、
 * 热读榜/高分榜、书架（localStorage）。沿用站点现有视觉风格。
 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import {
  getNovelCategories,
  getNovels,
  type NovelBook,
  type NovelCategory,
} from '../api/novel';
import { useBookshelf } from '../composables/useBookshelf';

const router = useRouter();
const { shelf, toggle } = useBookshelf();

const categories = ref<NovelCategory[]>([]);
const books = ref<NovelBook[]>([]);
const activeCategory = ref('all');
const sort = ref('latest');
const keywordInput = ref('');
const keyword = ref('');
const loading = ref(true);
const error = ref('');

const SORTS = [
  { value: 'latest', label: '默认排序' },
  { value: 'words', label: '字数最多' },
  { value: 'rating', label: '评分最高' },
];

const hotBooks = computed(() => [...books.value].sort((a, b) => b.words - a.words).slice(0, 3));
const topBooks = computed(() => [...books.value].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3));

function formatWords(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(0)}万字`;
  return `${n}字`;
}

function coverTone(id: string) {
  const tones = ['from-amber-500 to-rose-600', 'from-cyan-500 to-blue-700', 'from-violet-500 to-fuchsia-600', 'from-emerald-500 to-teal-700'];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return tones[h % tones.length];
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    books.value = await getNovels({ q: keyword.value, category: activeCategory.value, sort: sort.value });
  } catch {
    books.value = [];
    error.value = '书库加载失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function doSearch() {
  keyword.value = keywordInput.value.trim();
  activeCategory.value = 'all';
  load();
}

function selectCategory(key: string) {
  activeCategory.value = key;
  keyword.value = '';
  keywordInput.value = '';
  load();
}

function openBook(book: NovelBook) {
  router.push({ name: 'novel-read', params: { id: book.id, chapterId: 'c001' } });
}

function onShelf(book: NovelBook) {
  const added = toggle(book);
  // 轻提示由 toast 自行处理，这里只更新响应式状态
  void added;
}

onMounted(async () => {
  try {
    categories.value = await getNovelCategories();
  } catch {
    categories.value = [];
  }
  await load();
});
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-32">
    <!-- Hero -->
    <section v-reveal class="text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-600 dark:text-cyan-400">
        Novel Library
      </p>
      <h1 class="mt-3 text-4xl font-bold tracking-tight text-slate-900 dark:text-white md:text-6xl">
        小说<span class="text-gradient">阅读室</span>
      </h1>
      <p class="mx-auto mt-4 max-w-xl text-sm text-slate-600 dark:text-slate-400 md:text-base">
        内置公版经典，纯净阅读、可调字号、书架进度本地保存。挑一本，安静读完。
      </p>

      <form class="mx-auto mt-7 flex max-w-2xl gap-2" @submit.prevent="doSearch">
        <input
          v-model="keywordInput"
          class="ui-field ui-field--lg min-w-0 flex-1"
          type="search"
          maxlength="40"
          placeholder="搜索书名、作者：西游记、罗贯中…"
          aria-label="搜索小说"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-2">
          <AppIcon name="search" class="size-4" />
          搜索
        </button>
      </form>

      <div class="mt-4 flex justify-center">
        <RouterLink to="/novel/shelf" class="btn-ghost inline-flex items-center gap-2">
          <AppIcon name="book" class="size-4" />
          我的书架
          <span v-if="shelf.length" class="rounded-full bg-[rgb(var(--accent-1-rgb))] px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {{ shelf.length }}
          </span>
        </RouterLink>
      </div>
    </section>

    <!-- 分类胶囊 -->
    <div v-reveal class="mt-10 flex flex-wrap items-center justify-center gap-2">
      <button
        v-for="c in categories"
        :key="c.key"
        type="button"
        class="rounded-full px-3.5 py-1.5 text-xs font-medium transition-all"
        :class="activeCategory === c.key
          ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
          : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
        @click="selectCategory(c.key)"
      >
        {{ c.label }} <span class="opacity-60">{{ c.count }}</span>
      </button>
    </div>

    <!-- 榜单（两列） -->
    <section v-if="!keyword && hotBooks.length" class="mt-12 grid gap-4 md:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <AppIcon name="zap" class="size-4 text-amber-500" />
          篇幅榜 · 字数最多
        </h2>
        <button
          v-for="(b, i) in hotBooks"
          :key="b.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
          @click="openBook(b)"
        >
          <span class="w-5 shrink-0 text-center text-sm font-bold" :class="i < 3 ? 'text-rose-500' : 'text-slate-400'">{{ i + 1 }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{{ b.title }}</span>
            <span class="text-[11px] text-slate-400">{{ b.category }} · {{ formatWords(b.words) }} · {{ b.author }}</span>
          </span>
          <AppIcon name="chevron-right" class="size-4 shrink-0 text-slate-300" />
        </button>
      </div>
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <AppIcon name="star" class="size-4 text-amber-500" />
          口碑榜 · 值得一读
        </h2>
        <button
          v-for="(b, i) in topBooks"
          :key="b.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
          @click="openBook(b)"
        >
          <span class="w-5 shrink-0 text-center text-sm font-bold" :class="i < 3 ? 'text-rose-500' : 'text-slate-400'">{{ i + 1 }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{{ b.title }}</span>
            <span class="text-[11px] text-slate-400">{{ b.category }} · {{ b.chapterCount }} 回 · {{ b.author }}</span>
          </span>
          <span class="shrink-0 text-xs font-semibold text-amber-500">{{ (b.rating || 9.5).toFixed(1) }}</span>
        </button>
      </div>
    </section>

    <!-- 书架入口 -->
    <section v-if="shelf.length" v-reveal class="glass mt-10 rounded-2xl p-5">
      <h2 class="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <AppIcon name="book" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
        我的书架 <span class="text-xs font-normal text-slate-400">{{ shelf.length }} 本</span>
        <RouterLink to="/novel/shelf" class="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[rgb(var(--accent-1-rgb))] hover:underline">
          查看全部
          <AppIcon name="chevron-right" class="size-3.5" />
        </RouterLink>
      </h2>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="item in shelf.slice(0, 8)"
          :key="item.id"
          type="button"
          class="flex items-center gap-2 rounded-xl bg-slate-100/80 px-3 py-2 text-xs text-slate-700 transition-colors hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
          @click="router.push({ name: 'novel-read', params: { id: item.id, chapterId: item.chapterId } })"
        >
          <AppIcon name="book" class="size-3.5" />
          {{ item.title }}
          <span class="text-slate-400">{{ item.progress }}%</span>
        </button>
      </div>
    </section>

    <!-- 书库列表 -->
    <section class="mt-12">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-slate-900 dark:text-white">
          {{ keyword ? `“${keyword}” 的搜索结果` : '精选书库' }}
        </h2>
        <select v-model="sort" class="ui-field w-auto text-xs" aria-label="排序方式" @change="load">
          <option v-for="o in SORTS" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </div>

      <div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="i in 6" :key="i" class="animate-pulse rounded-2xl bg-slate-200/60 p-4 dark:bg-slate-800/60">
          <div class="h-32 rounded-xl bg-slate-300/60 dark:bg-slate-700" />
          <div class="mt-3 h-3 w-2/3 rounded bg-slate-300 dark:bg-slate-700" />
        </div>
      </div>
      <div v-else-if="error" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        {{ error }}
        <button type="button" class="btn-ghost ml-2" @click="load">重试</button>
      </div>
      <div v-else-if="!books.length" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        没找到相关小说，换个关键词试试
      </div>
      <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="book in books"
          :key="book.id"
          v-reveal
          class="glass group overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
        >
          <div class="flex gap-4 p-4">
            <div class="relative size-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br shadow-md" :class="coverTone(book.id)">
              <div class="flex size-full flex-col items-center justify-center px-2 text-center text-white">
                <AppIcon name="book" class="size-6 opacity-80" />
                <span class="mt-1.5 line-clamp-2 text-xs font-semibold leading-tight">{{ book.title }}</span>
              </div>
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="truncate text-base font-semibold text-slate-900 dark:text-white">{{ book.title }}</h3>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ book.author }} · {{ book.category }}</p>
              <p class="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ book.desc }}</p>
              <div class="mt-2 flex flex-wrap gap-1">
                <span v-for="t in book.tags" :key="t" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">{{ t }}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between border-t border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
            <span class="text-[11px] text-slate-400">{{ book.chapterCount }} 回 · {{ formatWords(book.words) }}</span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="btn-ghost ui-btn--xs"
                :title="shelf.some((s) => s.id === book.id) ? '移出书架' : '加入书架'"
                @click="onShelf(book)"
              >
                <AppIcon :name="shelf.some((s) => s.id === book.id) ? 'check' : 'plus'" class="size-3.5" />
                {{ shelf.some((s) => s.id === book.id) ? '已在书架' : '书架' }}
              </button>
              <button type="button" class="btn-primary ui-btn--xs" @click="openBook(book)">
                <AppIcon name="book" class="size-3.5" />
                开始阅读
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
