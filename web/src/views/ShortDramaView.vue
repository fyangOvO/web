<script setup lang="ts">
/**
 * 短剧前台页：内置题材资料库（不抓取任何短剧平台视频），支持搜索、题材分类、
 * 人气/口碑榜、本地想看清单与正版平台入口。交互与漫画/小说阅读室保持一致。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import GenericMediaSources from '../components/video/GenericMediaSources.vue';
import {
  getShortDramaCategories,
  getShortDramaDetail,
  getShortDramas,
  getShortDramaSubscriptionFeeds,
  type ShortDramaSubscriptionFeed,
  type ShortDramaCategory,
  type ShortDramaItem,
  // 【已註釋】「來源與線路」面板已註釋，以下接口不再請求
  // getDramaProviderLines,
  // getFastestDramaProviderLine,
  // testDramaProviderLine,
  getDramaProviderCategories,
  searchDramaProvider,
  getDramaProviderDetail,
  getDramaProviderPlayback,
  type DramaProviderItem,
  type DramaProviderDetail,
  type DramaProviderPlayback,
} from '../api/shortdrama';
import { useCustomSources } from '../composables/useCustomSources';

/** 后台自定义的正版来源（短剧分区），详情弹窗用当前作品名替换 {keyword} */
const { sources: customSources } = useCustomSources('shortdrama', () => active.value?.title || '');

/** 多来源搜索：一个关键词投递到所有启用的短剧来源，只生成正版平台跳转链接 */
const sourceQuery = ref('');
const sourceKeyword = ref('');
const sourceFilter = ref('all');
const { sources: sourceLinks } = useCustomSources('shortdrama', () => sourceKeyword.value);

interface SourceHit { id: string; name: string; icon: string; url: string }
const sourceHits = ref<SourceHit[]>([]);
const sourceSearched = ref(false);
const sourceSearchLoading = ref(false);
const selectedFeedSourceIds = ref<string[]>([]);
const sourceCatalogResults = ref<ShortDramaItem[]>([]);
const subscriptionFeeds = ref<ShortDramaSubscriptionFeed[]>([]);
const subscriptionShelf = ref<string[]>([]);
const activeFeedArticle = ref<(ShortDramaSubscriptionFeed['articles'][number] & { sourceName: string }) | null>(null);
const feedOnly = ref(false);
function toggleFeedShelf(id: string) {
  subscriptionShelf.value = subscriptionShelf.value.includes(id) ? subscriptionShelf.value.filter((x) => x !== id) : [...subscriptionShelf.value, id];
  try { localStorage.setItem('shortdrama:subscription-shelf', JSON.stringify(subscriptionShelf.value)); } catch { /* 本機儲存不可用時忽略 */ }
}

async function runSourceSearch() {
  const q = sourceQuery.value.trim();
  sourceKeyword.value = q;
  sourceSearched.value = true;
  sourceFilter.value = 'all';
  if (!q) { sourceHits.value = []; subscriptionFeeds.value = []; sourceCatalogResults.value = []; return; }
  sourceHits.value = sourceLinks.value.map((s) => ({ id: s.id, name: s.name, icon: s.icon, url: s.url }));
  sourceSearchLoading.value = true;
  try {
    const [feeds, catalog] = await Promise.allSettled([
      getShortDramaSubscriptionFeeds({ q, sourceIds: selectedFeedSourceIds.value }),
      getShortDramas({ q, category: 'all', sort: 'latest' }),
    ]);
    subscriptionFeeds.value = feeds.status === 'fulfilled' ? feeds.value : [];
    sourceCatalogResults.value = catalog.status === 'fulfilled' ? catalog.value : [];
  } catch {
    subscriptionFeeds.value = [];
    sourceCatalogResults.value = [];
  } finally { sourceSearchLoading.value = false; }
}

const visibleSourceHits = computed(() =>
  sourceFilter.value === 'all' ? sourceHits.value : sourceHits.value.filter((h) => h.id === sourceFilter.value));
const sourceArticleResults = computed(() => subscriptionFeeds.value.flatMap((feed) => feed.articles.map((article) => ({ ...article, sourceName: feed.sourceName })))
  .filter((article) => !sourceKeyword.value || `${article.title} ${article.description}`.toLowerCase().includes(sourceKeyword.value.toLowerCase())));
