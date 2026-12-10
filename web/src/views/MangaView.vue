<script setup lang="ts">
/**
 * 漫画阅读室：内置作品资料库（不抓取第三方漫画站），支持搜索、分类、
 * 人气/口碑榜、本地收藏架与正版平台入口。视觉与小说阅读室保持一致。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import {
  getMangaCategories,
  getMangaDetail,
  getMangas,
  type MangaCategory,
  type MangaItem,
} from '../api/manga';
import { useMangaShelf } from '../composables/useMangaShelf';
import { useCustomSources } from '../composables/useCustomSources';

/** 后台自定义的正版来源（按漫画页范围过滤），详情弹窗用当前作品名替换 {keyword} */
const { sources: customSources } = useCustomSources('manga', () => active.value?.title || '');

/**
 * 多来源聚合搜索：与小说页「多源搜索」同一套交互，但只做正版平台跳转。
 * 一个关键词同时投递到所有启用的漫画来源，结果用卡片展示，可筛选、可加入想看清单。
 * 本站不向第三方发起请求、不解析、不抓取任何作品图片或章节内容。
 */
const sourceQuery = ref('');
const sourceKeyword = ref('');
const sourceFilter = ref('all');
const { sources: sourceLinks } = useCustomSources('manga', () => sourceKeyword.value);

interface SourceHit { id: string; name: string; icon: string; url: string }
const sourceHits = ref<SourceHit[]>([]);
const sourceSearched = ref(false);

function runSourceSearch() {
  const q = sourceQuery.value.trim();
  sourceKeyword.value = q;
  sourceSearched.value = true;
  sourceFilter.value = 'all';
  if (!q) { sourceHits.value = []; return; }
  sourceHits.value = sourceLinks.value.map((s) => ({ id: s.id, name: s.name, icon: s.icon, url: s.url }));
}

const visibleSourceHits = computed(() =>
  sourceFilter.value === 'all' ? sourceHits.value : sourceHits.value.filter((h) => h.id === sourceFilter.value));

function openSourceHit(hit: SourceHit) {
  if (hit.url) window.open(hit.url, '_blank', 'noopener,noreferrer');
}

/** 想看清单：只存作品名与来源入口元数据，不含任何图片或章节内容 */
const WANTED_KEY = 'manga:wanted';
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

const route = useRoute();
const router = useRouter();
const { shelf, count, has, toggle } = useMangaShelf();

const categories = ref<MangaCategory[]>([]);
const items = ref<MangaItem[]>([]);
const activeCategory = ref('all');
const sort = ref('latest');
const keywordInput = ref('');
const keyword = ref('');
const loading = ref(true);
const error = ref('');
const shelfOnly = ref(false);

/** 弹窗：列表数据可直接展示，深链进入时才单独请求详情 */
const active = ref<MangaItem | null>(null);
const detailError = ref('');

const SORTS = [
  { value: 'latest', label: '人气优先' },
  { value: 'rating', label: '评分最高' },
  { value: 'volumes', label: '篇数最多' },
  { value: 'year', label: '最新连载' },
];

const hotItems = computed(() => [...items.value].sort((a, b) => b.heat - a.heat).slice(0, 3));
const topItems = computed(() => [...items.value].sort((a, b) => b.rating - a.rating).slice(0, 3));
const visibleItems = computed(() => shelfOnly.value ? items.value.filter((i) => has(i.id)) : items.value);

function volumeLabel(item: MangaItem) {
  return item.volumes ? `${item.volumes} 卷` : '篇数不限';
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    items.value = await getMangas({ q: keyword.value, category: activeCategory.value, sort: sort.value });
  } catch {
    items.value = [];
    error.value = '漫画库加载失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function doSearch() {
  keyword.value = keywordInput.value.trim();
  activeCategory.value = 'all';
  shelfOnly.value = false;
  load();
}

function selectCategory(key: string) {
  activeCategory.value = key;
  keyword.value = '';
  keywordInput.value = '';
  shelfOnly.value = false;
  load();
}

function openDetail(item: MangaItem) {
  active.value = item;
  detailError.value = '';
  if (route.query.m !== item.id) router.replace({ query: { ...route.query, m: item.id } });
}

function closeDetail() {
  active.value = null;
  detailError.value = '';
  if (route.query.m) {
    const q = { ...route.query };
    delete q.m;
    router.replace({ query: q });
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && active.value) closeDetail();
}

watch(() => route.query.m, async (value) => {
  const id = typeof value === 'string' ? value : '';
  if (!id) {
    active.value = null;
    return;
  }
  if (active.value?.id === id) return;
  const cached = items.value.find((i) => i.id === id);
  if (cached) {
    active.value = cached;
    return;
  }
  try {
    active.value = await getMangaDetail(id);
  } catch {
    detailError.value = '这部作品的资料加载失败';
  }
});

