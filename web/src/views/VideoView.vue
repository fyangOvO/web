<script setup lang="ts">
/**
 * 视频站：一个页面装下所有频道，左侧频道导航切换，右侧是当前频道内容。
 * 频道之间只是数据源不同，不拆成独立路由，避免来回跳；
 * 开放视频走 PeerTube 代理，院线电影走猫眼公开资料，影视资料走 TVMaze，影评走 ONE。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import OneMovieSection from '../components/video/OneMovieSection.vue';
import CinemaSection from '../components/video/CinemaSection.vue';
import ResourceCatalogPanel from '../components/video/ResourceCatalogPanel.vue';
import {
  getCatalogProviders,
  getCatalogSources,
  type CatalogProvider,
  type CatalogResource,
  type CatalogSource,
} from '../api/videoCatalog';
import {
  getVideoCategories,
  getVideoRanking,
  searchVideos,
  type VideoCategory,
  type VideoItem,
} from '../api/video';
import {
  getShowHighlights,
  searchShows,
  getShowDetail,
  type ShowItem,
  type ShowDetail,
} from '../api/shows';
import {
  DEFAULT_PLATFORM,
  VIDEO_PLATFORMS,
  getPlatform,
  parseExternalVideo,
  type VideoPlatform,
  type VideoPlatformKey,
} from '../composables/useVideoPlatforms';
import { useCustomSources } from '../composables/useCustomSources';
import { useFavorites } from '../composables/useFavorites';

const { has: hasFav, toggle: toggleFav } = useFavorites();

const customVideoQuery = ref('');
/** 后台自定义视频源（视频分区），用输入关键词替换 {keyword} */
const { sources: customVideoSources } = useCustomSources('video', () => customVideoQuery.value.trim());

/**
 * 多来源搜索链路（对齐小说页）：一个片名同时投递到所有启用的视频来源，
 * 结果以卡片展示，可按来源筛选、加入想看清单。本站只生成正版平台跳转链接，
 * 不抓取、不解析、不托管任何视频内容。
 */
const sourceFilter = ref('all');
const sourceSearched = ref(false);
const sourceHits = computed(() => customVideoSources.value.map((s) => ({
  id: s.id, name: s.name, icon: s.icon, url: s.url,
})));
const visibleSourceHits = computed(() =>
  sourceFilter.value === 'all' ? sourceHits.value : sourceHits.value.filter((h) => h.id === sourceFilter.value));

function runSourceSearch() {
  sourceSearched.value = true;
  sourceFilter.value = 'all';
}
function openSourceHit(url: string) {
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
}

/** 想看清单：只存片名，不含任何播放地址或视频内容 */
const WANTED_KEY = 'video:wanted';
const wanted = ref<string[]>([]);
function isWanted(title: string) { return wanted.value.includes(title); }
function toggleWanted(title: string) {
  const q = title.trim();
  if (!q) return;
  wanted.value = wanted.value.includes(q)
    ? wanted.value.filter((t) => t !== q)
    : [...wanted.value, q];
  try { localStorage.setItem(WANTED_KEY, JSON.stringify(wanted.value)); } catch { /* 隐私模式忽略 */ }
}
function loadWanted() {
  try {
    const raw = localStorage.getItem(WANTED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    wanted.value = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 200) : [];
  } catch { wanted.value = []; }
}

const route = useRoute();
const router = useRouter();

/** 左侧频道分组：发现 / 播放器 / 站外平台 / 资源站（站外平台与资源站拆开，各成一组） */
const GROUPS: { key: string; label: string }[] = [
  { key: 'discover', label: '发现' },
  { key: 'play', label: '播放' },
  { key: 'outside', label: '站外' },
  { key: 'resource', label: '资源站' },
];

/** 桌面端频道栏默认收窄为图标条，给右侧内容让出宽度；点顶部按钮可展开 */
const sidebarCollapsed = ref(true);

/**
 * 展开态下的分组手风琴：空串表示全展开；点击某项后只留该组展开，
 * 再点该组标题则恢复全展开。纯展示交互，不改变任何数据来源与跳转逻辑。
 */
const activeGroup = ref('');
function isGroupExpanded(key: string): boolean {
  return activeGroup.value === '' || activeGroup.value === key;
}
function toggleGroup(key: string) {
  activeGroup.value = activeGroup.value === key ? '' : key;
}

const activePlatform = ref<VideoPlatformKey>(DEFAULT_PLATFORM);
const platform = computed(() => getPlatform(activePlatform.value));
const linkInput = ref('');
const linkError = ref('');

function platformsIn(group: string): VideoPlatform[] {
  return VIDEO_PLATFORMS.filter((p) => p.group === group);
}

/** 站外分组里的资源站：2 个樱花站 + 19 个聚合资源站，与平台入口互斥选中 */
const catalogSources = ref<CatalogSource[]>([]);
const catalogProviders = ref<CatalogProvider[]>([]);
const activeResourceKey = ref('');
const resourceEntries = computed<CatalogResource[]>(() => [
  ...catalogSources.value.map((s) => ({
    key: `sakura:${s.id}`, type: 'sakura' as const, id: s.id, label: s.label, home: s.home, categories: s.categories,
  })),
  ...catalogProviders.value.map((p) => ({
    key: `aggregate:${p.id}`, type: 'aggregate' as const, id: p.id, label: p.label, home: p.home, categories: [],
  })),
]);
const activeResource = computed(() => resourceEntries.value.find((r) => r.key === activeResourceKey.value) ?? null);

function resourceIcon(type: CatalogResource['type']): string {
  return type === 'sakura' ? 'spark' : 'database';
}
function resourceTone(type: CatalogResource['type']): string {
  return type === 'sakura' ? 'from-pink-500 to-rose-600' : 'from-emerald-500 to-teal-600';
}
function resourceTagline(type: CatalogResource['type']): string {
  return type === 'sakura' ? '樱花动漫目录 · 本站观看' : '资源站目录 · 本站观看';
}

/** 影视资料频道：只展示公开元数据，不加载任何片源 */
const shows = ref<ShowItem[]>([]);
const showsLoading = ref(false);
const showsError = ref('');
const showQueryInput = ref('');
const showKeyword = ref('');
const activeShow = ref<ShowItem | null>(null);
const showDetail = ref<ShowDetail | null>(null);
const showDetailLoading = ref(false);
const showDetailError = ref('');

