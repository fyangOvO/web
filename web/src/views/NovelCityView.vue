<script setup lang="ts">
/**
 * 小说多源书城首页（/novel）
 * 参考站内「短剧平台馆 / 小说多源书城」交互：书源切换、推荐、排行、搜索、分类、收藏。
 * 只读取公开书目元数据与用户配置的公开书源；不托管、不缓存任何章节正文。
 */
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import {
  exploreLegadoSource,
  getLegadoCategories,
  getLegadoSearchSources,
  getNovelCategories,
  getNovels,
  searchExternalBooks,
  searchLegadoSources,
  type ExternalBook,
  type LegadoCategory,
  type LegadoSearchResult,
  type LegadoSearchSource,
  type NovelBook,
  type NovelCategory,
} from '../api/novel';
import { useBookshelf } from '../composables/useBookshelf';
import { useLocalBooks } from '../composables/useLocalBooks';
import { useNovelCovers } from '../composables/useNovelCovers';

type Hit = LegadoSearchResult['sources'][number]['results'][number] & {
  sourceId: string;
  sourceName: string;
  altCount?: number;
};

interface SourceState {
  items: Hit[];
  query: string;
  loaded: boolean;
  loading: boolean;
  error: string;
  note: string;
  /** 书源自带分类 / 排行入口 */
  categories: LegadoCategory[];
  catLoaded: boolean;
  catLoading: boolean;
  catReason: string;
  activeCategory: string;
  activeCategoryTitle: string;
  page: number;
  hasMore: boolean;
  loadingMore: boolean;
}

interface CardEntry {
  id: string;
  title: string;
  author: string;
  meta: string;
  cover: string;
  sourceName: string;
  local?: NovelBook;
  hit?: Hit;
  altCount: number;
}

const router = useRouter();
const { shelf, toggle } = useBookshelf();
const localBooksApi = useLocalBooks();

const ALL_KEY = '__all__';
const LOCAL_KEY = '__local__';
/** 书源是搜索型接口，用热门题材词驱动推荐 */
const GENRES = ['玄幻', '都市', '言情', '仙侠', '科幻', '历史', '悬疑', '同人', '轻小说', '系统', '穿越', '修真'];

const activeKey = ref(LOCAL_KEY);
const sources = ref<LegadoSearchSource[]>([]);
const sourcesLoading = ref(true);
const sourcesError = ref('');
const states = reactive<Record<string, SourceState>>({});
const cityKeyword = ref('');

const localBooks = ref<NovelBook[]>([]);
const { covers: bookCovers } = useNovelCovers(() => localBooks.value);
const localCategories = ref<NovelCategory[]>([]);
const localCategory = ref('all');
const localKeyword = ref('');
const localSort = ref('latest');
const localLoading = ref(true);
const localError = ref('');

const SORTS = [
  { value: 'latest', label: '默认排序' },
  { value: 'words', label: '字数最多' },
  { value: 'rating', label: '评分最高' },
];

function blankState(): SourceState {
  return {
    items: [], query: '', loaded: false, loading: false, error: '', note: '',
    categories: [], catLoaded: false, catLoading: false, catReason: '',
    activeCategory: '', activeCategoryTitle: '', page: 1, hasMore: false, loadingMore: false,
  };
}

function stateFor(key: string): SourceState {
  if (!states[key]) states[key] = blankState();
  return states[key];
}

const currentState = computed(() => stateFor(activeKey.value));
const isLocal = computed(() => activeKey.value === LOCAL_KEY);
/** 正在浏览某个分类页（与搜索互斥） */
const hasBrowse = computed(() => !isLocal.value && Boolean(currentState.value.activeCategory) && !currentState.value.query);
const activeSource = computed(() => sources.value.find((s) => s.id === activeKey.value) || null);

