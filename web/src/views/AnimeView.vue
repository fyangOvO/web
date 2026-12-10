<script setup lang="ts">
/**
 * 动漫频道：分类浏览 / 热门排行 / 相关推荐三块。
 * 仅读取来源站公开的目录元数据（片名、封面、简介、详情链接），站内不播放、不存储视频。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import AnimeCard from '../components/anime/AnimeCard.vue';
import { useFavorites } from '../composables/useFavorites';
import {
  getCatalogSources,
  searchCatalog,
  type CatalogCategory,
  type CatalogItem,
  type CatalogSource,
} from '../api/videoCatalog';
import {
  getAnimeRanking,
  getDuduluDetail,
  type AnimeEntry,
  type AnimeRankingResult,
  type DuduluDetail,
} from '../api/anime';

interface RequestFailure {
  message?: string;
  response?: { data?: { error?: string; retryAfter?: number } };
}

/** axios 错误对象收窄：不直接信任 unknown 上的字段。 */
function toFailure(value: unknown): RequestFailure {
  if (typeof value !== 'object' || value === null) return {};
  const candidate = value as Partial<RequestFailure>;
  const data = candidate.response?.data;
  return {
    message: typeof candidate.message === 'string' ? candidate.message : undefined,
    response: data ? {
      data: {
        error: typeof data.error === 'string' ? data.error : undefined,
        retryAfter: Number(data.retryAfter) || 0,
      },
    } : undefined,
  };
}

const sources = ref<CatalogSource[]>([]);
const activeSource = ref('sakura');
const activeCategory = ref('');
const keyword = ref('');
const items = ref<CatalogItem[]>([]);
const page = ref(1);
const hasMore = ref(false);
/** 游标分页来源（嘟嘟噜）的续页游标；樱花站用 page 翻页，这里始终为空 */
const cursor = ref('');
const loading = ref(false);
const error = ref('');
const pageError = ref('');
const searched = ref(false);
const nextSearchAt = ref(0);
const clock = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

const ranking = ref<AnimeRankingResult | null>(null);
const rankingLoading = ref(true);
const rankingError = ref('');

/** 详情弹窗与相关推荐 */
const active = ref<AnimeEntry | null>(null);
const related = ref<AnimeEntry[]>([]);
const relatedLoading = ref(false);
const relatedError = ref('');

/** 嘟嘟噜详情（简介 / 多源评分 / 站外观看入口）；樱花站没有对应接口，保持为空 */
const duduluDetail = ref<DuduluDetail | null>(null);
const detailLoading = ref(false);
const detailError = ref('');
let detailToken = 0;

const route = useRoute();
const router = useRouter();
const { has: hasFav, toggle: toggleFav } = useFavorites();
function favoriteId(entry: AnimeEntry) { return `${entry.sourceId}:${entry.item.id}`; }
function onFav() {
  if (!active.value) return;
  const e = active.value;
  toggleFav('anime', {
    id: favoriteId(e),
    title: e.item.title,
    subtitle: e.item.meta || e.categoryName,
    cover: e.item.cover,
    path: '/anime',
    // 收藏页据此在 /anime 直接打开对应作品详情弹窗。
    // 简介/标签会被写进 URL 快照，这里剔掉，详情打开时会按需重新拉取。
    detail: {
      sourceId: e.sourceId,
      item: { id: e.item.id, title: e.item.title, cover: e.item.cover, detailUrl: e.item.detailUrl, meta: e.item.meta, sourceLabel: e.item.sourceLabel },
      categoryPath: e.categoryPath,
      categoryName: e.categoryName,
    },
  });
}

/** 所有已加载条目的索引：相关推荐优先从这里按同分类筛选。 */
const entryPool = ref<AnimeEntry[]>([]);