async function loadShows() {
  showsLoading.value = true;
  showsError.value = '';
  activeShowGenre.value = '';
  try {
    shows.value = showKeyword.value
      ? await searchShows(showKeyword.value)
      : await getShowHighlights();
  } catch {
    shows.value = [];
    showsError.value = '影视资料暂时不可用，请稍后重试';
  } finally {
    showsLoading.value = false;
  }
}

function doShowSearch() {
  showKeyword.value = showQueryInput.value.trim();
  loadShows();
}

function clearShowSearch() {
  showQueryInput.value = '';
  showKeyword.value = '';
  loadShows();
}

async function openShow(item: ShowItem) {
  activeShow.value = item;
  showDetail.value = null;
  showDetailError.value = '';
  showDetailLoading.value = true;
  try {
    showDetail.value = await getShowDetail(item.id);
  } catch {
    showDetailError.value = '详情加载失败，请稍后再试';
  } finally {
    showDetailLoading.value = false;
  }
}

function closeShow() {
  activeShow.value = null;
  showDetail.value = null;
  showDetailError.value = '';
}

/** TVMaze 只提供英文分类与状态，展示层做一层中文映射，未收录的保留原文 */
const GENRE_LABELS: Record<string, string> = {
  Action: '动作',
  Adventure: '冒险',
  Animation: '动画',
  Comedy: '喜剧',
  Crime: '犯罪',
  Documentary: '纪录',
  Drama: '剧情',
  Family: '家庭',
  Fantasy: '奇幻',
  Food: '美食',
  History: '历史',
  Horror: '恐怖',
  Legal: '律政',
  Medical: '医疗',
  Music: '音乐',
  Mystery: '悬疑',
  Nature: '自然',
  Reality: '真人秀',
  Romance: '爱情',
  'Science-Fiction': '科幻',
  Sports: '体育',
  Supernatural: '超自然',
  'Talk Show': '脱口秀',
  Thriller: '惊悚',
  Travel: '旅行',
  War: '战争',
  Western: '西部',
};

const STATUS_LABELS: Record<string, string> = {
  Running: '连载中',
  Ended: '已完结',
  'To Be Determined': '待定',
  'In Development': '制作中',
};

function genreLabel(genre: string) {
  return GENRE_LABELS[genre] ?? genre;
}

function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status;
}

/**
 * 影视资料频道的题材分类（对齐小说页的「分类胶囊」交互）：
 * 从当前载入剧集的 genres 汇总出可选题材，点击后本地筛选，不再发额外请求。
 */
const activeShowGenre = ref('');
const showGenres = computed(() => {
  const counts = new Map<string, number>();
  for (const s of shows.value) {
    for (const g of s.genres || []) counts.set(g, (counts.get(g) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([key, count]) => ({ key, label: genreLabel(key), count }));
});
const visibleShows = computed(() =>
  activeShowGenre.value ? shows.value.filter((s) => (s.genres || []).includes(activeShowGenre.value)) : shows.value);

function selectShowGenre(key: string) {
  activeShowGenre.value = activeShowGenre.value === key ? '' : key;
}
function resetShowGenres() {
  activeShowGenre.value = '';
}

/** 频道切换统一入口：写内存 + 记住选择 + 同步到地址栏（方便直接分享某个频道） */
function applyPlatform(key: VideoPlatformKey) {
  activePlatform.value = key;
  linkInput.value = '';
  linkError.value = '';
  try { sessionStorage.setItem('video:platform', key); } catch { /* 隐私模式忽略 */ }
  if (key === 'tvmaze' && !shows.value.length && !showsLoading.value) loadShows();
}

/** 选中资源站时清空平台选中态；再点一次同一项可回到频道列表 */
function selectResource(resource: CatalogResource) {
  const next = activeResourceKey.value === resource.key ? '' : resource.key;
  activeResourceKey.value = next;
  try { sessionStorage.setItem('video:resource', next); } catch { /* 隐私模式忽略 */ }
  if (next) {
    activePlatform.value = DEFAULT_PLATFORM;
    linkInput.value = '';
    linkError.value = '';
  } else {
    // 取消资源站时回到地址栏指向的频道，避免 URL 与内容不一致
    const fromQuery = String(route.query.c || '') as VideoPlatformKey;
    if (VIDEO_PLATFORMS.some((p) => p.key === fromQuery)) applyPlatform(fromQuery);
  }
}

function switchPlatform(key: VideoPlatformKey) {
  const leavingResource = Boolean(activeResourceKey.value);
  if (key !== activePlatform.value || leavingResource) {
    applyPlatform(key);
    if (leavingResource) {
      activeResourceKey.value = '';
      try { sessionStorage.setItem('video:resource', ''); } catch { /* 隐私模式忽略 */ }
    }
  }
  if (route.query.c !== key) router.replace({ query: { ...route.query, c: key } });
}

// 浏览器前进/后退时跟着地址栏走；地址栏带 c 时以频道为准，退出资源站
watch(
  () => route.query.c,
  (v) => {
    const key = String(v || '') as VideoPlatformKey;
    if (key && VIDEO_PLATFORMS.some((p) => p.key === key) && (key !== activePlatform.value || activeResourceKey.value)) {
      activeResourceKey.value = '';
      applyPlatform(key);
    }
  },
);

function openExternal() {
  linkError.value = '';
  const parsed = parseExternalVideo(activePlatform.value, linkInput.value);
  if (!parsed) {
    linkError.value =
      activePlatform.value === 'bilibili'
        ? '没识别到 BV 号或 av 号，试试粘贴完整视频链接'
        :       activePlatform.value === 'youtube'
          ? '没识别到视频 ID，试试 youtu.be 链接或 11 位 ID'
          : activePlatform.value === 'direct'
            ? '请粘贴以 http:// 或 https:// 开头的视频直链'
            : activePlatform.value === 'webparse'
              ? '请粘贴以 http:// 或 https:// 开头的播放页或剧集目录页网址'
              : '请输入内容后再继续';
    return;
  }
  router.push({
    name: 'video-watch',
    params: { id: parsed.videoId },
    query: {
      source: activePlatform.value,
      title: parsed.title,
      author: parsed.author,
      url: parsed.sourceUrl,
      ...(parsed.embedUrl ? { embed: parsed.embedUrl } : {}),
    },
  });
}

function openOfficial(kind: 'home' | 'search') {
  const target = kind === 'home' ? platform.value.home : platform.value.searchUrl(linkInput.value.trim());
  if (target) window.open(target, '_blank', 'noopener,noreferrer');
}

/** Alt+1~9 快速切频道，顺序与左侧导航一致；输入框内不拦截 */
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && activeShow.value) {
    closeShow();
    return;
  }
  const target = e.target as HTMLElement | null;
  if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
  if (!e.altKey || e.ctrlKey || e.metaKey) return;
  const n = Number(e.key);
  if (n >= 1 && n <= Math.min(9, VIDEO_PLATFORMS.length)) {
    e.preventDefault();
    switchPlatform(VIDEO_PLATFORMS[n - 1].key);
  }
}

