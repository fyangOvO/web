<script setup lang="ts">
/**
 * 工具箱 / 网址导航卡片页。
 * 由「新闻工具箱 / 阅读工具箱 / 娱乐工具箱」三个 Legado 订阅源的
 * sortUrl 收藏夹整理而来，分类标签 + 链接网格，点击外链直达。
 */
import { computed, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import { TOOL_BOXES, TOOL_GROUPS } from '../data/toolbox';

const queryInput = ref('');
const query = ref('');
const activeBox = ref('');
const activeCategory = ref('');

const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  return TOOL_GROUPS.filter((g) => {
    const inBox = !activeBox.value || g.box === activeBox.value;
    const inCat = !activeCategory.value || g.category === activeCategory.value;
    const items = !q ? g.items : g.items.filter((i) =>
      i.name.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q) || i.url.toLowerCase().includes(q));
    return inBox && inCat && items.length > 0;
  }).map((g) => ({
    ...g,
    items: !q ? g.items : g.items.filter((i) =>
      i.name.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q) || i.url.toLowerCase().includes(q)),
  }));
});

const totalLinks = computed(() => TOOL_GROUPS.reduce((n, g) => n + g.items.length, 0));

function runSearch() { query.value = queryInput.value.trim(); }
function clearSearch() { queryInput.value = ''; query.value = ''; activeBox.value = ''; activeCategory.value = ''; }
function pickBox(b: string) { activeBox.value = activeBox.value === b ? '' : b; activeCategory.value = ''; }
function pickCat(c: string) { activeCategory.value = activeCategory.value === c ? '' : c; }

function faviconOf(url: string) {
  try { return `https://icon.horse/icon/${new URL(url).hostname}`; } catch { return ''; }
}
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <header class="game-hero mb-8 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <div class="relative z-10">
        <p class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] ui-text-accent">
          <AppIcon name="tool" class="size-4" /> TOOLBOX &amp; NAVIGATION
        </p>
        <h1 class="mt-3 text-4xl font-bold tracking-tight md:text-5xl">工具箱 <span class="text-gradient">/ 网址导航</span></h1>
        <p class="mt-3 max-w-xl text-sm leading-6 text-slate-500 dark:text-slate-400">
          收錄 {{ totalLinks }} 個實用網址，涵蓋新聞、閱讀、娛樂三大工具箱。點卡片直達。
        </p>
      </div>
    </header>

    <section class="glass mb-6 rounded-3xl p-3 sm:p-4">
      <form class="flex flex-wrap gap-2" @submit.prevent="runSearch">
        <div class="game-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
          <AppIcon name="search" class="size-4 shrink-0 text-slate-400" />
          <input v-model="queryInput" class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
            placeholder="搜尋名稱 / 網址" aria-label="搜尋工具" />
        </div>
        <button type="submit" class="btn-primary rounded-2xl px-5">搜尋</button>
        <button v-if="query || activeBox || activeCategory" type="button" class="btn-ghost rounded-2xl" @click="clearSearch">清除</button>
      </form>
      <div class="mt-3 flex flex-wrap gap-2">
        <button v-for="b in TOOL_BOXES" :key="b" type="button"
          class="rounded-full px-3 py-1.5 text-xs font-medium transition"
          :class="activeBox === b ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
          @click="pickBox(b)">{{ b }}</button>
        <button v-for="g in [...new Set(TOOL_GROUPS.map((x) => x.category))]" :key="g" type="button"
          class="rounded-full px-3 py-1.5 text-xs font-medium transition"
          :class="activeCategory === g ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
          @click="pickCat(g)">{{ g }}</button>
      </div>
    </section>

    <p v-if="!groups.length" class="glass rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
      沒有找到相符的網址，換個關鍵字試試。
    </p>

    <section v-for="g in groups" :key="g.box + g.category" class="mb-8">
      <h2 class="mb-3 flex items-center gap-2 text-lg font-semibold">
        <AppIcon name="link" class="size-4 ui-text-accent" />
        {{ g.box }} · {{ g.category }}
        <span class="text-xs font-normal text-slate-400">{{ g.items.length }} 個</span>
      </h2>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <a v-for="item in g.items" :key="item.url" :href="item.url" target="_blank" rel="noopener noreferrer"
          class="tool-card group flex items-center gap-3 rounded-2xl p-3" :title="item.desc">
          <img :src="faviconOf(item.url)" :alt="item.name" class="size-8 shrink-0 rounded-lg"
            loading="lazy" referrerpolicy="no-referrer" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-semibold">{{ item.name }}</p>
            <p class="truncate text-[10px] text-slate-400">{{ item.desc }}</p>
          </div>
          <AppIcon name="external" class="size-3.5 shrink-0 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100" />
        </a>
      </div>
    </section>
  </main>
</template>

<style scoped>
.game-hero {
  border: 1px solid color-mix(in srgb, var(--accent-1) 22%, transparent);
  background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--accent-1) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--accent-2) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / .78), rgb(248 250 252 / .56));
}
:global(.dark) .game-hero {
  background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--accent-1) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--accent-2) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / .82), rgb(15 23 42 / .52));
}
.game-search { border: 1px solid rgb(148 163 184 / .24); background: rgb(255 255 255 / .72); box-shadow: 0 10px 30px rgb(15 23 42 / .06); }
:global(.dark) .game-search { background: rgb(15 23 42 / .72); }
.tool-card { background: rgb(255 255 255 / .7); border: 1px solid rgb(148 163 184 / .2); transition: transform .2s, box-shadow .2s; }
.tool-card:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgb(15 23 42 / .12); }
:global(.dark) .tool-card { background: rgb(15 23 42 / .6); }
</style>