const currentSource = computed(() => sources.value.find((s) => s.id === activeSource.value));
const categories = computed<CatalogCategory[]>(() => currentSource.value?.categories ?? []);
const currentCategoryName = computed(() => categories.value.find((c) => c.path === activeCategory.value)?.name || '全部');
const waitSeconds = computed(() => Math.max(0, Math.ceil((nextSearchAt.value - clock.value) / 1000)));
const searchDisabled = computed(() => loading.value || (!!keyword.value.trim() && waitSeconds.value > 0));
/** 樱花站要限流 30 秒；嘟嘟噜走官方接口，没有这个限制 */
const searchHint = computed(() => {
  if (waitSeconds.value > 0) return `${waitSeconds.value} 秒后可再搜索`;
  return currentSource.value?.minSearchInterval ? '输入动漫名称（每 30 秒可搜索一次）' : '输入动漫名称，回车搜索';
});
const catalogEntries = computed<AnimeEntry[]>(() => items.value.map((item) =>
  makeEntry(item, activeSource.value, activeCategory.value, currentCategoryName.value)));
const rankEntries = computed<AnimeEntry[]>(() => (ranking.value?.items || []).map((item) =>
  makeEntry(item, item.sourceId, item.categoryPath, item.category)));

function makeEntry(item: CatalogItem, sourceId: string, categoryPath: string, categoryName: string): AnimeEntry {
  return { item, sourceId, categoryPath, categoryName };
}

function remember(entries: AnimeEntry[]): void {
  const index = new Map(entryPool.value.map((entry) => [`${entry.sourceId}:${entry.item.id}`, entry]));
  for (const entry of entries) index.set(`${entry.sourceId}:${entry.item.id}`, entry);
  entryPool.value = [...index.values()].slice(-240);
}

async function loadCatalog(nextPage = 1): Promise<void> {
  if (loading.value) return;
  const q = keyword.value.trim();
  if (nextPage === 1 && q && waitSeconds.value > 0) return;
  loading.value = true;
  error.value = '';
  pageError.value = '';
  searched.value = true;
  // 只有樱花站需要前端一起节流；接口源不限速
  if (nextPage === 1 && q && currentSource.value?.minSearchInterval) nextSearchAt.value = Date.now() + 30_000;
  try {
    const result = await searchCatalog({
      source: activeSource.value,
      q,
      category: activeCategory.value,
      categoryId: activeCategory.value,
      page: nextPage,
      cursor: nextPage > 1 ? cursor.value : '',
    });
    remember(result.items.map((item) => makeEntry(item, activeSource.value, activeCategory.value, currentCategoryName.value)));
    items.value = nextPage > 1 ? [...items.value, ...result.items] : result.items;
    page.value = nextPage;
    cursor.value = result.nextCursor || '';
    hasMore.value = Boolean(result.nextUrl) || Boolean(result.nextCursor) || (result.totalPages || 0) > nextPage;
  } catch (cause) {
    const failure = toFailure(cause);
    if (nextPage === 1) {
      error.value = failure.response?.data?.error || failure.message || '来源暂时无法读取';
      items.value = [];
      cursor.value = '';
    } else {
      // 翻页失败保留已加载列表，只在按钮旁提示，避免误伤首屏三态
      pageError.value = '下一页加载失败，可重试';
    }
    const wait = Number(failure.response?.data?.retryAfter || 0);
    if (wait) nextSearchAt.value = Date.now() + wait * 1000;
  } finally {
    loading.value = false;
  }
}

function chooseSource(id: string): void {
  if (activeSource.value === id) return;
  activeSource.value = id;
  activeCategory.value = categories.value[0]?.path || '';
  keyword.value = '';
  items.value = [];
  page.value = 1;
  cursor.value = '';
  hasMore.value = false;
  searched.value = false;
  error.value = '';
  nextSearchAt.value = 0;
  closeDetail();
  void loadCatalog(1);
}

function chooseCategory(path: string): void {
  activeCategory.value = path;
  keyword.value = '';
  items.value = [];
  page.value = 1;
  cursor.value = '';
  hasMore.value = false;
  closeDetail();
  void loadCatalog(1);
}

