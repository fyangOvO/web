<script setup lang="ts">
/**
 * FavoritesView — 统一收藏中心
 * 汇总小说书架、漫画收藏、短剧/橙果/黄果想看清单，以及视频/动漫/直播的收藏，
 * 按板块分组展示，可直接跳转或取消收藏。所有数据保存在本机浏览器。
 */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import { useFavorites, FAVORITE_KIND_LABEL, type FavoriteItem, type FavoriteKind } from '../composables/useFavorites';

const router = useRouter();
const { all, count, refresh, remove } = useFavorites();

const activeKind = ref<FavoriteKind | 'all'>('all');
const keyword = ref('');

const KINDS: FavoriteKind[] = ['novel', 'manga', 'video', 'anime', 'drama', 'live'];
const KIND_ICON: Record<FavoriteKind, string> = {
  novel: 'book', manga: 'image', video: 'film', anime: 'sparkle', drama: 'zap', live: 'radio',
};

onMounted(refresh);

const filtered = computed(() => {
  let list = all.value;
  if (activeKind.value !== 'all') list = list.filter((i) => i.kind === activeKind.value);
  const q = keyword.value.trim().toLowerCase();
  if (q) list = list.filter((i) => i.title.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q));
  return [...list].sort((a, b) => b.addedAt - a.addedAt);
});

function kindCount(kind: FavoriteKind | 'all') {
  return kind === 'all' ? all.value.length : all.value.filter((i) => i.kind === kind).length;
}
function open(item: FavoriteItem) {
  // 有详情还原参数的（如动漫弹窗），把快照带在 query 上，目标页据此直接打开详情
  if (item.detail) {
    void router.push({ path: item.path, query: { favDetail: item.detail } });
    return;
  }
  void router.push(item.path);
}
function removeItem(item: FavoriteItem) { remove(item); refresh(); }
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
    <section v-reveal class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-xs font-semibold uppercase tracking-[0.3em] ui-text-accent">My Favorites</p>
        <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-4xl">
          我的<span class="text-gradient">收藏</span>
        </h1>
        <p class="mt-3 text-sm text-slate-600 dark:text-slate-400">
          共 {{ count }} 项 · 汇总各板块想看内容，保存在本机浏览器，不会上传。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <RouterLink to="/hub" class="btn-ghost">
          <AppIcon name="chevron-left" class="size-4" />
          返回娱乐中心
        </RouterLink>
      </div>
    </section>

    <!-- 板块筛选 -->
    <div v-reveal class="glass mt-8 flex flex-wrap items-center gap-2 rounded-2xl p-3">
      <button
        type="button"
        class="rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors"
        :class="activeKind === 'all' ? 'text-white shadow' : 'text-slate-500 hover:ui-text-accent dark:text-slate-400'"
        :style="activeKind === 'all' ? { background: 'var(--accent-1)' } : {}"
        @click="activeKind = 'all'"
      >全部 {{ count }}</button>
      <button
        v-for="k in KINDS"
        :key="k"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors"
        :class="activeKind === k ? 'text-white shadow' : 'text-slate-500 hover:ui-text-accent dark:text-slate-400'"
        :style="activeKind === k ? { background: 'var(--accent-1)' } : {}"
        @click="activeKind = k"
      >
        <AppIcon :name="KIND_ICON[k]" class="size-3.5" />
        {{ FAVORITE_KIND_LABEL[k] }} {{ kindCount(k) }}
      </button>
      <input
        v-model="keyword"
        class="ui-field ml-auto min-w-0 flex-1 px-3 py-1.5 text-xs sm:max-w-52"
        placeholder="搜索收藏…"
      />
    </div>

    <!-- 空态 -->
    <div v-if="!filtered.length" v-reveal class="glass mt-10 rounded-2xl px-6 py-20 text-center">
      <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-slate-100 dark:bg-slate-800">
        <AppIcon name="star" class="size-7 text-[rgb(var(--accent-1-rgb))]" />
      </div>
      <h2 class="mt-5 text-base font-semibold text-slate-900 dark:text-white">
        {{ count ? '没有匹配的收藏' : '收藏夹还是空的' }}
      </h2>
      <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
        {{ count ? '换个关键词或切换板块看看。' : '在各板块点「收藏 / 加书架」，这里就会出现你想看的内容。' }}
      </p>
      <RouterLink to="/hub" class="btn-primary mt-6 inline-flex items-center gap-2">
        <AppIcon name="sparkle" class="size-4" />
        去娱乐中心逛逛
      </RouterLink>
    </div>

    <!-- 收藏列表 -->
    <div v-else class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="(item, i) in filtered"
        :key="`${item.kind}-${item.id}-${i}`"
        v-reveal
        class="glass group overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
      >
        <button type="button" class="flex w-full gap-4 p-4 text-left" @click="open(item)">
          <div class="relative size-20 shrink-0 overflow-hidden rounded-xl shadow-md">
            <img v-if="item.cover" :src="item.cover" :alt="item.title" class="size-full object-cover" />
            <GeneratedCover v-else :seed="item.id" :title="item.title" variant="book" :icon="KIND_ICON[item.kind]" />
          </div>
          <div class="min-w-0 flex-1">
            <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <AppIcon :name="KIND_ICON[item.kind]" class="size-3" />
              {{ FAVORITE_KIND_LABEL[item.kind] }}
            </span>
            <h2 class="mt-1.5 truncate text-base font-semibold text-slate-900 dark:text-white">{{ item.title }}</h2>
            <p class="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{{ item.subtitle || '点击进入查看' }}</p>
          </div>
        </button>
        <div class="flex items-center justify-between border-t border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
          <button type="button" class="btn-ghost ui-btn--xs" title="取消收藏" @click="removeItem(item)">
            <AppIcon name="trash" class="size-3.5" />
            取消收藏
          </button>
          <button type="button" class="btn-primary ui-btn--xs" @click="open(item)">
            前往查看
            <AppIcon name="chevron-right" class="size-3.5" />
          </button>
        </div>
      </article>
    </div>
  </div>
</template>
