<script setup lang="ts">
/**
 * 院线电影频道：正在热映 / 即将上映 / 搜索 + 电影资料弹窗。
 * 数据来自猫眼公开资料（片名、海报、评分、导演主演、简介、剧照、官方预告片），
 * 不含任何正片地址；购票与观看统一引导到猫眼 / 影院官方渠道。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../ui/AppIcon.vue';
import {
  getCinemaComing,
  getCinemaDetail,
  getCinemaHot,
  searchCinema,
  type CinemaDetail,
  type CinemaItem,
} from '../../api/cinema';

type Tab = 'hot' | 'coming';

const route = useRoute();
const router = useRouter();

const tab = ref<Tab>('hot');
const items = ref<CinemaItem[]>([]);
const loading = ref(true);
const error = ref('');
const updatedAt = ref('');

const queryInput = ref('');
const keyword = ref('');

/**
 * 题材分类胶囊（对齐小说 / 影视资料频道）：从当前载入影片的题材汇总，
 * 点击本地筛选，不发额外请求。切换热映 / 待映 / 搜索时自动重置。
 */
const activeGenre = ref('');
const genres = computed(() => {
  const counts = new Map<string, number>();
  for (const m of items.value) {
    for (const g of m.categories || []) counts.set(g, (counts.get(g) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([key, count]) => ({ key, count }));
});
const visibleItems = computed(() =>
  activeGenre.value ? items.value.filter((m) => (m.categories || []).includes(activeGenre.value)) : items.value);
function selectGenre(key: string) {
  activeGenre.value = activeGenre.value === key ? '' : key;
}

const active = ref<CinemaItem | null>(null);
const detail = ref<CinemaDetail | null>(null);
const detailLoading = ref(false);
const detailError = ref('');

/** 猫眼图床在部分网络下会被拦，加载失败时降级为排版封面，不留破图 */
const brokenPosters = ref<Set<string>>(new Set());
const trailerBroken = ref(false);

function markBroken(id: string) {
  const next = new Set(brokenPosters.value);
  next.add(id);
  brokenPosters.value = next;
}

/** 由片名散列出一组稳定的配色，同一部片每次刷新颜色一致 */
function posterTone(id: string, title: string) {
  let h = 0;
  const seed = id + title;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  const hue = h;
  return {
    background: `radial-gradient(120% 80% at 20% 0%, hsl(${hue} 62% 34%) 0%, hsl(${(hue + 28) % 360} 55% 18%) 45%, hsl(${(hue + 60) % 360} 48% 11%) 100%)`,
  };
}

const heading = computed(() => {
  if (keyword.value) return `“${keyword.value}” 的搜索结果`;
  return tab.value === 'hot' ? '正在热映' : '即将上映';
});

const hint = computed(() =>
  keyword.value
    ? '搜索结果为猫眼公开资料，点开可看简介、剧照与官方预告'
    : tab.value === 'hot'
      ? '当前影院在映影片，含评分、想看人数与官方预告片'
      : '定档待映影片，点开可看简介与演职人员',
);

async function load() {
  loading.value = true;
  error.value = '';
  activeGenre.value = '';
  try {
    if (keyword.value) {
      items.value = (await searchCinema(keyword.value)).items;
    } else if (tab.value === 'hot') {
      const res = await getCinemaHot();
      items.value = res.items;
      updatedAt.value = res.updatedAt || '';
    } else {
      items.value = (await getCinemaComing()).items;
    }
  } catch {
    items.value = [];
    error.value = '院线数据暂时不可用，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function switchTab(next: Tab) {
  if (tab.value === next && !keyword.value) return;
  tab.value = next;
  keyword.value = '';
  queryInput.value = '';
  load();
}

function doSearch() {
  keyword.value = queryInput.value.trim();
  load();
}

function clearSearch() {
  queryInput.value = '';
  keyword.value = '';
  load();
}

/** 剧照同样可能被拦，坏图直接不渲染 */
const visiblePhotos = computed(() =>
  (detail.value?.photos ?? []).filter((p) => !brokenPosters.value.has(p)).slice(0, 4),
);

async function open(item: CinemaItem, syncUrl = true) {
  active.value = item;
  detail.value = null;
  detailError.value = '';
  detailLoading.value = true;
  trailerBroken.value = false;
  if (syncUrl && route.query.film !== item.id) router.replace({ query: { ...route.query, film: item.id } });
  try {
    detail.value = await getCinemaDetail(item.id);
  } catch {
    detailError.value = '这部电影的资料加载失败，请稍后再试';
  } finally {
    detailLoading.value = false;
  }
}

function close() {
  active.value = null;
  detail.value = null;
  detailError.value = '';
  if (route.query.film) {
    const q = { ...route.query };
    delete q.film;
    router.replace({ query: q });
  }
}

/** 支持 ?film=<id> 直接打开某部片的资料，浏览器后退也能关掉弹窗 */
watch(
  () => route.query.film,
  (v) => {
    const id = String(v || '');
    if (!id) {
      if (active.value) close();
      return;
    }
    if (active.value?.id === id) return;
    const item = items.value.find((x) => x.id === id);
    if (item) open(item, false);
  },
);

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && active.value) close();
}

function formatWish(n: number) {
  if (!n) return '';
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万人想看`;
  return `${n} 人想看`;
}

function scoreText(s: number) {
  return s > 0 ? s.toFixed(1) : '暂无评分';
}

function runtime(n: number) {
  return n > 0 ? `${n} 分钟` : '';
}

watch(active, (v) => {
  document.body.style.overflow = v ? 'hidden' : '';
});

onMounted(() => {
  load().then(() => {
    const id = String(route.query.film || '');
    if (id) {
      const item = items.value.find((x) => x.id === id);
      if (item) open(item, false);
    }
  });
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  document.body.style.overflow = '';
});
</script>

<template>
  <section>
    <!-- 频道头：热映 / 待映切换 + 搜索 -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="inline-flex rounded-2xl bg-white/70 p-1 ring-1 ring-slate-200/80 dark:bg-slate-800/60 dark:ring-slate-700">
        <button
          type="button"
          class="rounded-xl px-4 py-2 text-sm font-medium transition-all"
          :class="!keyword && tab === 'hot'
            ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-sm'
            : 'text-slate-600 hover:text-rose-500 dark:text-slate-300'"
          @click="switchTab('hot')"
        >
          正在热映
        </button>
        <button
          type="button"
          class="rounded-xl px-4 py-2 text-sm font-medium transition-all"
          :class="!keyword && tab === 'coming'
            ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-sm'
            : 'text-slate-600 hover:text-rose-500 dark:text-slate-300'"
          @click="switchTab('coming')"
        >
          即将上映
        </button>
      </div>

      <form class="flex min-w-0 gap-2 sm:max-w-sm sm:flex-1" @submit.prevent="doSearch">
        <input
          v-model="queryInput"
          class="ui-field min-w-0 flex-1"
          type="search"
          maxlength="40"
          placeholder="搜片名、演员：流浪地球…"
          aria-label="搜索电影"
        />
        <button type="submit" class="btn-ghost shrink-0 ui-btn--sm">
          <AppIcon name="search" class="size-3.5" />
          搜索
        </button>
      </form>
    </div>

    <div class="mt-5 flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-lg font-semibold text-slate-900 dark:text-white">{{ heading }}</h2>
      <div class="flex items-center gap-3">
        <button
          v-if="keyword"
          type="button"
          class="rounded-full bg-[rgb(var(--accent-1-rgb))]/15 px-3 py-1 text-xs text-[rgb(var(--accent-1-rgb))] ring-1 ring-[rgb(var(--accent-1-rgb))]"
          @click="clearSearch"
        >
          退出搜索
        </button>
        <span v-else-if="!loading && !error" class="text-xs text-slate-400">{{ visibleItems.length }} 部</span>
      </div>
    </div>
    <p class="mt-1.5 text-[11px] leading-relaxed text-slate-400">
      {{ hint }}<span v-if="updatedAt" class="ml-1">· 更新于 {{ updatedAt }}</span>
    </p>

    <!-- 题材分类胶囊：按当前影片题材本地筛选 -->
    <div v-if="genres.length && !loading && !error" class="mt-4 flex flex-wrap items-center justify-center gap-2">
      <button
        type="button"
        class="rounded-full px-3 py-1.5 text-xs font-medium transition-all"
        :class="!activeGenre
          ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
          : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
        @click="activeGenre = ''"
      >全部 <span class="opacity-60">{{ items.length }}</span></button>
      <button
        v-for="g in genres"
        :key="g.key"
        type="button"
        class="rounded-full px-3 py-1.5 text-xs font-medium transition-all"
        :class="activeGenre === g.key
          ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
          : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
        @click="selectGenre(g.key)"
      >{{ g.key }} <span class="opacity-60">{{ g.count }}</span></button>
    </div>

    <div v-if="loading" class="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <div v-for="i in 10" :key="i" class="glass animate-pulse overflow-hidden rounded-2xl">
        <div class="aspect-[2/3] bg-slate-200/70 dark:bg-slate-800/70" />
        <div class="space-y-2 p-3">
          <div class="h-3 w-4/5 rounded bg-slate-300/70 dark:bg-slate-700" />
          <div class="h-2.5 w-1/2 rounded bg-slate-300/50 dark:bg-slate-700" />
        </div>
      </div>
    </div>

    <div
      v-else-if="error"
      class="glass mt-6 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="film" class="size-7 text-rose-400" />
      {{ error }}
      <button type="button" class="btn-ghost" @click="load">
        <AppIcon name="refresh-cw" class="size-4" />
        重新加载
      </button>
    </div>

    <div
      v-else-if="!items.length"
      class="glass mt-6 flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="film" class="size-7" />
      没有找到相关影片，换个片名试试
    </div>

    <div v-else-if="!visibleItems.length" class="glass mt-6 flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400">
      <AppIcon name="film" class="size-7" />
      该题材下暂无影片，点「全部」查看其他题材
    </div>

    <div v-else class="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <article
        v-for="m in visibleItems"
        :key="m.id"
        v-reveal
        class="glass group cursor-pointer overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
        @click="open(m)"
      >
        <div class="relative aspect-[2/3] overflow-hidden bg-slate-200 dark:bg-slate-800">
          <img
            v-if="m.poster && !brokenPosters.has(m.id)"
            :src="m.poster"
            :alt="m.title"
            loading="lazy"
            referrerpolicy="no-referrer"
            class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
            @error="markBroken(m.id)"
          />
          <div
            v-else
            class="relative flex size-full flex-col justify-between p-3 text-white"
            :style="posterTone(m.id, m.title)"
          >
            <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/60">
              {{ m.categories[0] || '院线电影' }}
            </span>
            <span class="line-clamp-3 text-[15px] font-bold leading-snug drop-shadow">{{ m.title }}</span>
            <span class="text-[10px] text-white/60">{{ (m.release || '').slice(0, 4) || '待定' }}</span>
          </div>
          <span
            v-if="m.score > 0"
            class="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300"
          >
            ★ {{ m.score.toFixed(1) }}
          </span>
          <span
            v-else-if="m.wish > 0"
            class="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] text-white/90"
          >
            {{ formatWish(m.wish) }}
          </span>
          <span
            v-if="m.version"
            class="absolute bottom-2 right-2 max-w-[80%] truncate rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white/85"
          >
            {{ m.version }}
          </span>
          <div class="absolute inset-0 grid place-items-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
            <span class="grid size-11 place-items-center rounded-full bg-white/90 shadow-lg">
              <AppIcon name="play" class="size-4 text-rose-500" />
            </span>
          </div>
        </div>
        <div class="p-3">
          <h3 class="line-clamp-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {{ m.title }}
          </h3>
          <p class="mt-1 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
            {{ m.actors || m.director || '资料待补充' }}
          </p>
          <p class="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
            <span class="truncate">{{ m.release || m.pubDesc || '档期待定' }}</span>
            <span v-if="runtime(m.duration)" class="shrink-0">{{ m.duration }} 分钟</span>
          </p>
        </div>
      </article>
    </div>

    <!-- 电影资料：左侧海报与信息，右侧简介 / 剧照 / 预告片；弹窗自身滚动，标题栏常驻 -->
    <Teleport to="body">
      <Transition name="modal-fade">
        <div
          v-if="active"
          class="modal-backdrop fixed inset-0 z-[80] flex items-start justify-center overflow-hidden p-3 sm:p-6"
          @click.self="close"
        >
          <div
            class="modal-surface flex max-h-[calc(100dvh-1.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-3xl sm:max-h-[calc(100dvh-3rem)]"
          >
            <header class="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-700 md:px-6">
              <div class="min-w-0">
                <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-rose-500">
                  Cinema · 猫眼
                </p>
                <h2 class="mt-1 line-clamp-2 text-base font-semibold text-slate-900 dark:text-white md:text-lg">
                  {{ detail?.title || active.title }}
                  <span v-if="detail?.en" class="ml-2 text-xs font-normal text-slate-400">{{ detail.en }}</span>
                </h2>
              </div>
              <button
                type="button"
                class="grid size-9 shrink-0 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="关闭"
                @click="close"
              >
                <AppIcon name="close" class="size-4" />
              </button>
            </header>

            <div class="min-h-0 flex-1 overflow-y-auto">
              <div v-if="detailLoading" class="grid gap-6 p-5 md:grid-cols-[240px_1fr] md:p-7">
                <div class="aspect-[2/3] animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
                <div class="space-y-3">
                  <div class="h-4 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div class="h-3 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div class="h-3 w-11/12 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div class="h-3 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>

              <div
                v-else-if="detailError"
                class="flex flex-col items-center gap-3 px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                <AppIcon name="alert-circle" class="size-7 text-rose-400" />
                {{ detailError }}
                <button type="button" class="btn-ghost" @click="open(active!)">重试</button>
              </div>

              <div v-else-if="detail" class="grid gap-6 p-5 md:p-7 lg:grid-cols-[240px_1fr]">
                <aside class="lg:sticky lg:top-0 lg:self-start">
                  <div class="mx-auto w-40 overflow-hidden rounded-2xl bg-slate-200 ring-1 ring-slate-200/70 dark:bg-slate-800 dark:ring-slate-700/70 sm:w-full lg:mx-0">
                    <img
                      v-if="detail.poster && !brokenPosters.has(detail.id)"
                      :src="detail.poster"
                      :alt="detail.title"
                      referrerpolicy="no-referrer"
                      class="aspect-[2/3] w-full object-cover"
                      @error="markBroken(detail.id)"
                    />
                    <div
                      v-else
                      class="flex aspect-[2/3] w-full flex-col justify-between p-4 text-white"
                      :style="posterTone(detail.id, detail.title)"
                    >
                      <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/60">
                        {{ detail.categories[0] || '院线电影' }}
                      </span>
                      <span class="text-lg font-bold leading-snug">{{ detail.title }}</span>
                      <span class="text-[11px] text-white/60">{{ (detail.release || '').slice(0, 4) || '待定' }}</span>
                    </div>
                  </div>

                  <div class="mt-3 flex items-center justify-center gap-2 text-xs lg:justify-start">
                    <span
                      class="rounded-full px-2 py-1 font-semibold"
                      :class="detail.score > 0
                        ? 'bg-amber-400/15 text-amber-600 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-400 dark:bg-slate-800'"
                    >
                      ★ {{ scoreText(detail.score) }}
                    </span>
                    <span v-if="detail.wish" class="text-[11px] text-slate-400">{{ formatWish(detail.wish) }}</span>
                  </div>

                  <dl class="mt-4 space-y-2 text-[12px] leading-relaxed">
                    <div v-if="detail.directors.length" class="flex gap-2">
                      <dt class="w-14 shrink-0 text-slate-400">导演</dt>
                      <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ detail.directors.join(' / ') }}</dd>
                    </div>
                    <div v-if="detail.actors.length" class="flex gap-2">
                      <dt class="w-14 shrink-0 text-slate-400">主演</dt>
                      <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ detail.actors.join(' / ') }}</dd>
                    </div>
                    <div v-if="detail.categories.length" class="flex gap-2">
                      <dt class="w-14 shrink-0 text-slate-400">类型</dt>
                      <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ detail.categories.join(' / ') }}</dd>
                    </div>
                    <div v-if="detail.pubDesc || detail.release" class="flex gap-2">
                      <dt class="w-14 shrink-0 text-slate-400">上映</dt>
                      <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ detail.pubDesc || detail.release }}</dd>
                    </div>
                    <div v-if="detail.duration" class="flex gap-2">
                      <dt class="w-14 shrink-0 text-slate-400">片长</dt>
                      <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ detail.duration }} 分钟</dd>
                    </div>
                    <div v-if="detail.language" class="flex gap-2">
                      <dt class="w-14 shrink-0 text-slate-400">语言</dt>
                      <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ detail.language }}</dd>
                    </div>
                  </dl>

                  <div v-if="visiblePhotos.length" class="mt-4 grid grid-cols-2 gap-2">
                    <img
                      v-for="(p, i) in visiblePhotos"
                      :key="p + i"
                      :src="p"
                      :alt="`${detail.title} 剧照 ${i + 1}`"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                      class="aspect-[4/3] w-full rounded-lg object-cover"
                      @error="markBroken(p)"
                    />
                  </div>

                  <a
                    :href="detail.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-ghost ui-btn--sm mt-4 inline-flex w-full items-center justify-center gap-1.5"
                  >
                    <AppIcon name="external" class="size-3.5" />
                    猫眼购票 / 详情
                  </a>
                </aside>

                <article class="min-w-0">
                  <p v-if="detail.tagline" class="text-[13px] font-medium text-rose-500">
                    {{ detail.tagline }}
                  </p>

                  <div v-if="detail.synopsis.length" class="mt-3 space-y-3">
                    <p class="text-[11px] font-semibold uppercase tracking-widest text-slate-400">剧情简介</p>
                    <p
                      v-for="(para, i) in detail.synopsis"
                      :key="i"
                      class="text-[14px] leading-8 text-slate-700 dark:text-slate-300"
                    >
                      {{ para }}
                    </p>
                  </div>
                  <p v-else class="mt-3 text-sm text-slate-400">暂无简介。</p>

                  <div v-if="detail.trailer" class="mt-6">
                    <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">官方预告片</h3>
                    <video
                      v-if="!trailerBroken"
                      class="mt-3 w-full overflow-hidden rounded-2xl bg-black"
                      :src="detail.trailer.url"
                      :poster="detail.trailer.cover"
                      controls
                      playsinline
                      preload="metadata"
                      @error="trailerBroken = true"
                    />
                    <a
                      v-else
                      :href="detail.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 transition-colors hover:border-rose-400 hover:text-rose-500 dark:border-slate-700 dark:text-slate-400"
                    >
                      <AppIcon name="play" class="size-4" />
                      预告片地址在当前网络不可达，点这里到猫眼观看
                    </a>
                    <p v-if="detail.trailer.title" class="mt-2 text-[11px] leading-relaxed text-slate-400">
                      {{ detail.trailer.title }}
                    </p>
                  </div>

                  <p class="mt-8 border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-400 dark:border-slate-700">
                    资料与预告片来自猫眼公开信息，版权归片方所有；本站只做资料展示，不含正片播放，购票与观看请走影院官方渠道。
                  </p>
                </article>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </section>
</template>