const activeMediaUrl = computed(() => {
  const link = activeFeedArticle.value?.link || '';
  if (/\.(mp4|webm|ogg)(?:$|[?#])/i.test(link)) return link;
  const videoId = link.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/i)?.[1];
  if (videoId) return `https://www.youtube-nocookie.com/embed/${videoId}`;
  const biliId = link.match(/bilibili\.com\/video\/(BV[\w]+|av\d+)/i)?.[1];
  if (biliId) return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(biliId)}&autoplay=0`;
  return '';
});

function openSourceHit(hit: SourceHit) {
  if (hit.url) window.open(hit.url, '_blank', 'noopener,noreferrer');
}

/** 想看清单：只存作品名与来源入口元数据，不含任何视频地址 */
const WANTED_KEY = 'shortdrama:wanted';
const wanted = ref<string[]>([]);
function isWanted(title: string) { return wanted.value.includes(title); }
function toggleWanted(title: string) {
  if (!title) return;
  wanted.value = wanted.value.includes(title)
    ? wanted.value.filter((t) => t !== title)
    : [...wanted.value, title];
  try { localStorage.setItem(WANTED_KEY, JSON.stringify(wanted.value)); } catch { /* 隐私模式忽略 */ }
}
function loadWanted() {
  try {
    const raw = localStorage.getItem(WANTED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    wanted.value = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 200) : [];
  } catch { wanted.value = []; }
}

/** 本地收藏架（浏览器 localStorage，不上传） */
const SHELF_KEY = 'shortdrama:shelf';
const shelf = ref<string[]>([]);
function has(id: string) { return shelf.value.includes(id); }
function toggleShelf(id: string) {
  shelf.value = has(id) ? shelf.value.filter((x) => x !== id) : [...shelf.value, id];
  try { localStorage.setItem(SHELF_KEY, JSON.stringify(shelf.value)); } catch { /* 忽略 */ }
}
function loadShelf() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SHELF_KEY) || '[]');
    shelf.value = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 200) : [];
  } catch { shelf.value = []; }
}

const route = useRoute();
const router = useRouter();

const categories = ref<ShortDramaCategory[]>([]);
const items = ref<ShortDramaItem[]>([]);
const activeCategory = ref('all');
const sort = ref('latest');
const keywordInput = ref('');
const keyword = ref('');
const loading = ref(true);
const error = ref('');
const shelfOnly = ref(false);

/** 弹窗：列表数据可直接展示，深链进入时才单独请求详情 */
const active = ref<ShortDramaItem | null>(null);
const detailError = ref('');
const providerLine = ref(localStorage.getItem('shortdrama:provider-line') || 'https://11.mbghlkyl.cc');
// 【已註釋】「來源與線路」面板已註釋，相關狀態不再使用
// const providerLines = ref<string[]>([]);
// const providerLineBusy = ref(false);
// const providerLineMessage = ref('');
const providerCategories = ref<{ label: string; route: string }[]>([]);
const providerCategory = ref('');
const providerResults = ref<DramaProviderItem[]>([]);
const providerSearchLoading = ref(false);
const providerSearchError = ref('');
const providerDrama = ref<DramaProviderDetail | null>(null);
const providerPlayback = ref<DramaProviderPlayback | null>(null);
const providerEpisode = ref(1);
const providerModalOpen = ref(false);
const providerEpisodeListOpen = ref(true);
const playbackLoading = ref(false);
const playbackError = ref('');
const playerElement = ref<HTMLVideoElement | null>(null);
const gestureHint = ref('');
const resumeByDrama = ref<Record<string, number>>({});
const autoByDrama = ref<Record<string, boolean>>({});
let hlsInstance: { destroy: () => void; loadSource: (url: string) => void; attachMedia: (element: HTMLMediaElement) => void; on: (event: string, callback: (...args: unknown[]) => void) => void; Events?: { ERROR: string } } | null = null;
let gestureTimer: ReturnType<typeof setTimeout> | null = null;
let gestureStart: { x: number; time: number; long: boolean } | null = null;
let seekPreview = 0;

const SORTS = [
  { value: 'latest', label: '人气优先' },
  { value: 'rating', label: '评分最高' },
  { value: 'episodes', label: '集数最多' },
  { value: 'year', label: '最新上线' },
];

const hotItems = computed(() => [...items.value].sort((a, b) => b.heat - a.heat).slice(0, 3));
const topItems = computed(() => [...items.value].sort((a, b) => b.rating - a.rating).slice(0, 3));
const visibleItems = computed(() => shelfOnly.value ? items.value.filter((i) => has(i.id)) : items.value);

function episodeLabel(item: ShortDramaItem) {
  return item.episodes ? `全 ${item.episodes} 集` : '集数不限';
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    items.value = await getShortDramas({ q: keyword.value, category: activeCategory.value, sort: sort.value });
  } catch {
    items.value = [];
    error.value = '短剧库加载失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function doSearch() {
  keyword.value = keywordInput.value.trim();
  activeCategory.value = 'all';
  shelfOnly.value = false;
  load();
  void searchProvider();
}

async function loadProviderCategories() {
  try { providerCategories.value = await getDramaProviderCategories(providerLine.value); }
  catch { providerCategories.value = []; }
}

// 【已註釋】「來源與線路」面板已註釋，線路懶載入邏輯不再需要

async function searchProvider() {
  providerSearchLoading.value = true;
  providerSearchError.value = '';
  try {
    const result = await searchDramaProvider({ line: providerLine.value, q: keyword.value, category: providerCategory.value });
    providerResults.value = result.items;
    if (!result.items.length) providerSearchError.value = '來源沒有找到作品，請換關鍵詞或切換分類';
  } catch (error) {
    providerResults.value = [];
    providerSearchError.value = error instanceof Error ? error.message : '來源搜索失敗';
  } finally { providerSearchLoading.value = false; }
}

// 【已註釋】「來源與線路」面板已註釋，以下線路操作一併註釋
// function saveProviderLine(value: string) {
//   providerLine.value = value.trim().replace(/\/$/, '');
//   try { localStorage.setItem('shortdrama:provider-line', providerLine.value); } catch { /* ignore */ }
// }
//
// async function testProviderLine() {
//   providerLineBusy.value = true;
//   try {
//     const row = await testDramaProviderLine(providerLine.value);
//     providerLineMessage.value = row.ok ? `線路正常 · HTTP ${row.status} · ${row.elapsedMs} ms · ${row.bytes} bytes` : `線路失敗 · ${row.error || `HTTP ${row.status}`}`;
//   } catch (error) { providerLineMessage.value = error instanceof Error ? error.message : '線路測試失敗'; }
//   finally { providerLineBusy.value = false; }
// }
//
// async function chooseFastestProviderLine() {
//   providerLineBusy.value = true;
//   providerLineMessage.value = '正在讀取發布頁並並行測速…';
//   try {
//     const result = await getFastestDramaProviderLine();
//     providerLines.value = result.lines.filter((row) => row.ok).map((row) => row.url);
//     if (!result.selected) { providerLineMessage.value = result.error || '沒有可用線路'; return; }
//     saveProviderLine(result.selected);
//     const best = result.lines.find((row) => row.url === result.selected)!;
//     providerLineMessage.value = `已選最快線路 ${best.elapsedMs} ms · ${best.bytes} bytes`;
//     await loadProviderCategories();
//     if (keyword.value) await searchProvider();
//   } catch (error) { providerLineMessage.value = error instanceof Error ? error.message : '發布頁線路讀取失敗'; }
//   finally { providerLineBusy.value = false; }
// }

function readMap(key: string): Record<string, number | boolean> {
  try { const value = JSON.parse(localStorage.getItem(key) || '{}'); return value && typeof value === 'object' ? value : {}; }
  catch { return {}; }
}

async function openProviderDrama(item: DramaProviderItem) {
  playbackError.value = '';
  providerPlayback.value = null;
  providerModalOpen.value = true;
  try {
    providerDrama.value = await getDramaProviderDetail(item.slug, providerLine.value);
    const resume = resumeByDrama.value[item.slug];
    providerEpisode.value = providerDrama.value.episodes.some((ep) => ep.number === resume) ? resume : providerDrama.value.episodes[0]?.number || 1;
    await playProviderEpisode(providerEpisode.value);
  } catch (error) { playbackError.value = error instanceof Error ? error.message : '短劇詳情載入失敗'; }
}

async function loadPlayerHls(url: string, video: HTMLVideoElement) {
  const candidates = [
    'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.20/hls.min.js',
    'https://unpkg.com/hls.js@1.5.20/dist/hls.min.js',
    'https://cdn.bootcdn.net/ajax/libs/hls.js/1.5.20/hls.min.js',
  ];
  for (const src of candidates) {
    try {
      let HlsCtor = (window as Window & { Hls?: new (config?: object) => typeof hlsInstance }).Hls;
      if (!HlsCtor) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script'); script.src = src; script.async = true;
          script.onload = () => resolve(); script.onerror = () => { script.remove(); reject(new Error('HLS CDN unavailable')); };
          document.head.appendChild(script);
        });
        HlsCtor = (window as Window & { Hls?: new (config?: object) => typeof hlsInstance }).Hls;
      }
      if (!HlsCtor) continue;
      const hls = new (HlsCtor as new (config?: object) => NonNullable<typeof hlsInstance>)({ enableWorker: true });
      hlsInstance = hls; hls.loadSource(url); hls.attachMedia(video);
      hls.on(hls.Events?.ERROR || 'hlsError', (...args: unknown[]) => {
        const data = args[1] as { fatal?: boolean } | undefined;
        if (data?.fatal) { hls.destroy(); if (hlsInstance === hls) hlsInstance = null; video.src = url; }
      });
      return true;
    } catch { /* try the next CDN */ }
  }
  return false;
}

async function playProviderEpisode(number: number) {
  if (!providerDrama.value) return;
  providerEpisode.value = number;
  resumeByDrama.value = { ...resumeByDrama.value, [providerDrama.value.slug]: number };
  try { localStorage.setItem('shortdrama:resume', JSON.stringify(resumeByDrama.value)); } catch { /* ignore */ }
  playbackLoading.value = true; playbackError.value = '';
  hlsInstance?.destroy(); hlsInstance = null;
  try {
    const info = await getDramaProviderPlayback(providerDrama.value.slug, number, providerLine.value);
    providerPlayback.value = info;
    await nextTick();
    const video = playerElement.value;
    if (!video) return;
    video.removeAttribute('src'); video.load();
    if (/\.m3u8(?:$|[?#])/i.test(info.url) && !video.canPlayType('application/vnd.apple.mpegurl')) {
      if (!await loadPlayerHls(info.url, video)) { video.src = info.url; playbackError.value = 'HLS.js CDN 均無法載入，已切換原生播放器'; }
    } else video.src = info.url;
    video.load();
  } catch (error) { playbackError.value = error instanceof Error ? error.message : '影片載入失敗'; }
  finally { playbackLoading.value = false; }
}

function toggleAutoPlay() {
  if (!providerDrama.value) return;
  const slug = providerDrama.value.slug;
  autoByDrama.value = { ...autoByDrama.value, [slug]: !autoByDrama.value[slug] };
  try { localStorage.setItem('shortdrama:autoplay', JSON.stringify(autoByDrama.value)); } catch { /* ignore */ }
}

function onProviderEnded() {
  if (!providerDrama.value || !autoByDrama.value[providerDrama.value.slug]) return;
  const next = providerDrama.value.episodes.find((ep) => ep.number > providerEpisode.value);
  if (next) void playProviderEpisode(next.number);
}

function onPlayerPointerDown(event: PointerEvent) {
  const video = playerElement.value;
  if (!video) return;
  gestureStart = { x: event.clientX, time: video.currentTime, long: false };
  gestureTimer = setTimeout(() => { if (!gestureStart) return; gestureStart.long = true; video.playbackRate = 3; gestureHint.value = '長按快進 3×'; }, 450);
}
function onPlayerPointerMove(event: PointerEvent) {
  if (!gestureStart || !playerElement.value) return;
  const dx = event.clientX - gestureStart.x;
  if (Math.abs(dx) > 12 && !gestureStart.long) {
    if (gestureTimer) clearTimeout(gestureTimer);
    const duration = playerElement.value.duration || 0;
    seekPreview = Math.max(0, Math.min(duration, gestureStart.time + dx / Math.max(1, playerElement.value.clientWidth) * duration));
    gestureHint.value = `${Math.floor(seekPreview)}s · ${dx > 0 ? '+' : ''}${Math.round(dx / 8)}s`;
  }
}
function onPlayerPointerUp() {
  if (gestureTimer) clearTimeout(gestureTimer);
  const video = playerElement.value;
  if (video && gestureStart?.long) video.playbackRate = 1;
  else if (video && gestureHint.value && gestureStart && Math.abs(seekPreview - gestureStart.time) > 1) video.currentTime = seekPreview;
  gestureStart = null;
  if (gestureHint.value) setTimeout(() => { gestureHint.value = ''; }, 700);
}
function toggleVideoPlayback() {
  const video = playerElement.value;
  if (!video) return;
  if (video.paused) void video.play(); else video.pause();
}

function closeProviderPlayer() {
  playerElement.value?.pause();
  hlsInstance?.destroy(); hlsInstance = null;
  providerModalOpen.value = false;
}

function selectCategory(key: string) {
  activeCategory.value = key;
  keyword.value = '';
  keywordInput.value = '';
  shelfOnly.value = false;
  load();
}

function openDetail(item: ShortDramaItem) {
  active.value = item;
  detailError.value = '';
  if (route.query.s !== item.id) router.replace({ query: { ...route.query, s: item.id } });
}

function closeDetail() {
  active.value = null;
  detailError.value = '';
  if (route.query.s) {
    const q = { ...route.query };
    delete q.s;
    router.replace({ query: q });
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && providerModalOpen.value) { closeProviderPlayer(); return; }
  if (e.key === 'Escape' && active.value) closeDetail();
}

watch(() => route.query.s, async (value) => {
  const id = typeof value === 'string' ? value : '';
  if (!id) { active.value = null; return; }
  if (active.value?.id === id) return;
  const cached = items.value.find((i) => i.id === id);
  if (cached) { active.value = cached; return; }
  try { active.value = await getShortDramaDetail(id); } catch { detailError.value = '这部短剧的资料加载失败'; }
});

onMounted(async () => {
  loadWanted();
  loadShelf();
  resumeByDrama.value = readMap('shortdrama:resume') as Record<string, number>;
  autoByDrama.value = readMap('shortdrama:autoplay') as Record<string, boolean>;
  // 【已註釋】「來源與線路」面板已註釋，不再請求發布頁線路接口
  // try {
  //   providerLines.value = (await getDramaProviderLines()).lines;
  //   if (!localStorage.getItem('shortdrama:provider-line') && providerLines.value[0]) saveProviderLine(providerLines.value[0]);
  // } catch { providerLines.value = []; }
  await loadProviderCategories();
  try { const saved = JSON.parse(localStorage.getItem('shortdrama:subscription-shelf') || '[]'); subscriptionShelf.value = Array.isArray(saved) ? saved.filter((x) => typeof x === 'string').slice(0, 500) : []; } catch { subscriptionShelf.value = []; }
  try { categories.value = await getShortDramaCategories(); } catch { categories.value = []; }
  try {
    subscriptionFeeds.value = await getShortDramaSubscriptionFeeds();
    selectedFeedSourceIds.value = subscriptionFeeds.value.map((feed) => feed.sourceId);
  } catch { subscriptionFeeds.value = []; }
  await load();
  const id = route.query.s;
  if (typeof id === 'string' && id && !active.value) {
    const cached = items.value.find((i) => i.id === id);
    if (cached) active.value = cached;
    else { try { active.value = await getShortDramaDetail(id); } catch { /* 忽略失效深链 */ } }
  }
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-32">
    <GenericMediaSources kind="shortdrama" />
    <!-- Hero -->
    <section v-reveal class="text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">
        Short Drama Library
      </p>
      <h1 class="mt-3 text-4xl font-bold tracking-tight text-slate-900 dark:text-white md:text-6xl">
        短剧<span class="text-gradient">剧场</span>
      </h1>
      <p class="mx-auto mt-4 max-w-xl text-sm text-slate-600 dark:text-slate-400 md:text-base">
        收录公开短剧题材资料，收藏到想看清单、一键直达正版平台。挑一部，随时开追。
      </p>
      <RouterLink to="/video" class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-500 transition-transform hover:-translate-y-0.5 dark:bg-slate-800 dark:text-slate-400">
        <AppIcon name="play" class="size-3.5" />
        找影视（电影 / 剧集）？去视频研究所 →
      </RouterLink>
      <RouterLink to="/orange-drama" class="ml-2 mt-3 inline-flex items-center gap-1.5 rounded-full ui-bg-accent-soft px-3 py-1.5 text-[11px] font-medium ui-text-accent transition-transform hover:-translate-y-0.5">
        <AppIcon name="zap" class="size-3.5" />橙果短剧平台馆 →
      </RouterLink>

      <form class="mx-auto mt-7 flex max-w-2xl gap-2" @submit.prevent="doSearch">
        <input
          v-model="keywordInput"
          class="ui-field ui-field--lg min-w-0 flex-1"
          type="search"
          maxlength="40"
          placeholder="搜索短剧、题材：逆袭、甜宠、悬疑…"
          aria-label="搜索短剧"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-2">
          <AppIcon name="search" class="size-4" />
          搜索
        </button>
      </form>

      <!-- 【已註釋】橙果短劇來源與線路面板（含前台樣式）已停用 -->
      <!-- <details class="mx-auto mt-4 max-w-2xl rounded-xl border border-slate-200 bg-white/70 p-3 text-left dark:border-slate-700 dark:bg-slate-900/60">
        <summary class="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-300">橙果短劇來源與線路</summary>
        <div class="mt-3 flex flex-wrap gap-2">
          <input :value="providerLine" type="url" class="ui-field min-w-0 flex-1 px-3 py-2 text-xs" placeholder="目前線路 HTTPS 網址" @change="saveProviderLine(($event.target as HTMLInputElement).value)" />
          <a href="https://cgdj1.com/" target="_blank" rel="noopener noreferrer" class="btn-ghost ui-btn--xs">發布頁</a>
          <button type="button" class="btn-ghost ui-btn--xs" :disabled="providerLineBusy" @click="testProviderLine">測試目前線路</button>
          <button type="button" class="btn-primary ui-btn--xs" :disabled="providerLineBusy" @click="chooseFastestProviderLine">{{ providerLineBusy ? '測速中…' : '發布頁測速選最快' }}</button>
        </div>
        <p v-if="providerLineMessage" class="mt-2 text-[10px] text-slate-500">{{ providerLineMessage }}</p>
        <div v-if="providerLines.length" class="mt-2 flex flex-wrap gap-1.5">
          <button v-for="line in providerLines" :key="line" type="button" class="rounded-full bg-slate-100 px-2 py-1 text-[10px] dark:bg-slate-800" @click="saveProviderLine(line)">{{ line }}</button>
        </div>
      </details> -->

      <div v-if="providerCategories.length" class="mx-auto mt-4 flex max-w-5xl flex-wrap justify-center gap-1.5">
        <button v-for="category in providerCategories" :key="category.route" type="button" class="rounded-full px-3 py-1.5 text-[10px] transition-colors" :class="providerCategory === category.route ? 'ui-bg-accent-soft ui-text-accent' : 'bg-white/70 text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700'" @click="providerCategory = category.route; void searchProvider()">{{ category.label }}</button>
      </div>

      <section v-if="providerSearchLoading || providerSearchError || providerResults.length" class="glass mx-auto mt-5 max-w-5xl rounded-2xl p-4 text-left">
        <div class="mb-3 flex items-center justify-between"><h2 class="text-sm font-semibold">橙果短劇搜索結果 <span v-if="providerResults.length" class="text-xs font-normal text-slate-400">{{ providerResults.length }} 部</span></h2><span class="text-[10px] text-slate-400">{{ providerLine }}</span></div>
        <p v-if="providerSearchLoading" class="py-6 text-center text-xs text-slate-400">正在搜索目前短劇線路…</p>
        <p v-else-if="providerSearchError" class="py-5 text-center text-xs text-rose-500">{{ providerSearchError }}</p>
        <div v-else class="grid max-h-[32rem] gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          <article v-for="item in providerResults" :key="item.slug" class="flex min-w-0 gap-3 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
            <div class="h-24 w-16 shrink-0 overflow-hidden rounded-lg">
              <GeneratedCover :seed="item.slug" :title="item.title" :image="item.cover" variant="poster" icon="film" :show-title="false" />
            </div>
            <div class="min-w-0 flex-1"><h3 class="truncate text-xs font-semibold">{{ item.title }}</h3><p class="mt-1 text-[10px] text-slate-400">{{ item.channel }} · {{ item.episodes ? `${item.episodes} 集` : '短劇' }}</p><p class="mt-1 text-[10px] text-slate-400">熱度 {{ item.heat || '—' }}</p><div class="mt-2 flex gap-1.5"><button type="button" class="btn-primary ui-btn--xs" @click="openProviderDrama(item)">詳情／播放</button><button type="button" class="btn-ghost ui-btn--xs" @click="toggleWanted(item.title)">{{ isWanted(item.title) ? '已收藏' : '收藏' }}</button></div></div>
          </article>
        </div>
      </section>

      <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button type="button" class="btn-ghost inline-flex items-center gap-2" @click="shelfOnly = !shelfOnly">
          <AppIcon name="book" class="size-4" />
          {{ shelfOnly ? '全部短剧' : '我的想看' }}
          <span v-if="shelf.length" class="rounded-full bg-[rgb(var(--accent-1-rgb))] px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {{ shelf.length }}
          </span>
        </button>
      </div>

      <div v-if="subscriptionFeeds.length" class="glass mx-auto mt-4 max-w-3xl rounded-2xl p-4 text-left">
        <div class="flex items-center justify-between"><h2 class="text-sm font-semibold">訂閱來源 · 本地閱讀</h2><button type="button" class="btn-ghost ui-btn--xs" @click="feedOnly = !feedOnly">{{ feedOnly ? '全部內容' : `我的收藏 (${subscriptionShelf.length})` }}</button></div>
        <article v-if="activeFeedArticle" class="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div class="flex items-start justify-between gap-2"><div><h3 class="text-sm font-semibold">{{ activeFeedArticle.title }}</h3><p class="mt-1 text-[10px] text-slate-400">{{ activeFeedArticle.sourceName }} · {{ activeFeedArticle.date }}</p></div><button type="button" class="btn-ghost ui-btn--xs" @click="activeFeedArticle = null">收起</button></div>
          <img v-if="activeFeedArticle.image" :src="activeFeedArticle.image" :alt="activeFeedArticle.title" class="mt-3 max-h-64 rounded-lg object-contain" loading="lazy" referrerpolicy="no-referrer" />
          <video v-if="activeMediaUrl && /\.(mp4|webm|ogg)(?:$|[?#])/i.test(activeMediaUrl)" :src="activeMediaUrl" controls playsinline preload="metadata" class="mt-3 max-h-[65vh] w-full rounded-xl bg-black">此瀏覽器不支援影片播放。</video>
          <iframe v-else-if="activeMediaUrl" :src="activeMediaUrl" title="短劇播放器" class="mt-3 aspect-video w-full rounded-xl bg-black" loading="lazy" referrerpolicy="no-referrer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"></iframe>
          <iframe v-else :src="activeFeedArticle.link" :title="`${activeFeedArticle.title} 來源頁`" class="mt-3 aspect-video w-full rounded-xl bg-black" loading="lazy" referrerpolicy="no-referrer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"></iframe>
          <p class="mt-1 text-[10px] text-slate-400">若來源網站禁止嵌入，播放器可能無法顯示，可使用下方原始來源連結。</p>
          <div class="mt-3 whitespace-pre-wrap text-xs leading-6 text-slate-600 dark:text-slate-300">{{ activeFeedArticle.description || '來源未提供可在站內顯示的描述或正文。' }}</div>
          <a :href="activeFeedArticle.link" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-xs ui-text-accent">開啟原始來源 →</a>
        </article>
        <div v-for="feed in subscriptionFeeds" :key="feed.sourceId" class="mt-3">
          <h3 class="text-xs font-medium">{{ feed.sourceName }} <span class="text-slate-400">· {{ feed.ok ? `${feed.articles.length} 則` : feed.error }}</span></h3>
          <div v-if="feed.ok" class="mt-2 max-h-72 space-y-2 overflow-y-auto">
            <div v-for="article in feed.articles.filter((item) => !feedOnly || subscriptionShelf.includes(item.id))" :key="article.id" class="flex items-start gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
              <button type="button" class="min-w-0 flex-1 text-left" @click="activeFeedArticle = { ...article, sourceName: feed.sourceName }"><span class="text-xs font-medium">{{ article.title }}</span><span class="ml-2 text-[10px] text-slate-400">{{ article.date }}</span><p v-if="article.description" class="mt-1 line-clamp-2 text-[10px] text-slate-500">{{ article.description }}</p></button>
              <button type="button" class="btn-ghost ui-btn--xs shrink-0" :aria-label="subscriptionShelf.includes(article.id) ? '取消收藏' : '收藏'" @click="toggleFeedShelf(article.id)">{{ subscriptionShelf.includes(article.id) ? '已收藏' : '收藏' }}</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 多来源搜索：一个关键词同时投递到所有启用的正版来源，仅生成跳转入口 -->
      <div class="glass mx-auto mt-6 max-w-3xl rounded-2xl px-4 py-3 text-left">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-medium text-slate-500 dark:text-slate-400">多来源搜索</span>
          <input
            v-model="sourceQuery"
            class="ui-field w-auto min-w-0 flex-1 text-xs"
            type="search"
            maxlength="40"
            placeholder="输入剧名，一键直达各正版平台"
            aria-label="多来源搜索短剧"
            @keyup.enter="runSourceSearch"
          />
          <button type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" @click="runSourceSearch">
            <AppIcon name="search" class="size-3.5" />
            查找来源
          </button>
        </div>
        <p class="mt-1.5 text-[10px] text-slate-400">勾選訂閱來源後搜尋；每個來源會回報解析狀態與命中數，點作品可看詳情、收藏或嘗試站內播放。</p>
        <div v-if="subscriptionFeeds.length" class="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
          <label v-for="feed in subscriptionFeeds" :key="feed.sourceId" class="flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] dark:bg-slate-800">
            <input v-model="selectedFeedSourceIds" type="checkbox" :value="feed.sourceId" />{{ feed.sourceName }}
          </label>
          <button type="button" class="text-[10px] ui-text-accent" @click="selectedFeedSourceIds = subscriptionFeeds.map((feed) => feed.sourceId)">全選來源</button>
        </div>

        <template v-if="sourceSearched">
          <p v-if="sourceSearchLoading" class="mt-3 text-xs text-slate-400">正在並行搜索已選來源…</p>
          <div v-if="!sourceSearchLoading && subscriptionFeeds.length" class="mt-3 space-y-1.5 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
            <h3 class="mb-2 text-xs font-semibold">多來源搜索狀態</h3>
            <div v-for="feed in subscriptionFeeds" :key="feed.sourceId" class="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[10px] dark:border-slate-700">
              <span class="size-1.5 rounded-full" :class="feed.ok ? 'bg-emerald-500' : 'bg-rose-500'"></span>
              <span class="min-w-0 flex-1 truncate">{{ feed.sourceName }}</span>
              <span :class="feed.ok ? 'text-emerald-600' : 'text-rose-500'">{{ feed.ok ? `${feed.articles.length} 條結果` : feed.error }}</span>
            </div>
          </div>
          <p v-if="!sourceHits.length && !sourceArticleResults.length && !sourceCatalogResults.length" class="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            沒有找到短劇結果。請確認已啟用訂閱源，或更換搜尋關鍵詞。
          </p>
          <template v-if="sourceHits.length">
            <div class="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
              <button
                v-for="f in [{ id: 'all', name: '全部来源' }, ...sourceHits]"
                :key="f.id"
                type="button"
                class="rounded-full px-2.5 py-1 text-[10px] transition-colors"
                :class="sourceFilter === f.id ? 'ui-bg-accent-soft ui-text-accent' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'"
                @click="sourceFilter = f.id"
              >
                {{ f.name }}
              </button>
            </div>
            <div class="mt-3 grid gap-2 sm:grid-cols-2">
              <div
                v-for="hit in visibleSourceHits"
                :key="hit.id"
                class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/60"
              >
                <AppIcon :name="hit.icon || 'external'" class="size-4 shrink-0 ui-text-accent" />
                <button type="button" class="min-w-0 flex-1 text-left" @click="openSourceHit(hit)">
                  <span class="block truncate text-xs font-medium text-slate-800 dark:text-slate-100">{{ hit.name }}</span>
                  <span class="block truncate text-[10px] text-slate-400">搜索「{{ sourceKeyword }}」· 点击跳转官网 →</span>
                </button>
                <button
                  type="button"
                  class="btn-ghost ui-btn--xs shrink-0"
                  :title="isWanted(sourceKeyword) ? '已在想看清单' : '加入想看清单'"
                  @click="toggleWanted(sourceKeyword)"
                >
                  <AppIcon :name="isWanted(sourceKeyword) ? 'check' : 'plus'" class="size-3.5" />
                </button>
              </div>
            </div>
            <p v-if="wanted.length" class="mt-2 text-[10px] text-slate-400">想看清单 {{ wanted.length }} 部（仅存本机）</p>
          </template>
          <div v-if="sourceArticleResults.length" class="mt-3 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
            <h3 class="mb-2 text-xs font-semibold">作品結果（{{ sourceArticleResults.length }}）</h3>
            <div class="max-h-96 space-y-2 overflow-y-auto">
              <div v-for="article in sourceArticleResults" :key="article.id" class="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
                <button type="button" class="min-w-0 flex-1 text-left" @click="activeFeedArticle = article"><span class="block truncate text-xs font-medium">{{ article.title }}</span><span class="block truncate text-[10px] text-slate-400">{{ article.sourceName }} · {{ article.date }} · 點擊查看詳情</span></button>
                <button type="button" class="btn-ghost ui-btn--xs" @click="toggleFeedShelf(article.id)">{{ subscriptionShelf.includes(article.id) ? '已收藏' : '收藏' }}</button>
              </div>
            </div>
          </div>
          <div v-if="sourceCatalogResults.length" class="mt-3 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
            <h3 class="mb-2 text-xs font-semibold">短劇資料庫結果（{{ sourceCatalogResults.length }}）</h3>
            <div class="max-h-96 space-y-2 overflow-y-auto">
              <div v-for="drama in sourceCatalogResults" :key="drama.id" class="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
                <button type="button" class="min-w-0 flex-1 text-left" @click="openDetail(drama)"><span class="block truncate text-xs font-medium">{{ drama.title }}</span><span class="block truncate text-[10px] text-slate-400">{{ drama.category }} · {{ episodeLabel(drama) }} · {{ drama.subtitle }} · 點擊查看詳情</span></button>
                <button type="button" class="btn-ghost ui-btn--xs" @click="toggleShelf(drama.id)">{{ has(drama.id) ? '已收藏' : '收藏' }}</button>
              </div>
            </div>
          </div>
        </template>
      </div>
    </section>

    <!-- 题材分类胶囊 -->
    <div v-reveal class="mt-10 flex flex-wrap items-center justify-center gap-2">
      <button
        v-for="c in categories"
        :key="c.key"
        type="button"
        class="rounded-full px-3.5 py-1.5 text-xs font-medium transition-all"
        :class="activeCategory === c.key && !shelfOnly
          ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
          : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
        @click="selectCategory(c.key)"
      >
        {{ c.label }} <span class="opacity-60">{{ c.count }}</span>
      </button>
    </div>

    <!-- 榜单（两列） -->
    <section v-if="!keyword && !shelfOnly && hotItems.length" class="mt-12 grid gap-4 md:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <AppIcon name="zap" class="size-4 text-amber-500" />
          人气榜 · 大家都在追
        </h2>
        <button
          v-for="(m, i) in hotItems"
          :key="m.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
          @click="openDetail(m)"
        >
          <span class="w-5 shrink-0 text-center text-sm font-bold" :class="i < 3 ? 'text-rose-500' : 'text-slate-400'">{{ i + 1 }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{{ m.title }}</span>
            <span class="block truncate text-[11px] text-slate-400">{{ m.category }} · {{ episodeLabel(m) }} · {{ m.subtitle }}</span>
          </span>
          <AppIcon name="chevron-right" class="size-4 shrink-0 text-slate-300" />
        </button>
      </div>
      <div class="glass rounded-2xl p-5">
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <AppIcon name="star" class="size-4 text-amber-500" />
          口碑榜 · 值得一追
        </h2>
        <button
          v-for="(m, i) in topItems"
          :key="m.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
          @click="openDetail(m)"
        >
          <span class="w-5 shrink-0 text-center text-sm font-bold" :class="i < 3 ? 'text-rose-500' : 'text-slate-400'">{{ i + 1 }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{{ m.title }}</span>
            <span class="block truncate text-[11px] text-slate-400">{{ m.category }} · {{ m.status }} · {{ m.subtitle }}</span>
          </span>
          <span class="shrink-0 text-xs font-semibold text-amber-500">{{ m.rating.toFixed(1) }}</span>
        </button>
      </div>
    </section>

    <!-- 收藏架提示条 -->
    <div v-if="shelfOnly && shelf.length" v-reveal class="glass mt-10 flex flex-wrap items-center gap-3 rounded-2xl px-5 py-4">
      <AppIcon name="book" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
      <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">我的想看</span>
      <span class="text-xs text-slate-400">{{ shelf.length }} 部已收藏</span>
      <button type="button" class="ml-auto text-xs font-medium text-[rgb(var(--accent-1-rgb))] hover:underline" @click="shelfOnly = false">
        看看全部短剧
      </button>
    </div>

    <!-- 作品列表 -->
    <section class="mt-12">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-slate-900 dark:text-white">
          {{ shelfOnly ? '想看清单里的短剧' : keyword ? `“${keyword}” 的搜索结果` : '精选短剧库' }}
        </h2>
        <select v-model="sort" class="ui-field w-auto text-xs" aria-label="排序方式" @change="load">
          <option v-for="o in SORTS" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </div>

      <div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="i in 6" :key="i" class="animate-pulse rounded-2xl bg-slate-200/60 p-4 dark:bg-slate-800/60">
          <div class="flex gap-4">
            <div class="aspect-[3/4] w-24 shrink-0 rounded-xl bg-slate-300/60 dark:bg-slate-700" />
            <div class="mt-2 h-3 w-2/3 rounded bg-slate-300 dark:bg-slate-700" />
          </div>
        </div>
      </div>
      <div v-else-if="error" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        {{ error }}
        <button type="button" class="btn-ghost ml-2" @click="load">重试</button>
      </div>
      <div v-else-if="!shelfOnly && !visibleItems.length" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        没找到相关短剧，换个关键词试试
      </div>
      <div v-else-if="shelfOnly && !visibleItems.length" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        想看清单还是空的，点短剧卡片上的「想看」就能收藏
      </div>
      <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="m in visibleItems"
          :key="m.id"
          v-reveal
          class="glass group overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
        >
          <div class="flex gap-4 p-4">
            <div class="relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-xl shadow-md">
              <GeneratedCover :seed="m.id" :title="m.title" variant="poster" :label="m.category" :subtitle="m.subtitle" icon="film" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="truncate text-base font-semibold text-slate-900 dark:text-white">{{ m.title }}</h3>
              <p class="mt-0.5 truncate text-[11px] text-slate-400">{{ m.subtitle }}</p>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ m.category }} · {{ episodeLabel(m) }} · {{ m.year }}</p>
              <p class="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ m.desc }}</p>
              <div class="mt-2 flex flex-wrap gap-1">
                <span v-for="t in m.tags.slice(0, 3)" :key="t" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">{{ t }}</span>
                <span class="rounded bg-[rgb(var(--accent-1-rgb))]/10 px-1.5 py-0.5 text-[10px] font-medium text-[rgb(var(--accent-1-rgb))]">{{ m.status }}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2 border-t border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
            <span class="min-w-0 truncate text-[11px] text-slate-400">
              {{ episodeLabel(m) }} · ★ {{ m.rating.toFixed(1) }}
            </span>
            <div class="flex shrink-0 items-center gap-2">
              <button
                type="button"
                class="btn-ghost ui-btn--xs"
                :title="has(m.id) ? '移出想看' : '加入想看'"
                @click="toggleShelf(m.id)"
              >
                <AppIcon :name="has(m.id) ? 'check' : 'plus'" class="size-3.5" />
                {{ has(m.id) ? '已想看' : '想看' }}
              </button>
              <button type="button" class="btn-primary ui-btn--xs" @click="openDetail(m)">
                <AppIcon name="book" class="size-3.5" />
                作品详情
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>

    <p class="mt-10 text-center text-[11px] leading-relaxed text-slate-400">
      本站仅提供短剧题材资料索引与正版平台入口，不抓取、不托管、不提供任何视频内容。版权归各平台与创作者所有。
    </p>

    <!-- 作品详情弹窗 -->
    <Teleport to="body">
      <div
        v-if="active"
        class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6"
        @click.self="closeDetail"
      >
        <div class="modal-surface modal-fade flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden">
          <div class="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-700/70">
            <div class="flex items-center gap-2">
              <AppIcon name="zap" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
              <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">短剧资料</span>
            </div>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="关闭"
              @click="closeDetail"
            >
              <AppIcon name="x" class="size-4" />
            </button>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            <div v-if="detailError" class="py-16 text-center text-sm text-slate-500">{{ detailError }}</div>
            <template v-else>
              <div class="grid gap-7 md:grid-cols-[220px_minmax(0,1fr)]">
                <div>
                  <div class="relative mx-auto aspect-[3/4] w-44 overflow-hidden rounded-2xl shadow-xl sm:w-full">
                    <GeneratedCover :seed="active.id" :title="active.title" variant="poster" :label="active.category" :subtitle="active.subtitle" icon="film" />
                  </div>
                  <div class="mt-4 grid grid-cols-2 gap-2 text-center">
                    <div class="rounded-xl bg-slate-100/80 px-2 py-2.5 dark:bg-slate-800/80">
                      <div class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ active.rating.toFixed(1) }}</div>
                      <div class="text-[10px] text-slate-400">站内推荐分</div>
                    </div>
                    <div class="rounded-xl bg-slate-100/80 px-2 py-2.5 dark:bg-slate-800/80">
                      <div class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ episodeLabel(active) }}</div>
                      <div class="text-[10px] text-slate-400">篇幅</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn-ghost mt-3 w-full justify-center"
                    @click="toggleShelf(active.id)"
                  >
                    <AppIcon :name="has(active.id) ? 'check' : 'plus'" class="size-4" />
                    {{ has(active.id) ? '已在想看清单' : '加入想看清单' }}
                  </button>
                </div>

                <div class="min-w-0">
                  <h2 class="text-2xl font-bold text-slate-900 dark:text-white">{{ active.title }}</h2>
                  <p class="mt-1 text-xs text-slate-400">{{ active.subtitle }}</p>
                  <div class="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
                    <div><span class="text-slate-400">来源</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.author }}</p></div>
                    <div><span class="text-slate-400">题材</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.category }}</p></div>
                    <div><span class="text-slate-400">状态</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.status }}</p></div>
                    <div><span class="text-slate-400">上线年份</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.year || '—' }}</p></div>
                    <div><span class="text-slate-400">篇幅</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ episodeLabel(active) }}</p></div>
                  </div>
                  <div class="mt-5 flex flex-wrap gap-1.5">
                    <span v-for="t in active.tags" :key="t" class="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-300">{{ t }}</span>
                  </div>
                  <div class="mt-6">
                    <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">题材简介</h3>
                    <p class="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-300">{{ active.desc }}</p>
                  </div>
                  <div class="mt-7">
                    <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">正版观看入口</h3>
                    <p class="mt-1 text-[11px] text-slate-400">以下均为官方平台搜索页，版权归各平台与创作者所有。</p>
                    <div class="mt-3 flex flex-wrap gap-2">
                      <a
                        v-for="o in active.official"
                        :key="o.url"
                        :href="o.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-primary ui-btn--xs inline-flex items-center gap-1.5"
                      >
                        <AppIcon name="external" class="size-3.5" />
                        {{ o.label }}
                      </a>
                      <a
                        v-for="s in customSources"
                        :key="s.id"
                        :href="s.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-ghost ui-btn--xs inline-flex items-center gap-1.5"
                        :title="`自定义来源：${s.name}`"
                      >
                        <AppIcon :name="s.icon" class="size-3.5" />
                        {{ s.name }}
                      </a>
                    </div>
                  </div>
                  <div class="mt-7 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-[11px] leading-relaxed text-slate-400 dark:border-slate-700">
                    本站不提供在线播放、视频文件或任何非授权内容，仅做题材资料索引。想看清单保存在你的浏览器本地，不会上传。
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="providerModalOpen" class="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/95 text-white">
        <div class="mx-auto min-h-full w-full max-w-7xl px-3 py-4 sm:px-6">
          <div class="mb-3 flex flex-wrap items-center gap-3">
            <button type="button" class="btn-ghost text-white" @click="closeProviderPlayer">關閉</button>
            <div class="min-w-0 flex-1"><h2 class="truncate text-base font-semibold">{{ providerDrama?.title || '載入短劇…' }}</h2><p class="text-[10px] text-slate-400">{{ providerPlayback?.title || `第 ${providerEpisode} 集` }} · {{ providerLine }}</p></div>
            <button type="button" class="rounded-full border border-white/20 px-3 py-1.5 text-xs" @click="toggleAutoPlay">自動連播：{{ providerDrama && autoByDrama[providerDrama.slug] ? '開' : '關' }}</button>
          </div>
          <div class="relative mx-auto w-full overflow-hidden rounded-xl bg-black" style="touch-action: pan-y" @pointerdown="onPlayerPointerDown" @pointermove="onPlayerPointerMove" @pointerup="onPlayerPointerUp" @pointercancel="onPlayerPointerUp" @pointerleave="onPlayerPointerUp" @dblclick.prevent="toggleVideoPlayback" @contextmenu.prevent>
            <video ref="playerElement" class="aspect-video max-h-[72vh] w-full object-contain" controls playsinline preload="metadata" :poster="providerPlayback?.poster || providerDrama?.poster || undefined" @ended="onProviderEnded" @error="playbackError = playbackError || '影片載入失敗，請切換線路或重新選集'" />
            <div v-if="gestureHint" class="pointer-events-none absolute inset-x-0 top-4 text-center"><span class="rounded-full bg-black/70 px-4 py-2 text-sm">{{ gestureHint }}</span></div>
            <div v-if="playbackLoading" class="pointer-events-none absolute inset-0 grid place-items-center bg-black/30 text-sm">正在取得本集即時播放地址…</div>
          </div>
          <p class="mt-2 text-center text-[10px] text-slate-400">長按 3× · 左右拖動調進度 · 雙擊播放／暫停 · 每次切集即時取得播放地址</p>
          <p v-if="playbackError" class="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{{ playbackError }}</p>
          <div class="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
            <button type="button" class="flex w-full items-center gap-2 text-left text-sm font-semibold" :aria-expanded="providerEpisodeListOpen" @click="providerEpisodeListOpen = !providerEpisodeListOpen">選集 <span class="text-xs font-normal text-slate-400">{{ providerDrama?.episodes.length || providerDrama?.totalEpisodes || 0 }} 集</span><span class="ml-auto">{{ providerEpisodeListOpen ? '收起⌃' : '展開⌄' }}</span></button>
            <div v-show="providerEpisodeListOpen" class="mt-3 grid max-h-56 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-8 md:grid-cols-12">
              <button v-for="episode in providerDrama?.episodes || []" :key="episode.number" type="button" class="rounded-lg px-2 py-2 text-xs" :class="providerEpisode === episode.number ? 'bg-orange-500 text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'" @click="playProviderEpisode(episode.number)">{{ episode.number }}</button>
            </div>
            <div class="mt-3 flex justify-between">
              <button type="button" class="btn-ghost text-white" :disabled="!providerDrama?.episodes.some((ep) => ep.number < providerEpisode)" @click="playProviderEpisode(providerDrama?.episodes.filter((ep) => ep.number < providerEpisode).slice(-1)[0]?.number || 1)">上一集</button>
              <button type="button" class="btn-ghost text-white" :disabled="!providerDrama?.episodes.some((ep) => ep.number > providerEpisode)" @click="playProviderEpisode(providerDrama?.episodes.find((ep) => ep.number > providerEpisode)?.number || providerEpisode)">下一集</button>
            </div>
          </div>
          <p v-if="providerDrama?.description" class="mx-auto mt-4 max-w-4xl whitespace-pre-wrap text-sm leading-7 text-slate-300">{{ providerDrama.description }}</p>
        </div>
      </div>
    </Teleport>
  </div>
</template>