function submitSearch(): void {
  activeCategory.value = '';
  items.value = [];
  page.value = 1;
  cursor.value = '';
  hasMore.value = false;
  closeDetail();
  void loadCatalog(1);
}

async function loadRanking(): Promise<void> {
  rankingLoading.value = true;
  rankingError.value = '';
  try {
    ranking.value = await getAnimeRanking();
    remember(rankEntries.value);
  } catch (cause) {
    ranking.value = null;
    const failure = toFailure(cause);
    rankingError.value = failure.response?.data?.error || failure.message || '热门排行暂时无法读取';
  } finally {
    rankingLoading.value = false;
  }
}

/** 同分类优先；不足时再拉一次该分类目录补齐，最多展示 8 条。 */
function computeRelated(): void {
  if (!active.value) return;
  const current = active.value;
  const pool = entryPool.value.filter((entry) => entry.item.id !== current.item.id || entry.sourceId !== current.sourceId);
  const same = pool.filter((entry) => entry.sourceId === current.sourceId && entry.categoryPath === current.categoryPath && entry.item.title !== current.item.title);
  const others = pool.filter((entry) => entry.item.title !== current.item.title && !same.includes(entry));
  related.value = [...same, ...others].slice(0, 8);
}

async function ensureRelated(entry: AnimeEntry): Promise<void> {
  if (related.value.length >= 4) return;
  relatedLoading.value = true;
  try {
    const result = await searchCatalog({
      source: entry.sourceId,
      q: '',
      category: entry.categoryPath,
      categoryId: entry.categoryPath,
      page: 1,
    });
    remember(result.items.map((item) => makeEntry(item, entry.sourceId, entry.categoryPath, entry.categoryName)));
    if (active.value?.item.id === entry.item.id && active.value.sourceId === entry.sourceId) computeRelated();
  } catch {
    if (active.value?.item.id === entry.item.id) relatedError.value = '相关推荐暂时无法加载';
  } finally {
    relatedLoading.value = false;
  }
}

/**
 * 详情补充资料：只有嘟嘟噜有可用的详情接口（简介、多源评分、站外观看入口）。
 * 樱花站没有对应接口，直接跳过，弹窗继续用列表里的元数据。
 */
async function loadExtraDetail(entry: AnimeEntry): Promise<void> {
  const token = (detailToken += 1);
  duduluDetail.value = null;
  detailError.value = '';
  detailLoading.value = false;
  if (entry.sourceId !== 'dudulu') return;
  detailLoading.value = true;
  try {
    const data = await getDuduluDetail(entry.item.id);
    if (token === detailToken) duduluDetail.value = data;
  } catch (cause) {
    if (token === detailToken) {
      const failure = toFailure(cause);
      detailError.value = failure.response?.data?.error || '详细资料暂时读取失败';
    }
  } finally {
    if (token === detailToken) detailLoading.value = false;
  }
}

function openDetail(entry: AnimeEntry): void {
  active.value = entry;
  related.value = [];
  relatedError.value = '';
  relatedLoading.value = false;
  computeRelated();
  void loadExtraDetail(entry);
  void ensureRelated(entry);
}

function closeDetail(): void {
  detailToken += 1;
  active.value = null;
  related.value = [];
  relatedError.value = '';
  relatedLoading.value = false;
  duduluDetail.value = null;
  detailError.value = '';
  detailLoading.value = false;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeDetail();
}

