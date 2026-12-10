<script setup lang="ts">
/**
 * 漫畫線上閱讀：多來源聚合閱讀器。
 *
 * 來源由後端 /api/manga-online/providers 提供，前端按 tab 切換；
 * 切到某個來源時才請求它的分類與列表（每個來源的結果各自緩存，切回不重複請求）。
 * 章節圖片一律走本站代理 /api/manga-online/{provider}/image，瀏覽器不直連圖床。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { useFavorites } from '../composables/useFavorites';
import {
  getMangaOnlineCategories,
  getMangaOnlineChapterPages,
  getMangaOnlineChapters,
  getMangaOnlineDetail,
  getMangaOnlineList,
  getMangaOnlineProviders,
  type MangaOnlineCard,
  type MangaOnlineChapter,
  type MangaOnlineDetail,
  type MangaOnlineProvider,
} from '../api/mangaOnline';

interface ProviderState {
  categories: { key: string; label: string }[];
  category: string;
  items: MangaOnlineCard[];
  page: number;
  hasMore: boolean;
  loaded: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string;
  notice: string;
  query: string;
}

const providers = ref<MangaOnlineProvider[]>([]);
const activeKey = ref('');
const states = reactive<Record<string, ProviderState>>({});
const providersLoading = ref(true);
const providersError = ref('');

const draft = ref('');

const detail = ref<MangaOnlineDetail | null>(null);
const detailLoading = ref(false);
const chapters = ref<MangaOnlineChapter[]>([]);
const chapterTotal = ref(0);
const chapterOffset = ref(0);
const chapterLoading = ref(false);

const reading = ref(false);
const pages = ref<string[]>([]);
const pageLoading = ref(false);
const chapterTitle = ref('');
const readError = ref('');

function blankState(): ProviderState {
  return {
    categories: [],
    category: 'all',
    items: [],
    page: 1,
    hasMore: false,
    loaded: false,
    loading: false,
    loadingMore: false,
    error: '',
    notice: '',
    query: '',
  };
}

function stateFor(key: string): ProviderState {
  if (!states[key]) states[key] = blankState();
  return states[key];
}

const current = computed(() => stateFor(activeKey.value));
const activeProvider = computed(() => providers.value.find((p) => p.key === activeKey.value) || null);

/** 分類太多時先摺疊，避免整屏都是膠囊 */
const categoriesExpanded = ref(false);
const visibleCategories = computed(() => {
  const list = current.value.categories;
  if (categoriesExpanded.value || list.length <= 18) return list;
  return list.slice(0, 18);
});

async function ensureLoaded(key: string) {
  const state = stateFor(key);
  if (state.loaded || state.loading) return;
  state.loading = true;
  state.error = '';
  try {
    if (!state.categories.length) {
      state.categories = await getMangaOnlineCategories(key);
    }
    await fetchList(key, true);
    state.loaded = true;
  } catch (e) {
    state.error = e instanceof Error ? e.message : '漫畫來源載入失敗';
  } finally {
    state.loading = false;
  }
}

async function fetchList(key: string, reset: boolean) {
  const state = stateFor(key);
  if (reset) state.page = 1;
  const result = await getMangaOnlineList(key, {
    category: state.category,
    q: state.query,
    page: state.page,
  });
  state.items = reset ? result.items : [...state.items, ...result.items];
  state.hasMore = result.hasMore;
  state.notice = result.notice || '';
}

function switchProvider(key: string) {
  if (key === activeKey.value) return;
  activeKey.value = key;
  detail.value = null;
  categoriesExpanded.value = false;
  draft.value = stateFor(key).query;
  ensureLoaded(key);
}

async function loadMore() {
  const state = current.value;
  if (state.loadingMore || !state.hasMore) return;
  state.loadingMore = true;
  try {
    state.page += 1;
    await fetchList(activeKey.value, false);
  } catch (e) {
    state.page -= 1;
    state.error = e instanceof Error ? e.message : '載入更多失敗';
  } finally {
    state.loadingMore = false;
  }
}

async function search() {
  const state = current.value;
  state.query = draft.value.trim();
  state.category = 'all';
  state.loading = true;
  state.error = '';
  try { await fetchList(activeKey.value, true); }
  catch (e) { state.error = e instanceof Error ? e.message : '搜尋失敗'; }
  finally { state.loading = false; }
}

