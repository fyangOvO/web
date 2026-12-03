<script setup lang="ts">
/** 我的书架：读取本地书架与阅读进度，支持继续阅读、排序与移出。 */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { useBookshelf, type ShelfItem } from '../composables/useBookshelf';

const router = useRouter();
const { shelf, toggle } = useBookshelf();
const sort = ref('recent');

const SORTS = [
  { value: 'recent', label: '最近阅读' },
  { value: 'added', label: '加入时间' },
  { value: 'progress', label: '阅读进度' },
];

const sortedShelf = computed(() => {
  const list = [...shelf.value];
  if (sort.value === 'added') return list.sort((a, b) => b.addedAt - a.addedAt);
  if (sort.value === 'progress') return list.sort((a, b) => b.progress - a.progress);
  return list.sort((a, b) => b.readAt - a.readAt);
});

function coverTone(id: string) {
  const tones = ['from-amber-500 to-rose-600', 'from-cyan-500 to-blue-700', 'from-violet-500 to-fuchsia-600', 'from-emerald-500 to-teal-700'];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return tones[h % tones.length];
}

function formatTime(ts: number) {
  if (!ts) return '未开始阅读';
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚读过';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 2_592_000_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}

function continueRead(item: ShelfItem) {
  router.push({ name: 'novel-read', params: { id: item.id, chapterId: item.chapterId || 'c001' } });
}
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-32">
    <section v-reveal class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-600 dark:text-cyan-400">
          My Bookshelf
        </p>
        <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-4xl">
          我的<span class="text-gradient">书架</span>
        </h1>
        <p class="mt-3 text-sm text-slate-600 dark:text-slate-400">
          共 {{ shelf.length }} 本 · 阅读进度保存在本机浏览器，不会上传。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <RouterLink to="/novel" class="btn-ghost">
          <AppIcon name="chevron-left" class="size-4" />
          返回书库
        </RouterLink>
        <select v-if="shelf.length" v-model="sort" class="ui-field w-auto text-xs" aria-label="书架排序">
          <option v-for="o in SORTS" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </div>
    </section>

    <div v-if="!shelf.length" v-reveal class="glass mt-10 rounded-2xl px-6 py-20 text-center">
      <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-slate-100 dark:bg-slate-800">
        <AppIcon name="book" class="size-7 text-[rgb(var(--accent-1-rgb))]" />
      </div>
      <h2 class="mt-5 text-base font-semibold text-slate-900 dark:text-white">书架还是空的</h2>
      <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">在书库里点「加书架」，这里就会出现你收藏的书。</p>
      <RouterLink to="/novel" class="btn-primary mt-6 inline-flex items-center gap-2">
        <AppIcon name="book" class="size-4" />
        去书库挑书
      </RouterLink>
    </div>

    <div v-else class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="item in sortedShelf"
        :key="item.id"
        v-reveal
        class="glass overflow-hidden rounded-2xl ring-1 ring-slate-200/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:ring-slate-700/70"
      >
        <div class="flex gap-4 p-4">
          <div class="relative size-20 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br shadow-md" :class="coverTone(item.id)">
            <div class="flex size-full flex-col items-center justify-center px-2 text-center text-white">
              <AppIcon name="book" class="size-6 opacity-80" />
              <span class="mt-1.5 line-clamp-2 text-xs font-semibold leading-tight">{{ item.title }}</span>
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <h2 class="truncate text-base font-semibold text-slate-900 dark:text-white">{{ item.title }}</h2>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ item.author }} · {{ item.category }}</p>
            <p class="mt-2 truncate text-[11px] text-slate-400">{{ item.chapterTitle || '尚未开始阅读' }}</p>
            <p class="mt-1 text-[11px] text-slate-400">{{ formatTime(item.readAt) }}</p>
          </div>
        </div>
        <div class="px-4">
          <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>阅读进度</span>
            <span>{{ item.progress }}%</span>
          </div>
          <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div
              class="h-full rounded-full bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))]"
              :style="{ width: `${Math.max(2, Math.min(100, item.progress))}%` }"
            />
          </div>
        </div>
        <div class="mt-4 flex items-center justify-between border-t border-slate-200/70 px-4 py-3 dark:border-slate-700/70">
          <button type="button" class="btn-ghost ui-btn--xs" title="移出书架" @click="toggle(item)">
            <AppIcon name="trash" class="size-3.5" />
            移出
          </button>
          <button type="button" class="btn-primary ui-btn--xs" @click="continueRead(item)">
            <AppIcon name="book" class="size-3.5" />
            {{ item.progress > 0 ? '继续阅读' : '开始阅读' }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>
