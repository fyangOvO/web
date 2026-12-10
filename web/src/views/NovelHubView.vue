<script setup lang="ts">
/**
 * 小說多源書城 —— 仿漫畫／短劇的線上閱讀頁。
 *
 * 資料來源：直接沿用現有「小說閱讀室」已經設定好的 legado 書源
 * （server/data/db.json → settings.legadoSources，經 /api/novels/legado-sources 取得）。
 *
 * 功能：
 *  - 每一個書源都是一個 tab，可自由切換；每個來源各自快取搜尋結果，切回來不重新請求。
 *  - 「全网」tab 一次搜寻所有來源。
 *  - 搜尋（保留）+ 推薦分類（點一下就搜）+ 排行（由目前清單即時計算，和漫畫頁一致）。
 *  - 每本书都能「换源」：用書名去所有來源找同一本，點一下就用那個來源閱讀。
 *
 * 本站只解析公開書源的公開內容，不托管、不缓存正文；阅读跳转到既有 /novel/source/book。
 */
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import {
  exploreLegadoSource,
  getLegadoCategories,
  getLegadoSearchSources,
  getNovels,
  searchLegadoSources,
  type LegadoCategory,
  type LegadoSearchSource,
  type LegadoSearchResult,
  type NovelBook,
} from '../api/novel';

type RawHit = LegadoSearchResult['sources'][number]['results'][number];
interface Hit extends RawHit {
  sourceId: string;
  sourceName: string;
}

interface SourceState {
  items: Hit[];
  query: string;
  loaded: boolean;
  loading: boolean;
  error: string;
  note: string;
  /** 書源自帶的分類 / 排行入口 */
  categories: LegadoCategory[];
  catLoaded: boolean;
  catLoading: boolean;
  catReason: string;
  /** 目前選中的分類頁（categoryUrl）；有值代表正在瀏覽該分類 */
  activeCategory: string;
  activeCategoryTitle: string;
  page: number;
  hasMore: boolean;
  loadingMore: boolean;
}

const router = useRouter();
const ALL_KEY = '__all__';
/** 全網模式沒有共同分類，仍用題材詞做跨源搜尋 */
const GENRES = ['玄幻', '都市', '言情', '仙侠', '科幻', '历史', '悬疑', '同人', '轻小说', '系统', '穿越', '修真'];
const sources = ref<LegadoSearchSource[]>([]);
const activeKey = ref<string>(ALL_KEY);
const states = reactive<Record<string, SourceState>>({});
const keywordInput = ref('');
const sourcesLoading = ref(true);
const sourcesError = ref('');
/** 默認榜單：直接取內置書庫，不跑任何搜索關鍵詞 */
const defaultBooks = ref<NovelBook[]>([]);
const defaultLoading = ref(true);
const defaultError = ref('');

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

const current = computed(() => stateFor(activeKey.value));
const activeSource = computed(() => sources.value.find((s) => s.id === activeKey.value) || null);
const hasQuery = computed(() => Boolean(current.value.query));
/** 正在瀏覽某個分類頁（與搜尋互斥） */
const hasBrowse = computed(() => Boolean(current.value.activeCategory) && !hasQuery.value);