async function resetSearch() {
  draft.value = '';
  const state = current.value;
  state.query = '';
  state.category = 'all';
  state.loading = true;
  state.error = '';
  try { await fetchList(activeKey.value, true); }
  catch (e) { state.error = e instanceof Error ? e.message : '載入失敗'; }
  finally { state.loading = false; }
}

async function pickCategory(key: string) {
  const state = current.value;
  state.category = key;
  state.query = '';
  draft.value = '';
  state.loading = true;
  state.error = '';
  try { await fetchList(activeKey.value, true); }
  catch (e) { state.error = e instanceof Error ? e.message : '載入失敗'; }
  finally { state.loading = false; }
}

async function openDetail(card: MangaOnlineCard) {
  detailLoading.value = true;
  chapters.value = [];
  chapterTotal.value = 0;
  chapterOffset.value = 0;
  try {
    detail.value = await getMangaOnlineDetail(activeKey.value, card.id);
    await loadChapters(true);
    if (route.query.m !== card.id) router.replace({ query: { ...route.query, m: card.id } });
  } catch (e) {
    current.value.error = e instanceof Error ? e.message : '作品詳情載入失敗';
  } finally {
    detailLoading.value = false;
  }
}

/** 深鏈 ?m=xxx：列表裡沒有的作品（例如跨頁分享的鏈接）單獨拉一次詳情 */
async function openDetailById(id: string) {
  if (!id || detail.value?.id === id) return;
  detailLoading.value = true;
  try {
    detail.value = await getMangaOnlineDetail(activeKey.value, id);
    chapters.value = [];
    chapterTotal.value = 0;
    chapterOffset.value = 0;
    await loadChapters(true);
  } catch {
    /* 深鏈失效就靜默忽略，不打擾正常瀏覽 */
  } finally {
    detailLoading.value = false;
  }
}

async function loadChapters(reset = false) {
  if (!detail.value) return;
  if (reset) { chapterOffset.value = 0; chapters.value = []; }
  chapterLoading.value = true;
  try {
    const result = await getMangaOnlineChapters(activeKey.value, detail.value.id, chapterOffset.value);
    chapters.value = reset ? result.items : [...chapters.value, ...result.items];
    chapterTotal.value = result.total;
  } catch (e) {
    current.value.error = e instanceof Error ? e.message : '章節列表載入失敗';
  } finally {
    chapterLoading.value = false;
  }
}

async function loadMoreChapters() {
  if (chapterLoading.value) return;
  chapterOffset.value += 100;
  await loadChapters(false);
}

async function readChapter(chapter: MangaOnlineChapter) {
  if (!detail.value) return;
  reading.value = true;
  pageLoading.value = true;
  readError.value = '';
  pages.value = [];
  chapterTitle.value = chapter.title;
  try {
    const result = await getMangaOnlineChapterPages(activeKey.value, detail.value.id, chapter.id);
    pages.value = result.images;
    chapterTitle.value = result.title || chapter.title;
  } catch (e) {
    readError.value = e instanceof Error ? e.message : '章節載入失敗';
  } finally {
    pageLoading.value = false;
  }
}

function closeReader() {
  reading.value = false;
  pages.value = [];
  readError.value = '';
}

const route = useRoute();
const router = useRouter();
const { has: hasFav, toggle: toggleFav } = useFavorites();

/** 漫画在线收藏 id 用「来源:作品id」，避免不同来源同 id 冲突 */
function favoriteId() { return `manga-online:${activeKey.value}:${detail.value?.id || ''}`; }
function favoritePath() {
  return `/manga/read-online?p=${encodeURIComponent(activeKey.value)}&m=${encodeURIComponent(detail.value?.id || '')}`;
}
function onFav() {
  if (!detail.value) return;
  toggleFav('manga', {
    id: favoriteId(),
    title: detail.value.title,
    subtitle: activeProvider.value?.label || '漫画在线',
    cover: detail.value.cover,
    path: favoritePath(),
  });
}

