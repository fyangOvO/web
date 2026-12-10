<script setup lang="ts">
/**
 * 網頁解析前台頁：三種入口都能用。
 *
 * 1. 搜尋片名 —— 後端 /api/video-resolver/search 走影視站的 ajax 建議接口，回作品清單
 * 2. 分類瀏覽 —— /api/video-resolver/list 抓分類頁，回該分類的作品卡片
 * 3. 貼網址   —— 直接貼播放頁或劇集目錄頁
 *
 * 前兩種只取「作品清單」，真正點開某部作品時才把詳情頁網址交給
 * /api/video-resolver/parse 解析播放地址。本站不代理、不緩存任何視頻流。
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { parseVideoPage, type ResolvedMedia } from '../api/videoResolver';
import {
  getVideoSiteList,
  getVideoSites,
  searchVideoSite,
  type VideoSite,
  type VideoSiteItem,
} from '../api/videoSites';
import { useHlsPlayer } from '../composables/useHlsPlayer';

const route = useRoute();
const router = useRouter();

type ParseState = 'idle' | 'loading' | 'done' | 'failed';
type EntryMode = 'search' | 'url';

const urlInput = ref('');
const inputError = ref('');
const state = ref<ParseState>('idle');
const parsed = ref<ResolvedMedia | null>(null);
const errorMessage = ref('');
const activeEpisode = ref(0);
const sourceUrl = ref('');
/** 從清單點進來的作品名，解析中先用它當標題，避免畫面空著 */
const pendingTitle = ref('');

const videoEl = ref<HTMLVideoElement | null>(null);
const hls = useHlsPlayer();

const playableUrl = computed(() => parsed.value?.url || '');
const hasPlayer = computed(() => Boolean(playableUrl.value));
const episodes = computed(() => parsed.value?.episodes ?? []);
/** 電影類的多線路（1080P / 4K / 原聲版…），有分集時不顯示 */
const sources = computed(() => parsed.value?.sources ?? []);
const activeSource = ref(0);
const title = computed(
  () => parsed.value?.title || pendingTitle.value || hostOf(sourceUrl.value) || '網頁解析',
);
const formatLabel = computed(() => {
  const t = parsed.value?.type || '';
  if (t === 'm3u8') return 'HLS';
  if (t === 'mp4') return 'MP4';
  return t ? t.toUpperCase() : '';
});

function hostOf(url: string): string {
  try { return new URL(url).hostname; } catch { return ''; }
}

/* ---------------- 目錄：搜尋 + 分類 ---------------- */

const mode = ref<EntryMode>('search');
const sites = ref<VideoSite[]>([]);
const activeSite = ref('');
const categories = computed(
  () => sites.value.find((s) => s.key === activeSite.value)?.categories ?? [],
);

const keywordInput = ref('');
const keyword = ref('');
const searchLoading = ref(false);
const searchError = ref('');
const searchNote = ref('');
const searchItems = ref<VideoSiteItem[]>([]);

const activeCat = ref('');
const browseLoading = ref(false);
const browseError = ref('');
const browseNote = ref('');
const browseItems = ref<VideoSiteItem[]>([]);
const browseLabel = ref('');

/** 有搜尋結果就顯示搜尋結果，否則顯示目前分類 */
const catalogItems = computed(() => (keyword.value ? searchItems.value : browseItems.value));
const catalogLoading = computed(() => (keyword.value ? searchLoading.value : browseLoading.value));
const catalogError = computed(() => (keyword.value ? searchError.value : browseError.value));
const catalogNote = computed(() => (keyword.value ? searchNote.value : browseNote.value));
/** 已經解析出東西時，目錄收起來，避免搶版面 */
const showCatalog = computed(() => state.value === 'idle');

async function loadSites() {
  try {
    sites.value = await getVideoSites();
    if (sites.value.length) {
      activeSite.value = sites.value[0].key;
      const first = sites.value[0].categories[0];
      if (first) await loadCategory(first.key);
    }
  } catch { /* 目錄站拿不到時，貼網址入口仍可用 */ }
}

