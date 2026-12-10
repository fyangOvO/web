<script setup lang="ts">
/**
 * 「ONE · 一个」影视频道：影评图文列表 + 电影资料与正文阅读弹窗。
 * 内容版权归「一个」及原作者所有，仅作阅读展示，弹窗内提供原文入口。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from '../ui/AppIcon.vue';
import GeneratedCover from '../GeneratedCover.vue';
import {
  getOneMovies,
  getOneMovie,
  type OneMovieItem,
  type OneMovieDetail,
} from '../../api/one';

const props = defineProps<{ hideHeader?: boolean }>();

const items = ref<OneMovieItem[]>([]);
const cursor = ref('');
const hasMore = ref(false);
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');

const active = ref<OneMovieItem | null>(null);
const detail = ref<OneMovieDetail | null>(null);
const detailLoading = ref(false);
const detailError = ref('');

async function loadFirst() {
  loading.value = true;
  error.value = '';
  try {
    const res = await getOneMovies();
    items.value = res.items;
    cursor.value = res.nextCursor;
    hasMore.value = Boolean(res.nextCursor);
  } catch {
    items.value = [];
    error.value = '影评内容暂时不可用，请稍后再试';
  } finally {
    loading.value = false;
  }
}

async function loadMore() {
  if (!hasMore.value || loadingMore.value || !cursor.value) return;
  loadingMore.value = true;
  try {
    const res = await getOneMovies(cursor.value);
    const seen = new Set(items.value.map((x) => x.id));
    items.value = items.value.concat(res.items.filter((x) => !seen.has(x.id)));
    cursor.value = res.nextCursor;
    hasMore.value = Boolean(res.nextCursor);
  } catch {
    hasMore.value = false;
  } finally {
    loadingMore.value = false;
  }
}

async function open(item: OneMovieItem) {
  active.value = item;
  detail.value = null;
  detailError.value = '';
  detailLoading.value = true;
  try {
    detail.value = await getOneMovie(item.movieId || item.id);
  } catch {
    detailError.value = '这篇影评加载失败，请稍后再试';
  } finally {
    detailLoading.value = false;
  }
}

function close() {
  active.value = null;
  detail.value = null;
  detailError.value = '';
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && active.value) close();
}

function formatReads(n: number) {
  if (!n) return '';
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万阅读`;
  return `${n} 阅读`;
}

watch(active, (v) => {
  document.body.style.overflow = v ? 'hidden' : '';
});

onMounted(() => {
  loadFirst();
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  document.body.style.overflow = '';
});
</script>

<template>
  <section :class="props.hideHeader ? '' : 'mt-10'">
    <div v-if="!props.hideHeader" class="flex flex-wrap items-baseline justify-between gap-3">
      <h2 class="text-lg font-semibold text-slate-900 dark:text-white">一个影视 · 影评与电影资料</h2>
      <span v-if="!loading && !error" class="text-xs text-slate-400">{{ items.length }} 篇</span>
    </div>
    <p v-if="!props.hideHeader" class="mt-1.5 max-w-2xl text-[11px] leading-relaxed text-slate-400">
      内容来自「ONE · 一个」影视频道，含影评正文、导演主演与剧照资料；版权归原作者所有，每篇都可跳转原文。
    </p>

    <div v-if="loading" class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div v-for="i in 6" :key="i" class="glass animate-pulse overflow-hidden rounded-2xl">
        <div class="aspect-[16/10] bg-slate-200/70 dark:bg-slate-800/70" />
        <div class="space-y-2 p-4">
          <div class="h-3.5 w-4/5 rounded bg-slate-300/70 dark:bg-slate-700" />
          <div class="h-2.5 w-full rounded bg-slate-300/50 dark:bg-slate-700" />
          <div class="h-2.5 w-2/3 rounded bg-slate-300/50 dark:bg-slate-700" />
        </div>
      </div>
    </div>

    <div
      v-else-if="error"
      class="glass mt-6 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="film" class="size-7 text-rose-400" />
      {{ error }}
      <button type="button" class="btn-ghost" @click="loadFirst">
        <AppIcon name="refresh-cw" class="size-4" />
        重新加载
      </button>
    </div>

    <div
      v-else-if="!items.length"
      class="glass mt-6 flex flex-col items-center gap-2 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="film" class="size-7" />
      暂时没有影评内容
    </div>

    <template v-else>
      <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="m in items"
          :key="m.id"
          v-reveal
          class="glass group flex cursor-pointer flex-col overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
          @click="open(m)"
        >
          <div class="relative aspect-[16/10] overflow-hidden bg-slate-200 dark:bg-slate-800">
            <GeneratedCover :seed="m.id" :title="m.title" :image="m.cover" variant="wide" icon="film" :show-title="false" />
            <span
              v-if="m.subtitle"
              class="absolute bottom-2 left-2 max-w-[85%] truncate rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] text-white/90"
            >
              {{ m.subtitle }}
            </span>
          </div>
          <div class="flex flex-1 flex-col p-4">
            <h3 class="line-clamp-2 text-sm font-semibold leading-snug text-slate-800 dark:text-slate-100">
              {{ m.title }}
            </h3>
            <p class="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {{ m.forward }}
            </p>
            <div class="mt-auto flex items-center justify-between pt-3 text-[11px] text-slate-400">
              <span class="flex items-center gap-1">
                <AppIcon name="user" class="size-3" />
                {{ m.author || '一个' }}
              </span>
              <span>{{ m.date }}</span>
            </div>
          </div>
        </article>
      </div>

      <div v-if="hasMore" class="mt-6 flex justify-center">
        <button
          type="button"
          class="btn-ghost ui-btn--sm"
          :disabled="loadingMore"
          @click="loadMore"
        >
          <AppIcon name="refresh-cw" class="size-3.5" :class="{ 'animate-spin': loadingMore }" />
          {{ loadingMore ? '加载中…' : '加载更多影评' }}
        </button>
      </div>
    </template>

    <!-- 影评详情：左侧电影资料，右侧正文阅读；弹窗自身滚动，标题栏常驻 -->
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
            <header
              class="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-700 md:px-6"
            >
              <div class="min-w-0">
                <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[rgb(var(--accent-1-rgb))]">
                  One · Movie
                </p>
                <h2 class="mt-1 line-clamp-2 text-base font-semibold text-slate-900 dark:text-white md:text-lg">
                  {{ detail?.title || active.title }}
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
            <div v-if="detailLoading" class="space-y-4 p-6">
              <div class="h-4 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div class="h-3 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div class="h-3 w-11/12 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div class="h-3 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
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
                <div class="overflow-hidden rounded-2xl bg-slate-200 ring-1 ring-slate-200/70 dark:bg-slate-800 dark:ring-slate-700/70">
                  <div class="relative aspect-[2/3] w-full overflow-hidden">
                    <GeneratedCover :seed="detail.id" :title="detail.title" :image="detail.poster || detail.cover" variant="poster" icon="film" :show-title="false" />
                  </div>
                </div>

                <dl v-if="detail.info.length" class="mt-4 space-y-2 text-[12px] leading-relaxed">
                  <div v-for="row in detail.info" :key="row.label + row.value" class="flex gap-2">
                    <dt class="w-16 shrink-0 text-slate-400">{{ row.label.replace('制片国家/地区', '国家/地区') || '信息' }}</dt>
                    <dd class="min-w-0 flex-1 text-slate-600 dark:text-slate-300">{{ row.value }}</dd>
                  </div>
                </dl>

                <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                  <span v-if="detail.score > 0" class="font-semibold text-amber-500">★ {{ detail.score.toFixed(1) }}</span>
                  <span v-if="formatReads(detail.readNum)">{{ formatReads(detail.readNum) }}</span>
                </div>

                <div v-if="detail.photos.length" class="mt-4 grid grid-cols-2 gap-2">
                  <img
                    v-for="(p, i) in detail.photos.slice(0, 4)"
                    :key="p + i"
                    :src="p"
                    :alt="`${detail.title} 剧照 ${i + 1}`"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    class="aspect-[4/3] w-full rounded-lg object-cover"
                  />
                </div>

                <a
                  v-if="detail.pageUrl"
                  :href="detail.pageUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-ghost ui-btn--sm mt-4 inline-flex w-full items-center justify-center gap-1.5"
                >
                  <AppIcon name="external" class="size-3.5" />
                  阅读原文
                </a>
              </aside>

              <article class="min-w-0">
                <div
                  v-if="detail.synopsis"
                  class="rounded-2xl bg-slate-100/80 p-4 text-[13px] leading-7 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300"
                >
                  <p class="mb-1 text-[11px] font-semibold uppercase tracking-widest text-slate-400">剧情简介</p>
                  {{ detail.synopsis }}
                </div>

                <template v-if="detail.stories.length">
                  <div v-for="story in detail.stories" :key="story.id" class="mt-6">
                    <h3 class="text-base font-semibold text-slate-900 dark:text-white md:text-lg">
                      {{ story.title }}
                    </h3>
                    <p class="mt-1 text-[11px] text-slate-400">
                      {{ [detail.storyAuthors || active.author, '来源：ONE · 一个'].filter(Boolean).join(' · ') }}
                    </p>

                    <div class="mt-4 space-y-4">
                      <template v-for="(b, i) in story.blocks" :key="i">
                        <h4
                          v-if="b.type === 'h'"
                          class="!mt-7 text-[15px] font-semibold text-slate-900 dark:text-white"
                        >
                          {{ b.text }}
                        </h4>
                        <blockquote
                          v-else-if="b.type === 'quote'"
                          class="border-l-2 border-[rgb(var(--accent-1-rgb))] pl-4 text-[14px] italic leading-7 text-slate-600 dark:text-slate-300"
                        >
                          {{ b.text }}
                        </blockquote>
                        <p
                          v-else-if="b.type === 'li'"
                          class="flex gap-2 text-[15px] leading-8 text-slate-700 dark:text-slate-300"
                        >
                          <span class="mt-2 size-1.5 shrink-0 rounded-full bg-[rgb(var(--accent-1-rgb))]" />
                          <span>{{ b.text }}</span>
                        </p>
                        <p v-else class="text-[15px] leading-8 text-slate-700 dark:text-slate-300">
                          {{ b.text }}
                        </p>
                      </template>
                    </div>
                  </div>
                </template>

                <p
                  v-else
                  class="mt-6 rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-400 dark:border-slate-700"
                >
                  这部电影暂无收录影评正文，可点左侧「阅读原文」查看。
                </p>

                <p class="mt-8 border-t border-slate-200 pt-4 text-[11px] text-slate-400 dark:border-slate-700">
                  正文版权归「ONE · 一个」及原作者所有，本站仅作阅读展示。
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