function closeDetail() {
  detail.value = null;
  chapters.value = [];
  chapterTotal.value = 0;
  if (route.query.m) {
    const query = { ...route.query };
    delete query.m;
    router.replace({ query });
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  if (reading.value) closeReader();
  else if (detail.value) closeDetail();
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown);
  try {
    providers.value = await getMangaOnlineProviders();
    // ?p=来源key 可指定来源（收藏页直达用），否则用第一个
    const wantedProvider = typeof route.query.p === 'string' ? route.query.p : '';
    const target = providers.value.find((p) => p.key === wantedProvider) || providers.value[0];
    if (target) {
      activeKey.value = target.key;
      draft.value = stateFor(target.key).query;
      await ensureLoaded(target.key);
    }
    const deepId = typeof route.query.m === 'string' ? route.query.m : '';
    if (deepId) await openDetailById(deepId);
  } catch (e) {
    providersError.value = e instanceof Error ? e.message : '來源清單載入失敗';
  } finally {
    providersLoading.value = false;
  }
});

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <header class="manga-online-hero mb-7 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">MANGA · ONLINE READER</p>
      <h1 class="mt-2 text-4xl font-bold tracking-tight md:text-6xl">
        漫畫<span class="text-gradient">線上閱讀</span>
      </h1>
      <p class="mt-3 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
        選擇來源、探索題材、搜尋作品，挑一部章節就能直接往下讀。
      </p>

      <!-- 來源 tab：點一下才請求該來源，第一個為默認 -->
      <div v-if="providers.length" class="mt-6 flex flex-wrap items-center gap-2">
        <button
          v-for="p in providers"
          :key="p.key"
          type="button"
          class="manga-online-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="activeKey === p.key
            ? 'is-active'
            : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          :title="p.description"
          @click="switchProvider(p.key)"
        >
          {{ p.label }}
        </button>
      </div>

      <p v-if="activeProvider?.description" class="mt-2 text-[11px] text-slate-400">
        {{ activeProvider.description }}
      </p>

      <form class="mt-5 flex max-w-3xl gap-2" @submit.prevent="search">
        <input
          v-model="draft"
          class="ui-field min-w-0 flex-1 px-4"
          type="search"
          maxlength="60"
          placeholder="搜尋漫畫名稱"
          aria-label="搜尋漫畫名稱"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-1.5">
          <AppIcon name="search" class="size-4" />
          搜尋
        </button>
        <button type="button" class="btn-ghost shrink-0" @click="resetSearch">重設</button>
      </form>
    </header>

    <div v-if="providersLoading" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
      正在載入漫畫來源…
    </div>
    <div v-else-if="providersError" class="glass rounded-2xl px-6 py-16 text-center text-sm text-rose-500">
      {{ providersError }}
    </div>

    <template v-else-if="activeKey">
      <!-- 分類膠囊 -->
      <nav v-if="current.categories.length" class="mb-6 flex flex-wrap items-center gap-2">
        <button
          v-for="c in visibleCategories"
          :key="c.key"
          type="button"
          class="rounded-full border px-4 py-1.5 text-xs transition-colors"
          :class="current.category === c.key
            ? 'ui-bg-accent-soft ui-text-accent ui-border-accent'
            : 'border-slate-200 bg-white/70 text-slate-500 hover:ui-text-accent dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400'"
          @click="pickCategory(c.key)"
        >
          {{ c.label }}
        </button>
        <button
          v-if="current.categories.length > 18"
          type="button"
          class="rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-500 hover:ui-text-accent dark:border-slate-600 dark:text-slate-400"
          @click="categoriesExpanded = !categoriesExpanded"
        >
          {{ categoriesExpanded ? '收起分類' : `更多分類 (${current.categories.length - 18})` }}
        </button>
      </nav>

      <p v-if="current.error" class="mb-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-500">
        {{ current.error }}
      </p>
      <p v-if="current.notice" class="mb-4 rounded-2xl bg-amber-500/10 px-4 py-3 text-xs leading-6 text-amber-700 dark:text-amber-300">
        {{ current.notice }}
      </p>

      <!-- 骨架屏 -->
      <section v-if="current.loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <div v-for="i in 8" :key="i" class="glass animate-pulse rounded-2xl p-3">
          <div class="flex gap-3">
            <div class="h-36 w-28 shrink-0 rounded-xl bg-slate-200/70 dark:bg-slate-700/70" />
            <div class="flex-1 space-y-2 pt-2">
              <div class="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
              <div class="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
              <div class="h-3 w-4/5 rounded bg-slate-200 dark:bg-slate-700" />
            </div>
          </div>
        </div>
      </section>

      <section v-else-if="!current.items.length" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        這個來源沒有結果，換個關鍵詞或切換分類試試。
      </section>

      <section v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <button
          v-for="m in current.items"
          :key="m.id"
          type="button"
          class="glass group flex gap-3 overflow-hidden rounded-2xl p-3 text-left transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
          @click="openDetail(m)"
        >
          <img
            v-if="m.cover"
            :src="m.cover"
            :alt="m.title"
            class="h-36 w-28 shrink-0 rounded-xl bg-slate-100 object-cover dark:bg-slate-800"
            loading="lazy"
            referrerpolicy="no-referrer"
          />
          <span v-else class="grid h-36 w-28 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-400 dark:bg-slate-800">
            <AppIcon name="book" class="size-6" />
          </span>
          <span class="min-w-0 flex-1 py-1">
            <b class="line-clamp-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{{ m.title }}</b>
            <small class="mt-1 block truncate text-[11px] text-slate-400">{{ m.author || '作者未標註' }}</small>
            <span class="mt-2 line-clamp-3 block text-xs leading-5 text-slate-500 dark:text-slate-400">
              {{ m.description || '暫無簡介' }}
            </span>
            <span class="mt-2 flex flex-wrap gap-1">
              <span
                v-for="t in m.tags.slice(0, 3)"
                :key="t"
                class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300"
              >{{ t }}</span>
              <span v-if="m.status" class="rounded bg-[rgb(var(--accent-1-rgb))]/10 px-1.5 py-0.5 text-[10px] ui-text-accent">{{ m.status }}</span>
            </span>
          </span>
        </button>
      </section>

      <div class="mt-7 text-center">
        <button v-if="current.hasMore" type="button" class="btn-ghost" :disabled="current.loadingMore" @click="loadMore">
          {{ current.loadingMore ? '載入中…' : '載入更多' }}
        </button>
      </div>
    </template>

    <p class="mt-10 text-center text-[11px] leading-relaxed text-slate-400">
      漫畫內容來自各第三方來源，本站僅做聚合展示與圖片轉發，不存儲任何作品內容；版權歸原作者與正版平台所有。
    </p>

    <!-- 作品詳情 + 章節 -->
    <Teleport to="body">
      <div
        v-if="detail || detailLoading"
        class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6"
        @click.self="closeDetail"
      >
        <div class="modal-surface modal-fade flex h-[92vh] w-full max-w-4xl flex-col overflow-hidden">
          <div class="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-700/70">
            <div class="flex min-w-0 items-center gap-2">
              <AppIcon name="book" class="size-4 shrink-0 ui-text-accent" />
              <span class="truncate text-sm font-semibold">{{ detail?.title || '作品詳情' }}</span>
            </div>
            <button
              type="button"
              class="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="關閉"
              @click="closeDetail"
            >
              <AppIcon name="x" class="size-4" />
            </button>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            <div v-if="detailLoading && !detail" class="py-20 text-center text-sm text-slate-500">正在載入作品詳情…</div>
            <template v-else-if="detail">
              <div class="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
                <div>
                  <img
                    v-if="detail.cover"
                    :src="detail.cover"
                    :alt="detail.title"
                    class="mx-auto aspect-[3/4] w-40 rounded-2xl object-cover shadow-xl sm:w-full"
                    referrerpolicy="no-referrer"
                  />
                  <div v-else class="mx-auto grid aspect-[3/4] w-40 place-items-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 sm:w-full">
                    <AppIcon name="book" class="size-8" />
                  </div>
                  <div v-if="detail.status || detail.year" class="mt-3 grid grid-cols-2 gap-2 text-center">
                    <div v-if="detail.status" class="rounded-xl bg-slate-100/80 px-2 py-2 dark:bg-slate-800/80">
                      <div class="text-xs font-semibold">{{ detail.status }}</div>
                      <div class="text-[10px] text-slate-400">狀態</div>
                    </div>
                    <div v-if="detail.year" class="rounded-xl bg-slate-100/80 px-2 py-2 dark:bg-slate-800/80">
                      <div class="text-xs font-semibold">{{ detail.year }}</div>
                      <div class="text-[10px] text-slate-400">開始連載</div>
                    </div>
                  </div>
                </div>

                <div class="min-w-0">
                  <div class="flex items-start justify-between gap-3">
                    <h2 class="text-2xl font-bold">{{ detail.title }}</h2>
                    <button
                      type="button"
                      class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-600 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
                      :title="hasFav('manga', favoriteId()) ? '取消收藏' : '收藏到我的收藏'"
                      @click="onFav"
                    >
                      <AppIcon name="star" class="size-4" :class="hasFav('manga', favoriteId()) ? 'text-amber-500' : ''" />
                      {{ hasFav('manga', favoriteId()) ? '已收藏' : '收藏' }}
                    </button>
                  </div>
                  <p v-if="detail.alias" class="mt-1 text-xs text-slate-400">別名：{{ detail.alias }}</p>
                  <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span v-if="detail.author">作者：{{ detail.author }}</span>
                    <span v-if="detail.meta" class="truncate">{{ detail.meta }}</span>
                  </div>
                  <div v-if="detail.tags.length" class="mt-3 flex flex-wrap gap-1.5">
                    <span
                      v-for="t in detail.tags"
                      :key="t"
                      class="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                    >{{ t }}</span>
                  </div>
                  <p v-if="detail.description" class="mt-4 line-clamp-6 text-sm leading-7 text-slate-600 dark:text-slate-300">
                    {{ detail.description }}
                  </p>
                </div>
              </div>

              <div class="mt-7">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="text-sm font-semibold">
                    章節列表
                    <small class="ml-1 font-normal text-slate-400">{{ chapterTotal }} 章</small>
                  </h3>
                  <button
                    v-if="chapters.length < chapterTotal"
                    type="button"
                    class="btn-ghost ui-btn--xs"
                    :disabled="chapterLoading"
                    @click="loadMoreChapters"
                  >
                    {{ chapterLoading ? '載入中…' : '載入更多章節' }}
                  </button>
                </div>
                <div v-if="chapterLoading && !chapters.length" class="py-10 text-center text-xs text-slate-400">正在載入章節…</div>
                <div v-else-if="!chapters.length" class="py-10 text-center text-xs text-slate-400">這個來源沒有解析到章節。</div>
                <div v-else class="mt-3 grid max-h-[46vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                  <button
                    v-for="ch in chapters"
                    :key="ch.id"
                    type="button"
                    class="truncate rounded-xl bg-slate-100 px-3 py-2.5 text-left text-xs transition-colors hover:ui-text-accent dark:bg-slate-800"
                    :title="ch.title"
                    @click="readChapter(ch)"
                  >
                    {{ ch.title }}
                  </button>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 閱讀器 -->
    <Teleport to="body">
      <div v-if="reading" class="fixed inset-0 z-[90] overflow-y-auto bg-slate-950 text-white">
        <header class="sticky top-0 z-10 flex items-center gap-3 bg-slate-950/90 px-3 py-3 backdrop-blur">
          <button type="button" class="btn-ghost shrink-0 text-white" @click="closeReader">返回章節</button>
          <h2 class="min-w-0 flex-1 truncate text-sm font-semibold">
            {{ detail?.title }}<span v-if="chapterTitle" class="text-slate-400"> · {{ chapterTitle }}</span>
          </h2>
          <span class="shrink-0 text-xs text-slate-400">{{ pages.length }} 頁</span>
        </header>

        <p v-if="pageLoading" class="p-12 text-center text-sm text-slate-400">正在載入漫畫…</p>
        <p v-else-if="readError" class="p-12 text-center text-sm text-rose-400">{{ readError }}</p>
        <div v-else class="mx-auto max-w-4xl">
          <img
            v-for="(src, i) in pages"
            :key="src"
            :src="src"
            :alt="`${chapterTitle} 第 ${i + 1} 頁`"
            class="block h-auto w-full"
            :loading="i < 2 ? 'eager' : 'lazy'"
            decoding="async"
            referrerpolicy="no-referrer"
          />
        </div>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.manga-online-hero {
  border: 1px solid color-mix(in srgb, var(--ui-accent) 22%, transparent);
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / 0.78), rgb(248 250 252 / 0.56));
}
:global(.dark) .manga-online-hero {
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / 0.82), rgb(15 23 42 / 0.52));
}
.manga-online-tab {
  border: 1px solid rgb(148 163 184 / 0.28);
  background: rgb(255 255 255 / 0.7);
}
:global(.dark) .manga-online-tab {
  border-color: rgb(71 85 105 / 0.7);
  background: rgb(15 23 42 / 0.55);
}
.manga-online-tab.is-active {
  border-color: transparent;
  background-image: linear-gradient(to right, rgb(var(--accent-1-rgb)), rgb(var(--accent-2-rgb)));
  color: #fff;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--ui-accent) 35%, transparent);
}
</style>
