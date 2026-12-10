<script setup lang="ts">
/**
 * 单个资源站的目录面板：分类 + 搜索 + 目录卡片 + 详情弹窗（本站播放器）。
 * 只读取来源公开的元数据；卡片点开详情后由服务端解析详情页得到播放地址，用本站播放器播放。
 * 不执行任何书源规则；解析失败或来源受限时用「前往源站」兜底。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from '../ui/AppIcon.vue';
import {
  getCatalogPlayUrl,
  searchCatalog,
  type CatalogCategory,
  type CatalogItem,
  type CatalogPlayUrl,
  type CatalogResource,
} from '../../api/videoCatalog';
import type Hls from 'hls.js';

const props = defineProps<{ resource: CatalogResource }>();

const keyword = ref('');
const category = ref('');
const categories = ref<CatalogCategory[]>([...props.resource.categories]);
const items = ref<CatalogItem[]>([]);
const page = ref(1);
const totalPages = ref(0);
const hasMore = ref(false);
const loading = ref(false);
const error = ref('');
const searched = ref(false);
const nextSakuraSearchAt = ref(0);
const clock = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;
/** 资源站切换会让在途请求过期，用它丢弃过期响应 */
let requestSeq = 0;

const isSakura = computed(() => props.resource.type === 'sakura');
const sakuraWait = computed(() => Math.max(0, Math.ceil((nextSakuraSearchAt.value - clock.value) / 1000)));
const throttled = computed(() => isSakura.value && !!keyword.value.trim() && sakuraWait.value > 0);
const canSearch = computed(() => !loading.value && !throttled.value);

/** 外链只接受 http(s)，杜绝 javascript:/data: 等注入型地址 */
function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function onImageError(event: Event) {
  (event.target as HTMLImageElement).style.visibility = 'hidden';
}

/** 详情弹窗 + 本站播放：点卡片 → 服务端解析来源详情页 → 本站 video/hls 播放 */
const activeItem = ref<CatalogItem | null>(null);
const playInfo = ref<CatalogPlayUrl | null>(null);
const playLoading = ref(false);
const playError = ref('');
const activeEpisode = ref(0);
const playerEl = ref<HTMLVideoElement | null>(null);
let hlsInstance: InstanceType<typeof Hls> | null = null;
let playSeq = 0;

function destroyPlayer() {
  hlsInstance?.destroy();
  hlsInstance = null;
  if (playerEl.value) {
    playerEl.value.removeAttribute('src');
    playerEl.value.load();
  }
}

