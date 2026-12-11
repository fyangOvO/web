<script setup lang="ts">
/**
 * AI 聊天 / 搜索卡片页。
 * 由 Legado「AI 聊天/搜索」订阅源整理而来，卡片点击直达各 AI 站点。
 * 预留：后续对接「看板娘」对话入口（SiteCompanion 目前是展示型组件）。
 */
import { computed, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import { AI_GROUPS, AI_TOOLS } from '../data/aiTools';

const queryInput = ref('');
const query = ref('');
const activeGroup = ref('');

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  return AI_TOOLS.filter((t) => {
    const inGroup = !activeGroup.value || t.group === activeGroup.value;
    const inQuery = !q || t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.url.toLowerCase().includes(q);
    return inGroup && inQuery;
  });
});

function runSearch() { query.value = queryInput.value.trim(); }
function clearSearch() { queryInput.value = ''; query.value = ''; activeGroup.value = ''; }
function pickGroup(g: string) { activeGroup.value = activeGroup.value === g ? '' : g; }
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <header class="game-hero mb-8 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <div class="relative z-10">
        <p class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] ui-text-accent">
          <AppIcon name="sparkle" class="size-4" /> AI CHAT &amp; SEARCH
        </p>
        <h1 class="mt-3 text-4xl font-bold tracking-tight md:text-5xl">AI <span class="text-gradient">聊天 / 搜索</span></h1>
        <p class="mt-3 max-w-xl text-sm leading-6 text-slate-500 dark:text-slate-400">
          收錄 {{ AI_TOOLS.length }} 個 AI 助手與搜索入口，卡片一鍵直達。後續將對接看板娘對話。
        </p>
      </div>
    </header>

    <section class="glass mb-6 rounded-3xl p-3 sm:p-4">
      <form class="flex flex-wrap gap-2" @submit.prevent="runSearch">
        <div class="game-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
          <AppIcon name="search" class="size-4 shrink-0 text-slate-400" />
          <input v-model="queryInput" class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
            placeholder="搜尋 AI 工具名稱" aria-label="搜尋 AI 工具名稱" />
        </div>
        <button type="submit" class="btn-primary rounded-2xl px-5">搜尋</button>
        <button v-if="query || activeGroup" type="button" class="btn-ghost rounded-2xl" @click="clearSearch">清除</button>
      </form>
      <div class="mt-3 flex flex-wrap gap-2">
        <button v-for="g in AI_GROUPS" :key="g" type="button"
          class="rounded-full px-3 py-1.5 text-xs font-medium transition"
          :class="activeGroup === g ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
          @click="pickGroup(g)">{{ g }}</button>
      </div>
    </section>

    <div class="mb-3 flex items-center justify-between">
      <h2 class="text-lg font-semibold">{{ query ? `「${query}」的搜尋結果` : activeGroup || '全部 AI 工具' }}</h2>
      <span class="text-xs text-slate-400">{{ filtered.length }} 個</span>
    </div>

    <p v-if="!filtered.length" class="glass rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
      沒有找到相符的 AI 工具，換個關鍵字試試。
    </p>

    <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <a v-for="tool in filtered" :key="tool.name" :href="tool.url" target="_blank" rel="noopener noreferrer"
        class="game-card group block overflow-hidden rounded-2xl" :title="`前往：${tool.name}`">
        <div class="relative aspect-[4/3] w-full overflow-hidden">
          <GeneratedCover :seed="tool.name" :title="tool.name" :icon="tool.icon" variant="wide" :show-title="false" />
          <span class="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100" aria-hidden="true">
            <AppIcon name="external" class="size-3.5" />
          </span>
        </div>
        <div class="px-2.5 pb-3 pt-2">
          <p class="line-clamp-1 text-xs font-semibold">{{ tool.name }}</p>
          <p class="mt-1 line-clamp-2 text-[10px] leading-4 text-slate-400">{{ tool.desc }}</p>
        </div>
      </a>
    </div>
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
.game-card { background: rgb(255 255 255 / .72); ring: 1px solid rgb(148 163 184 / .2); transition: transform .3s, box-shadow .3s; }
.game-card:hover { transform: translateY(-4px); box-shadow: 0 18px 36px rgb(15 23 42 / .18); }
:global(.dark) .game-card { background: rgb(15 23 42 / .6); }
</style>
