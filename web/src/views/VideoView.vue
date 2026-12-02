<script setup lang="ts">
/**
 * 视频站首页：真实视频来自 PeerTube / SepiaSearch（后端代理），
 * 搜索、分类、排序与热门排行都走同一个数据源；弹幕和评论由本站自己存储。
 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import {
  getVideoCategories,
  getVideoRanking,
  searchVideos,
  type VideoCategory,
  type VideoItem,
} from '../api/video';

const router = useRouter();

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
  await load();
});
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-32">
    <!-- Hero -->
    <section v-reveal class="text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-600 dark:text-cyan-400">
        Video Station
      </p>
      <h1 class="mt-3 text-4xl font-bold tracking-tight text-slate-900 dark:text-white md:text-6xl">
        视频<span class="text-gradient">研究所</span>
      </h1>
      <p class="mx-auto mt-4 max-w-xl text-sm text-slate-600 dark:text-slate-400 md:text-base">
        发现有趣的世界。搜索、排行、发弹幕、写评论，和同好一起看。
      </p>

      <form class="mx-auto mt-7 flex max-w-2xl gap-2" @submit.prevent="doSearch">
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
      <p class="mt-3 text-[11px] text-slate-400">视频数据来自 PeerTube 开放网络，弹幕与评论保存在本站</p>
    </section>

    <!-- 分类与排序 -->
    <div class="mt-12 flex flex-wrap items-center gap-2">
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

    <div class="mt-6 grid gap-8 lg:grid-cols-[1fr_300px]">
      <!-- 视频列表 -->
      <div>
        <div class="mb-4 flex items-baseline justify-between gap-3">
          <h2 class="text-lg font-semibold text-slate-900 dark:text-white">{{ heading }}</h2>
          <span v-if="!loading && !error" class="text-xs text-slate-400">{{ videos.length }} 个视频</span>
        </div>

        <div v-if="loading" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div v-for="i in 9" :key="i" class="animate-pulse overflow-hidden rounded-2xl bg-slate-200/60 dark:bg-slate-800/60">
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

        <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <article
            v-for="v in videos"
            :key="v.id"
            v-reveal
            class="glass group cursor-pointer overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
            @click="open(v)"
          >
            <div class="relative aspect-video overflow-hidden bg-slate-200 dark:bg-slate-800">
              <img
                v-if="v.cover"
                :src="v.cover"
                :alt="v.title"
                loading="lazy"
                class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div class="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
                <span class="grid size-12 place-items-center rounded-full bg-white/85 shadow-lg dark:bg-slate-900/85">
                  <AppIcon name="play" class="size-5 text-[rgb(var(--accent-1-rgb))]" />
                </span>
              </div>
              <span class="absolute bottom-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium text-white">
                {{ formatDuration(v.duration) }}
              </span>
            </div>
            <div class="p-3">
              <h3 class="line-clamp-2 min-h-10 text-sm font-semibold leading-snug text-slate-800 dark:text-slate-100">
                {{ v.title }}
              </h3>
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
      <aside class="hidden lg:block">
        <div class="glass sticky top-24 rounded-2xl p-4">
          <div class="mb-3 flex items-center gap-2">
            <AppIcon name="chart" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
            <h2 class="text-sm font-semibold text-slate-800 dark:text-slate-100">热门排行</h2>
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
              <img v-if="v.cover" :src="v.cover" :alt="v.title" class="size-11 shrink-0 rounded-lg object-cover" />
              <span class="min-w-0 flex-1">
                <span class="line-clamp-2 text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-200">{{ v.title }}</span>
                <span class="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                  <AppIcon name="eye" class="size-3" />{{ formatViews(v.views) }}
                </span>
              </span>
            </button>
          </div>
          <p v-else class="py-6 text-center text-xs text-slate-400">排行榜加载中或暂不可用</p>
          <RouterLink to="/fx" class="mt-3 block text-center text-[11px] text-slate-400 hover:text-[rgb(var(--accent-1-rgb))]">
            顺便看看炫酷首页 →
          </RouterLink>
        </div>
      </aside>
    </div>
  </div>
</template>
