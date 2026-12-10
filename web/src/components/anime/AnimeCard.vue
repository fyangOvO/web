<script setup lang="ts">
/**
 * 动漫目录卡片：只展示来源站公开的片名、封面、简介与详情链接。
 * 点击卡片正文打开站内详情（含相关推荐），「来源详情」外链直达来源站。
 */
import AppIcon from '../ui/AppIcon.vue';
import type { AnimeEntry } from '../../api/anime';
import { useFavorites } from '../../composables/useFavorites';

const props = defineProps<{ entry: AnimeEntry }>();
const emit = defineEmits<{ open: [entry: AnimeEntry] }>();
const { has: hasFav, toggle: toggleFav } = useFavorites();
function favoriteId(entry: AnimeEntry) { return `${entry.sourceId}:${entry.item.id}`; }
function onFav() {
  toggleFav('anime', {
    id: favoriteId(props.entry),
    title: props.entry.item.title,
    subtitle: props.entry.item.meta || props.entry.categoryName,
    cover: props.entry.item.cover,
    path: '/anime',
  });
}

function onImageError(event: Event): void {
  (event.target as HTMLImageElement).style.visibility = 'hidden';
}
</script>

<template>
  <article class="group flex min-w-0 gap-3 rounded-2xl border border-slate-200/80 bg-white/60 p-2.5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg dark:border-slate-700/80 dark:bg-slate-900/50">
    <button
      type="button"
      class="relative h-28 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800"
      :aria-label="`查看 ${entry.item.title} 详情`"
      @click="emit('open', entry)"
    >
      <img
        v-if="entry.item.cover"
        :src="entry.item.cover"
        :alt="entry.item.title"
        loading="lazy"
        referrerpolicy="no-referrer"
        class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
        @error="onImageError"
      />
      <span v-else class="grid size-full place-items-center text-slate-300"><AppIcon name="film" class="size-6" /></span>
    </button>
    <div class="flex min-w-0 flex-1 flex-col">
      <button type="button" class="min-w-0 text-left" @click="emit('open', entry)">
        <h3 class="line-clamp-2 text-xs font-semibold text-slate-800 dark:text-slate-100">{{ entry.item.title }}</h3>
      </button>
      <p class="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-400">{{ entry.item.meta || entry.categoryName }}</p>
      <div class="mt-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-2">
        <a
          v-if="entry.item.detailUrl"
          :href="entry.item.detailUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-9 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[10px] font-medium text-slate-600 transition-colors ui-hover-accent dark:bg-slate-800 dark:text-slate-300"
        >
          来源详情 <AppIcon name="external" class="size-3" />
        </a>
        <span v-else class="text-[10px] text-slate-400">仅目录资料</span>
        <span class="min-w-0 truncate text-[10px] text-slate-400">{{ entry.item.sourceLabel }}</span>
        <button
          type="button"
          class="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[10px] font-medium transition-colors ui-hover-accent"
          :class="hasFav('anime', favoriteId(entry)) ? 'text-amber-500' : 'text-slate-400'"
          :title="hasFav('anime', favoriteId(entry)) ? '取消收藏' : '收藏到我的收藏'"
          @click.stop="onFav"
        >
          <AppIcon name="star" class="size-3.5" />
          {{ hasFav('anime', favoriteId(entry)) ? '已收藏' : '收藏' }}
        </button>
      </div>
    </div>
  </article>
</template>
