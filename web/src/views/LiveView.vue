<script setup lang="ts">
/**
 * 直播頻道列表：分類 + 排序 + 搜尋。
 *
 * 只做「發現」與「進入直播間」，播放與聊天在 /live/watch/:id。
 * 資料來自後端 /api/live-cam/*，由後端代抓上游（上游沒有 CORS 標頭）。
 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import {
  getLiveList,
  getLiveMeta,
  searchLive,
  type LiveModel,
  type LiveSection,
  type LiveSort,
} from '../api/liveCam';
import { useFavorites } from '../composables/useFavorites';

const router = useRouter();
const { has: hasFav, toggle: toggleFav } = useFavorites();

const sections = ref<LiveSection[]>([]);
const sorts = ref<LiveSort[]>([]);
const activeSection = ref('girls');
const activeSort = ref('stripRanking');

const items = ref<LiveModel[]>([]);
const page = ref(1);
const hasMore = ref(false);
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');

const draft = ref('');
const query = ref('');

const STATUS_LABEL: Record<string, string> = {
  public: '免費',
  groupShow: '付費',
  p2p: '一對一',
  private: '私秀',
  exclusivePrivate: '專屬私秀',
  idle: '空閒',
  offline: '離線',
};

const heading = computed(() => (query.value ? `搜尋「${query.value}」` : '正在直播'));

function statusLabel(m: LiveModel): string {
  return STATUS_LABEL[m.status] ?? (m.isLive ? '直播中' : '離線');
}

function formatViewers(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}萬`;
  return String(n);
}

async function load(reset = true) {
  if (reset) {
    page.value = 1;
    loading.value = true;
    error.value = '';
  } else {
    loadingMore.value = true;
  }

  try {
    if (query.value) {
      const res = await searchLive(query.value, page.value);
      items.value = reset ? res.items : [...items.value, ...res.items];
      hasMore.value = res.hasMore;
    } else {
      const res = await getLiveList({
        section: activeSection.value,
        sort: activeSort.value,
        page: page.value,
      });
      items.value = reset ? res.items : [...items.value, ...res.items];
      hasMore.value = res.hasMore;
    }
  } catch (e: any) {
    error.value = e?.response?.data?.error ?? '載入直播列表失敗，請稍後再試';
    if (reset) items.value = [];
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

function pickSection(key: string) {
  if (activeSection.value === key) return;
  activeSection.value = key;
  query.value = '';
  draft.value = '';
  void load(true);
}

function pickSort(key: string) {
  if (activeSort.value === key) return;
  activeSort.value = key;
  void load(true);
}

function submitSearch() {
  const next = draft.value.trim();
  query.value = next;
  void load(true);
}

function clearSearch() {
  draft.value = '';
  query.value = '';
  void load(true);
}

function loadMore() {
  if (loadingMore.value || !hasMore.value) return;
  page.value += 1;
  void load(false);
}

function open(m: LiveModel) {
  router.push({ name: 'live-watch', params: { id: m.id } });
}

onMounted(async () => {
  try {
    const meta = await getLiveMeta();
    sections.value = meta.sections;
    sorts.value = meta.sorts;
    if (meta.sections.length) activeSection.value = meta.sections[0].key;
  } catch { /* 分類拿不到就用預設值，列表仍可載入 */ }
  await load(true);
});
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <header class="live-hero mb-7 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">LIVE · NOW ON AIR</p>
      <h1 class="mt-2 text-4xl font-bold tracking-tight md:text-6xl">
        直播<span class="text-gradient">頻道</span>
      </h1>
      <p class="mt-3 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
        即時開播狀態、清晰度熱切換與線路備援；切換不斷流，聊天記錄一併帶上。
      </p>

      <form class="mt-6 flex max-w-3xl gap-2" @submit.prevent="submitSearch">
        <input
          v-model="draft"
          class="ui-field min-w-0 flex-1 px-4"
          type="search"
          maxlength="60"
          placeholder="搜尋主播名稱"
          aria-label="搜尋主播名稱"
        />
        <button type="submit" class="btn-primary inline-flex shrink-0 items-center gap-1.5">
          <AppIcon name="search" class="size-4" />
          搜尋
        </button>
        <button v-if="query" type="button" class="btn-ghost shrink-0" @click="clearSearch">重設</button>
      </form>

      <div v-if="sections.length && !query" class="mt-5 flex flex-wrap items-center gap-2">
        <button
          v-for="s in sections"
          :key="s.key"
          type="button"
          class="live-tab rounded-full px-4 py-2 text-xs font-medium transition-all"
          :class="activeSection === s.key
            ? 'is-active'
            : 'text-slate-500 hover:text-[rgb(var(--accent-1-rgb))] dark:text-slate-400'"
          @click="pickSection(s.key)"
        >
          <span class="mr-1">{{ s.emoji }}</span>{{ s.label }}
        </button>
      </div>

      <div v-if="sorts.length && !query" class="mt-3 flex flex-wrap items-center gap-2">
        <span class="text-[11px] text-slate-400">排序</span>
        <button
          v-for="s in sorts"
          :key="s.key"
          type="button"
          class="live-sort rounded-full px-3 py-1 text-[11px] font-medium transition-colors"
          :class="activeSort === s.key ? 'is-active' : 'text-slate-500 dark:text-slate-400'"
          @click="pickSort(s.key)"
        >
          {{ s.label }}
        </button>
      </div>
    </header>

    <div v-if="loading" class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <div v-for="i in 10" :key="i" class="space-y-2">
        <div class="aspect-[3/4] animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div class="h-3 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
      </div>
    </div>

    <div
      v-else-if="error"
      class="glass flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="alert-circle" class="size-8 text-rose-400" />
      {{ error }}
      <button type="button" class="btn-ghost" @click="load(true)">重試</button>
    </div>

    <template v-else>
      <div class="mb-4 flex items-baseline justify-between gap-3">
        <h2 class="text-lg font-semibold">{{ heading }}</h2>
        <span class="text-xs text-slate-400">{{ items.length }} 位{{ hasMore ? '+' : '' }}</span>
      </div>

      <div v-if="!items.length" class="glass rounded-2xl px-6 py-16 text-center text-sm text-slate-500">
        沒有找到正在直播的主播
      </div>

      <div v-else class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        <button
          v-for="m in items"
          :key="m.id"
          type="button"
          class="live-card group relative overflow-hidden rounded-2xl text-left transition-transform hover:-translate-y-1"
          @click="open(m)"
        >
          <div class="relative aspect-[3/4] overflow-hidden bg-slate-900">
            <img
              v-if="m.cover"
              :src="m.cover"
              :alt="m.username"
              class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
              loading="lazy"
              referrerpolicy="no-referrer"
            />
            <div v-else class="grid size-full place-items-center text-slate-600">
              <AppIcon name="user" class="size-10" />
            </div>

            <div class="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2">
              <span
                class="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white"
                :class="m.isLive ? 'bg-rose-500' : 'bg-slate-600'"
              >
                {{ m.isLive ? 'LIVE' : '離線' }}
              </span>
              <div class="flex items-center gap-1">
                <span
                  v-if="m.viewers"
                  class="rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur"
                >
                  {{ formatViewers(m.viewers) }} 在看
                </span>
                <span
                  role="button"
                  tabindex="0"
                  class="grid size-7 cursor-pointer place-items-center rounded-full bg-black/60 text-white backdrop-blur transition-colors hover:bg-black/80"
                  :title="hasFav('live', m.id) ? '取消收藏' : '收藏到我的收藏'"
                  @click.stop="toggleFav('live', { id: m.id, title: m.username, subtitle: '直播頻道', cover: m.cover, path: `/live/watch/${encodeURIComponent(m.id)}` })"
                  @keydown.enter.stop="toggleFav('live', { id: m.id, title: m.username, subtitle: '直播頻道', cover: m.cover, path: `/live/watch/${encodeURIComponent(m.id)}` })"
                >
                  <AppIcon name="star" class="size-3.5" :class="hasFav('live', m.id) ? 'text-amber-300' : ''" />
                </span>
              </div>
            </div>

            <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-2 pt-8">
              <div class="flex items-center gap-1">
                <span class="truncate text-xs font-semibold text-white">{{ m.username }}</span>
                <span v-if="m.isHd" class="rounded bg-white/20 px-1 text-[9px] font-bold text-white">HD</span>
                <span v-if="m.isNew" class="rounded bg-emerald-500 px-1 text-[9px] font-bold text-white">NEW</span>
              </div>
              <div class="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/70">
                <span v-if="m.country">{{ m.country }}</span>
                <span>{{ statusLabel(m) }}</span>
              </div>
            </div>
          </div>
        </button>
      </div>

      <div v-if="hasMore" class="mt-8 flex justify-center">
        <button type="button" class="btn-ghost inline-flex items-center gap-1.5" :disabled="loadingMore" @click="loadMore">
          <AppIcon name="refresh-cw" class="size-4" :class="{ 'animate-spin': loadingMore }" />
          {{ loadingMore ? '載入中…' : '載入更多' }}
        </button>
      </div>
    </template>
  </main>