const keywordInput = ref('');
const keyword = ref('');
const activeCategory = ref('');
const sort = ref('-views');
const categories = ref<VideoCategory[]>([]);
const videos = ref<VideoItem[]>([]);
const ranking = ref<VideoItem[]>([]);
const loading = ref(true);
const error = ref('');

const SORT_OPTIONS = [
  { value: '-views', label: '播放最多' },
  { value: '-publishedAt', label: '最新发布' },
  { value: '-likes', label: '点赞最多' },
];

const heading = computed(() => {
  if (keyword.value) return `“${keyword.value}” 的搜索结果`;
  const c = categories.value.find((x) => x.key === activeCategory.value);
  return c ? `${c.label} · 热门视频` : '今日推荐';
});

function formatViews(n: number) {
  if (n >= 100000000) return `${(n / 100000000).toFixed(1)}亿`;
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return String(n);
}

function formatDuration(sec: number) {
  if (!sec) return '--:--';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const q = keyword.value;
    if (q) {
      videos.value = await searchVideos(q, sort.value);
    } else {
      const category = categories.value.find((x) => x.key === activeCategory.value);
      videos.value = category
        ? await searchVideos(category.keyword, sort.value)
        : await getVideoRanking();
    }
  } catch {
    videos.value = [];
    error.value = '视频接口暂时不可用，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function doSearch() {
  keyword.value = keywordInput.value.trim();
  activeCategory.value = '';
  load();
}

function selectCategory(key: string) {
  activeCategory.value = activeCategory.value === key ? '' : key;
  keyword.value = '';
  keywordInput.value = '';
  load();
}

function open(video: VideoItem) {
  sessionStorage.setItem('video:last', JSON.stringify(video));
  router.push({ name: 'video-watch', params: { id: video.id }, query: { host: video.host } });
}

onMounted(async () => {
  loadWanted();
  const fromQuery = String(route.query.c || '') as VideoPlatformKey;
  const hasQueryChannel = Boolean(fromQuery) && VIDEO_PLATFORMS.some((p) => p.key === fromQuery);
  try {
    const saved = sessionStorage.getItem('video:platform') as VideoPlatformKey | null;
    if (hasQueryChannel) activePlatform.value = fromQuery;
    else if (saved && VIDEO_PLATFORMS.some((p) => p.key === saved)) activePlatform.value = saved;
  } catch {
    if (hasQueryChannel) activePlatform.value = fromQuery;
  }
  window.addEventListener('keydown', onKeydown);
  if (activePlatform.value === 'tvmaze') loadShows();
  try {
    categories.value = await getVideoCategories();
  } catch {
    categories.value = [];
  }
  try {
    ranking.value = await getVideoRanking();
  } catch {
    ranking.value = [];
  }
  // 资源站列表与 sessionStorage 恢复：地址栏带 c 时以频道为准
  try {
    const [sourceList, providerList] = await Promise.all([getCatalogSources(), getCatalogProviders()]);
    catalogSources.value = sourceList;
    catalogProviders.value = providerList;
    if (!hasQueryChannel) {
      const savedResource = sessionStorage.getItem('video:resource') || '';
      if (savedResource && resourceEntries.value.some((r) => r.key === savedResource)) {
        activeResourceKey.value = savedResource;
        activePlatform.value = DEFAULT_PLATFORM;
      }
    }
  } catch {
    catalogSources.value = [];
    catalogProviders.value = [];
  }
  await load();
});

onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-28">
    <!-- 页头 -->
    <header v-reveal class="border-b border-slate-200/70 pb-7 dark:border-slate-700/60">
      <p class="text-[11px] font-semibold uppercase tracking-[0.35em] ui-text-accent">Video Station</p>
      <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-5xl">
        视频<span class="text-gradient">研究所</span>
      </h1>
      <p class="mt-3 max-w-2xl text-sm leading-7 text-slate-600 dark:text-slate-400">
        开放视频、院线电影、影视资料、影评、官方播放器与片源直连，同一个页面里从左栏切换，弹幕与评论都留在本站。
      </p>
      <RouterLink to="/shortdrama" class="mt-4 inline-flex items-center gap-2 rounded-full ui-bg-accent-soft ui-text-accent px-3.5 py-1.5 text-xs font-medium transition-transform hover:-translate-y-0.5">
        <AppIcon name="zap" class="size-3.5" />
        找短剧？去短剧剧场 →
      </RouterLink>
    </header>

    <div
      class="mt-7 grid grid-cols-[minmax(0,1fr)] gap-6 lg:gap-9"
      :class="sidebarCollapsed ? 'lg:grid-cols-[68px_minmax(0,1fr)]' : 'lg:grid-cols-[248px_minmax(0,1fr)]'"
    >
      <!-- 左栏频道导航 -->
      <aside class="lg:sticky lg:top-24 lg:self-start">
        <!-- 移动端：横向滑动卡片 -->
        <div class="-mx-5 min-w-0 overflow-x-auto px-5 pb-1 lg:hidden">
          <div class="flex gap-2">
            <button
              v-for="p in VIDEO_PLATFORMS"
              :key="p.key"
              type="button"
              class="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition-all"
              :class="!activeResourceKey && activePlatform === p.key
                ? 'bg-gradient-to-br text-white shadow-md ' + p.tone
                : 'bg-white/80 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:ring-slate-700'"
              @click="switchPlatform(p.key)"
            >
              <AppIcon :name="p.icon" class="size-4 shrink-0" />
              {{ p.label }}
            </button>
            <span class="shrink-0 self-center px-1 text-[10px] uppercase tracking-widest text-slate-400">资源站</span>
            <button
              v-for="r in resourceEntries"
              :key="r.key"
              type="button"
              class="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition-all"
              :class="activeResourceKey === r.key
                ? 'bg-gradient-to-br text-white shadow-md ' + resourceTone(r.type)
                : 'bg-white/80 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:ring-slate-700'"
              @click="selectResource(r)"
            >
              <AppIcon :name="resourceIcon(r.type)" class="size-4 shrink-0" />
              {{ r.label }}
            </button>
          </div>
        </div>

        <!-- 桌面端：分组竖排；默认收窄为图标条，点顶部按钮展开 -->
        <nav class="hidden lg:block">
          <div class="flex items-center justify-between px-1">
            <p v-if="!sidebarCollapsed" class="px-2 text-[10px] font-semibold uppercase tracking-[0.32em] text-slate-400">Channels</p>
            <button
              type="button"
              class="grid size-9 shrink-0 place-items-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-[rgb(var(--accent-1-rgb))] dark:hover:bg-slate-800"
              :class="sidebarCollapsed ? 'mx-auto' : ''"
              :aria-label="sidebarCollapsed ? '展开频道栏' : '收起频道栏'"
              :title="sidebarCollapsed ? '展开频道栏' : '收起频道栏'"
              @click="sidebarCollapsed = !sidebarCollapsed"
            >
              <AppIcon :name="sidebarCollapsed ? 'menu' : 'x'" class="size-4" />
            </button>
          </div>
          <div v-for="(g, gi) in GROUPS" :key="g.key" :class="gi === 0 ? 'mt-3' : 'mt-6'">
            <button
              v-if="!sidebarCollapsed"
              type="button"
              class="flex w-full items-center gap-1.5 rounded-lg px-3 py-1 text-left text-[10px] tracking-[0.22em] transition-colors hover:text-[rgb(var(--accent-1-rgb))]"
              :class="activeGroup === g.key ? 'text-[rgb(var(--accent-1-rgb))]' : 'text-slate-400/70'"
              :aria-label="`${isGroupExpanded(g.key) ? '折叠' : '展开'}${g.label}分组`"
              @click="toggleGroup(g.key)"
            >
              <span>{{ g.label }}</span>
              <AppIcon :name="isGroupExpanded(g.key) ? 'minimize' : 'plus'" class="size-3" />
            </button>
            <div v-show="sidebarCollapsed || isGroupExpanded(g.key)" class="mt-2 space-y-1">
              <button
                v-for="p in platformsIn(g.key)"
                :key="p.key"
                type="button"
                :title="p.label"
                class="group relative flex w-full items-center rounded-2xl py-2.5 text-left transition-all duration-200"
                :class="[
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 pl-3 pr-2.5',
                  !activeResourceKey && activePlatform === p.key
                    ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))]/12 to-transparent'
                    : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60',
                ]"
                @click="switchPlatform(p.key); activeGroup = g.key"
              >
                <span
                  class="absolute left-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-full bg-gradient-to-b from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] transition-opacity"
                  :class="!activeResourceKey && activePlatform === p.key ? 'opacity-100' : 'opacity-0'"
                />
                <span
                  class="grid size-9 shrink-0 place-items-center rounded-xl transition-all"
                  :class="!activeResourceKey && activePlatform === p.key
                    ? 'bg-gradient-to-br text-white shadow-sm ' + p.tone
                    : 'bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-[rgb(var(--accent-1-rgb))] group-hover:shadow-sm dark:bg-slate-800 dark:text-slate-400'"
                >
                  <AppIcon :name="p.icon" class="size-4" />
                </span>
                <span v-if="!sidebarCollapsed" class="min-w-0 flex-1">
                  <span
                    class="block truncate text-[13px] font-medium leading-tight"
                    :class="!activeResourceKey && activePlatform === p.key
                      ? 'text-[rgb(var(--accent-1-rgb))]'
                      : 'text-slate-700 dark:text-slate-200'"
                  >{{ p.label }}</span>
                  <span class="mt-0.5 block truncate text-[10.5px] leading-tight text-slate-400">{{ p.tagline }}</span>
                </span>
              </button>
              <template v-if="g.key === 'resource'">
                <div class="max-h-72 space-y-1 overflow-y-auto pr-1">
                  <button
                    v-for="r in resourceEntries"
                    :key="r.key"
                    type="button"
                    :title="r.label"
                    class="group relative flex w-full items-center rounded-2xl py-2 text-left transition-all duration-200"
                    :class="[
                      sidebarCollapsed ? 'justify-center px-2' : 'gap-3 pl-3 pr-2.5',
                      activeResourceKey === r.key
                        ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))]/12 to-transparent'
                        : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60',
                    ]"
                    @click="selectResource(r); activeGroup = g.key"
                  >
                    <span
                      class="absolute left-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-full bg-gradient-to-b from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] transition-opacity"
                      :class="activeResourceKey === r.key ? 'opacity-100' : 'opacity-0'"
                    />
                    <span
                      class="grid size-9 shrink-0 place-items-center rounded-xl transition-all"
                      :class="activeResourceKey === r.key
                        ? 'bg-gradient-to-br text-white shadow-sm ' + resourceTone(r.type)
                        : 'bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-[rgb(var(--accent-1-rgb))] group-hover:shadow-sm dark:bg-slate-800 dark:text-slate-400'"
                    >
                      <AppIcon :name="resourceIcon(r.type)" class="size-4" />
                    </span>
                    <span v-if="!sidebarCollapsed" class="min-w-0 flex-1">
                      <span
                        class="block truncate text-[13px] font-medium leading-tight"
                        :class="activeResourceKey === r.key
                          ? 'text-[rgb(var(--accent-1-rgb))]'
                          : 'text-slate-700 dark:text-slate-200'"
                      >{{ r.label }}</span>
                      <span class="mt-0.5 block truncate text-[10.5px] leading-tight text-slate-400">{{ resourceTagline(r.type) }}</span>
                    </span>
                  </button>
                </div>
              </template>
            </div>
          </div>
        </nav>

        <div v-if="!sidebarCollapsed" class="mt-6 hidden rounded-2xl border border-slate-200/70 bg-white/50 p-3 text-[11px] leading-relaxed text-slate-500 lg:block dark:border-slate-700/70 dark:bg-slate-900/30 dark:text-slate-400">
          <span class="flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
            <AppIcon name="circle-dot" class="size-3.5" />
            当前频道
          </span>
          <p class="mt-1.5">{{ activeResource ? '资源站目录：点击卡片在本站弹窗内嵌观看来源详情页，不解析片源。' : platform.hint }}</p>
          <p class="mt-2 text-[10px] text-slate-400">Alt + 1~9 可快速切换</p>
        </div>
      </aside>

      <!-- 右栏频道内容 -->
      <main class="min-w-0">
        <div
          v-if="!activeResource"
          class="flex items-start justify-between gap-3 border-b border-slate-200/70 pb-4 dark:border-slate-700/60"
        >
          <div class="min-w-0">
            <p class="text-[10px] font-semibold uppercase tracking-[0.28em] text-slate-400">{{ platform.short }}</p>
            <h2 class="mt-1.5 text-xl font-bold text-slate-900 dark:text-white md:text-2xl">{{ platform.label }}</h2>
            <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{{ platform.hint }}</p>
          </div>
          <a
            v-if="platform.home"
            :href="platform.home"
            target="_blank"
            rel="noopener noreferrer"
            class="btn-ghost ui-btn--sm shrink-0"
          >
            <AppIcon name="external" class="size-3.5" />
            官网
          </a>
        </div>

        <!-- 选中资源站：只显示该源的目录；否则显示频道内容 -->
        <ResourceCatalogPanel v-if="activeResource" :resource="activeResource" />

        <!-- 开放视频：搜索 + 分类 + 列表 + 排行 -->
        <template v-if="!activeResource && platform.key === 'peertube'">
          <form class="mt-5 flex gap-2" @submit.prevent="doSearch">
            <input
              v-model="keywordInput"
              class="ui-field ui-field--lg min-w-0 flex-1"
              type="search"
              maxlength="60"
              placeholder="搜索视频：travel、music、cat…"
              aria-label="搜索视频"
            />
            <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-2">
              <AppIcon name="search" class="size-4" />
              搜索
            </button>
          </form>

          <div class="mt-4 flex flex-wrap items-center gap-2">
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
              {{ c.label }}
            </button>
            <button
              v-if="keyword"
              type="button"
              class="rounded-full bg-[rgb(var(--accent-1-rgb))]/15 px-3 py-1.5 text-xs text-[rgb(var(--accent-1-rgb))] ring-1 ring-[rgb(var(--accent-1-rgb))]"
              @click="keyword = ''; keywordInput = ''; load()"
            >
              清除搜索 · {{ keyword }}
            </button>
            <select v-model="sort" class="ui-field ml-auto w-auto text-xs" aria-label="排序方式" @change="load">
              <option v-for="o in SORT_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </div>

          <div class="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_270px]">
            <div>
              <div class="mb-4 flex items-baseline justify-between gap-3">
                <h3 class="text-base font-semibold text-slate-900 dark:text-white">{{ heading }}</h3>
                <span v-if="!loading && !error" class="text-xs text-slate-400">{{ videos.length }} 个视频</span>
              </div>

              <div v-if="loading" class="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                <div v-for="i in 6" :key="i" class="animate-pulse overflow-hidden rounded-2xl bg-slate-200/60 dark:bg-slate-800/60">
                  <div class="aspect-video" />
                  <div class="space-y-2 p-3">
                    <div class="h-3 w-4/5 rounded bg-slate-300/70 dark:bg-slate-700" />
                    <div class="h-2.5 w-1/2 rounded bg-slate-300/50 dark:bg-slate-700" />
                  </div>
                </div>
              </div>

              <div
                v-else-if="error"
                class="glass flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                <AppIcon name="alert-circle" class="size-7 text-rose-400" />
                {{ error }}
                <button type="button" class="btn-ghost" @click="load">
                  <AppIcon name="refresh-cw" class="size-4" />
                  重新加载
                </button>
              </div>

              <div
                v-else-if="!videos.length"
                class="glass flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                <AppIcon name="search" class="size-7" />
                没有找到相关视频，换个关键词试试
              </div>

              <div v-else class="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                <article
                  v-for="v in videos"
                  :key="v.id"
                  v-reveal
                  class="glass group cursor-pointer overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
                  @click="open(v)"
                >
                  <div class="relative aspect-video overflow-hidden bg-slate-200 dark:bg-slate-800">
                    <GeneratedCover :seed="v.id" :title="v.title" :image="v.cover" variant="wide" icon="" />
                    <div class="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
                      <span class="grid size-12 place-items-center rounded-full bg-white/85 shadow-lg dark:bg-slate-900/85">
                        <AppIcon name="play" class="size-5 text-[rgb(var(--accent-1-rgb))]" />
                      </span>
                    </div>
                    <button
                      type="button"
                      class="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/60 text-white shadow transition-colors hover:bg-black/80"
                      :title="hasFav('video', v.id) ? '取消收藏' : '收藏到我的收藏'"
                      @click.stop="toggleFav('video', { id: v.id, title: v.title, subtitle: v.author, cover: v.cover, path: `/video/watch/${encodeURIComponent(v.id)}` })"
                    >
                      <AppIcon name="star" class="size-4" :class="hasFav('video', v.id) ? 'text-amber-300' : ''" />
                    </button>
                    <span class="absolute bottom-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium text-white">
                      {{ formatDuration(v.duration) }}
                    </span>
                  </div>
                  <div class="p-3">
                    <h4 class="line-clamp-2 min-h-10 text-sm font-semibold leading-snug text-slate-800 dark:text-slate-100">
                      {{ v.title }}
                    </h4>
                    <div class="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span class="flex min-w-0 items-center gap-1.5">
                        <img v-if="v.avatar" :src="v.avatar" :alt="v.author" class="size-5 shrink-0 rounded-full object-cover" />
                        <AppIcon v-else name="user" class="size-4 shrink-0" />
                        <span class="truncate">{{ v.author }}</span>
                      </span>
                      <span class="flex shrink-0 items-center gap-1">
                        <AppIcon name="eye" class="size-3.5" />
                        {{ formatViews(v.views) }}
                      </span>
                    </div>
                    <p v-if="v.publishedAt" class="mt-1.5 text-[10px] text-slate-400">
                      {{ v.publishedAt.slice(0, 10) }}
                    </p>
                  </div>
                </article>
              </div>
            </div>

            <!-- 排行榜 -->
            <aside class="hidden xl:block">
              <div class="glass sticky top-24 rounded-2xl p-4">
                <div class="mb-3 flex items-center gap-2">
                  <AppIcon name="chart" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
                  <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">热门排行</h3>
                </div>
                <div v-if="ranking.length" class="space-y-1">
                  <button
                    v-for="(v, i) in ranking.slice(0, 10)"
                    :key="v.id"
                    type="button"
                    class="flex w-full items-center gap-2 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
                    @click="open(v)"
                  >
                    <span
                      class="w-5 shrink-0 text-center text-sm font-bold"
                      :class="i < 3 ? 'text-rose-500' : 'text-slate-400'"
                    >{{ i + 1 }}</span>
                    <div class="size-11 shrink-0 overflow-hidden rounded-lg">
                      <GeneratedCover :seed="v.id" :title="v.title" :image="v.cover" variant="wide" icon="" :show-title="false" />
                    </div>
                    <span class="min-w-0 flex-1">
                      <span class="line-clamp-2 text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-200">{{ v.title }}</span>
                      <span class="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                        <AppIcon name="eye" class="size-3" />{{ formatViews(v.views) }}
                      </span>
                    </span>
                  </button>
                </div>
                <p v-else class="py-6 text-center text-xs text-slate-400">排行榜加载中或暂不可用</p>
              </div>
            </aside>
          </div>
        </template>

        <!-- 院线电影：热映 / 待映 / 搜索 -->
        <CinemaSection v-else-if="!activeResource && platform.key === 'maoyan'" class="mt-6" />

        <!-- 影视资料：TVMaze 公开元数据 -->
        <template v-else-if="!activeResource && platform.key === 'tvmaze'">
          <form class="mt-5 flex gap-2" @submit.prevent="doShowSearch">
            <input
              v-model="showQueryInput"
              class="ui-field ui-field--lg min-w-0 flex-1"
              type="search"
              maxlength="60"
              placeholder="搜索剧名：Dark、The Bear…"
              aria-label="搜索影视资料"
            />
            <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-2">
              <AppIcon name="search" class="size-4" />
              搜索
            </button>
          </form>

          <div class="mt-6 flex items-baseline justify-between gap-3">
            <h3 class="text-base font-semibold text-slate-900 dark:text-white">
              {{ showKeyword ? `“${showKeyword}” 的搜索结果` : '本周播出 · 高分剧集' }}
            </h3>
            <div class="flex items-center gap-3">
              <button
                v-if="showKeyword"
                type="button"
                class="rounded-full bg-[rgb(var(--accent-1-rgb))]/15 px-3 py-1 text-xs text-[rgb(var(--accent-1-rgb))] ring-1 ring-[rgb(var(--accent-1-rgb))]"
                @click="clearShowSearch"
              >
                返回本周播出
              </button>
              <span v-if="!showsLoading && !showsError" class="text-xs text-slate-400">{{ visibleShows.length }} 部</span>
            </div>
          </div>

          <!-- 题材分类胶囊：按当前载入剧集的题材本地筛选 -->
          <div v-if="showGenres.length && !showsLoading && !showsError" class="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              class="rounded-full px-3 py-1.5 text-xs font-medium transition-all"
              :class="!activeShowGenre
                ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
                : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
              @click="resetShowGenres"
            >全部 <span class="opacity-60">{{ shows.length }}</span></button>
            <button
              v-for="g in showGenres"
              :key="g.key"
              type="button"
              class="rounded-full px-3 py-1.5 text-xs font-medium transition-all"
              :class="activeShowGenre === g.key
                ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
                : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
              @click="selectShowGenre(g.key)"
            >{{ g.label }} <span class="opacity-60">{{ g.count }}</span></button>
          </div>

          <div v-if="showsLoading" class="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            <div v-for="i in 8" :key="i" class="animate-pulse overflow-hidden rounded-2xl bg-slate-200/60 dark:bg-slate-800/60">
              <div class="aspect-[2/3]" />
              <div class="space-y-2 p-3">
                <div class="h-3 w-4/5 rounded bg-slate-300/70 dark:bg-slate-700" />
                <div class="h-2.5 w-1/2 rounded bg-slate-300/50 dark:bg-slate-700" />
              </div>
            </div>
          </div>

          <div
            v-else-if="showsError"
            class="glass mt-5 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
          >
            <AppIcon name="alert-circle" class="size-7 text-rose-400" />
            {{ showsError }}
            <button type="button" class="btn-ghost" @click="loadShows">
              <AppIcon name="refresh-cw" class="size-4" />
              重新加载
            </button>
          </div>

          <div
            v-else-if="!shows.length"
            class="glass mt-5 flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
          >
            <AppIcon name="film" class="size-7" />
            没有找到相关剧集，换个片名试试
          </div>

          <div v-else-if="!visibleShows.length" class="glass mt-5 flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400">
            <AppIcon name="film" class="size-7" />
            该题材下暂无剧集，点「全部」查看其他题材
          </div>

          <div v-else class="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            <article
              v-for="s in visibleShows"
              :key="s.id"
              v-reveal
              class="glass group cursor-pointer overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
              @click="openShow(s)"
            >
              <div class="relative aspect-[2/3] overflow-hidden bg-slate-200 dark:bg-slate-800">
                <GeneratedCover :seed="String(s.id)" :title="s.name" :image="s.image" variant="poster" :label="s.network" icon="film" />
                <span
                  v-if="s.rating"
                  class="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300"
                >
                  ★ {{ s.rating.toFixed(1) }}
                </span>
              </div>
              <div class="p-3">
                <h4 class="line-clamp-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {{ s.name }}
                </h4>
                <p class="mt-1 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {{ [s.year, s.network].filter(Boolean).join(' · ') || '资料待补充' }}
                </p>
                <p class="mt-1 line-clamp-1 text-[10px] text-slate-400">
                  {{ s.genres.map(genreLabel).join(' / ') }}
                </p>
              </div>
            </article>
          </div>
        </template>

        <!-- 一个影视：影评图文 -->
        <OneMovieSection v-else-if="!activeResource && platform.key === 'one'" class="mt-6" hide-header />

        <!-- 播放器 / 站外平台：官方入口 + 链接解析 + 本站弹幕评论房间 -->
        <section v-else-if="!activeResource" class="mt-6">
          <div class="glass rounded-2xl p-6 md:p-8">
            <div class="flex items-center gap-3">
              <span
                class="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white"
                :class="platform.tone"
              >
                <AppIcon :name="platform.icon" class="size-5" />
              </span>
              <div>
                <h3 class="text-lg font-semibold text-slate-900 dark:text-white">{{ platform.label }}</h3>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{{ platform.hint }}</p>
              </div>
            </div>

            <form class="mt-6 flex flex-col gap-2 sm:flex-row" @submit.prevent="openExternal">
              <input
                v-model="linkInput"
                class="ui-field ui-field--lg min-w-0 flex-1"
                type="text"
                :placeholder="platform.placeholder"
                :aria-label="`${platform.label} 链接或关键词`"
              />
              <button type="submit" class="btn-primary inline-flex shrink-0 items-center justify-center gap-2">
                <AppIcon name="play" class="size-4" />
                {{ platform.mode === 'embed' || platform.key === 'direct' || platform.key === 'webparse' ? '解析并播放' : '建弹幕房间' }}
              </button>
            </form>
            <p v-if="linkError" class="mt-2 text-xs text-rose-500">{{ linkError }}</p>

            <!-- 網頁解析有獨立前台頁：解析記錄、分集面板與播放器都更完整 -->
            <RouterLink
              v-if="platform.key === 'webparse'"
              to="/parse"
              class="mt-3 inline-flex items-center gap-1.5 rounded-full ui-bg-accent-soft px-3 py-1.5 text-[11px] font-medium ui-text-accent transition-transform hover:-translate-y-0.5"
            >
              <AppIcon name="external" class="size-3.5" />
              前往網頁解析獨立頁面（含解析記錄與分集面板）→
            </RouterLink>

            <div class="mt-5 flex flex-wrap gap-2 border-t border-slate-200 pt-5 dark:border-slate-700">
              <button type="button" class="btn-ghost ui-btn--sm" @click="openOfficial('home')">
                <AppIcon name="external" class="size-3.5" />
                打开{{ platform.label }}官网
              </button>
              <button
                v-if="platform.searchUrl(linkInput.trim())"
                type="button"
                class="btn-ghost ui-btn--sm"
                @click="openOfficial('search')"
              >
                <AppIcon name="search" class="size-3.5" />
                在官方搜索{{ linkInput.trim() ? `「${linkInput.trim().slice(0, 12)}」` : '' }}
              </button>
            </div>

            <p v-if="platform.mode === 'external'" class="mt-4 text-[11px] leading-relaxed text-slate-400">
              说明：该平台未提供公开嵌入播放，点「建弹幕房间」后会在本站生成独立弹幕与评论区，视频请通过官方入口观看。
            </p>

            <!-- 多来源搜索：一个片名同时投递到所有启用的视频来源，站点只做关键词替换与跳转 -->
            <div class="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700">
              <div class="flex items-center gap-2">
                <AppIcon name="link" class="size-4 ui-text-accent" />
                <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">多来源搜索</h3>
                <span class="text-[11px] text-slate-400">后台登记的 {{ sourceHits.length }} 个视频来源</span>
              </div>
              <p class="mt-1 text-[11px] leading-relaxed text-slate-400">
                输入片名一键投递到所有启用的来源，按平台筛选、加入想看清单；本站不抓取、不解析、不托管任何视频内容。
              </p>
              <form class="mt-3 flex gap-2" @submit.prevent="runSourceSearch">
                <input
                  v-model="customVideoQuery"
                  class="ui-field min-w-0 flex-1 px-3 py-2 text-sm"
                  type="search"
                  maxlength="80"
                  placeholder="输入片名，一键到各平台搜索"
                  aria-label="多来源搜索片名"
                />
                <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-1.5 px-3">
                  <AppIcon name="search" class="size-3.5" />
                  搜索来源
                </button>
              </form>

              <template v-if="sourceSearched">
                <p v-if="!sourceHits.length" class="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  还没有启用任何视频来源。请到后台「来源管理 → 视频源」添加正版平台入口。
                </p>
                <template v-else>
                  <div class="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
                    <button
                      v-for="f in [{ id: 'all', name: '全部来源' }, ...sourceHits]"
                      :key="f.id"
                      type="button"
                      class="rounded-full px-2.5 py-1 text-[10px] transition-colors"
                      :class="sourceFilter === f.id ? 'ui-bg-accent-soft ui-text-accent' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'"
                      @click="sourceFilter = f.id"
                    >{{ f.name }}</button>
                  </div>
                  <div class="mt-3 grid gap-2 sm:grid-cols-2">
                    <div
                      v-for="hit in visibleSourceHits"
                      :key="hit.id"
                      class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/60"
                    >
                      <AppIcon :name="hit.icon || 'external'" class="size-4 shrink-0 ui-text-accent" />
                      <button type="button" class="min-w-0 flex-1 text-left" @click="openSourceHit(hit.url)">
                        <span class="block truncate text-xs font-medium text-slate-800 dark:text-slate-100">{{ hit.name }}</span>
                        <span class="block truncate text-[10px] text-slate-400">搜索「{{ customVideoQuery.trim() }}」· 点击跳转官网 →</span>
                      </button>
                      <button
                        type="button"
                        class="btn-ghost ui-btn--xs shrink-0"
                        :title="isWanted(customVideoQuery.trim()) ? '已在想看清单' : '加入想看清单'"
                        @click="toggleWanted(customVideoQuery)"
                      >
                        <AppIcon :name="isWanted(customVideoQuery.trim()) ? 'check' : 'plus'" class="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <p v-if="wanted.length" class="mt-2 text-[10px] text-slate-400">想看清单 {{ wanted.length }} 部（仅存本机）</p>
                </template>
              </template>
            </div>
          </div>
        </section>
      </main>
    </div>

    <!-- 影视资料详情：全屏弹窗，ESC 或点遮罩关闭 -->
    <Teleport to="body">
      <Transition name="modal-fade">
        <div
          v-if="activeShow"
          class="modal-backdrop fixed inset-0 z-[80] overflow-y-auto p-3 sm:p-6"
          @click.self="closeShow"
        >
          <div class="modal-surface mx-auto my-4 w-full max-w-4xl overflow-hidden rounded-3xl">
            <div class="flex items-start justify-between gap-3 border-b border-slate-200 p-5 dark:border-slate-700">
              <div class="min-w-0">
                <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[rgb(var(--accent-1-rgb))]">
                  Show Profile
                </p>
                <h2 class="mt-1 truncate text-xl font-bold text-slate-900 dark:text-white">
                  {{ activeShow.name }}
                </h2>
                <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {{ [activeShow.year, activeShow.network, statusLabel(activeShow.status)].filter(Boolean).join(' · ') }}
                </p>
              </div>
              <button
                type="button"
                class="grid size-9 shrink-0 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="关闭"
                @click="closeShow"
              >
                <AppIcon name="close" class="size-4" />
              </button>
            </div>

            <div class="p-5 sm:p-6">
              <div v-if="showDetailLoading" class="grid gap-5 sm:grid-cols-[180px_1fr]">
                <div class="aspect-[2/3] animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
                <div class="space-y-3">
                  <div class="h-4 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div class="h-3 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div class="h-3 w-5/6 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div class="h-3 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>

              <p v-else-if="showDetailError" class="py-6 text-center text-sm text-rose-500">
                {{ showDetailError }}
              </p>

              <template v-else-if="showDetail">
                <div class="grid gap-5 sm:grid-cols-[180px_1fr]">
                  <div class="mx-auto w-40 shrink-0 sm:mx-0 sm:w-full">
                    <div class="relative aspect-[2/3] w-full overflow-hidden rounded-2xl shadow-lg">
                      <GeneratedCover :seed="String(showDetail.id)" :title="showDetail.name" :image="showDetail.imageLarge || showDetail.image" variant="poster" :label="showDetail.network" icon="film" />
                    </div>
                  </div>

                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span
                        v-if="showDetail.rating"
                        class="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-300"
                      >
                        ★ {{ showDetail.rating.toFixed(1) }}
                      </span>
                      <span
                        v-for="g in showDetail.genres"
                        :key="g"
                        class="rounded-full bg-[rgb(var(--accent-1-rgb))]/10 px-2.5 py-1 text-[11px] text-[rgb(var(--accent-1-rgb))]"
                      >
                        {{ genreLabel(g) }}
                      </span>
                      <span
                        v-if="showDetail.episodeCount"
                        class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                      >
                        共 {{ showDetail.episodeCount }} 集
                      </span>
                    </div>

                    <p class="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {{ showDetail.summary || '暂无简介。' }}
                    </p>

                    <dl class="mt-4 grid grid-cols-2 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <div v-if="showDetail.premiered">
                        <dt class="text-slate-400">首播</dt>
                        <dd>{{ showDetail.premiered }}</dd>
                      </div>
                      <div v-if="showDetail.runtime">
                        <dt class="text-slate-400">单集时长</dt>
                        <dd>{{ showDetail.runtime }} 分钟</dd>
                      </div>
                      <div v-if="showDetail.language">
                        <dt class="text-slate-400">语言</dt>
                        <dd>{{ showDetail.language }}</dd>
                      </div>
                      <div v-if="showDetail.network">
                        <dt class="text-slate-400">平台</dt>
                        <dd>{{ showDetail.network }}</dd>
                      </div>
                    </dl>

                    <div class="mt-5 flex flex-wrap gap-2">
                      <a
                        v-if="showDetail.officialSite"
                        :href="showDetail.officialSite"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-primary inline-flex items-center gap-1.5 ui-btn--sm"
                      >
                        <AppIcon name="external" class="size-3.5" />
                        官方观看
                      </a>
                      <a
                        v-if="showDetail.url"
                        :href="showDetail.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-ghost ui-btn--sm inline-flex items-center gap-1.5"
                      >
                        <AppIcon name="external" class="size-3.5" />
                        TVMaze 资料页
                      </a>
                    </div>
                    <p class="mt-2 text-[10px] text-slate-400">
                      本站不提供片源，观看请通过官方平台或正版渠道。
                    </p>
                  </div>
                </div>

                <div v-if="showDetail.cast.length" class="mt-7">
                  <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">主要演员</h3>
                  <div class="mt-3 flex gap-3 overflow-x-auto pb-2">
                    <div
                      v-for="c in showDetail.cast"
                      :key="`${c.name}-${c.character}`"
                      class="w-24 shrink-0 text-center"
                    >
                      <div class="mx-auto size-16 overflow-hidden rounded-full">
                        <GeneratedCover :seed="c.name" :title="c.name" :image="c.image" variant="wide" icon="" :show-title="false" />
                      </div>
                      <p class="mt-1.5 line-clamp-2 text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-200">{{ c.name }}</p>
                      <p class="line-clamp-1 text-[10px] text-slate-400">{{ c.character }}</p>
                    </div>
                  </div>
                </div>

                <div v-if="showDetail.seasons.length" class="mt-6">
                  <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">分季剧集</h3>
                  <div class="mt-3 space-y-2">
                    <details
                      v-for="(season, si) in showDetail.seasons"
                      :key="season.season"
                      class="rounded-2xl border border-slate-200/80 px-4 py-3 dark:border-slate-700"
                      :open="si === 0"
                    >
                      <summary class="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                        第 {{ season.season }} 季
                        <span class="ml-1 text-slate-400">· {{ season.episodes.length }} 集</span>
                      </summary>
                      <ul class="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                        <li
                          v-for="ep in season.episodes"
                          :key="ep.id"
                          class="flex items-baseline gap-3 py-2 text-[11px]"
                        >
                          <span class="w-8 shrink-0 text-slate-400">E{{ ep.number }}</span>
                          <span class="min-w-0 flex-1 text-slate-700 dark:text-slate-200">{{ ep.name || '未命名' }}</span>
                          <span class="shrink-0 text-slate-400">{{ ep.airdate }}</span>
                        </li>
                      </ul>
                    </details>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