function titleKey(name: string): string {
  return String(name || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/** 内置书库当前筛选结果 */
const filteredLocal = computed(() => {
  const q = localKeyword.value.trim().toLowerCase();
  const list = localBooks.value.filter((book) => {
    if (localCategory.value !== 'all' && book.category !== localCategory.value) return false;
    if (!q) return true;
    return `${book.title} ${book.author} ${book.desc}`.toLowerCase().includes(q);
  });
  if (localSort.value === 'words') return [...list].sort((a, b) => b.words - a.words);
  if (localSort.value === 'rating') return [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  return list;
});

/** 全网模式：同一本书去重，但保留被几个来源收录 */
function dedupeHits(items: Hit[]): Hit[] {
  const map = new Map<string, Hit>();
  for (const hit of items) {
    const key = titleKey(hit.name);
    if (!key) continue;
    const prev = map.get(key);
    if (prev) {
      prev.altCount = (prev.altCount || 1) + 1;
      if (!prev.coverUrl && hit.coverUrl) prev.coverUrl = hit.coverUrl;
    } else {
      map.set(key, { ...hit, altCount: 1 });
    }
  }
  return [...map.values()].sort((a, b) => (b.altCount || 1) - (a.altCount || 1));
}

const entries = computed<CardEntry[]>(() => {
  if (isLocal.value) {
    return filteredLocal.value.map((book) => ({
      id: `local:${book.id}`,
      title: book.title,
      author: book.author,
      meta: `${book.category} · ${formatWords(book.words)}`,
      cover: book.cover || bookCovers[book.id] || '',
      sourceName: '内置公版',
      local: book,
      altCount: 0,
    }));
  }
  const list = activeKey.value === ALL_KEY ? dedupeHits(currentState.value.items) : currentState.value.items;
  return list.map((hit, i) => ({
    id: `hit:${hit.sourceId}:${hit.bookUrl || i}`,
    title: hit.name,
    author: hit.author || '未知作者',
    meta: `${hit.kind || '小说'} · ${hit.wordCount || '字数未知'}`,
    cover: hit.coverUrl,
    sourceName: hit.sourceName,
    hit,
    altCount: hit.altCount || 0,
  }));
});

/** 人气榜：内置按字数，书源按来源给的字数 */
const hotEntries = computed(() => {
  if (isLocal.value) {
    return [...localBooks.value].sort((a, b) => b.words - a.words).slice(0, 5).map((book) => ({
      id: `hot:${book.id}`, title: book.title, meta: `${book.category} · ${formatWords(book.words)}`,
      key: `local:${book.id}`,
    }));
  }
  return [...currentState.value.items]
    .sort((a, b) => numberFrom(a.wordCount) - numberFrom(b.wordCount))
    .reverse()
    .slice(0, 5)
    .map((hit) => ({
      id: `hot:${hit.sourceId}:${hit.bookUrl}`, title: hit.name,
      meta: `${hit.wordCount || '字数未知'} · ${hit.sourceName}`,
      key: `hit:${hit.sourceId}:${hit.bookUrl}`,
    }));
});

/** 口碑榜：内置按评分，全网按被收录来源数 */
const topEntries = computed(() => {
  if (isLocal.value) {
    return [...localBooks.value].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 5).map((book) => ({
      id: `top:${book.id}`, title: book.title, meta: `${(book.rating || 9.5).toFixed(1)} 分 · ${book.author}`,
      key: `local:${book.id}`,
    }));
  }
  const list = activeKey.value === ALL_KEY ? dedupeHits(currentState.value.items) : currentState.value.items;
  return list.slice(0, 5).map((hit) => ({
    id: `top:${hit.sourceId}:${hit.bookUrl}`, title: hit.name,
    meta: activeKey.value === ALL_KEY && hit.altCount ? `${hit.altCount} 源收录` : hit.sourceName,
    key: `hit:${hit.sourceId}:${hit.bookUrl}`,
  }));
});

function numberFrom(value: string): number {
  return Number(String(value || '').replace(/[^\d]/g, '')) || 0;
}

function formatWords(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(0)}万字`;
  return `${n}字`;
}

function isSaved(entry: CardEntry): boolean {
  if (entry.local) return shelf.value.some((item) => item.id === entry.local!.id);
  if (!entry.hit) return false;
  return shelf.value.some((item) => item.id === `source:${entry.hit!.sourceId}:${entry.hit!.bookUrl}`);
}

function toggleSaved(entry: CardEntry): void {
  if (entry.local) {
    toggle(entry.local);
    return;
  }
  if (!entry.hit || !entry.hit.bookUrl) return;
  const source = sources.value.find((s) => s.id === entry.hit!.sourceId);
  toggle({
    id: `source:${entry.hit.sourceId}:${entry.hit.bookUrl}`,
    title: entry.hit.name || '未命名书目',
    author: entry.hit.author || '未知作者',
    category: entry.hit.kind || source?.name || '书源',
    desc: entry.hit.intro || '',
    words: 0,
    chapterCount: 0,
    cover: entry.hit.coverUrl || '',
    rating: 0,
    tags: [],
    sourceId: entry.hit.sourceId,
    bookUrl: entry.hit.bookUrl,
  });
}

function openEntry(entry: CardEntry): void {
  if (entry.local) {
    if (entry.local.externalOnly) {
      detailBook.value = entry.local;
      return;
    }
    void router.push({ name: 'novel-read', params: { id: entry.local.id, chapterId: 'c001' } });
    return;
  }
  if (entry.hit) openHitDetail(entry.hit);
}

function openRank(key: string): void {
  const entry = entries.value.find((item) => item.id === key);
  if (entry) openEntry(entry);
  else if (key.startsWith('local:')) {
    const book = localBooks.value.find((b) => b.id === key.slice(6));
    if (book) openEntry({ id: key, title: book.title, author: book.author, meta: '', cover: '', sourceName: '', local: book, altCount: 0 });
  } else if (key.startsWith('hit:')) {
    const [, sourceId, ...rest] = key.split(':');
    const hit = currentState.value.items.find((h) => h.sourceId === sourceId && h.bookUrl === rest.join(':'));
    if (hit) openHitDetail(hit);
  }
}

async function loadLocal(): Promise<void> {
  localLoading.value = true;
  localError.value = '';
  try {
    localBooks.value = await getNovels({ q: localKeyword.value, category: localCategory.value, sort: localSort.value });
  } catch {
    localBooks.value = [];
    localError.value = '内置书库加载失败，请稍后重试';
  } finally {
    localLoading.value = false;
  }
}

async function runSourceSearch(query: string, key: string): Promise<void> {
  const q = String(query || '').trim().slice(0, 60);
  if (!q) return;
  const st = stateFor(key);
  st.query = q;
  st.loading = true;
  st.error = '';
  st.note = '';
  // 搜索结果与分类浏览互斥
  st.activeCategory = '';
  st.activeCategoryTitle = '';
  st.hasMore = false;
  cityKeyword.value = q;
  try {
    const payload: { q: string; page: number; sourceIds?: string[] } = { q, page: 1 };
    if (key !== ALL_KEY) payload.sourceIds = [key];
    const res = await searchLegadoSources(payload);
    const hits: Hit[] = [];
    let failed = 0;
    let skipped = 0;
    for (const s of res.sources || []) {
      if (!s.ok) { failed += 1; continue; }
      for (const r of s.results || []) {
        if (!r.bookUrl) { skipped += 1; continue; }
        hits.push({ ...r, sourceId: s.sourceId, sourceName: s.sourceName });
      }
    }
    st.items = hits;
    st.loaded = true;
    st.note = hits.length
      ? `${hits.length} 条可读结果${skipped ? ` · ${skipped} 条缺链接已略过` : ''}${failed ? ` · ${failed} 个来源没有响应` : ''}`
      : `没有找到符合「${q}」的可读小说${failed ? `（${failed} 个来源没有响应）` : ''}，换个词试试`;
  } catch (e) {
    st.error = e instanceof Error ? e.message : '搜索失败，请稍后再试';
  } finally {
    st.loading = false;
  }
}

function searchAllSources(): void {
  const q = (externalQuery.value || cityKeyword.value).trim();
  if (!q) return;
  activeKey.value = ALL_KEY;
  void runSourceSearch(q, ALL_KEY);
}

function submitSearch(): void {
  const q = cityKeyword.value.trim();
  if (!q) return;
  if (isLocal.value) {
    localKeyword.value = q;
    void loadLocal();
    return;
  }
  void runSourceSearch(q, activeKey.value);
}

function pickGenre(genre: string): void {
  cityKeyword.value = genre;
  if (isLocal.value) {
    localKeyword.value = genre;
    void loadLocal();
    return;
  }
  void runSourceSearch(genre, activeKey.value);
}

function pickCategory(key: string): void {
  localCategory.value = key;
  localKeyword.value = '';
  cityKeyword.value = '';
  void loadLocal();
}

function resetView(): void {
  cityKeyword.value = '';
  localKeyword.value = '';
  localCategory.value = 'all';
  activeKey.value = LOCAL_KEY;
  void loadLocal();
}

/* ---------------- 书源分类 / 排行 ---------------- */

/** 取某个书源自己的分类入口，每个来源只抓一次 */
async function ensureCategories(key: string): Promise<void> {
  if (key === ALL_KEY || key === LOCAL_KEY) return;
  const st = stateFor(key);
  if (st.catLoaded || st.catLoading) return;
  st.catLoading = true;
  st.catReason = '';
  try {
    const res = await getLegadoCategories(key);
    st.categories = res.categories || [];
    st.catReason = res.reason || '';
  } catch (e) {
    st.categories = [];
    st.catReason = e instanceof Error ? e.message : '分类加载失败';
  } finally {
    st.catLoaded = true;
    st.catLoading = false;
  }
  // 有分类就直接打开第一个，切源后马上看到真实书单
  if (!st.activeCategory && st.categories.length && !st.query) {
    await openCategory(st.categories[0], key);
  }
}

/** 打开某个分类页第一页 */
async function openCategory(category: LegadoCategory, key = activeKey.value): Promise<void> {
  if (key === ALL_KEY || key === LOCAL_KEY) return;
  const st = stateFor(key);
  st.activeCategory = category.url;
  st.activeCategoryTitle = category.title;
  st.query = '';
  st.page = 1;
  st.hasMore = false;
  st.loading = true;
  st.error = '';
  st.note = '';
  st.items = [];
  cityKeyword.value = '';
  try {
    const res = await exploreLegadoSource({ sourceId: key, categoryUrl: category.url, page: 1 });
    st.items = (res.items || [])
      .filter((r) => r.bookUrl)
      .map((r) => ({ ...r, sourceId: key, sourceName: sourceNameOf(key) }));
    st.hasMore = res.hasMore;
    st.loaded = true;
    st.note = st.items.length
      ? `${category.title} · 第 1 页 · ${st.items.length} 本`
      : `「${category.title}」暂时没有抓到书，换个分类试试`;
  } catch (e) {
    st.error = e instanceof Error ? e.message : '分类列表解析失败';
  } finally {
    st.loading = false;
  }
}

/** 分类翻页：追加到现有列表尾部 */
async function loadMoreCategory(): Promise<void> {
  const st = currentState.value;
  const key = activeKey.value;
  if (key === ALL_KEY || key === LOCAL_KEY || !st.activeCategory || st.loadingMore || !st.hasMore) return;
  const nextPage = st.page + 1;
  st.loadingMore = true;
  try {
    const res = await exploreLegadoSource({ sourceId: key, categoryUrl: st.activeCategory, page: nextPage });
    const fresh = (res.items || [])
      .filter((r) => r.bookUrl)
      .map((r) => ({ ...r, sourceId: key, sourceName: sourceNameOf(key) }));
    const seen = new Set(st.items.map((item) => item.bookUrl));
    const merged = fresh.filter((item) => !seen.has(item.bookUrl));
    st.items = [...st.items, ...merged];
    st.page = nextPage;
    st.hasMore = res.hasMore && merged.length > 0;
    st.note = `${st.activeCategoryTitle} · 第 ${nextPage} 页 · 累计 ${st.items.length} 本`;
  } catch (e) {
    st.hasMore = false;
    st.note = e instanceof Error ? `加载更多失败：${e.message}` : '加载更多失败';
  } finally {
    st.loadingMore = false;
  }
}

function sourceNameOf(key: string): string {
  return sources.value.find((s) => s.id === key)?.name || '未知来源';
}

function switchSource(key: string): void {
  if (key === activeKey.value) return;
  activeKey.value = key;
  if (key === LOCAL_KEY) {
    cityKeyword.value = '';
    if (!localBooks.value.length) void loadLocal();
    return;
  }
  const st = stateFor(key);
  // 沒有搜尋過就保持空輸入；有快取才回填當時的關鍵詞
  cityKeyword.value = st.query || '';
  if (key !== ALL_KEY) void ensureCategories(key);
}

/* ---------------- 书源详情 / 换源 ---------------- */
const detail = ref<Hit | null>(null);
const alts = ref<Hit[]>([]);
const altsLoading = ref(false);
const altsSearched = ref(false);

function norm(name: string): string {
  return titleKey(name).replace(/全本|完结|完結|全集|精校|txt/g, '');
}

function closeDetail(): void {
  detail.value = null;
  alts.value = [];
  altsSearched.value = false;
}

function openHitDetail(hit: Hit): void {
  detail.value = hit;
  alts.value = [{ ...hit }];
  altsSearched.value = false;
  void findAlts(hit.name, norm(hit.name));
}

async function findAlts(name: string, targetKey = norm(name)): Promise<void> {
  altsLoading.value = true;
  try {
    const res = await searchLegadoSources({ q: name.slice(0, 40), page: 1 });
    const seen = new Set<string>();
    const found: Hit[] = [];
    for (const s of res.sources || []) {
      if (!s.ok || seen.has(s.sourceId)) continue;
      for (const r of s.results || []) {
        if (!r.bookUrl) continue;
        const rk = norm(r.name);
        if (rk && (rk === targetKey || rk.includes(targetKey) || targetKey.includes(rk))) {
          seen.add(s.sourceId);
          found.push({ ...r, sourceId: s.sourceId, sourceName: s.sourceName });
          break;
        }
      }
    }
    found.sort((a, b) => {
      if (a.sourceId === detail.value?.sourceId) return -1;
      if (b.sourceId === detail.value?.sourceId) return 1;
      return 0;
    });
    alts.value = found;
  } catch {
    // 换源失败时至少保留当前来源
  } finally {
    altsLoading.value = false;
    altsSearched.value = true;
  }
}

function readHit(hit: Hit): void {
  if (!hit.bookUrl) return;
  void router.push({ name: 'novel-source-book', query: { sourceId: hit.sourceId, bookUrl: hit.bookUrl } });
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  if (detail.value) closeDetail();
  else if (detailBook.value) detailBook.value = null;
  else if (searchOpen.value) searchOpen.value = false;
}

/* ---------------- 工具箱：正版找书 / 本地导入 ---------------- */
const externalQuery = ref('');
const searchLimit = ref(8);
const searchResults = ref<ExternalBook[]>([]);
const searchOpen = ref(false);
const searchLoading = ref(false);
const searchError = ref('');
const detailBook = ref<NovelBook | null>(null);
const importInput = ref<HTMLInputElement | null>(null);
const importMessage = ref('');
const importError = ref('');
const importing = ref(false);

async function runExternalSearch(): Promise<void> {
  const q = externalQuery.value.trim();
  if (!q) { searchError.value = '请先输入书名或作者'; searchOpen.value = true; return; }
  searchOpen.value = true;
  searchLoading.value = true;
  searchError.value = '';
  searchResults.value = [];
  try {
    const result = await searchExternalBooks({ q, limit: searchLimit.value });
    searchResults.value = result.books;
    if (!result.books.length) searchError.value = '没有找到相关书目，换个关键词试试';
  } catch {
    searchError.value = '书目服务暂时不可用，请稍后重试';
  } finally {
    searchLoading.value = false;
  }
}

function addExternalToShelf(book: ExternalBook): void {
  toggle({
    id: `wanted-${book.source}-${book.id}`.slice(0, 40),
    title: book.title,
    author: book.author || '未知作者',
    category: book.sourceLabel,
    chapterId: 'c001',
    chapterTitle: `${book.year ? `${book.year} · ` : ''}来自 ${book.sourceLabel}，请到官方页面阅读`,
    progress: 0,
    addedAt: Date.now(),
    readAt: Date.now(),
  });
}

function openOfficial(book: ExternalBook): void {
  if (book.link) window.open(book.link, '_blank', 'noopener,noreferrer');
}

async function onImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  importError.value = '';
  importMessage.value = '';
  importing.value = true;
  try {
    const book = await localBooksApi.importFile(file);
    localBooksApi.add(book);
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
  void loadLocal();
  try {
    localCategories.value = await getNovelCategories();
  } catch {
    localCategories.value = [];
  }
  try {
    sources.value = (await getLegadoSearchSources()).filter((s) => s.enabled !== false);
  } catch {
    sources.value = [];
    sourcesError.value = '书源加载失败，可稍后刷新重试';
  } finally {
    sourcesLoading.value = false;
  }
  // 默認停留在內置書庫：搜索框留空，榜單由本地書庫直接生成
});
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32" @keydown="onKeydown">
    <!-- Hero：切换 / 搜索 / 分类，一屏内完成 -->
    <header class="novel-city-hero mb-8 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">NOVEL · MULTI-SOURCE</p>
          <h1 class="mt-2 text-4xl font-bold tracking-tight md:text-6xl">
            小说<span class="text-gradient">多源书城</span>
          </h1>
          <p class="mt-3 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
            切换内置书库或任意书源，搜索书名、按题材找书；推荐榜单一目了然，点书即可阅读或换源。
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <RouterLink to="/novel/shelf" class="btn-ghost inline-flex items-center gap-2">
            <AppIcon name="bookmark" class="size-4" />
            我的收藏 ({{ shelf.length }})
          </RouterLink>
          <RouterLink to="/novel/classic" class="btn-ghost inline-flex items-center gap-2">
            <AppIcon name="layers" class="size-4" />
            经典阅读室
          </RouterLink>
        </div>
      </div>

      <!-- 来源切换 -->
      <div class="mt-7 flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="novel-city-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="activeKey === LOCAL_KEY ? 'is-active' : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          @click="switchSource(LOCAL_KEY)"
        >
          📚 内置书库
        </button>
        <button
          type="button"
          class="novel-city-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="activeKey === ALL_KEY ? 'is-active' : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          @click="switchSource(ALL_KEY)"
        >
          🌐 全网（{{ sources.length }} 源）
        </button>
        <button
          v-for="s in sources"
          :key="s.id"
          type="button"
          class="novel-city-tab rounded-full px-3.5 py-2 text-xs font-medium transition-all"
          :class="activeKey === s.id ? 'is-active' : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          :title="s.url"
          @click="switchSource(s.id)"
        >
          {{ s.name }}
        </button>
        <span v-if="sourcesLoading" class="text-xs text-slate-400">书源载入中…</span>
      </div>
      <p v-if="sourcesError" class="mt-2 text-xs text-amber-600 dark:text-amber-400">{{ sourcesError }}</p>
      <p v-else-if="activeSource" class="mt-2 text-[11px] text-slate-400">
        当前来源：{{ activeSource.name }}（{{ activeSource.url }}）
      </p>

      <!-- 搜索 -->
      <form class="mt-5 flex max-w-4xl gap-2" @submit.prevent="submitSearch">
        <input
          v-model="cityKeyword"
          class="ui-field min-w-0 flex-1 px-4"
          type="search"
          maxlength="60"
          :placeholder="isLocal ? '搜索内置书名、作者：西游记、罗贯中…' : '搜索书名或作者'"
          aria-label="搜索小说"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-1.5">
          <AppIcon name="search" class="size-4" />
          搜索
        </button>
        <button type="button" class="btn-ghost shrink-0" @click="resetView">推荐</button>
      </form>

      <!-- 分类：内置书库用真实分类；书源用该来源自己的分类页；全网用题材词跨源搜索 -->
      <div class="mt-4 flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] text-slate-400">
          {{ isLocal ? '书籍分类' : activeKey === ALL_KEY ? '题材' : '分类 / 排行' }}
        </span>
        <template v-if="isLocal">
          <button
            v-for="c in localCategories"
            :key="c.key"
            type="button"
            class="rounded-full border px-3 py-1 text-[11px] transition-colors"
            :class="localCategory === c.key
              ? 'border-transparent bg-[rgb(var(--accent-1-rgb))] text-white'
              : 'border-slate-200 bg-white/70 text-slate-600 hover:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'"
            @click="pickCategory(c.key)"
          >
            {{ c.label }} <span class="opacity-60">{{ c.count }}</span>
          </button>
        </template>
        <template v-else-if="activeKey === ALL_KEY">
          <button
            v-for="g in GENRES"
            :key="g"
            type="button"
            class="rounded-full border border-slate-200 bg-white/70 px-3 py-1 text-[11px] text-slate-600 transition-colors hover:border-[rgb(var(--accent-1-rgb))] hover:text-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
            @click="pickGenre(g)"
          >
            {{ g }}
          </button>
        </template>
        <template v-else>
          <span v-if="currentState.catLoading" class="text-[11px] text-slate-400">读取分类…</span>
          <template v-else-if="currentState.categories.length">
            <button
              v-for="c in currentState.categories"
              :key="c.url"
              type="button"
              class="rounded-full border px-3 py-1 text-[11px] transition-colors"
              :class="currentState.activeCategory === c.url
                ? 'border-transparent bg-[rgb(var(--accent-1-rgb))] text-white'
                : 'border-slate-200 bg-white/70 text-slate-600 hover:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'"
              @click="openCategory(c)"
            >
              {{ c.title }}
            </button>
          </template>
          <span v-else class="text-[11px] text-amber-600 dark:text-amber-400">
            {{ currentState.catReason || '该来源没有分类或排行页，只能用搜索' }}
          </span>
        </template>
      </div>
    </header>

    <!-- 双榜 -->
    <section v-if="!hasBrowse && !currentState.loading && hotEntries.length" class="mb-8 grid gap-4 md:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="zap" class="size-4 ui-icon-accent" />
          人气榜
          <span class="ml-auto text-[11px] font-normal text-slate-400">按篇幅 / 字数</span>
        </h2>
        <ol class="space-y-1.5">
          <li v-for="(row, i) in hotEntries" :key="row.id">
            <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70" @click="openRank(row.key)">
              <span class="w-5 shrink-0 text-center text-xs font-bold" :class="i < 3 ? 'text-rose-500' : 'text-slate-400'">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ row.title }}</span>
              <span class="shrink-0 text-[11px] text-slate-400">{{ row.meta }}</span>
              <AppIcon name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
            </button>
          </li>
        </ol>
      </div>
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="star" class="size-4 ui-icon-accent" />
          {{ isLocal ? '口碑榜' : activeKey === ALL_KEY ? '多源收录榜' : '精选榜' }}
          <span class="ml-auto text-[11px] font-normal text-slate-400">
            {{ isLocal ? '按评分' : activeKey === ALL_KEY ? '被越多来源收录越靠前' : '当前来源' }}
          </span>
        </h2>
        <ol class="space-y-1.5">
          <li v-for="(row, i) in topEntries" :key="row.id">
            <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70" @click="openRank(row.key)">
              <span class="w-5 shrink-0 text-center text-xs font-bold" :class="i < 3 ? 'text-rose-500' : 'text-slate-400'">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ row.title }}</span>
              <span class="shrink-0 text-[11px] text-slate-400">{{ row.meta }}</span>
              <AppIcon name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
            </button>
          </li>
        </ol>
      </div>
    </section>

    <!-- 推荐书单 -->
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-semibold">
          <template v-if="isLocal && localKeyword">“{{ localKeyword }}” 的搜索结果</template>
          <template v-else-if="hasBrowse">{{ currentState.activeCategoryTitle }}</template>
          <template v-else-if="currentState.query && !isLocal">“{{ currentState.query }}” 的搜索结果</template>
          <template v-else>推荐书单</template>
        </h2>
        <p class="mt-1 text-xs text-slate-400">
          {{ isLocal ? (localError || `内置书库 · ${entries.length} 本`) : (currentState.loading ? '正在搜索…' : (currentState.note || currentState.error || '输入书名或作者开始搜索')) }}
        </p>
      </div>
      <select v-if="isLocal" v-model="localSort" class="ui-field w-auto text-xs" aria-label="排序方式" @change="loadLocal">
        <option v-for="o in SORTS" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
    </div>

    <div v-if="(isLocal && localLoading) || (!isLocal && currentState.loading && !entries.length)" class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <div v-for="i in 10" :key="`s-${i}`" class="glass aspect-[2/3] animate-pulse rounded-2xl" />
    </div>
    <div v-else-if="isLocal && localError" class="glass rounded-2xl p-10 text-center text-sm text-rose-500">
      {{ localError }}
      <button type="button" class="btn-ghost ml-3" @click="loadLocal">重试</button>
    </div>
    <div v-else-if="!isLocal && currentState.error" class="glass rounded-2xl p-10 text-center text-sm text-rose-500">
      {{ currentState.error }}
      <button type="button" class="btn-ghost ml-3" @click="resetView">重试推荐</button>
    </div>
    <div v-else-if="!entries.length" class="glass rounded-2xl p-12 text-center text-sm text-slate-500">
      暂时没有小说可显示。换个关键词，或切换到其他来源试试。
    </div>
    <div v-else class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <article
        v-for="entry in entries"
        :key="entry.id"
        v-reveal
        class="glass group overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
      >
        <button type="button" class="relative block aspect-[2/3] w-full overflow-hidden text-left" @click="openEntry(entry)">
          <GeneratedCover
            :seed="entry.hit ? entry.hit.bookUrl || entry.hit.name : entry.id"
            :title="entry.title"
            :image="entry.cover"
            :label="entry.sourceName"
            :subtitle="entry.author"
            variant="poster"
            icon="book"
          />
          <span v-if="entry.altCount > 1" class="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
            {{ entry.altCount }} 源
          </span>
          <span class="absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
            <span class="flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-800">
              <AppIcon name="book" class="size-3.5" />
              {{ entry.local ? '开始阅读' : '详情 / 换源' }}
            </span>
          </span>
        </button>
        <div class="p-2.5">
          <h3 class="truncate text-sm font-medium" :title="entry.title">{{ entry.title }}</h3>
          <p class="mt-0.5 truncate text-[11px] text-slate-400">{{ entry.author }}</p>
          <p class="mt-0.5 truncate text-[10px] text-slate-400">{{ entry.meta }}</p>
          <div class="mt-2 flex items-center gap-2">
            <button type="button" class="btn-ghost ui-btn--xs flex-1" @click="toggleSaved(entry)">
              <AppIcon :name="isSaved(entry) ? 'check' : 'bookmark'" class="size-3.5" />
              {{ isSaved(entry) ? '已收藏' : '收藏' }}
            </button>
            <button type="button" class="btn-primary ui-btn--xs flex-1" @click="openEntry(entry)">
              <AppIcon :name="entry.local ? 'book' : 'layers'" class="size-3.5" />
              {{ entry.local ? (entry.local.externalOnly ? '资料卡' : '阅读') : '换源' }}
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- 分类翻页：只有分类浏览且还有下一页时出现 -->
    <div v-if="hasBrowse && currentState.hasMore" class="mt-6 flex justify-center">
      <button
        type="button"
        class="btn-ghost inline-flex items-center gap-2"
        :disabled="currentState.loadingMore"
        @click="loadMoreCategory"
      >
        <AppIcon name="chevron-right" class="size-4" />
        {{ currentState.loadingMore ? '加载中…' : '加载更多' }}
      </button>
    </div>

    <!-- 工具箱：正版找书 / 本地导入（折叠，不影响主流程） -->
    <details class="glass mt-10 rounded-2xl p-5">
      <summary class="cursor-pointer text-sm font-semibold">更多工具：正版找书 / 导入本地书 / 多源搜索</summary>
      <div class="mt-5 grid gap-6 lg:grid-cols-2">
        <section>
          <h3 class="text-sm font-semibold">正版找书</h3>
          <p class="mt-1 text-[11px] text-slate-400">只展示公开书目元数据（书名 / 作者 / 封面 / 简介），不含正文。</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <input v-model="externalQuery" class="ui-field min-w-0 flex-1 text-xs" type="search" maxlength="40" placeholder="输入书名或作者" @keyup.enter="runExternalSearch" />
            <select v-model.number="searchLimit" class="ui-field w-auto text-xs" aria-label="每页条数">
              <option :value="5">5 条</option>
              <option :value="8">8 条</option>
              <option :value="12">12 条</option>
              <option :value="20">20 条</option>
            </select>
            <button type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" @click="runExternalSearch">
              <AppIcon name="search" class="size-3.5" />查书目
            </button>
            <button v-if="sources.length" type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" :disabled="currentState.loading" @click="searchAllSources">
              <AppIcon name="globe" class="size-3.5" />全网搜书
            </button>
          </div>
        </section>
        <section>
          <h3 class="text-sm font-semibold">导入本地书</h3>
          <p class="mt-1 text-[11px] text-slate-400">导入你自己的 TXT / EPUB，仅在本机解析阅读，不上传。</p>
          <button type="button" class="btn-ghost mt-3 ui-btn--xs inline-flex items-center gap-1" :disabled="importing" @click="importInput?.click()">
            <AppIcon name="upload" class="size-3.5" />{{ importing ? '导入中…' : '导入 TXT / EPUB' }}
          </button>
          <input ref="importInput" type="file" accept=".txt,.epub" class="hidden" @change="onImportFile" />
          <p v-if="importMessage" class="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{{ importMessage }}</p>
          <p v-if="importError" class="mt-2 text-xs text-rose-500">{{ importError }}</p>
        </section>
      </div>
    </details>

    <!-- 内置书「资料卡」弹窗 -->
    <Teleport to="body">
      <div v-if="detailBook" class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" @click.self="detailBook = null">
        <div class="modal-surface modal-fade flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
          <div class="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-700/70">
            <div class="flex items-center gap-2"><AppIcon name="book" class="size-4 text-[rgb(var(--accent-1-rgb))]" /><span class="text-sm font-semibold">作品资料</span></div>
            <button type="button" class="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="关闭" @click="detailBook = null"><AppIcon name="x" class="size-4" /></button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            <div class="flex items-start gap-4">
              <div class="relative size-20 shrink-0 overflow-hidden rounded-xl shadow-md">
                <GeneratedCover :seed="detailBook.id" :title="detailBook.title" :image="detailBook.cover || bookCovers[detailBook.id]" variant="book" icon="book" />
              </div>
              <div class="min-w-0 flex-1">
                <h2 class="text-2xl font-bold">{{ detailBook.title }}</h2>
                <p class="mt-1 text-xs text-slate-400">{{ detailBook.author }} · {{ detailBook.category }}</p>
              </div>
            </div>
            <p class="mt-6 text-sm leading-7 text-slate-600 dark:text-slate-300">{{ detailBook.desc }}</p>
            <div v-if="detailBook.official?.length" class="mt-7">
              <h3 class="text-sm font-semibold">正版阅读入口</h3>
              <div class="mt-3 flex flex-wrap gap-2">
                <a v-for="o in detailBook.official" :key="o.url" :href="o.url" target="_blank" rel="noopener noreferrer" class="btn-primary ui-btn--xs inline-flex items-center gap-1.5">
                  <AppIcon name="external" class="size-3.5" />{{ o.label }}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 公开书目搜索结果 -->
    <Teleport to="body">
      <div v-if="searchOpen" class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" @click.self="searchOpen = false">
        <div class="modal-surface modal-fade flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden">
          <div class="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-700/70">
            <div>
              <h2 class="text-sm font-semibold">“{{ externalQuery.trim() }}” 的书目结果</h2>
              <p class="mt-0.5 text-[11px] text-slate-400">公开书目接口 · 仅元数据，不含正文</p>
            </div>
            <button type="button" class="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="关闭" @click="searchOpen = false"><AppIcon name="x" class="size-4" /></button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div v-if="searchLoading" class="grid gap-3 sm:grid-cols-2">
              <div v-for="i in 4" :key="i" class="animate-pulse rounded-xl bg-slate-200/60 p-3 dark:bg-slate-800/60"><div class="h-3 w-2/3 rounded bg-slate-300 dark:bg-slate-700" /></div>
            </div>
            <p v-else-if="searchError" class="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-400">{{ searchError }}</p>
            <div v-else class="space-y-3">
              <article v-for="book in searchResults" :key="book.id" class="flex gap-3 rounded-xl border border-slate-200 bg-white/60 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                <div class="size-16 shrink-0 overflow-hidden rounded-lg"><GeneratedCover :seed="`${book.source}:${book.id}`" :title="book.title" :image="book.cover" variant="book" icon="book" /></div>
                <div class="min-w-0 flex-1">
                  <h3 class="truncate text-sm font-semibold">{{ book.title }}</h3>
                  <p class="mt-0.5 truncate text-[11px] text-slate-500">{{ book.author || '作者未知' }}<span v-if="book.year"> · {{ book.year }}</span> · {{ book.sourceLabel }}</p>
                  <p class="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{{ book.desc || '暂无简介' }}</p>
                  <div class="mt-2 flex flex-wrap gap-2">
                    <button type="button" class="btn-ghost ui-btn--xs" @click="addExternalToShelf(book)"><AppIcon name="bookmark" class="size-3.5" />加入收藏</button>
                    <button v-if="book.link" type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" @click="openOfficial(book)"><AppIcon name="external" class="size-3.5" />官方页面</button>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 书源详情 + 换源 -->
    <Teleport to="body">
      <div v-if="detail" class="modal-backdrop" @click.self="closeDetail">
        <div class="modal-surface modal-fade max-w-2xl overflow-y-auto p-6">
          <div class="flex items-start gap-4">
            <GeneratedCover class="w-28 shrink-0 rounded-xl" :seed="detail.bookUrl || detail.name" :title="detail.name" :image="detail.coverUrl" :subtitle="detail.author" variant="book" icon="book" />
            <div class="min-w-0 flex-1">
              <h2 class="text-xl font-bold">{{ detail.name }}</h2>
              <p class="mt-1 text-xs text-slate-500">{{ detail.author || '未知作者' }} · {{ detail.kind || '小说' }} · {{ detail.wordCount || '字数未知' }}</p>
              <p class="mt-1 text-[11px] text-slate-400">当前来源：{{ detail.sourceName }}</p>
              <p v-if="detail.lastChapter" class="mt-1 text-[11px] text-slate-400">最新：{{ detail.lastChapter }}</p>
              <button type="button" class="btn-primary mt-3 inline-flex items-center gap-1.5" @click="readHit(detail!)"><AppIcon name="book" class="size-4" />用「{{ detail.sourceName }}」阅读</button>
            </div>
            <button type="button" class="btn-ghost ui-btn--xs shrink-0" aria-label="关闭" @click="closeDetail"><AppIcon name="x" class="size-4" /></button>
          </div>
          <p v-if="detail.intro" class="mt-4 line-clamp-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{{ detail.intro }}</p>
          <div class="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700">
            <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon name="layers" class="size-4 ui-icon-accent" />换源<span class="text-[11px] font-normal text-slate-400">点一下即用该来源阅读</span></h3>
            <p v-if="altsLoading" class="mt-3 text-xs text-slate-400">正在其他来源搜索同名小说…</p>
            <div v-else class="mt-3 grid gap-2 sm:grid-cols-2">
              <button v-for="(a, i) in alts" :key="`${a.sourceId}-${i}`" type="button" class="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left transition-colors hover:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700" @click="readHit(a)">
                <AppIcon name="book" class="size-4 shrink-0 ui-icon-accent" />
                <span class="min-w-0 flex-1"><span class="block truncate text-sm">{{ a.sourceName }}</span><span class="block truncate text-[11px] text-slate-400">{{ a.author || a.name }}</span></span>
                <span v-if="a.sourceId === detail.sourceId" class="shrink-0 rounded bg-[rgb(var(--accent-1-rgb))]/10 px-1.5 py-0.5 text-[10px] ui-text-accent">当前</span>
                <AppIcon v-else name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
              </button>
            </div>
            <p v-if="altsSearched && alts.length <= 1" class="mt-3 text-xs text-slate-400">其他来源没有找到同名小说，可回到搜索换个书名或来源试试。</p>
          </div>
        </div>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.novel-city-hero {
  border: 1px solid color-mix(in srgb, var(--ui-accent) 22%, transparent);
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / 0.78), rgb(248 250 252 / 0.56));
}
:global(.dark) .novel-city-hero {
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / 0.82), rgb(15 23 42 / 0.52));
}
.novel-city-tab {
  border: 1px solid rgb(148 163 184 / 0.28);
  background: rgb(255 255 255 / 0.7);
}
:global(.dark) .novel-city-tab {
  background: rgb(30 41 59 / 0.7);
}
.novel-city-tab.is-active {
  border-color: transparent;
  background: linear-gradient(to right, rgb(var(--accent-1-rgb)), rgb(var(--accent-2-rgb)));
  color: #fff;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--ui-accent) 35%, transparent);
}
</style>
