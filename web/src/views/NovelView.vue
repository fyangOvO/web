<script setup lang="ts">
/**
 * 小说阅读首页：内置公版精选书单（西游记/三国演义），支持搜索、分类、
 * 热读榜/高分榜、书架（localStorage）。沿用站点现有视觉风格。
 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import {
  getNovelCategories,
  getNovels,
  getLegadoSearchSources,
  searchLegadoSources,
  searchExternalBooks,
  type ExternalBook,
  type NovelBook,
  type NovelCategory,
  type LegadoSearchSource,
  type LegadoSearchResult,
} from '../api/novel';
import { useBookshelf } from '../composables/useBookshelf';
import { useLocalBooks } from '../composables/useLocalBooks';
import { useNovelCovers } from '../composables/useNovelCovers';


const router = useRouter();
const { shelf, toggle } = useBookshelf();
const localBooks = useLocalBooks();
const legadoSearchSources = ref<LegadoSearchSource[]>([]);
const selectedLegadoSourceIds = ref<string[]>([]);
const legadoSearchResult = ref<LegadoSearchResult | null>(null);
const legadoSearchLoading = ref(false);
const legadoSearchError = ref('');
const legadoSourceFilter = ref('all');
const legadoStatusFilter = ref('all');

const categories = ref<NovelCategory[]>([]);
const books = ref<NovelBook[]>([]);
/** 合法书目 API 补全的封面外链（仅 URL 字符串，不落盘）；拿不到时由程序化封面兜底 */
const { covers: bookCovers } = useNovelCovers(() => books.value);
const activeCategory = ref('all');
const sort = ref('latest');
const keywordInput = ref('');
const keyword = ref('');
const loading = ref(true);
const error = ref('');
const externalQuery = ref('');
const detailBook = ref<NovelBook | null>(null);

/** 公开书目搜索结果 */
const searchResults = ref<ExternalBook[]>([]);
const searchOpen = ref(false);
const searchLoading = ref(false);
const searchError = ref('');
const searchTotal = ref(0);
const searchLimit = ref(8);

/** 本地导入 */
const importInput = ref<HTMLInputElement | null>(null);
const importMessage = ref('');
const importError = ref('');
const importing = ref(false);


const SORTS = [
  { value: 'latest', label: '默认排序' },
  { value: 'words', label: '字数最多' },
  { value: 'rating', label: '评分最高' },
];

const hotBooks = computed(() => [...books.value].sort((a, b) => b.words - a.words).slice(0, 3));
const topBooks = computed(() => [...books.value].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3));
const visibleLegadoSources = computed(() => (legadoSearchResult.value?.sources || []).filter((source) => {
  if (legadoSourceFilter.value !== 'all' && source.sourceId !== legadoSourceFilter.value) return false;
  if (legadoStatusFilter.value === 'success' && !source.ok) return false;
  if (legadoStatusFilter.value === 'failed' && source.ok) return false;
  return true;
}));