/** 全网模式下，一本书可能被多个来源收录 —— 用出现次数当口碑依据 */
function titleKey(name: string): string {
  return String(name || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/** 人气榜：按来源给的字数字数排序（书源没有热度字段，用篇幅近似） */
const hotItems = computed(() => {
  const num = (h: Hit) => Number(String(h.wordCount || '').replace(/[^\d]/g, '')) || 0;
  return [...current.value.items].sort((a, b) => num(b) - num(a)).slice(0, 5);
});

/** 口碑榜：全网模式下被越多来源收录越靠前；单源模式退化为人气榜 */
const topItems = computed(() => {
  if (activeKey.value !== ALL_KEY) return hotItems.value.slice().reverse();
  const map = new Map<string, { hit: Hit; count: number }>();
  for (const hit of current.value.items) {
    const key = titleKey(hit.name);
    if (!key) continue;
    const prev = map.get(key);
    if (prev) prev.count += 1;
    else map.set(key, { hit, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 5).map((x) => x.hit);
});

/** 默認榜單：內置書庫按字數 / 評分排序，與搜索關鍵詞無關 */
const defaultHot = computed(() => [...defaultBooks.value].sort((a, b) => (b.words || 0) - (a.words || 0)).slice(0, 5));
const defaultTop = computed(() => [...defaultBooks.value].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 5));

/** 目前的书单（去重后）—— 全网模式同一本只显示一次，但保留来源数量 */
const visibleItems = computed(() => {
  if (activeKey.value !== ALL_KEY) return current.value.items;
  const map = new Map<string, Hit & { altCount: number }>();
  for (const hit of current.value.items) {
    const key = titleKey(hit.name);
    if (!key) continue;
    const prev = map.get(key);
    if (prev) prev.altCount += 1;
    else map.set(key, { ...hit, altCount: 1 });
  }
  return [...map.values()].sort((a, b) => b.altCount - a.altCount || a.name.localeCompare(b.name));
});

/** 模板裡用不到 TS 斷言：由 helper 回傳某筆書的來源數（單源模式為 0） */
function altCountOf(hit: Hit): number {
  return (hit as Hit & { altCount?: number }).altCount || 0;
}

async function runSearch(rawQuery: string, key = activeKey.value): Promise<void> {
  const q = String(rawQuery || '').trim().slice(0, 60);
  if (!q) return;
  const st = stateFor(key);
  st.query = q;
  st.loading = true;
  st.error = '';
  st.note = '';
  // 搜尋結果與分類瀏覽互斥，切到搜尋就退出分類頁
  st.activeCategory = '';
  st.activeCategoryTitle = '';
  st.hasMore = false;
  keywordInput.value = q;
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
        // 有些書源的搜尋結果缺 bookUrl，點了也打不開，直接濾掉
        if (!r.bookUrl) { skipped += 1; continue; }
        hits.push({ ...r, sourceId: s.sourceId, sourceName: s.sourceName });
      }
    }
    // 全網搜索時，同一本書常被多個來源收錄，但並不是每個書源的規則都抓得到封面。
    // 用规范化書名做索引，讓缺封面的那一筆借用其他來源抓到的封面（GeneratedCover 已有失敗回退）。
    const coverByKey = new Map<string, string>();
    for (const h of hits) {
      const key = titleKey(h.name);
      if (h.coverUrl && key && !coverByKey.has(key)) coverByKey.set(key, h.coverUrl);
    }
    for (const h of hits) {
      if (!h.coverUrl) {
        const key = titleKey(h.name);
        const cover = key ? coverByKey.get(key) : '';
        if (cover) h.coverUrl = cover;
      }
    }
    st.items = hits;
    st.loaded = true;
    st.note = hits.length
      ? `${hits.length} 筆可讀結果${skipped ? ` · ${skipped} 筆缺連結已略過` : ''}${failed ? ` · ${failed} 個來源沒有回應` : ''}`
      : `沒有找到符合「${q}」的可讀小說${failed ? `（${failed} 個來源沒有回應）` : ''}，換個詞試試`;
  } catch (e) {
    st.error = e instanceof Error ? e.message : '搜尋失敗，請稍後再試';
  } finally {
    st.loading = false;
  }
}

function submitSearch(): void {
  void runSearch(keywordInput.value);
}

function pickGenre(genre: string): void {
  void runSearch(genre);
}

/* ---------------- 書源分類 / 排行 ---------------- */

/** 取某個書源的分類入口（每個來源只抓一次，之後走快取） */
async function ensureCategories(key: string): Promise<void> {
  if (key === ALL_KEY) return;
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
    st.catReason = e instanceof Error ? e.message : '分類載入失敗';
  } finally {
    st.catLoaded = true;
    st.catLoading = false;
  }
  // 有分類就直接打開第一個，切換來源後馬上看到真實內容，而不是空白
  if (!st.activeCategory && st.categories.length && !st.query) {
    await openCategory(st.categories[0], key);
  }
}