async function loadCategory(cat: string) {
  if (!cat) return;
  activeCat.value = cat;
  keyword.value = '';
  browseLoading.value = true;
  browseError.value = '';
  browseNote.value = '';
  try {
    const res = await getVideoSiteList(cat, activeSite.value);
    browseItems.value = res.items;
    browseLabel.value = res.categoryLabel;
    browseNote.value = res.note;
  } catch (e: any) {
    browseItems.value = [];
    browseError.value = e?.response?.data?.error ?? '取得分類清單失敗';
  } finally {
    browseLoading.value = false;
  }
}

async function runSearch() {
  const q = keywordInput.value.trim();
  if (!q) {
    clearSearch();
    return;
  }
  keyword.value = q;
  searchLoading.value = true;
  searchError.value = '';
  searchNote.value = '';
  try {
    const res = await searchVideoSite(q, activeSite.value);
    searchItems.value = res.items;
    searchNote.value = res.note;
  } catch (e: any) {
    searchItems.value = [];
    searchError.value = e?.response?.data?.error ?? '搜尋失敗';
  } finally {
    searchLoading.value = false;
  }
}

function clearSearch() {
  keywordInput.value = '';
  keyword.value = '';
  searchItems.value = [];
  searchNote.value = '';
  searchError.value = '';
}

/* ---------------- 解析記錄 ---------------- */

interface ParseRecord { url: string; title: string; stack: string; type: string; at: number }
const HISTORY_KEY = 'webparse:history';
const history = ref<ParseRecord[]>([]);

function loadHistory() {
  try {
    const arr = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    history.value = Array.isArray(arr)
      ? arr.filter((x) => x && typeof x.url === 'string').slice(0, 30)
      : [];
  } catch { history.value = []; }
}

function recordHistory(url: string, r: ResolvedMedia) {
  const entry: ParseRecord = {
    url,
    title: r.title || pendingTitle.value || hostOf(url) || '未命名',
    stack: r.stack || '',
    type: r.type || '',
    at: Date.now(),
  };
  history.value = [entry, ...history.value.filter((x) => x.url !== url)].slice(0, 30);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value)); } catch { /* 隱私模式忽略 */ }
}

function clearHistory() {
  history.value = [];
  try { localStorage.removeItem(HISTORY_KEY); } catch { /* 忽略 */ }
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('zh-TW', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
  } catch { return ''; }
}

/* ---------------- 解析 ---------------- */

async function initPlayer() {
  await nextTick();
  const el = videoEl.value;
  if (!el || !playableUrl.value) return;
  await hls.attach(el, playableUrl.value, (message) => {
    state.value = 'failed';
    errorMessage.value = message;
    hls.destroy();
  });
}

/** 解析入口：貼網址 → 服務端辨識 → 綁播放器 */
async function runParse(raw?: string, label?: string) {
  const input = (raw ?? urlInput.value).trim();
  inputError.value = '';
  if (!/^https?:\/\//i.test(input)) {
    inputError.value = '請貼上以 http:// 或 https:// 開頭的播放頁或劇集目錄頁網址';
    return;
  }

  pendingTitle.value = label || '';
  urlInput.value = input;
  sourceUrl.value = input;
  state.value = 'loading';
  errorMessage.value = '';
  parsed.value = null;
  activeEpisode.value = 0;
  activeSource.value = 0;
  hls.destroy();

  // 地址進 query，重新整理或分享都能回到同一次解析
  if (route.query.u !== input) router.replace({ query: { ...route.query, u: input } });

  try {
    const result = await parseVideoPage(input);
    parsed.value = result;
    // 服務端在詳情頁會順手解掉第一個能播的分集 / 線路，這裡把高亮對上
    activeEpisode.value = result.episodes?.length ? result.startIndex || 0 : 0;
    activeSource.value = result.sources?.length ? result.startIndex || 0 : 0;

    // 詳情頁但一條都沒解出來：退回逐個試（通常是被節流或上游全掛）
    if (!result.url && (result.episodes?.length || result.sources?.length)) {
      if (result.episodes?.length) await selectEpisode(0);
      else await selectSource(0);
      return;
    }

    if (result.url || result.episodes?.length || result.sources?.length) recordHistory(input, result);
    state.value = result.url ? 'done' : 'failed';
    if (!result.url) errorMessage.value = result.note || '未找到播放地址';
    else await initPlayer();
  } catch (e: any) {
    state.value = 'failed';
    errorMessage.value = e?.response?.data?.error ?? '解析失敗，請稍後重試';
  }
}