function formatWords(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(0)}万字`;
  return `${n}字`;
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
  if (book.externalOnly) {
    detailBook.value = book;
    return;
  }
  router.push({ name: 'novel-read', params: { id: book.id, chapterId: 'c001' } });
}

function onShelf(book: NovelBook) {
  const added = toggle(book);
  // 轻提示由 toast 自行处理，这里只更新响应式状态
  void added;
}

/** 用当前「正版找书」输入框的关键词，调用合法书目 API 搜索 */
async function runExternalSearch() {
  const q = externalQuery.value.trim();
  if (!q) {
    searchError.value = '请先输入书名或作者';
    searchOpen.value = true;
    return;
  }
  searchOpen.value = true;
  searchLoading.value = true;
  searchError.value = '';
  searchResults.value = [];
  try {
    const result = await searchExternalBooks({
      q, limit: searchLimit.value,
    });
    searchResults.value = result.books;
    searchTotal.value = result.books.length;
    if (!result.books.length) searchError.value = '没有找到相关书目，换个关键词或数据源试试';
  } catch {
    searchError.value = '书目服务暂时不可用，请稍后重试或换一个数据源';
  } finally {
    searchLoading.value = false;
  }
}

async function runLegadoSearch() {
  const q = externalQuery.value.trim();
  if (!q) { legadoSearchError.value = '请先输入要搜索的书名或作者'; return; }
  if (!selectedLegadoSourceIds.value.length) { legadoSearchError.value = '至少选择一个书源'; return; }
  legadoSearchLoading.value = true; legadoSearchError.value = '';
  legadoSearchResult.value = { query: q, page: 1, total: 0, sources: [] };
  const queue = [...selectedLegadoSourceIds.value];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) {
      const id = queue.shift()!;
      const meta = legadoSearchSources.value.find((source) => source.id === id);
      if (!meta) continue;
      try {
        const response = await searchLegadoSources({ q, page: 1, sourceIds: [id] });
        const row = response.sources[0];
        if (row) {
          legadoSearchResult.value?.sources.push(row);
          legadoSearchResult.value!.total += row.count;
        }
      } catch (error) {
        legadoSearchResult.value?.sources.push({ sourceId: id, sourceName: meta.name, ok: false, elapsedMs: 0, count: 0, results: [], error: error instanceof Error ? error.message : '请求失败' });
      }
    }
  });
  try { await Promise.all(workers); }
  finally {
    legadoSearchLoading.value = false;
    if (!legadoSearchResult.value?.total) legadoSearchError.value = '没有找到书目；展开来源状态查看各来源原因，可在后台测试、停用或删除来源';
  }
}

function toggleLegadoSource(id: string) {
  selectedLegadoSourceIds.value = selectedLegadoSourceIds.value.includes(id)
    ? selectedLegadoSourceIds.value.filter((item) => item !== id)
    : [...selectedLegadoSourceIds.value, id];
}

function openLegadoBook(sourceId: string, result: LegadoSearchResult['sources'][number]['results'][number]) {
  if (!result.bookUrl) return;
  void router.push({ name: 'novel-source-book', query: { sourceId, bookUrl: result.bookUrl } });
}

function addLegadoResultToShelf(sourceId: string, result: LegadoSearchResult['sources'][number]['results'][number]) {
  const source = legadoSearchSources.value.find((item) => item.id === sourceId);
  if (!result.bookUrl) return;
  toggle({
    id: `source:${sourceId}:${result.bookUrl}`,
    title: result.name || '未命名书目', author: result.author || '未知作者',
    category: result.kind || source?.name || '書源', desc: result.intro || '',
    words: 0, chapterCount: 0, cover: result.coverUrl || '', rating: 0, tags: [],
    sourceId, bookUrl: result.bookUrl,
  });
}

/** 搜索结果加入书架：只存书目元数据，不含任何正文；阅读仍需走正版渠道 */
function addExternalToShelf(book: ExternalBook) {
  toggle({
    id: `wanted-${book.source}-${book.id}`.slice(0, 40),
    title: book.title,
    author: book.author || '未知作者',
    category: book.sourceLabel,
    chapterId: 'c001',
    chapterTitle: desiredStatus(book),
    progress: 0,
    addedAt: Date.now(),
    readAt: Date.now(),
  });
}

function desiredStatus(book: ExternalBook): string {
  return `${book.year ? `${book.year} · ` : ''}来自 ${book.sourceLabel}，请到官方页面阅读`;
}

/** 打开官方书目页；Gutenberg 公版书可直接在浏览器阅读 */
function openOfficial(book: ExternalBook) {
  if (!book.link) return;
  window.open(book.link, '_blank', 'noopener,noreferrer');
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  importError.value = '';
  importMessage.value = '';
  importing.value = true;
  try {
    const book = await localBooks.importFile(file);
    localBooks.add(book);
    toggle({
      id: book.id,
      title: book.title,
      author: book.author,
      category: book.category,
      chapterId: 'c001',
      chapterTitle: '本地导入',
      progress: 0,
      addedAt: Date.now(),
      readAt: Date.now(),
    });
    importMessage.value = `已导入《${book.title}》，共 ${book.chapterCount} 章，可在书架继续阅读`;
  } catch (err) {
    importError.value = err instanceof Error ? err.message : '导入失败，请检查文件格式';
  } finally {
    importing.value = false;
  }
}

onMounted(async () => {
  try {
    legadoSearchSources.value = await getLegadoSearchSources();
    selectedLegadoSourceIds.value = legadoSearchSources.value.map((source) => source.id);
  } catch { legadoSearchSources.value = []; }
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
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">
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

      <div class="mt-4 flex flex-wrap justify-center gap-2">
        <RouterLink to="/novel/hub" class="btn-primary inline-flex items-center gap-2">
          <AppIcon name="layers" class="size-4" />
          多源书城（换源 / 排行 / 分类）
        </RouterLink>
        <RouterLink to="/novel/shelf" class="btn-ghost inline-flex items-center gap-2">
          <AppIcon name="book" class="size-4" />
          我的书架
          <span v-if="shelf.length" class="rounded-full bg-[rgb(var(--accent-1-rgb))] px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {{ shelf.length }}
          </span>
        </RouterLink>
        <button type="button" class="btn-ghost inline-flex items-center gap-2" :disabled="importing" @click="importInput?.click()">
          <AppIcon name="plus" class="size-4" />
          {{ importing ? '导入中…' : '导入本地 TXT / EPUB' }}
        </button>
        <input
          ref="importInput"
          type="file"
          accept=".txt,.epub"
          class="hidden"
          @change="onImportFile"
        />
      </div>
      <p v-if="importMessage" class="mx-auto mt-2 max-w-2xl text-xs text-emerald-600 dark:text-emerald-400">{{ importMessage }}</p>
      <p v-if="importError" class="mx-auto mt-2 max-w-2xl text-xs text-rose-500">{{ importError }}</p>

      <div class="glass mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-center gap-2 rounded-2xl px-4 py-3">
        <span class="text-xs font-medium text-slate-500 dark:text-slate-400">正版找书</span>
        <input
          v-model="externalQuery"
          class="ui-field w-auto min-w-0 flex-1 text-xs"
          type="search"
          maxlength="40"
          placeholder="输入书名或作者，搜索公开书目"
          aria-label="正版找书"
          @keyup.enter="runExternalSearch"
        />
        <select v-model.number="searchLimit" class="ui-field w-auto text-xs" aria-label="每页条数">
          <option :value="5">5 条</option>
          <option :value="8">8 条</option>
          <option :value="12">12 条</option>
          <option :value="20">20 条</option>
        </select>
        <button type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" @click="runExternalSearch">
          <AppIcon name="search" class="size-3.5" />
          查书目
        </button>
        <button v-if="legadoSearchSources.length" type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" :disabled="legadoSearchLoading" @click="runLegadoSearch">
          <AppIcon name="search" class="size-3.5" />{{ legadoSearchLoading ? '多源搜索中…' : `多源搜索 ${selectedLegadoSourceIds.length}/${legadoSearchSources.length}` }}
        </button>
        <div v-if="legadoSearchSources.length" class="w-full border-t border-slate-200/70 pt-2 text-left dark:border-slate-700/70">
          <p class="mb-1 text-[10px] text-slate-400">搜索来源（默认全选，可按需选择）</p>
          <div class="flex flex-wrap gap-1.5">
            <label v-for="source in legadoSearchSources" :key="source.id" class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[10px]" :class="selectedLegadoSourceIds.includes(source.id) ? 'ui-border-accent ui-text-accent' : 'border-slate-200 text-slate-400 dark:border-slate-700'">
              <input type="checkbox" class="accent-orange-500" :checked="selectedLegadoSourceIds.includes(source.id)" @change="toggleLegadoSource(source.id)" />{{ source.name }}
            </label>
          </div>
        </div>
      </div>

    </section>

    <section v-if="legadoSearchResult || legadoSearchError" class="mx-auto mt-6 max-w-6xl">
      <div class="glass rounded-2xl p-5">
        <div class="flex flex-wrap items-center gap-3">
          <div class="min-w-0 flex-1"><h2 class="text-base font-semibold">多源搜索结果</h2><p class="mt-1 text-xs text-slate-400">{{ legadoSearchResult?.query }} · 共 {{ legadoSearchResult?.total || 0 }} 条</p></div>
          <select v-model="legadoSourceFilter" class="ui-field px-2 py-1.5 text-xs"><option value="all">全部来源</option><option v-for="source in (legadoSearchResult?.sources || [])" :key="source.sourceId" :value="source.sourceId">{{ source.sourceName }}</option></select>
          <select v-model="legadoStatusFilter" class="ui-field px-2 py-1.5 text-xs"><option value="all">全部状态</option><option value="success">仅成功</option><option value="failed">仅失败</option></select>
        </div>
        <p v-if="legadoSearchError" class="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">{{ legadoSearchError }}</p>
        <div v-if="legadoSearchResult" class="mt-4 space-y-3">
          <details v-for="source in visibleLegadoSources" :key="source.sourceId" class="rounded-xl border border-slate-200 bg-white/60 dark:border-slate-700 dark:bg-slate-900/40" :open="source.ok && source.count > 0">
            <summary class="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2.5 text-xs">
              <span class="size-2 rounded-full" :class="source.ok ? 'bg-emerald-500' : 'bg-rose-500'"></span>
              <strong class="min-w-0 flex-1 truncate">{{ source.sourceName }}</strong>
              <span :class="source.ok ? 'text-emerald-600' : 'text-rose-500'">{{ source.ok ? `${source.count} 条结果` : (source.error || '失败') }}</span>
              <span class="text-slate-400">{{ source.elapsedMs }} ms</span>
            </summary>
            <div v-if="source.ok && source.results.length" class="grid gap-2 border-t border-slate-200/70 p-3 sm:grid-cols-2 dark:border-slate-700/70">
              <div v-for="(book, index) in source.results" :key="`${source.sourceId}-${index}`" class="flex min-w-0 gap-3 rounded-lg p-2 transition hover:bg-slate-100 dark:hover:bg-slate-800">
                <button type="button" class="flex min-w-0 flex-1 gap-3 text-left disabled:cursor-not-allowed" :disabled="!book.bookUrl || !source.readable" @click="openLegadoBook(source.sourceId, book)">
                  <div class="h-20 w-14 shrink-0 overflow-hidden rounded">
                    <GeneratedCover :seed="`${source.sourceId}:${book.bookUrl}`" :title="book.name" :image="book.coverUrl" variant="book" icon="book" />
                  </div>
                  <span class="min-w-0"><strong class="block truncate text-xs">{{ book.name || '未命名書目' }}</strong><span class="mt-1 block truncate text-[10px] text-slate-500">{{ book.author }} · {{ book.kind }}</span><span class="mt-1 line-clamp-2 text-[10px] text-slate-400">{{ book.intro }}</span><span class="mt-1 block truncate text-[10px] text-slate-400">最新：{{ book.lastChapter }} · {{ book.wordCount }}</span><span class="mt-2 block text-[10px] font-semibold" :class="source.readable ? 'ui-text-accent' : 'text-amber-600'">{{ !book.bookUrl ? '來源沒有書籍網址' : source.readable ? '站內查看詳情與閱讀 →' : source.readReason || '此來源目前不能站內閱讀' }}</span></span>
                </button>
                <button v-if="book.bookUrl" type="button" class="btn-ghost ui-btn--xs self-start" :title="shelf.some((item) => item.id === `source:${source.sourceId}:${book.bookUrl}`) ? '已在書架' : '加入書架'" @click="addLegadoResultToShelf(source.sourceId, book)">
                  <AppIcon :name="shelf.some((item) => item.id === `source:${source.sourceId}:${book.bookUrl}`) ? 'check' : 'plus'" class="size-3.5" />書架
                </button>
              </div>
            </div>
            <p v-if="source.warnings?.length" class="border-t border-slate-200/70 px-3 py-2 text-[10px] text-amber-600 dark:border-slate-700/70">部分字段规则未解析：{{ source.warnings.join('；') }}</p>
          </details>
        </div>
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
            <div class="relative size-24 shrink-0 overflow-hidden rounded-xl shadow-md">
              <GeneratedCover :seed="book.id" :title="book.title" :image="book.cover || bookCovers[book.id]" variant="book" icon="book" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="truncate text-base font-semibold text-slate-900 dark:text-white">{{ book.title }}</h3>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ book.author }} · {{ book.category }}</p>
              <p class="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ book.desc }}</p>
              <div class="mt-2 flex flex-wrap gap-1">
                <span v-for="t in book.tags" :key="t" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">{{ t }}</span>
                <span v-if="book.externalOnly" class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">资料卡</span>
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2 border-t border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
            <span class="min-w-0 truncate text-[11px] text-slate-400">
              {{ book.externalOnly ? '资料卡 · ' : `${book.chapterCount} 回 · ` }}{{ formatWords(book.words) }}
            </span>
            <div class="flex shrink-0 items-center gap-2">
              <button
                v-if="!book.externalOnly"
                type="button"
                class="btn-ghost ui-btn--xs"
                :title="shelf.some((s) => s.id === book.id) ? '移出书架' : '加入书架'"
                @click="onShelf(book)"
              >
                <AppIcon :name="shelf.some((s) => s.id === book.id) ? 'check' : 'plus'" class="size-3.5" />
                {{ shelf.some((s) => s.id === book.id) ? '已在书架' : '书架' }}
              </button>
              <button type="button" class="btn-primary ui-btn--xs" @click="openBook(book)">
                <AppIcon :name="book.externalOnly ? 'external' : 'book'" class="size-3.5" />
                {{ book.externalOnly ? '资料与正版入口' : '开始阅读' }}
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- 公版书资料卡弹窗（无内置全文，只给正版入口） -->
    <Teleport to="body">
      <div
        v-if="detailBook"
        class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6"
        @click.self="detailBook = null"
      >
        <div class="modal-surface modal-fade flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
          <div class="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-700/70">
            <div class="flex items-center gap-2">
              <AppIcon name="book" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
              <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">作品资料</span>
            </div>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="关闭"
              @click="detailBook = null"
            >
              <AppIcon name="x" class="size-4" />
            </button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            <div class="flex items-start gap-4">
              <div class="relative size-20 shrink-0 overflow-hidden rounded-xl shadow-md">
                <GeneratedCover :seed="detailBook.id" :title="detailBook.title" :image="detailBook.cover || bookCovers[detailBook.id]" variant="book" icon="book" />
              </div>
              <div class="min-w-0 flex-1">
                <h2 class="text-2xl font-bold text-slate-900 dark:text-white">{{ detailBook.title }}</h2>
                <p class="mt-1 text-xs text-slate-400">{{ detailBook.author }} · {{ detailBook.category }}</p>
              </div>
            </div>
            <div class="mt-5 grid grid-cols-3 gap-3 text-center">
              <div class="rounded-xl bg-slate-100/80 px-2 py-3 dark:bg-slate-800/80">
                <div class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ detailBook.rating.toFixed(1) }}</div>
                <div class="text-[10px] text-slate-400">站内推荐分</div>
              </div>
              <div class="rounded-xl bg-slate-100/80 px-2 py-3 dark:bg-slate-800/80">
                <div class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ formatWords(detailBook.words) }}</div>
                <div class="text-[10px] text-slate-400">篇幅</div>
              </div>
              <div class="rounded-xl bg-slate-100/80 px-2 py-3 dark:bg-slate-800/80">
                <div class="text-sm font-bold text-slate-800 dark:text-slate-100">公版</div>
                <div class="text-[10px] text-slate-400">版权状态</div>
              </div>
            </div>
            <p class="mt-6 text-sm leading-7 text-slate-600 dark:text-slate-300">{{ detailBook.desc }}</p>
            <div class="mt-3 flex flex-wrap gap-1.5">
              <span v-for="t in detailBook.tags" :key="t" class="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-300">{{ t }}</span>
            </div>
            <div class="mt-7">
              <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">正版阅读入口</h3>
              <p class="mt-1 text-[11px] text-slate-400">以下均为官方平台搜索页，版权归作者及平台所有。</p>
              <div class="mt-3 flex flex-wrap gap-2">
                <a
                  v-for="o in detailBook.official"
                  :key="o.url"
                  :href="o.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-primary ui-btn--xs inline-flex items-center gap-1.5"
                >
                  <AppIcon name="external" class="size-3.5" />
                  {{ o.label }}
                </a>
              </div>
            </div>
            <div class="mt-7 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-[11px] leading-relaxed text-slate-400 dark:border-slate-700">
              本站没有这本书的全文，不提供在线阅读或采集内容。西游记、三国演义的内置全文可以正常阅读。
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 合法书目 API 搜索结果：只展示书名/作者/封面/简介，不含正文 -->
    <Teleport to="body">
      <div
        v-if="searchOpen"
        class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6"
        @click.self="searchOpen = false"
      >
        <div class="modal-surface modal-fade flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden">
          <div class="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-700/70">
            <div>
              <h2 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
                “{{ externalQuery.trim() }}” 的书目结果
              </h2>
              <p class="mt-0.5 text-[11px] text-slate-400">
                公开书目接口 · 仅元数据，不含正文
              </p>
            </div>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="关闭"
              @click="searchOpen = false"
            >
              <AppIcon name="x" class="size-4" />
            </button>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div v-if="searchLoading" class="grid gap-3 sm:grid-cols-2">
              <div v-for="i in 4" :key="i" class="animate-pulse rounded-xl bg-slate-200/60 p-3 dark:bg-slate-800/60">
                <div class="h-3 w-2/3 rounded bg-slate-300 dark:bg-slate-700" />
                <div class="mt-2 h-2 w-1/2 rounded bg-slate-300 dark:bg-slate-700" />
              </div>
            </div>
            <p v-else-if="searchError" class="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-400">{{ searchError }}</p>
            <div v-else class="space-y-3">
              <article
                v-for="book in searchResults"
                :key="book.id"
                class="flex gap-3 rounded-xl border border-slate-200 bg-white/60 p-3 dark:border-slate-700 dark:bg-slate-900/50"
              >
                <div class="size-16 shrink-0 overflow-hidden rounded-lg">
                  <GeneratedCover :seed="`${book.source}:${book.id}`" :title="book.title" :image="book.cover" variant="book" icon="book" />
                </div>
                <div class="min-w-0 flex-1">
                  <h3 class="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{{ book.title }}</h3>
                  <p class="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {{ book.author || '作者未知' }}<span v-if="book.year"> · {{ book.year }}</span> · {{ book.sourceLabel }}
                  </p>
                  <p class="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{{ book.desc || '暂无简介' }}</p>
                  <div class="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      class="btn-ghost ui-btn--xs"
                      :title="shelf.some((s) => s.id === `wanted-${book.source}-${book.id}`) ? '已在书架' : '加入书架'"
                      @click="addExternalToShelf(book)"
                    >
                      <AppIcon :name="shelf.some((s) => s.id === `wanted-${book.source}-${book.id}`) ? 'check' : 'plus'" class="size-3.5" />
                      {{ shelf.some((s) => s.id === `wanted-${book.source}-${book.id}`) ? '已在书架' : '加入书架' }}
                    </button>
                    <button
                      v-if="book.link"
                      type="button"
                      class="btn-primary ui-btn--xs inline-flex items-center gap-1"
                      @click="openOfficial(book)"
                    >
                      <AppIcon name="external" class="size-3.5" />
                      官方页面
                    </button>
                  </div>
                </div>
              </article>
            </div>
          </div>

          <div class="shrink-0 border-t border-slate-200/70 px-5 py-3 text-[11px] leading-relaxed text-slate-400 dark:border-slate-700/70">
            本站只展示公开书目元数据，不提供第三方站点正文。加入书架保存的是书目信息与官方入口；阅读请到正版平台，或导入你自己拥有的 TXT / EPUB。
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