/** 打開某個分類頁的第一頁 */
async function openCategory(category: LegadoCategory, key = activeKey.value): Promise<void> {
  if (key === ALL_KEY) return;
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
  keywordInput.value = '';
  try {
    const res = await exploreLegadoSource({ sourceId: key, categoryUrl: category.url, page: 1 });
    st.items = (res.items || [])
      .filter((r) => r.bookUrl)
      .map((r) => ({ ...r, sourceId: key, sourceName: stateSourceName(key) }));
    st.hasMore = res.hasMore;
    st.loaded = true;
    st.note = st.items.length
      ? `${category.title} · 第 1 頁 · ${st.items.length} 本`
      : `「${category.title}」暫時沒有抓到書，換個分類試試`;
  } catch (e) {
    st.error = e instanceof Error ? e.message : '分類列表解析失敗';
  } finally {
    st.loading = false;
  }
}

/** 分類翻頁：追加到現有清單尾端 */
async function loadMoreCategory(): Promise<void> {
  const st = current.value;
  const key = activeKey.value;
  if (key === ALL_KEY || !st.activeCategory || st.loadingMore || !st.hasMore) return;
  const nextPage = st.page + 1;
  st.loadingMore = true;
  try {
    const res = await exploreLegadoSource({ sourceId: key, categoryUrl: st.activeCategory, page: nextPage });
    const fresh = (res.items || [])
      .filter((r) => r.bookUrl)
      .map((r) => ({ ...r, sourceId: key, sourceName: stateSourceName(key) }));
    const seen = new Set(st.items.map((item) => item.bookUrl));
    const merged = fresh.filter((item) => !seen.has(item.bookUrl));
    st.items = [...st.items, ...merged];
    st.page = nextPage;
    // 全部重複表示站點忽略頁碼，沒有下一頁
    st.hasMore = res.hasMore && merged.length > 0;
    st.note = `${st.activeCategoryTitle} · 第 ${nextPage} 頁 · 累計 ${st.items.length} 本`;
  } catch (e) {
    st.hasMore = false;
    st.note = e instanceof Error ? `載入更多失敗：${e.message}` : '載入更多失敗';
  } finally {
    st.loadingMore = false;
  }
}

function stateSourceName(key: string): string {
  return sources.value.find((s) => s.id === key)?.name || '未知來源';
}

function switchSource(key: string): void {
  if (key === activeKey.value) return;
  activeKey.value = key;
  const st = stateFor(key);
  // 沒有搜尋過就保持空輸入，回到默認榜單；有快取才回填當時的關鍵詞
  keywordInput.value = st.query || '';
  if (key !== ALL_KEY) void ensureCategories(key);
}

function resetView(): void {
  keywordInput.value = '';
  activeKey.value = ALL_KEY;
  const st = stateFor(ALL_KEY);
  st.items = [];
  st.query = '';
  st.loaded = false;
  st.loading = false;
  st.error = '';
  st.note = '';
  st.activeCategory = '';
  st.activeCategoryTitle = '';
  st.hasMore = false;
}

/* ---------------- 換源：用書名去所有來源找同一本 ---------------- */
const detail = ref<Hit | null>(null);
const alts = ref<Hit[]>([]);
const altsLoading = ref(false);
const altsSearched = ref(false);

function norm(name: string): string {
  return titleKey(name).replace(/全本|完结|完結|全集|精校| txt|txt/g, '');
}

function closeDetail(): void {
  detail.value = null;
  alts.value = [];
  altsSearched.value = false;
}

function openDetail(hit: Hit & { altCount?: number }): void {
  detail.value = hit as Hit;
  alts.value = [];
  altsSearched.value = false;
  const key = norm(hit.name);
  alts.value.push({
    sourceId: hit.sourceId, sourceName: hit.sourceName,
    name: hit.name, author: hit.author, coverUrl: hit.coverUrl, intro: hit.intro,
    kind: hit.kind, lastChapter: hit.lastChapter, wordCount: hit.wordCount, bookUrl: hit.bookUrl,
  });
  void findAlts(hit.name, key);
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
    // 把当前来源排在前面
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

function readAt(hit: Hit): void {
  if (!hit.bookUrl) return;
  void router.push({
    name: 'novel-source-book',
    query: { sourceId: hit.sourceId, bookUrl: hit.bookUrl },
  });
}

function formatWords(words?: number): string {
  if (!words) return '字數未知';
  return words >= 10000 ? `${(words / 10000).toFixed(0)}萬字` : `${words}字`;
}

/** 默認榜單點擊：內置書庫直接進閱讀頁；只有資料卡的書回到經典書庫 */
function openLocalBook(book: NovelBook): void {
  if (book.externalOnly) {
    void router.push({ name: 'novel-classic' });
    return;
  }
  void router.push({ name: 'novel-read', params: { id: book.id, chapterId: 'c001' } });
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && detail.value) closeDetail();
}