</template>

<style scoped>
.live-hero {
  border: 1px solid color-mix(in srgb, var(--ui-accent) 22%, transparent);
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / 0.78), rgb(248 250 252 / 0.56));
}
:global(.dark) .live-hero {
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--ui-accent) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--ui-accent) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / 0.82), rgb(15 23 42 / 0.52));
}
.live-tab {
  border: 1px solid rgb(148 163 184 / 0.28);
  background: rgb(255 255 255 / 0.7);
}
:global(.dark) .live-tab {
  border-color: rgb(71 85 105 / 0.7);
  background: rgb(15 23 42 / 0.55);
}
.live-tab.is-active {
  border-color: transparent;
  background-image: linear-gradient(to right, rgb(var(--accent-1-rgb)), rgb(var(--accent-2-rgb)));
  color: #fff;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--ui-accent) 35%, transparent);
}
.live-sort {
  border: 1px solid rgb(148 163 184 / 0.25);
}
.live-sort.is-active {
  border-color: transparent;
  background: rgb(var(--accent-1-rgb));
  color: #fff;
}
.live-card {
  box-shadow: 0 8px 26px rgb(15 23 42 / 0.12);
}
:global(.dark) .live-card {
  box-shadow: 0 8px 26px rgb(0 0 0 / 0.45);
}
</style>