onMounted(async () => {
  loadWanted();
  try {
    categories.value = await getMangaCategories();
  } catch {
    categories.value = [];
  }
  await load();
  const id = route.query.m;
  if (typeof id === 'string' && id && !active.value) {
    const cached = items.value.find((i) => i.id === id);
    if (cached) active.value = cached;
    else {
      try { active.value = await getMangaDetail(id); } catch { /* 忽略失效深链 */ }
    }
  }
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="shell manga-page pb-16 pt-24 md:pt-32">
    <!-- Hero -->
    <section v-reveal class="manga-hero relative overflow-hidden rounded-[2rem] px-5 py-9 text-center sm:px-10 sm:py-12">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">
        Manga Library
      </p>
      <h1 class="mt-3 text-4xl font-bold tracking-tight text-slate-900 dark:text-white md:text-6xl">
        漫画<span class="text-gradient">阅读室</span>
      </h1>
      <p class="mx-auto mt-4 max-w-xl text-sm text-slate-600 dark:text-slate-400 md:text-base">
        收录经典漫画作品资料，收藏到书架、一键直达正版平台。挑一部，慢慢追。
      </p>

      <form class="manga-search mx-auto mt-7 flex max-w-2xl gap-2 rounded-2xl p-1.5" @submit.prevent="doSearch">
        <input
          v-model="keywordInput"
          class="min-w-0 flex-1 border-0 bg-transparent px-4 outline-none"
          type="search"
          maxlength="40"
          placeholder="搜索作品、作者：海贼王、井上雄彦…"
          aria-label="搜索漫画"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-2 rounded-xl px-5">
          <AppIcon name="search" class="size-4" />
          搜索
        </button>
      </form>

      <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button type="button" class="btn-ghost inline-flex items-center gap-2" @click="shelfOnly = !shelfOnly">
          <AppIcon name="book" class="size-4" />
          {{ shelfOnly ? '全部作品' : '我的书架' }}
          <span v-if="count" class="rounded-full bg-[rgb(var(--accent-1-rgb))] px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {{ count }}
          </span>
        </button>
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
            placeholder="输入作品名，一键直达各正版平台"
            aria-label="多来源搜索漫画"
            @keyup.enter="runSourceSearch"
          />
          <button type="button" class="btn-primary ui-btn--xs inline-flex items-center gap-1" @click="runSourceSearch">
            <AppIcon name="search" class="size-3.5" />
            查找来源
          </button>
        </div>
        <p class="mt-1.5 text-[10px] text-slate-400">聚合后台启用的漫画来源，只生成正版平台搜索入口；本站不抓取作品图片或章节。</p>

        <template v-if="sourceSearched">
          <p v-if="!sourceHits.length" class="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            还没有启用任何漫画来源。请到后台「来源管理 → 漫画源」添加正版平台入口。
          </p>
          <template v-else>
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
        </template>
      </div>
    </section>

    <!-- 分类胶囊 -->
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
            <span class="block truncate text-[11px] text-slate-400">{{ m.category }} · {{ volumeLabel(m) }} · {{ m.author }}</span>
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
            <span class="block truncate text-[11px] text-slate-400">{{ m.category }} · {{ m.status }} · {{ m.author }}</span>
          </span>
          <span class="shrink-0 text-xs font-semibold text-amber-500">{{ m.rating.toFixed(1) }}</span>
        </button>
      </div>
    </section>

    <!-- 收藏架提示条 -->
    <div v-if="shelfOnly && shelf.length" v-reveal class="glass mt-10 flex flex-wrap items-center gap-3 rounded-2xl px-5 py-4">
      <AppIcon name="book" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
      <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">我的书架</span>
      <span class="text-xs text-slate-400">{{ shelf.length }} 部已收藏</span>
      <button type="button" class="ml-auto text-xs font-medium text-[rgb(var(--accent-1-rgb))] hover:underline" @click="shelfOnly = false">
        看看全部作品
      </button>
    </div>

    <!-- 作品列表 -->
    <section class="mt-12">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-slate-900 dark:text-white">
          {{ shelfOnly ? '书架里的作品' : keyword ? `“${keyword}” 的搜索结果` : '精选漫画库' }}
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
        没找到相关漫画，换个关键词试试
      </div>
      <div v-else-if="shelfOnly && !visibleItems.length" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        书架还是空的，点作品卡片上的「加书架」就能收藏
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
              <GeneratedCover :seed="m.id" :title="m.title" variant="poster" :label="m.category" :subtitle="m.author" icon="book" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="truncate text-base font-semibold text-slate-900 dark:text-white">{{ m.title }}</h3>
              <p class="mt-0.5 truncate text-[11px] text-slate-400">{{ m.subtitle }}</p>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ m.author }} · {{ m.category }}</p>
              <p class="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ m.desc }}</p>
              <div class="mt-2 flex flex-wrap gap-1">
                <span v-for="t in m.tags.slice(0, 3)" :key="t" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">{{ t }}</span>
                <span class="rounded bg-[rgb(var(--accent-1-rgb))]/10 px-1.5 py-0.5 text-[10px] font-medium text-[rgb(var(--accent-1-rgb))]">{{ m.status }}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2 border-t border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
            <span class="min-w-0 truncate text-[11px] text-slate-400">
              {{ volumeLabel(m) }} · ★ {{ m.rating.toFixed(1) }}
            </span>
            <div class="flex shrink-0 items-center gap-2">
              <button
                type="button"
                class="btn-ghost ui-btn--xs"
                :title="has(m.id) ? '移出书架' : '加入书架'"
                @click="toggle(m)"
              >
                <AppIcon :name="has(m.id) ? 'check' : 'plus'" class="size-3.5" />
                {{ has(m.id) ? '已收藏' : '加书架' }}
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
      本站仅提供作品资料索引与正版平台入口，不托管也不提供任何漫画内容。版权归原作者及正版平台所有。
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
              <AppIcon name="book" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
              <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">作品资料</span>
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
                    <GeneratedCover :seed="active.id" :title="active.title" variant="poster" :label="active.category" :subtitle="active.subtitle" icon="book" />
                  </div>
                  <div class="mt-4 grid grid-cols-2 gap-2 text-center">
                    <div class="rounded-xl bg-slate-100/80 px-2 py-2.5 dark:bg-slate-800/80">
                      <div class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ active.rating.toFixed(1) }}</div>
                      <div class="text-[10px] text-slate-400">站内推荐分</div>
                    </div>
                    <div class="rounded-xl bg-slate-100/80 px-2 py-2.5 dark:bg-slate-800/80">
                      <div class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ volumeLabel(active) }}</div>
                      <div class="text-[10px] text-slate-400">出版规模</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn-ghost mt-3 w-full justify-center"
                    @click="toggle(active)"
                  >
                    <AppIcon :name="has(active.id) ? 'check' : 'plus'" class="size-4" />
                    {{ has(active.id) ? '已加入书架' : '加入我的书架' }}
                  </button>
                </div>

                <div class="min-w-0">
                  <h2 class="text-2xl font-bold text-slate-900 dark:text-white">{{ active.title }}</h2>
                  <p class="mt-1 text-xs text-slate-400">{{ active.subtitle }}</p>
                  <div class="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
                    <div><span class="text-slate-400">作者</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.author }}</p></div>
                    <div><span class="text-slate-400">分类</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.category }}</p></div>
                    <div><span class="text-slate-400">状态</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.status }}</p></div>
                    <div><span class="text-slate-400">连载起始</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ active.year || '—' }}</p></div>
                    <div><span class="text-slate-400">出版规模</span><p class="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{{ volumeLabel(active) }}</p></div>
                  </div>
                  <div class="mt-5 flex flex-wrap gap-1.5">
                    <span v-for="t in active.tags" :key="t" class="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-300">{{ t }}</span>
                  </div>
                  <div class="mt-6">
                    <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">作品简介</h3>
                    <p class="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-300">{{ active.desc }}</p>
                  </div>
                  <div class="mt-7">
                    <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">正版阅读入口</h3>
                    <p class="mt-1 text-[11px] text-slate-400">以下均为官方平台搜索页，作品版权归各平台与作者所有。</p>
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
                    本站不提供在线阅读、章节图片或任何非授权内容，仅做作品资料索引。收藏架保存在你的浏览器本地，不会上传。
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.manga-hero { isolation: isolate; border: 1px solid color-mix(in srgb, var(--ui-accent) 22%, transparent); background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 42%), radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 11%, transparent), transparent 38%), linear-gradient(135deg, rgb(255 255 255 / .78), rgb(248 250 252 / .56)); }
:global(.dark) .manga-hero { background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 19%, transparent), transparent 42%), radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 13%, transparent), transparent 38%), linear-gradient(135deg, rgb(15 23 42 / .82), rgb(15 23 42 / .52)); }
.manga-search { border: 1px solid rgb(148 163 184 / .24); background: rgb(255 255 255 / .72); box-shadow: 0 10px 30px rgb(15 23 42 / .06); }
:global(.dark) .manga-search { background: rgb(15 23 42 / .72); }
</style>