/** 用解析出的地址挂播放器：m3u8 走 hls.js，mp4 直接喂 video */
async function attachPlayer(url: string, type: CatalogPlayUrl['type']) {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const el = playerEl.value;
  if (!el) return;
  if (type === 'm3u8' && /\.m3u8(?:[?#]|$)/i.test(url)) {
    try {
      const { default: HlsCtor } = await import('hls.js');
      if (HlsCtor.isSupported()) {
        hlsInstance = new HlsCtor({ enableWorker: true, lowLatencyMode: false });
        hlsInstance.loadSource(url);
        hlsInstance.attachMedia(el);
        hlsInstance.on(HlsCtor.Events.ERROR, (_evt, data) => {
          if (data?.fatal) {
            playError.value = '播放加载失败，来源 CDN 可能限制了访问；可点「前往源站观看」';
            hlsInstance?.destroy();
            hlsInstance = null;
          }
        });
        return;
      }
    } catch { /* hls.js 加载失败则退回原生 src */ }
  }
  el.src = url;
}

async function loadPlayUrl(item: CatalogItem, episodeIndex = 0) {
  const seq = ++playSeq;
  destroyPlayer();
  playInfo.value = null;
  playError.value = '';
  playLoading.value = true;
  activeEpisode.value = episodeIndex;
  if (!isHttpUrl(item.detailUrl)) {
    playLoading.value = false;
    playError.value = '来源详情地址无效';
    return;
  }
  try {
    const info = await getCatalogPlayUrl(item.detailUrl);
    if (seq !== playSeq) return;
    playInfo.value = info;
    // 选中的分集若有独立播放页，重新解析该集地址
    const ep = info.episodes[episodeIndex];
    let mediaUrl = info.url;
    if (ep && episodeIndex > 0 && isHttpUrl(ep.url)) {
      try {
        const epInfo = await getCatalogPlayUrl(ep.url);
        if (seq !== playSeq) return;
        mediaUrl = epInfo.url;
        playInfo.value = { ...info, url: epInfo.url, type: epInfo.type };
      } catch { /* 分集解析失败则用主地址 */ }
    }
    await attachPlayer(mediaUrl, playInfo.value.type);
  } catch (e) {
    if (seq !== playSeq) return;
    const err = e as { response?: { data?: { error?: string } }; message?: string };
    playError.value = err.response?.data?.error || err.message || '播放地址解析失败';
  } finally {
    if (seq === playSeq) playLoading.value = false;
  }
}

function openDetail(item: CatalogItem) {
  activeItem.value = item;
  void loadPlayUrl(item, 0);
}
function closeDetail() {
  activeItem.value = null;
  playSeq += 1;
  destroyPlayer();
  playInfo.value = null;
  playError.value = '';
  playLoading.value = false;
}
function switchEpisode(index: number) {
  if (!activeItem.value) return;
  void loadPlayUrl(activeItem.value, index);
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && activeItem.value) closeDetail();
}

async function runSearch(nextPage = 1) {
  if (loading.value) return;
  const q = keyword.value.trim();
  if (nextPage === 1 && throttled.value) return;
  const seq = ++requestSeq;
  loading.value = true;
  error.value = '';
  searched.value = true;
  if (nextPage === 1 && isSakura.value && q) nextSakuraSearchAt.value = Date.now() + 30_000;
  try {
    const result = await searchCatalog({
      source: isSakura.value ? props.resource.id : 'aggregate',
      providerId: isSakura.value ? undefined : props.resource.id,
      q,
      category: category.value,
      categoryId: category.value,
      page: nextPage,
    });
    if (seq !== requestSeq) return;
    items.value = nextPage > 1 ? [...items.value, ...result.items] : result.items;
    page.value = result.page;
    totalPages.value = result.totalPages || 0;
    hasMore.value = Boolean(result.nextUrl) || totalPages.value > page.value;
    if (result.categories?.length) {
      categories.value = result.categories.map((c) => ({ name: c.name, path: c.id }));
    }
  } catch (e) {
    if (seq !== requestSeq) return;
    const err = e as { message?: string; response?: { data?: { error?: string; retryAfter?: number } } };
    error.value = err.response?.data?.error || err.message || '资源站暂时不可用，请稍后重试';
    const wait = Number(err.response?.data?.retryAfter || 0);
    if (wait) nextSakuraSearchAt.value = Date.now() + wait * 1000;
    if (nextPage === 1) items.value = [];
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

/** 重置为目录态并读取第一页；切换资源站或点重试都走这里 */
function resetAndLoad() {
  requestSeq += 1;
  loading.value = false;
  keyword.value = '';
  category.value = '';
  categories.value = [...props.resource.categories];
  items.value = [];
  page.value = 1;
  totalPages.value = 0;
  hasMore.value = false;
  error.value = '';
  searched.value = false;
  nextSakuraSearchAt.value = 0;
  void runSearch(1);
}

function doSearch() {
  category.value = '';
  void runSearch(1);
}

function chooseCategory(path: string) {
  category.value = category.value === path ? '' : path;
  keyword.value = '';
  void runSearch(1);
}

onMounted(() => {
  ticker = setInterval(() => { clock.value = Date.now(); }, 1000);
  window.addEventListener('keydown', onKeydown);
  resetAndLoad();
});
watch(() => props.resource.key, () => { closeDetail(); resetAndLoad(); });
onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker);
  window.removeEventListener('keydown', onKeydown);
  playSeq += 1;
  destroyPlayer();
});
</script>