onMounted(async () => {
  ticker = setInterval(() => { clock.value = Date.now(); }, 1000);
  window.addEventListener('keydown', onKeydown);
  void loadRanking();
  try {
    sources.value = await getCatalogSources();
  } catch {
    error.value = '动漫来源配置加载失败';
  }
  if (sources.value.length) {
    activeSource.value = sources.value[0].id;
    activeCategory.value = categories.value[0]?.path || '';
    await loadCatalog(1);
  } else {
    searched.value = true;
  }
  // 收藏页直达：?favDetail=作品快照，直接打开对应详情弹窗
  const raw = route.query.favDetail;
  if (typeof raw === 'string' && raw) {
    try {
      const snap = JSON.parse(raw) as AnimeEntry;
      if (snap?.item?.id && snap?.sourceId) {
        remember([snap]);
        openDetail(snap);
        void router.replace({ query: { ...route.query, favDetail: undefined } });
      }
    } catch { /* 快照失效则忽略 */ }
  }
});

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker);
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-32">
    <section v-reveal class="text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">Anime Channel</p>
      <h1 class="mt-3 text-4xl font-bold tracking-tight text-slate-900 dark:text-white md:text-6xl">
        动漫<span class="text-gradient">频道</span>
      </h1>
      <p class="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400 md:text-base">
        按分类浏览樱花动漫与嘟嘟噜动漫公开的动漫目录，看看热门排行，点开作品还能发现同分类的相关推荐。本站只展示片名、封面、简介与来源详情入口，不提供站内播放。
      </p>
      <div class="mt-5 flex flex-wrap items-center justify-center gap-2">
        <RouterLink to="/video" class="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-slate-100 px-3.5 py-1.5 text-[11px] font-medium text-slate-500 transition-transform hover:-translate-y-0.5 dark:bg-slate-800 dark:text-slate-400">
          <AppIcon name="film" class="size-3.5" />影视研究所 →
        </RouterLink>
        <RouterLink to="/manga" class="inline-flex min-h-9 items-center gap-1.5 rounded-full ui-bg-accent-soft px-3.5 py-1.5 text-[11px] font-medium ui-text-accent transition-transform hover:-translate-y-0.5">
          <AppIcon name="book" class="size-3.5" />漫画阅读室 →
        </RouterLink>
      </div>
    </section>

    <!-- 分类浏览 -->
    <section v-reveal class="glass mt-10 rounded-2xl p-4 md:p-6">
      <div class="flex flex-wrap items-center gap-2">
        <AppIcon name="grid" class="size-4 ui-text-accent" />
        <h2 class="text-base font-semibold text-slate-800 dark:text-slate-100">分类浏览</h2>
        <span class="text-[10px] text-slate-400">切换来源与分类，读取来源站公开目录</span>
      </div>

      <div class="mt-4 flex gap-2 overflow-x-auto overscroll-x-contain pb-1" role="tablist" aria-label="动漫来源">
        <button
          v-for="source in sources"
          :key="source.id"
          type="button"
          role="tab"
          :aria-selected="activeSource === source.id"
          class="min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium transition-colors"
          :class="activeSource === source.id ? 'ui-active-gradient text-white' : 'bg-white/70 text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-700'"
          @click="chooseSource(source.id)"
        >
          {{ source.label }}
        </button>
      </div>

      <form class="mt-3 flex flex-wrap gap-2" @submit.prevent="submitSearch">
        <input
          v-model="keyword"
          class="ui-field min-w-0 flex-1 px-3 py-2 text-sm"
          type="search"
          maxlength="80"
          :placeholder="searchHint"
          aria-label="搜索动漫名称"
        />
        <button type="submit" class="btn-primary shrink-0 ui-btn--sm" :disabled="searchDisabled">
          <AppIcon name="search" class="mr-1 inline size-3.5" />
          {{ keyword.trim() && waitSeconds ? `${waitSeconds}s 后搜索` : '搜索' }}
        </button>
      </form>

      <div v-if="categories.length" class="mt-3 flex gap-2 overflow-x-auto overscroll-x-contain pb-2" role="tablist" aria-label="动漫分类">
        <button
          v-for="entry in categories"
          :key="entry.path"
          type="button"
          role="tab"
          :aria-selected="activeCategory === entry.path && !keyword"
          class="min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs transition-colors"
          :class="activeCategory === entry.path && !keyword ? 'ui-active-gradient text-white' : 'bg-white/70 text-slate-500 ring-1 ring-slate-200 hover:ui-text-accent dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-700'"
          @click="chooseCategory(entry.path)"
        >
          {{ entry.name }}
        </button>
      </div>

      <p class="mt-2 text-[10px] leading-relaxed text-slate-400">
        当前：{{ currentSource?.label || '樱花动漫' }} · {{ keyword.trim() ? `搜索「${keyword.trim()}」` : currentCategoryName }}。点击卡片查看资料与相关推荐，外链直达来源详情页。
      </p>

      <p v-if="error" class="mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-500">{{ error }}</p>
      <div v-else-if="loading && !items.length" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <div v-for="index in 8" :key="index" class="flex animate-pulse gap-3 rounded-2xl bg-slate-100/70 p-2.5 dark:bg-slate-800/60">
          <div class="h-28 w-20 shrink-0 rounded-xl bg-slate-200 dark:bg-slate-700" />
          <div class="flex-1 space-y-2 pt-2"><div class="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-700" /><div class="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" /></div>
        </div>
      </div>
      <p v-else-if="searched && !items.length" class="mt-3 rounded-xl bg-slate-100/70 px-3 py-8 text-center text-xs text-slate-400 dark:bg-slate-800/60">来源没有返回结果，换个分类或稍后重试。</p>
      <div v-else-if="items.length" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <AnimeCard v-for="entry in catalogEntries" :key="`${entry.sourceId}:${entry.item.id}`" :entry="entry" @open="openDetail" />
      </div>

      <div v-if="items.length && (hasMore || pageError)" class="mt-4 text-center">
        <p v-if="pageError" class="mb-2 text-xs text-rose-500">{{ pageError }}</p>
        <button v-if="hasMore" type="button" class="btn-ghost ui-btn--sm" :disabled="loading" @click="loadCatalog(page + 1)">{{ loading ? '载入中…' : '载入下一页' }}</button>
      </div>
      <a v-if="currentSource" :href="currentSource.home" target="_blank" rel="noopener noreferrer" class="mt-4 inline-flex min-h-9 items-center gap-1 text-[10px] text-slate-400 hover:ui-text-accent">
        打开 {{ currentSource.label }} <AppIcon name="external" class="size-3" />
      </a>
    </section>

    <!-- 热门排行 -->
    <section v-reveal class="mt-12">
      <div class="flex flex-wrap items-center gap-2">
        <AppIcon name="star" class="size-5 text-amber-500" />
        <h2 class="text-lg font-semibold text-slate-900 dark:text-white">热门排行</h2>
        <span class="text-[10px] text-slate-400">樱花双站分类首页 + 嘟嘟噜综合榜合并去重 · 服务端缓存 5 分钟</span>
        <button type="button" class="btn-ghost ui-btn--xs ml-auto" :disabled="rankingLoading" @click="loadRanking">
          <AppIcon name="refresh-cw" class="mr-1 inline size-3.5" />{{ rankingLoading ? '加载中' : '刷新' }}
        </button>
      </div>
      <p v-if="ranking?.partial" class="mt-2 text-[10px] text-amber-600 dark:text-amber-400">部分来源暂时不可用，当前榜单由可用来源合并生成。</p>

      <div v-if="rankingLoading" class="glass mt-4 grid gap-2 rounded-2xl p-3 md:grid-cols-2 md:p-4">
        <div v-for="index in 6" :key="index" class="flex animate-pulse items-center gap-3 rounded-xl bg-slate-100/60 p-2.5 dark:bg-slate-800/50">
          <div class="size-8 shrink-0 rounded-lg bg-slate-200 dark:bg-slate-700" />
          <div class="flex-1 space-y-2"><div class="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-700" /><div class="h-2 w-1/2 rounded bg-slate-200 dark:bg-slate-700" /></div>
        </div>
      </div>
      <div v-else-if="rankingError" class="glass mt-4 rounded-2xl px-6 py-12 text-center text-sm text-slate-500">
        {{ rankingError }}
        <button type="button" class="btn-ghost ui-btn--xs ml-2" @click="loadRanking">重试</button>
      </div>
      <div v-else-if="!ranking?.items.length" class="glass mt-4 rounded-2xl px-6 py-12 text-center text-sm text-slate-500">榜单暂无数据，稍后再试试。</div>
      <div v-else class="glass mt-4 grid gap-2 rounded-2xl p-3 md:grid-cols-2 md:p-4">
        <article v-for="row in ranking.items" :key="row.id" class="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200/70 bg-white/60 p-2 dark:border-slate-700/70 dark:bg-slate-900/50">
          <span
            class="grid size-9 shrink-0 place-items-center rounded-lg text-xs font-bold"
            :class="row.rank <= 3 ? 'ui-active-gradient text-white' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'"
          >{{ row.rank }}</span>
          <button type="button" class="min-w-0 flex-1 text-left" @click="openDetail(makeEntry(row, row.sourceId, row.categoryPath, row.category))">
            <span class="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{{ row.title }}</span>
            <span class="block truncate text-[10px] text-slate-400">{{ row.sourceLabel }} · {{ row.category }}</span>
          </button>
          <a
            v-if="row.detailUrl"
            :href="row.detailUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 ui-hover-accent"
            :aria-label="`打开 ${row.title} 的来源详情页`"
          ><AppIcon name="external" class="size-4" /></a>
        </article>
      </div>
    </section>

    <p class="mt-10 text-center text-[11px] leading-relaxed text-slate-400">
      本站仅展示来源站公开的目录元数据，不抓取或存储视频播放地址，不执行任何书源规则，也不提供站内播放。版权归各来源站与版权方所有。
    </p>

    <!-- 详情 + 相关推荐：只展示元数据，播放请跳转来源站 -->
    <Teleport to="body">
      <div v-if="active" class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" @click.self="closeDetail">
        <div class="modal-surface modal-fade flex h-[92vh] w-full max-w-4xl flex-col overflow-hidden">
          <header class="flex shrink-0 items-center gap-3 border-b border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
            <AppIcon name="film" class="size-4 ui-text-accent" />
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">动漫资料</span>
            <button type="button" class="grid size-10 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800" aria-label="关闭详情" @click="closeDetail">
              <AppIcon name="x" class="size-4" />
            </button>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div class="grid gap-5 sm:grid-cols-[150px_minmax(0,1fr)]">
              <div class="mx-auto aspect-[3/4] w-36 overflow-hidden rounded-2xl bg-slate-100 shadow-lg dark:bg-slate-800 sm:mx-0 sm:w-full">
                <img v-if="active.item.cover" :src="active.item.cover" :alt="active.item.title" class="size-full object-cover" referrerpolicy="no-referrer" />
                <span v-else class="grid size-full place-items-center text-slate-300"><AppIcon name="film" class="size-8" /></span>
              </div>
              <div class="min-w-0">
                <div class="flex items-start justify-between gap-3">
                  <h2 class="text-xl font-bold text-slate-900 dark:text-white">{{ active.item.title }}</h2>
                  <button
                    type="button"
                    class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-600 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
                    :title="hasFav('anime', favoriteId(active)) ? '取消收藏' : '收藏到我的收藏'"
                    @click="onFav"
                  >
                    <AppIcon name="star" class="size-4" :class="hasFav('anime', favoriteId(active)) ? 'text-amber-500' : ''" />
                    {{ hasFav('anime', favoriteId(active)) ? '已收藏' : '收藏' }}
                  </button>
                </div>
                <p class="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{{ duduluDetail?.summary || active.item.meta || '来源未提供简介' }}</p>
                <p v-if="detailLoading" class="mt-2 text-[10px] text-slate-400">正在读取完整资料…</p>
                <p v-else-if="detailError" class="mt-2 text-[10px] text-amber-600 dark:text-amber-400">{{ detailError }}</p>

                <div v-if="duduluDetail?.tags?.length" class="mt-3 flex flex-wrap gap-1.5">
                  <span
                    v-for="tag in duduluDetail.tags"
                    :key="tag"
                    class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  >{{ tag }}</span>
                </div>

                <div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div><span class="text-slate-400">分类</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.categoryName || '未分类' }}</p></div>
                  <div><span class="text-slate-400">来源</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.item.sourceLabel }}</p></div>
                  <template v-if="duduluDetail">
                    <div><span class="text-slate-400">年份 / 形态</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ duduluDetail.year || '未知' }} · {{ duduluDetail.type || '未标注' }}</p></div>
                    <div><span class="text-slate-400">状态 / 话数</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ duduluDetail.status || '未标注' }}<template v-if="duduluDetail.totalEp"> · {{ duduluDetail.currentEp || 0 }}/{{ duduluDetail.totalEp }} 集</template></p></div>
                  </template>
                </div>

                <div v-if="duduluDetail && (duduluDetail.ratings.bangumi || duduluDetail.ratings.mal || duduluDetail.ratings.composite)" class="mt-4 flex flex-wrap gap-2">
                  <span v-if="duduluDetail.ratings.bangumi" class="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">Bangumi <b class="text-slate-800 dark:text-white">{{ duduluDetail.ratings.bangumi }}</b></span>
                  <span v-if="duduluDetail.ratings.mal" class="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">MAL <b class="text-slate-800 dark:text-white">{{ duduluDetail.ratings.mal }}</b></span>
                  <span v-if="duduluDetail.ratings.composite" class="rounded-lg ui-bg-accent-soft px-2.5 py-1 text-[11px] ui-text-accent">综合口碑 <b>{{ duduluDetail.ratings.composite }}</b></span>
                </div>

                <div v-if="duduluDetail?.watchSites?.length" class="mt-4">
                  <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-400">站外观看入口</p>
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    <a
                      v-for="site in duduluDetail.watchSites"
                      :key="site.url"
                      :href="site.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-600 transition-colors hover:ui-text-accent dark:border-slate-700 dark:text-slate-300"
                      :title="site.desc || `前往 ${site.name} 观看`"
                    >
                      {{ site.name }}<AppIcon name="external" class="size-3" />
                    </a>
                  </div>
                  <p class="mt-1.5 text-[10px] leading-relaxed text-slate-400">以上为来源站收录的第三方外链，版权与可播放性由对应站点负责。</p>
                </div>

                <a
                  v-if="active.item.detailUrl"
                  :href="active.item.detailUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-primary ui-btn--sm mt-5 inline-flex items-center gap-1.5"
                >
                  <AppIcon name="external" class="size-3.5" />前往来源详情页
                </a>
                <p class="mt-3 text-[10px] leading-relaxed text-slate-400">仅展示目录元数据；本站不嵌入播放页、不获取播放地址。</p>
              </div>
            </div>

            <div class="mt-7 border-t border-slate-200/70 pt-5 dark:border-slate-700/70">
              <div class="flex flex-wrap items-center gap-2">
                <AppIcon name="sparkle" class="size-4 ui-text-accent" />
                <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">相关推荐</h3>
                <span class="text-[10px] text-slate-400">优先同分类的其它作品</span>
              </div>
              <p v-if="relatedLoading && !related.length" class="mt-3 rounded-xl bg-slate-100/70 px-3 py-8 text-center text-xs text-slate-400 dark:bg-slate-800/60">正在加载相关推荐…</p>
              <p v-else-if="relatedError && !related.length" class="mt-3 rounded-xl bg-rose-500/10 px-3 py-8 text-center text-xs text-rose-500">{{ relatedError }}</p>
              <p v-else-if="!related.length" class="mt-3 rounded-xl bg-slate-100/70 px-3 py-8 text-center text-xs text-slate-400 dark:bg-slate-800/60">暂时没有同分类的其它条目。</p>
              <div v-else class="mt-3 grid gap-3 sm:grid-cols-2">
                <AnimeCard v-for="entry in related" :key="`${entry.sourceId}:${entry.item.id}`" :entry="entry" @open="openDetail" />
              </div>
              <p v-if="relatedError && related.length" class="mt-2 text-[10px] text-amber-600 dark:text-amber-400">{{ relatedError }}</p>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