/** 切換分集：分集連結仍是頁面網址，逐個交給服務端解析 */
async function selectEpisode(index: number) {
  const episode = episodes.value[index];
  if (!episode) return;
  activeEpisode.value = index;
  await loadChild(episode.pageUrl, '這一集沒解析到播放地址');
}

/** 切換電影的多線路（1080P / 4K / 原聲版…） */
async function selectSource(index: number) {
  const source = sources.value[index];
  if (!source) return;
  activeSource.value = index;
  await loadChild(source.pageUrl, '這條線路沒解析到播放地址');
}

/** 分集 / 線路的共用解析流程：清掉舊地址 → 解析 → 重新綁播放器 */
async function loadChild(pageUrl: string, emptyNote: string) {
  state.value = 'loading';
  errorMessage.value = '';
  hls.destroy();
  // 先清掉舊地址，避免繼續播上一個
  parsed.value = { ...(parsed.value as ResolvedMedia), url: '' };

  try {
    const result = await parseVideoPage(pageUrl);
    if (!result.url) {
      state.value = 'failed';
      errorMessage.value = result.note || emptyNote;
      return;
    }
    // 保留清單，切換後選集 / 線路面板不會消失
    parsed.value = {
      ...result,
      episodes: episodes.value,
      sources: sources.value,
    };
    state.value = 'done';
    if (sourceUrl.value) recordHistory(sourceUrl.value, parsed.value);
    await initPlayer();
  } catch (e: any) {
    state.value = 'failed';
    errorMessage.value = e?.response?.data?.error ?? '解析失敗';
  }
}