<template>
  <section class="mt-6">
    <!-- 源标题 + 说明 + 官网外链 -->
    <div class="flex items-start justify-between gap-3 border-b border-slate-200/70 pb-4 dark:border-slate-700/60">
      <div class="min-w-0">
        <p class="text-[10px] font-semibold uppercase tracking-[0.28em] text-slate-400">
          {{ isSakura ? 'Sakura Catalog' : 'Resource Catalog' }}
        </p>
        <h2 class="mt-1.5 text-xl font-bold text-slate-900 dark:text-white md:text-2xl">{{ resource.label }}</h2>
        <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          只展示来源公开的片名、封面与资料，点击卡片在本站播放页内嵌观看来源详情页；本站不解析片源，若来源禁止内嵌可在播放页前往源站。<template v-if="isSakura">关键词搜索至少间隔 30 秒。</template>
        </p>
      </div>
      <a
        v-if="isHttpUrl(resource.home)"
        :href="resource.home"
        target="_blank"
        rel="noopener noreferrer"
        class="btn-ghost ui-btn--sm shrink-0"
      >
        <AppIcon name="external" class="size-3.5" />
        官网
      </a>
    </div>

    <!-- 搜索 -->
    <form class="mt-5 flex flex-col gap-2 sm:flex-row" @submit.prevent="doSearch">
      <input
        v-model="keyword"
        class="ui-field ui-field--lg min-w-0 flex-1"
        type="search"
        maxlength="80"
        :placeholder="isSakura ? '输入动漫名称（每 30 秒可搜索一次）' : '输入片名，在该资源站目录搜索'"
        :aria-label="`搜索 ${resource.label}`"
        @input="category = ''"
      />
      <button type="submit" class="btn-primary inline-flex shrink-0 items-center justify-center gap-2" :disabled="!canSearch">
        <AppIcon name="search" class="size-4" />
        {{ throttled ? `${sakuraWait}s 后搜索` : '搜索' }}
      </button>
    </form>
    <p v-if="throttled" class="mt-2 text-[11px] text-amber-600 dark:text-amber-300">
      樱花动漫关键词搜索需间隔 30 秒，请 {{ sakuraWait }} 秒后再试；分类与目录浏览不受限。
    </p>

    <!-- 分类：多排平铺，不横向滚动 -->
    <div v-if="categories.length" class="mt-4 flex flex-wrap gap-2">
      <button
        type="button"
        class="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all"
        :class="!category
          ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
          : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
        @click="chooseCategory('')"
      >全部</button>
      <button
        v-for="c in categories"
        :key="c.path"
        type="button"
        class="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all"
        :class="category === c.path
          ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
          : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
        @click="chooseCategory(c.path)"
      >{{ c.name }}</button>
    </div>

    <!-- 三态：加载骨架 / 错误重试 / 空态 / 结果 -->
    <div v-if="loading" class="catalog-card-scroll mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <div v-for="i in 8" :key="i" class="animate-pulse overflow-hidden rounded-2xl bg-slate-200/60 dark:bg-slate-800/60">
        <div class="aspect-[2/3]" />
        <div class="space-y-2 p-3">
          <div class="h-3 w-4/5 rounded bg-slate-300/70 dark:bg-slate-700" />
          <div class="h-2.5 w-1/2 rounded bg-slate-300/50 dark:bg-slate-700" />
        </div>
      </div>
    </div>

    <div
      v-else-if="error"
      class="glass mt-5 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="alert-circle" class="size-7 text-rose-400" />
      {{ error }}
      <button type="button" class="btn-ghost" @click="resetAndLoad">
        <AppIcon name="refresh-cw" class="size-4" />
        重新加载
      </button>
    </div>

    <div
      v-else-if="searched && !items.length"
      class="glass mt-5 flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="search" class="size-7" />
      该资源站暂无目录数据，换个关键词或分类试试
    </div>

    <template v-else>
      <div class="catalog-card-scroll mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <article
          v-for="item in items"
          :key="item.id"
          class="glass group relative min-w-0 overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
        >
          <button
            v-if="isHttpUrl(item.detailUrl)"
            type="button"
            class="absolute inset-0 z-10 cursor-pointer"
            :aria-label="`在本站查看详情：${item.title}`"
            @click="openDetail(item)"
          />
          <div class="aspect-[2/3] overflow-hidden bg-slate-200 dark:bg-slate-800">
            <img
              v-if="item.cover && isHttpUrl(item.cover)"
              :src="item.cover"
              :alt="item.title"
              loading="lazy"
              referrerpolicy="no-referrer"
              class="size-full object-cover transition-transform duration-300 group-hover:scale-105"
              @error="onImageError"
            />
            <div v-else class="grid size-full place-items-center text-slate-400">
              <AppIcon name="film" class="size-8 opacity-50" />
            </div>
          </div>
          <div class="p-3">
            <h4 class="line-clamp-2 min-h-9 text-xs font-semibold leading-snug text-slate-800 dark:text-slate-100">
              {{ item.title }}
            </h4>
            <p class="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
              {{ item.meta || item.sourceLabel }}
            </p>
            <p class="mt-2 truncate text-[10px] text-slate-400">
              {{ item.sourceLabel }}
              <template v-if="isHttpUrl(item.detailUrl)"> · 本站播放 →</template>
            </p>
          </div>
        </article>
      </div>

      <div class="mt-5 flex items-center justify-center gap-3">
        <span v-if="totalPages" class="text-[11px] text-slate-400">第 {{ page }} / {{ totalPages }} 页</span>
        <button
          v-if="hasMore"
          type="button"
          class="btn-ghost ui-btn--sm"
          :disabled="loading"
          @click="runSearch(page + 1)"
        >
          <AppIcon name="refresh-cw" class="size-3.5" />
          加载更多
        </button>
      </div>
    </template>

    <!-- 详情弹窗：本站内嵌来源详情页 + 版权/兜底说明（对齐动漫频道交互） -->
    <Teleport to="body">
      <div v-if="activeItem" class="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" @click.self="closeDetail">
        <div class="modal-surface modal-fade flex h-[92vh] w-full max-w-4xl flex-col overflow-hidden">
          <header class="flex shrink-0 items-center gap-3 border-b border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
            <AppIcon name="film" class="size-4 ui-text-accent" />
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{{ activeItem.title }}</span>
            <button type="button" class="grid size-10 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800" aria-label="关闭详情" @click="closeDetail">
              <AppIcon name="x" class="size-4" />
            </button>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            <!-- 本站播放器：服务端解析来源详情页得到的 m3u8/mp4 -->
            <div class="relative aspect-video w-full overflow-hidden rounded-2xl bg-black ring-1 ring-slate-200 dark:ring-slate-700">
              <video
                v-show="!playLoading && !playError && playInfo"
                ref="playerEl"
                class="absolute inset-0 size-full bg-black"
                controls
                playsinline
                preload="metadata"
                :title="activeItem.title"
              />
              <div v-if="playLoading" class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-sm text-slate-300">
                <AppIcon name="refresh-cw" class="size-7 animate-spin ui-text-accent" />
                正在解析来源播放地址…
              </div>
              <div v-else-if="playError" class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-sm text-slate-300">
                <AppIcon name="alert-circle" class="size-8 text-rose-400" />
                <p class="max-w-md">{{ playError }}</p>
                <a
                  v-if="isHttpUrl(activeItem.detailUrl)"
                  :href="activeItem.detailUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-slate-900"
                >
                  <AppIcon name="external" class="size-3.5" />前往源站观看
                </a>
              </div>
            </div>

            <!-- 分集：点选后重新解析该集播放页 -->
            <div v-if="playInfo?.episodes?.length" class="mt-3 flex flex-wrap gap-1.5">
              <button
                v-for="(ep, idx) in playInfo.episodes"
                :key="ep.url"
                type="button"
                class="rounded-lg px-2.5 py-1 text-[11px] transition-colors"
                :class="activeEpisode === idx
                  ? 'bg-[rgb(var(--accent-1-rgb))] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'"
                @click="switchEpisode(idx)"
              >{{ ep.label }}</button>
            </div>

            <div class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0">
                <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ activeItem.title }}</h3>
                <p class="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{{ activeItem.meta || '来源未提供简介' }}</p>
                <p class="mt-2 text-[11px] text-slate-400">
                  来源：{{ activeItem.sourceLabel }}
                  <template v-if="playInfo?.from"> · 线路：{{ playInfo.from }}</template>
                </p>
              </div>
              <a
                v-if="isHttpUrl(activeItem.detailUrl)"
                :href="activeItem.detailUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-primary ui-btn--sm inline-flex shrink-0 items-center gap-1.5"
              >
                <AppIcon name="external" class="size-3.5" />前往源站观看
              </a>
            </div>
            <p class="mt-4 text-[10px] leading-relaxed text-slate-400">
              本站通过服务端解析来源公开的详情页取得播放地址并用本站播放器播放，不执行任何书源规则、不存储视频。若无法播放，多为来源 CDN 限制或网络原因，请点「前往源站观看」。版权归各来源站与版权方所有。
            </p>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