onMounted(async () => {
  sourcesLoading.value = true;
  sourcesError.value = '';
  try {
    sources.value = await getLegadoSearchSources();
    if (!sources.value.length) sourcesError.value = '目前沒有可用的小說書源，請到後台「書源管理」匯入。';
  } catch (e) {
    sourcesError.value = e instanceof Error ? e.message : '載入書源失敗';
  } finally {
    sourcesLoading.value = false;
  }
  // 默認榜單直接取內置書庫，不預填、也不自動搜尋任何關鍵詞
  defaultLoading.value = true;
  defaultError.value = '';
  try {
    defaultBooks.value = await getNovels({ sort: 'words' });
  } catch {
    defaultBooks.value = [];
    defaultError.value = '默認榜單載入失敗，可直接搜尋書名';
  } finally {
    defaultLoading.value = false;
  }
});
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32" @keydown="onKeydown">
    <!-- Hero -->
    <header class="novel-hub-hero mb-7 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">NOVEL · MULTI-SOURCE</p>
      <h1 class="mt-2 text-4xl font-bold tracking-tight md:text-6xl">
        小說<span class="text-gradient">多源書城</span>
      </h1>
      <p class="mt-3 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
        沿用「小說閱讀室」已設定的書源。切到任一來源可直接點它的分類／排行榜瀏覽，也能搜尋書名 → 點書 → 一鍵換源。
      </p>

      <!-- 來源 tab：每一個都能切換；點過的來源各自快取，切回不重載 -->
      <div class="mt-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="novel-hub-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="activeKey === ALL_KEY ? 'is-active' : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          @click="switchSource(ALL_KEY)"
        >
          🌐 全网（{{ sources.length }} 源）
        </button>
        <button
          v-for="s in sources"
          :key="s.id"
          type="button"
          class="novel-hub-tab rounded-full px-3.5 py-2 text-xs font-medium transition-all"
          :class="activeKey === s.id ? 'is-active' : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          :title="s.url"
          @click="switchSource(s.id)"
        >
          {{ s.name }}
        </button>
        <span v-if="sourcesLoading" class="text-xs text-slate-400">載入書源…</span>
      </div>
      <p v-if="sourcesError" class="mt-2 text-xs text-amber-600 dark:text-amber-400">{{ sourcesError }}</p>
      <p v-else-if="activeSource" class="mt-2 text-[11px] text-slate-400">
        目前來源：{{ activeSource.name }}（{{ activeSource.url }}）
      </p>

      <!-- 搜尋（保留） -->
      <form class="mt-5 flex max-w-3xl gap-2" @submit.prevent="submitSearch">
        <input
          v-model="keywordInput"
          class="ui-field min-w-0 flex-1 px-4"
          type="search"
          maxlength="60"
          placeholder="搜尋書名或作者"
          aria-label="搜索書名或作者"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-1.5">
          <AppIcon name="search" class="size-4" />
          搜索
        </button>
        <button type="button" class="btn-ghost shrink-0" @click="resetView">推荐</button>
      </form>

      <!-- 分類 / 排行：單源直接抓該書源自己的分類頁；全網模式改用題材詞跨源搜尋 -->
      <div v-if="activeKey !== ALL_KEY" class="mt-4 flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] text-slate-400">分類 / 排行</span>
        <span v-if="current.catLoading" class="text-[11px] text-slate-400">讀取分類…</span>
        <template v-else-if="current.categories.length">
          <button
            v-for="c in current.categories"
            :key="c.url"
            type="button"
            class="rounded-full border px-3 py-1 text-[11px] transition-colors"
            :class="current.activeCategory === c.url
              ? 'border-[rgb(var(--accent-1-rgb))] bg-[rgb(var(--accent-1-rgb))]/10 font-medium text-[rgb(var(--accent-1-rgb))]'
              : 'border-slate-200 bg-white/70 text-slate-600 hover:border-[rgb(var(--accent-1-rgb))] hover:text-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'"
            @click="openCategory(c)"
          >
            {{ c.title }}
          </button>
        </template>
        <span v-else class="text-[11px] text-amber-600 dark:text-amber-400">
          {{ current.catReason || '此來源沒有分類或排行頁，只能用搜尋' }}
        </span>
      </div>
      <div v-else class="mt-4 flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] text-slate-400">題材</span>
        <button
          v-for="g in GENRES"
          :key="g"
          type="button"
          class="rounded-full border border-slate-200 bg-white/70 px-3 py-1 text-[11px] text-slate-600 transition-colors hover:border-[rgb(var(--accent-1-rgb))] hover:text-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
          @click="pickGenre(g)"
        >
          {{ g }}
        </button>
      </div>
    </header>

    <!-- 排行：和漫畫頁一樣，由目前清單即時派生 -->
    <section v-if="hasQuery && !current.loading && hotItems.length" class="mb-8 grid gap-4 md:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="zap" class="size-4 ui-icon-accent" />
          篇幅人氣榜
          <span class="ml-auto text-[11px] font-normal text-slate-400">目前來源 · 依字數</span>
        </h2>
        <ol class="space-y-1.5">
          <li v-for="(h, i) in hotItems" :key="`hot-${h.bookUrl}-${i}`">
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
              @click="openDetail(h)"
            >
              <span class="w-5 shrink-0 text-center text-xs font-bold ui-text-accent">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ h.name }}</span>
              <span class="shrink-0 text-[11px] text-slate-400">{{ h.wordCount || h.author || h.sourceName }}</span>
              <AppIcon name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
            </button>
          </li>
        </ol>
      </div>
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="star" class="size-4 ui-icon-accent" />
          {{ activeKey === ALL_KEY ? '多源收錄榜' : '口碑精選' }}
          <span class="ml-auto text-[11px] font-normal text-slate-400">
            {{ activeKey === ALL_KEY ? '被越多來源收錄越前面' : '目前來源' }}
          </span>
        </h2>
        <ol class="space-y-1.5">
          <li v-for="(h, i) in topItems" :key="`top-${h.bookUrl}-${i}`">
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
              @click="openDetail(h)"
            >
              <span class="w-5 shrink-0 text-center text-xs font-bold ui-text-accent">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ h.name }}</span>
              <span v-if="activeKey === ALL_KEY && altCountOf(h)" class="shrink-0 text-[11px] text-slate-400">
                {{ altCountOf(h) }} 源
              </span>
              <AppIcon name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
            </button>
          </li>
        </ol>
      </div>
    </section>

    <!-- 默認榜單：不依賴搜尋詞，直接取內置書庫 -->
    <section v-if="!hasQuery && !hasBrowse" class="mb-8 grid gap-4 md:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="zap" class="size-4 ui-icon-accent" />
          篇幅榜
          <span class="ml-auto text-[11px] font-normal text-slate-400">內置書庫 · 依字數</span>
        </h2>
        <p v-if="defaultLoading" class="py-4 text-center text-xs text-slate-400">榜單載入中…</p>
        <p v-else-if="defaultError" class="py-4 text-center text-xs text-rose-500">{{ defaultError }}</p>
        <p v-else-if="!defaultHot.length" class="py-4 text-center text-xs text-slate-400">暫無榜單資料，可直接搜尋書名</p>
        <ol v-else class="space-y-1.5">
          <li v-for="(book, i) in defaultHot" :key="`default-hot-${book.id}`">
            <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70" @click="openLocalBook(book)">
              <span class="w-5 shrink-0 text-center text-xs font-bold ui-text-accent">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ book.title }}</span>
              <span class="shrink-0 text-[11px] text-slate-400">{{ formatWords(book.words) }}</span>
              <AppIcon name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
            </button>
          </li>
        </ol>
      </div>
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="star" class="size-4 ui-icon-accent" />
          口碑榜
          <span class="ml-auto text-[11px] font-normal text-slate-400">內置書庫 · 依評分</span>
        </h2>
        <p v-if="defaultLoading" class="py-4 text-center text-xs text-slate-400">榜單載入中…</p>
        <p v-else-if="defaultError" class="py-4 text-center text-xs text-rose-500">{{ defaultError }}</p>
        <p v-else-if="!defaultTop.length" class="py-4 text-center text-xs text-slate-400">暫無榜單資料，可直接搜尋書名</p>
        <ol v-else class="space-y-1.5">
          <li v-for="(book, i) in defaultTop" :key="`default-top-${book.id}`">
            <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70" @click="openLocalBook(book)">
              <span class="w-5 shrink-0 text-center text-xs font-bold ui-icon-accent">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ book.title }}</span>
              <span class="shrink-0 text-[11px] text-slate-400">{{ book.rating ? `${book.rating} 分` : formatWords(book.words) }}</span>
              <AppIcon name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
            </button>
          </li>
        </ol>
      </div>
    </section>

    <!-- 目前來源 / 搜尋或分類狀態 -->
    <div v-if="hasQuery || hasBrowse" class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-semibold">
          {{ hasBrowse ? current.activeCategoryTitle : `「${current.query}」的搜尋結果` }}
        </h2>
        <p class="mt-1 text-xs text-slate-400">
          {{ current.note || (current.loading ? '正在載入…' : '') }}
        </p>
      </div>
      <p class="text-[11px] text-slate-400">點書卡查看詳情並換源 · 本站不托管正文</p>
    </div>

    <template v-if="hasQuery || hasBrowse">
    <!-- 載入中骨架 -->
    <div v-if="current.loading && !current.items.length" class="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
      <div v-for="i in 8" :key="`s-${i}`" class="glass aspect-[2/3] animate-pulse rounded-2xl" />
    </div>

    <!-- 錯誤 -->
    <div v-else-if="current.error" class="glass rounded-2xl p-8 text-center text-sm text-rose-500">
      {{ current.error }}
      <button type="button" class="btn-ghost ml-3" @click="resetView">回到全網</button>
    </div>

    <!-- 空態 -->
    <div v-else-if="!visibleItems.length" class="glass rounded-2xl p-12 text-center text-sm text-slate-500">
      {{ hasBrowse ? '這個分類目前抓不到書，換個分類或改搜尋書名。' : '暫時沒有小說可顯示。換個關鍵字，或切到其他書源試試。' }}
    </div>

    <!-- 書卡 -->
    <div v-else class="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
      <article
        v-for="(h, i) in visibleItems"
        :key="`${h.sourceId}-${h.bookUrl}-${i}`"
        class="glass group cursor-pointer overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
        @click="openDetail(h)"
      >
        <div class="relative aspect-[2/3] overflow-hidden">
          <GeneratedCover
            :seed="h.bookUrl || h.name"
            :title="h.name"
            :image="h.coverUrl"
            :label="h.kind || h.sourceName"
            :subtitle="h.author"
            variant="poster"
            icon="book"
          />
          <span
            v-if="altCountOf(h) > 1"
            class="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white"
          >
            {{ altCountOf(h) }} 源
          </span>
          <span class="absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
            <span class="flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-800">
              <AppIcon name="layers" class="size-3.5" />
              詳情 / 換源
            </span>
          </span>
        </div>
        <div class="p-2.5">
          <h3 class="truncate text-sm font-medium" :title="h.name">{{ h.name }}</h3>
          <p class="mt-0.5 truncate text-[11px] text-slate-400">{{ h.author || '未知作者' }}</p>
        </div>
      </article>
    </div>

    <!-- 分類翻頁：只有分類瀏覽模式且還有下一頁時出現 -->
    <div v-if="hasBrowse && current.hasMore" class="mt-6 flex justify-center">
      <button
        type="button"
        class="btn-ghost inline-flex items-center gap-2"
        :disabled="current.loadingMore"
        @click="loadMoreCategory"
      >
        <AppIcon name="chevron-right" class="size-4" />
        {{ current.loadingMore ? '載入中…' : '載入更多' }}
      </button>
    </div>
    </template>

    <!-- 詳情 + 換源 -->
    <Teleport to="body">
      <div v-if="detail" class="modal-backdrop" @click.self="closeDetail">
        <div class="modal-surface modal-fade max-w-2xl overflow-y-auto p-6">
          <div class="flex items-start gap-4">
            <GeneratedCover
              class="w-28 shrink-0 rounded-xl"
              :seed="detail.bookUrl || detail.name"
              :title="detail.name"
              :image="detail.coverUrl"
              :subtitle="detail.author"
              variant="book"
              icon="book"
            />
            <div class="min-w-0 flex-1">
              <h2 class="text-xl font-bold">{{ detail.name }}</h2>
              <p class="mt-1 text-xs text-slate-500">
                {{ detail.author || '未知作者' }} · {{ detail.kind || '小說' }} · {{ detail.wordCount || '字數未知' }}
              </p>
              <p class="mt-1 text-[11px] text-slate-400">目前來源：{{ detail.sourceName }}</p>
              <p v-if="detail.lastChapter" class="mt-1 text-[11px] text-slate-400">最新：{{ detail.lastChapter }}</p>
              <button type="button" class="btn-primary mt-3 inline-flex items-center gap-1.5" @click="readAt(detail!)">
                <AppIcon name="book" class="size-4" />
                用「{{ detail.sourceName }}」閱讀
              </button>
            </div>
            <button type="button" class="btn-ghost ui-btn--xs shrink-0" aria-label="關閉" @click="closeDetail">
              <AppIcon name="x" class="size-4" />
            </button>
          </div>

          <p v-if="detail.intro" class="mt-4 line-clamp-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {{ detail.intro }}
          </p>

          <!-- 換源列表 -->
          <div class="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700">
            <h3 class="flex items-center gap-2 text-sm font-semibold">
              <AppIcon name="layers" class="size-4 ui-icon-accent" />
              換源
              <span class="text-[11px] font-normal text-slate-400">同名小說在其他來源的版本，點一下即用該來源閱讀</span>
            </h3>
            <p v-if="altsLoading" class="mt-3 text-xs text-slate-400">正在其他來源搜尋同名小說…</p>
            <div v-else class="mt-3 grid gap-2 sm:grid-cols-2">
              <button
                v-for="(a, i) in alts"
                :key="`${a.sourceId}-${i}`"
                type="button"
                class="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left transition-colors hover:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700"
                @click="readAt(a)"
              >
                <AppIcon name="book" class="size-4 shrink-0 ui-icon-accent" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm">{{ a.sourceName }}</span>
                  <span class="block truncate text-[11px] text-slate-400">{{ a.author || a.name }}</span>
                </span>
                <span v-if="a.sourceId === detail.sourceId" class="shrink-0 rounded bg-[rgb(var(--accent-1-rgb))]/10 px-1.5 py-0.5 text-[10px] ui-text-accent">
                  目前
                </span>
                <AppIcon v-else name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
              </button>
            </div>
            <p v-if="altsSearched && alts.length <= 1" class="mt-3 text-xs text-slate-400">
              其他來源沒有找到同名小說，可回到搜尋換個書名或來源試試。
            </p>
          </div>
        </div>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.novel-hub-hero {
  border: 1px solid color-mix(in srgb, var(--ui-accent) 22%, transparent);
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / 0.78), rgb(248 250 252 / 0.56));
}
:global(.dark) .novel-hub-hero {
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / 0.82), rgb(15 23 42 / 0.52));
}
.novel-hub-tab {
  border: 1px solid rgb(148 163 184 / 0.28);
  background: rgb(255 255 255 / 0.7);
}
:global(.dark) .novel-hub-tab {
  background: rgb(30 41 59 / 0.7);
}
.novel-hub-tab.is-active {
  border-color: transparent;
  background: linear-gradient(to right, rgb(var(--accent-1-rgb)), rgb(var(--accent-2-rgb)));
  color: #fff;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--ui-accent) 35%, transparent);
}
</style>