/** 從目錄點一部作品：詳情頁會回分集，解析流程跟貼網址完全一樣 */
function pickItem(item: VideoSiteItem) {
  mode.value = 'search';
  void runParse(item.url, item.title);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function pickHistory(item: ParseRecord) {
  void runParse(item.url, item.title);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetAll() {
  hls.destroy();
  urlInput.value = '';
  inputError.value = '';
  parsed.value = null;
  errorMessage.value = '';
  state.value = 'idle';
  activeEpisode.value = 0;
  activeSource.value = 0;
  sourceUrl.value = '';
  pendingTitle.value = '';
  if (route.query.u) router.replace({ query: { ...route.query, u: undefined } });
}

const STACKS = [
  { label: '蘋果CMS / MACCMS', hint: '含 player_aaaa 的 encrypt 1/2 解碼與同集多來源兜底' },
  { label: '飛飛CMS / DPlayer', hint: '讀 player_json 與 m3u8 變數' },
  { label: '海洋CMS / 通用', hint: '按播放地址特徵打分提取' },
  { label: 'iframe 嵌套', hint: '最多兩層內嵌播放器' },
  { label: '直鏈 m3u8 / mp4', hint: '貼上就能播，不經過頁面解析' },
];

onMounted(() => {
  loadHistory();
  void loadSites();
  const fromQuery = String(route.query.u || '').trim();
  if (/^https?:\/\//i.test(fromQuery)) {
    mode.value = 'url';
    urlInput.value = fromQuery;
    void runParse(fromQuery);
  }
});

// 從影視頻道跳進來（同頁面只換 query）時重新解析
watch(
  () => route.query.u,
  (v) => {
    const next = String(v || '').trim();
    if (next && /^https?:\/\//i.test(next) && next !== sourceUrl.value) {
      mode.value = 'url';
      urlInput.value = next;
      void runParse(next);
    }
  },
);

onUnmounted(() => { hls.destroy(); });
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <header class="parse-hero mb-7 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">PARSE · WEB RESOLVER</p>
      <h1 class="mt-2 text-4xl font-bold tracking-tight md:text-6xl">
        網頁<span class="text-gradient">解析</span>
      </h1>
      <p class="mt-3 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
        直接搜片名、按分類挑，或貼上播放頁網址；服務端辨識站點架構並提取播放地址。本站只回傳地址、不代理也不緩存視頻流。
      </p>

      <!-- 三種入口 -->
      <div class="mt-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="parse-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="mode === 'search' ? 'is-active' : 'text-slate-500 dark:text-slate-400'"
          @click="mode = 'search'"
        >
          <AppIcon name="search" class="mr-1 inline size-3.5" />搜片名 / 分類
        </button>
        <button
          type="button"
          class="parse-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="mode === 'url' ? 'is-active' : 'text-slate-500 dark:text-slate-400'"
          @click="mode = 'url'"
        >
          <AppIcon name="link" class="mr-1 inline size-3.5" />貼網址
        </button>
      </div>

      <!-- 搜尋 + 分類 -->
      <template v-if="mode === 'search'">
        <form class="mt-4 flex max-w-3xl flex-col gap-2 sm:flex-row" @submit.prevent="runSearch">
          <input
            v-model="keywordInput"
            class="ui-field ui-field--lg min-w-0 flex-1"
            type="search"
            maxlength="40"
            placeholder="搜片名：沙丘、怪奇物语、庆余年…（站點以簡體片名為主）"
            aria-label="搜尋作品名稱"
          />
          <button type="submit" class="btn-primary inline-flex shrink-0 items-center justify-center gap-2" :disabled="searchLoading">
            <AppIcon :name="searchLoading ? 'refresh-cw' : 'search'" class="size-4" :class="{ 'animate-spin': searchLoading }" />
            {{ searchLoading ? '搜尋中…' : '搜尋' }}
          </button>
          <button v-if="keyword" type="button" class="btn-ghost shrink-0" @click="clearSearch">重設</button>
        </form>

        <div v-if="categories.length" class="mt-4 flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-slate-400">分類</span>
          <button
            v-for="c in categories"
            :key="c.key"
            type="button"
            class="parse-chip rounded-full px-3 py-1 text-[11px] font-medium transition-colors"
            :class="!keyword && activeCat === c.key ? 'is-active' : 'text-slate-500 dark:text-slate-400'"
            @click="loadCategory(c.key)"
          >
            {{ c.label }}
          </button>
        </div>
      </template>

      <!-- 貼網址 -->
      <form v-else class="mt-4 flex max-w-3xl flex-col gap-2 sm:flex-row" @submit.prevent="runParse()">
        <input
          v-model="urlInput"
          class="ui-field ui-field--lg min-w-0 flex-1"
          type="url"
          maxlength="2000"
          placeholder="https://example.com/vodplay/123-1-1.html"
          aria-label="播放頁或劇集目錄頁網址"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center justify-center gap-2" :disabled="state === 'loading'">
          <AppIcon :name="state === 'loading' ? 'refresh-cw' : 'play'" class="size-4" :class="{ 'animate-spin': state === 'loading' }" />
          {{ state === 'loading' ? '解析中…' : '解析並播放' }}
        </button>
      </form>
      <p v-if="inputError" class="mt-2 text-xs text-rose-500">{{ inputError }}</p>

      <div class="mt-5 flex flex-wrap items-center gap-1.5">
        <span class="text-[11px] text-slate-400">支援架構</span>
        <span
          v-for="s in STACKS"
          :key="s.label"
          class="parse-chip rounded-full px-2.5 py-1 text-[10px] font-medium text-slate-500 dark:text-slate-400"
          :title="s.hint"
        >
          {{ s.label }}
        </span>
      </div>
    </header>

    <!-- 目錄：搜尋結果 / 分類清單 -->
    <section v-if="showCatalog && mode === 'search'" class="mb-6">
      <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="text-lg font-semibold">
          {{ keyword ? `「${keyword}」的搜尋結果` : browseLabel || '作品清單' }}
        </h2>
        <span class="text-xs text-slate-400">
          {{ catalogItems.length }}{{ catalogItems.length >= 100 ? '+' : '' }} 部 · 點卡片即解析
        </span>
      </div>

      <div v-if="catalogLoading" class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
        <div v-for="i in 12" :key="i" class="space-y-2">
          <div class="aspect-[2/3] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div class="h-3 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>

      <div
        v-else-if="catalogError"
        class="glass flex flex-col items-center gap-3 rounded-2xl px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400"
      >
        <AppIcon name="alert-circle" class="size-7 text-rose-400" />
        {{ catalogError }}
        <button type="button" class="btn-ghost" @click="keyword ? runSearch() : loadCategory(activeCat)">重試</button>
      </div>

      <div
        v-else-if="!catalogItems.length"
        class="glass rounded-2xl px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400"
      >
        {{ catalogNote || '沒有找到作品' }}
      </div>

      <div v-else class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
        <button
          v-for="item in catalogItems"
          :key="item.id"
          type="button"
          class="parse-card group overflow-hidden rounded-xl text-left transition-transform hover:-translate-y-1"
          @click="pickItem(item)"
        >
          <div class="relative aspect-[2/3] overflow-hidden bg-slate-900">
            <img
              v-if="item.cover"
              :src="item.cover"
              :alt="item.title"
              class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
              loading="lazy"
              referrerpolicy="no-referrer"
            />
            <div v-else class="grid size-full place-items-center text-slate-600">
              <AppIcon name="film" class="size-8" />
            </div>
            <span
              v-if="item.remarks"
              class="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur"
            >
              {{ item.remarks }}
            </span>
            <span class="absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
              <AppIcon name="play" class="size-8 text-white" />
            </span>
          </div>
          <p class="mt-1.5 line-clamp-2 text-[11px] font-medium leading-4 text-slate-700 dark:text-slate-200">
            {{ item.title }}
          </p>
        </button>
      </div>
    </section>

    <!-- 播放區 -->
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div class="min-w-0">
        <!-- 播放器 -->
        <div class="relative aspect-video overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-slate-200 dark:ring-slate-700">
          <video
            v-if="hasPlayer"
            ref="videoEl"
            class="absolute inset-0 size-full bg-black"
            controls
            playsinline
            preload="metadata"
            :title="title"
          />

          <div
            v-else-if="state === 'loading'"
            class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-sm text-slate-300"
          >
            <AppIcon name="refresh-cw" class="size-8 animate-spin text-[rgb(var(--accent-1-rgb))]" />
            <span v-if="pendingTitle" class="text-xs text-slate-400">正在解析《{{ pendingTitle }}》…</span>
            <span v-else>正在識別站點並提取播放地址…</span>
          </div>

          <div
            v-else-if="state === 'failed'"
            class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-sm text-slate-300"
          >
            <AppIcon name="alert-circle" class="size-8 text-rose-400" />
            <p class="max-w-md">{{ errorMessage || '未找到播放地址' }}</p>
            <div class="flex flex-wrap items-center justify-center gap-2">
              <button type="button" class="parse-action" @click="runParse()">
                <AppIcon name="refresh-cw" class="size-3.5" />
                重試
              </button>
              <button type="button" class="parse-action" @click="resetAll">
                <AppIcon name="chevron-left" class="size-3.5" />
                回作品清單
              </button>
              <a v-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer" class="parse-action">
                <AppIcon name="external" class="size-3.5" />
                前往源站觀看
              </a>
            </div>
            <p v-if="parsed?.stack" class="text-[11px] text-slate-500">辨識結果：{{ parsed.stack }}</p>
          </div>

          <div
            v-else
            class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-900 to-slate-800 px-6 text-center text-white"
          >
            <span class="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg">
              <AppIcon name="search" class="size-7" />
            </span>
            <div>
              <p class="text-base font-semibold">上面搜片名，或從分類裡挑一部</p>
              <p class="mt-1 text-xs text-slate-400">點卡片就自動解析並播放；也可以切到「貼網址」自己貼</p>
            </div>
          </div>
        </div>

        <!-- 解析結果 -->
        <section v-if="parsed || sourceUrl" class="mt-4">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="min-w-0 truncate text-xl font-bold leading-snug text-slate-900 dark:text-white md:text-2xl">
              {{ title }}
            </h2>
            <span v-if="formatLabel" class="rounded-full ui-bg-accent-soft px-2 py-0.5 text-[10px] font-bold ui-text-accent">
              {{ formatLabel }}
            </span>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span v-if="parsed?.stack" class="flex items-center gap-1">
              <AppIcon name="layers" class="size-3.5" />{{ parsed.stack }}
            </span>
            <span v-if="episodes.length" class="flex items-center gap-1">
              <AppIcon name="grid" class="size-3.5" />共 {{ episodes.length }} 集
            </span>
            <span v-else-if="sources.length > 1" class="flex items-center gap-1">
              <AppIcon name="layers" class="size-3.5" />{{ sources.length }} 條線路
            </span>
            <button type="button" class="flex items-center gap-1 ui-text-accent hover:underline" @click="resetAll">
              <AppIcon name="chevron-left" class="size-3.5" />回作品清單
            </button>
            <a
              v-if="sourceUrl"
              :href="sourceUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="flex items-center gap-1 ui-text-accent hover:underline"
            >
              <AppIcon name="external" class="size-3.5" />{{ hostOf(sourceUrl) || '來源頁' }}
            </a>
          </div>
          <!-- 解析失敗的說明已經在播放器遮罩上顯示，這裡只在「有結果但沒有播放地址」時補充 -->
          <p v-if="parsed?.note && !hasPlayer && state === 'done'" class="mt-3 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
            {{ parsed.note }}
          </p>
        </section>

        <!-- 分集 -->
        <section v-if="episodes.length" class="glass mt-4 rounded-2xl p-4">
          <div class="mb-2 flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <AppIcon name="layers" class="size-4 ui-text-accent" />
              選集 <span class="font-normal text-slate-400">共 {{ episodes.length }} 集</span>
            </h2>
            <span class="text-[11px] text-slate-400">點一下即解析該集</span>
          </div>
          <div class="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
            <button
              v-for="(ep, i) in episodes"
              :key="ep.pageUrl"
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs transition-colors"
              :class="i === activeEpisode
                ? 'bg-[rgb(var(--accent-1-rgb))] text-white'
                : 'bg-slate-200/70 text-slate-600 hover:bg-slate-300/70 dark:bg-slate-700/70 dark:text-slate-200 dark:hover:bg-slate-600/70'"
              @click="selectEpisode(i)"
            >
              {{ ep.label }}
            </button>
          </div>
        </section>

        <!-- 電影的多線路（沒有分集時才有） -->
        <section v-else-if="sources.length > 1" class="glass mt-4 rounded-2xl p-4">
          <div class="mb-2 flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <AppIcon name="layers" class="size-4 ui-text-accent" />
              線路 <span class="font-normal text-slate-400">{{ sources.length }} 條</span>
            </h2>
            <span class="text-[11px] text-slate-400">一條不通就換下一條</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(s, i) in sources"
              :key="s.pageUrl"
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs transition-colors"
              :class="i === activeSource
                ? 'bg-[rgb(var(--accent-1-rgb))] text-white'
                : 'bg-slate-200/70 text-slate-600 hover:bg-slate-300/70 dark:bg-slate-700/70 dark:text-slate-200 dark:hover:bg-slate-600/70'"
              @click="selectSource(i)"
            >
              {{ s.label }}
            </button>
          </div>
        </section>
      </div>

      <!-- 側欄：解析記錄 + 說明 -->
      <aside class="min-w-0 space-y-4">
        <section class="glass rounded-2xl p-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-1.5 text-sm font-semibold">
              <AppIcon name="bookmark" class="size-4 ui-text-accent" />
              解析記錄
              <span v-if="history.length" class="text-xs font-normal text-slate-400">{{ history.length }}</span>
            </h2>
            <button v-if="history.length" type="button" class="text-[11px] text-slate-400 hover:text-rose-500" @click="clearHistory">
              清除
            </button>
          </div>

          <p v-if="!history.length" class="mt-3 text-xs leading-6 text-slate-400">
            解析過的作品會存在這台裝置的瀏覽器裡，下次點一下就重新解析。
          </p>

          <ul v-else class="mt-3 max-h-80 space-y-1.5 overflow-y-auto">
            <li v-for="item in history" :key="item.url">
              <button
                type="button"
                class="w-full rounded-xl border border-slate-200/70 px-2.5 py-2 text-left transition-colors hover:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700/70"
                @click="pickHistory(item)"
              >
                <span class="block truncate text-xs font-medium text-slate-700 dark:text-slate-200">{{ item.title }}</span>
                <span class="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span v-if="item.type" class="rounded bg-slate-200/80 px-1 font-semibold uppercase dark:bg-slate-700">{{ item.type }}</span>
                  <span class="truncate">{{ hostOf(item.url) }}</span>
                  <span class="ml-auto shrink-0">{{ formatTime(item.at) }}</span>
                </span>
              </button>
            </li>
          </ul>
        </section>

        <section class="glass rounded-2xl p-4">
          <h2 class="flex items-center gap-1.5 text-sm font-semibold">
            <AppIcon name="lightbulb" class="size-4 ui-text-accent" />
            怎麼用
          </h2>
          <ul class="mt-3 space-y-2 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
            <li v-for="s in STACKS" :key="s.label">
              <span class="font-medium text-slate-700 dark:text-slate-200">{{ s.label }}</span>
              <span class="mt-0.5 block">{{ s.hint }}</span>
            </li>
          </ul>
          <p class="mt-3 border-t border-slate-200 pt-3 text-[11px] leading-5 text-slate-400 dark:border-slate-700">
            播放地址由來源站動態生成、需要登入鑑權或帶防盜鏈的站點，通用解析無法處理；這種情況請用來源頁連結直接去源站觀看。
          </p>
        </section>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.parse-hero {
  border: 1px solid color-mix(in srgb, var(--ui-accent) 22%, transparent);
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / 0.78), rgb(248 250 252 / 0.56));
}
:global(.dark) .parse-hero {
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / 0.82), rgb(15 23 42 / 0.52));
}
.parse-tab {
  border: 1px solid rgb(148 163 184 / 0.28);
  background: rgb(255 255 255 / 0.7);
}
:global(.dark) .parse-tab {
  border-color: rgb(71 85 105 / 0.7);
  background: rgb(15 23 42 / 0.55);
}
.parse-tab.is-active {
  border-color: transparent;
  background-image: linear-gradient(to right, rgb(var(--accent-1-rgb)), rgb(var(--accent-2-rgb)));
  color: #fff;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--ui-accent) 35%, transparent);
}
.parse-chip {
  border: 1px solid rgb(148 163 184 / 0.28);
  background: rgb(255 255 255 / 0.7);
}
:global(.dark) .parse-chip {
  border-color: rgb(71 85 105 / 0.7);
  background: rgb(15 23 42 / 0.55);
}
.parse-chip.is-active {
  border-color: transparent;
  background: rgb(var(--accent-1-rgb));
  color: #fff;
}
.parse-card {
  box-shadow: 0 6px 18px rgb(15 23 42 / 0.1);
}
:global(.dark) .parse-card {
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.4);
}
.parse-action {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  border-radius: 9999px;
  border: 1px solid rgb(255 255 255 / 0.25);
  background: rgb(255 255 255 / 0.1);
  padding: 0.375rem 0.75rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: #fff;
  transition: background-color 0.15s;
}
.parse-action:hover {
  background: rgb(255 255 255 / 0.2);
}
</style>
