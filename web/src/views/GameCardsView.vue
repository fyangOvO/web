<script setup lang="ts">
/**
 * 遊戲卡片牆：把 EROLABS 遊戲書源做成相簿式卡片，點擊直達來源站。
 *
 * 这些游戏页是纯 SPA，服务端拿不到每款游戏的独立封面，
 * 因此由 GeneratedCover 按 slug 稳定生成渐变封面（游戏图标 + 名称），零外部请求、不会破图。
 */
import { computed, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import { GAMES } from '../data/games';

const queryInput = ref('');
const query = ref('');

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return GAMES;
  return GAMES.filter((g) => g.name.toLowerCase().includes(q) || g.slug.toLowerCase().includes(q));
});

function runSearch() {
  query.value = queryInput.value.trim();
}
function clearSearch() {
  queryInput.value = '';
  query.value = '';
}
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <header class="game-hero mb-8 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
      <div class="relative z-10">
        <p class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] ui-text-accent">
          <AppIcon name="gamepad" class="size-4" /> GAME COLLECTION
        </p>
        <h1 class="mt-3 text-4xl font-bold tracking-tight md:text-5xl">game<span class="text-gradient">時代</span></h1>
        <p class="mt-3 max-w-xl text-sm leading-6 text-slate-500 dark:text-slate-400">
          收錄 {{ GAMES.length }} 款遊戲，相簿式卡片一鍵直達來源站。封面由本站程序生成，不抓取第三方圖片。
        </p>
      </div>
    </header>

    <section class="glass mb-6 rounded-3xl p-3 sm:p-4">
      <form class="flex flex-wrap gap-2" @submit.prevent="runSearch">
        <div class="game-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
          <AppIcon name="search" class="size-4 shrink-0 text-slate-400" />
          <input
            v-model="queryInput"
            class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
            placeholder="搜尋遊戲名稱"
            aria-label="搜尋遊戲名稱"
          />
        </div>
        <button type="submit" class="btn-primary rounded-2xl px-5">搜尋</button>
        <button v-if="query" type="button" class="btn-ghost rounded-2xl" @click="clearSearch">清除</button>
      </form>
    </section>

    <div class="mb-3 flex items-center justify-between">
      <h2 class="text-lg font-semibold">{{ query ? `「${query}」的搜尋結果` : '全部遊戲' }}</h2>
      <span class="text-xs text-slate-400">{{ filtered.length }} 款</span>
    </div>

    <p
      v-if="!filtered.length"
      class="glass rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      沒有找到相符的遊戲，換個關鍵字試試。
    </p>

    <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      <a
        v-for="game in filtered"
        :key="game.slug"
        :href="game.url"
        target="_blank"
        rel="noopener noreferrer"
        class="game-card group block overflow-hidden rounded-2xl"
        :title="`前往來源站：${game.name}`"
      >
        <div class="relative aspect-[3/4] w-full overflow-hidden">
          <GeneratedCover
            :seed="game.slug"
            :title="game.name"
            icon="gamepad"
            variant="poster"
            :show-title="false"
          />
          <span
            class="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          >
            <AppIcon name="external" class="size-3.5" />
          </span>
        </div>
        <div class="px-2.5 pb-3 pt-2">
          <p class="line-clamp-2 text-xs font-semibold leading-5">{{ game.name }}</p>
          <p class="mt-1 truncate text-[10px] text-slate-400">EROLABS · 點擊前往</p>
        </div>
      </a>
    </div>

    <p class="mt-10 text-center text-[10px] leading-relaxed text-slate-400">
      遊戲由 EROLABS 提供；本站僅整理連結與程序化封面，不托管、不代理任何遊戲內容。請遵守來源平台條款與當地法律。
    </p>
  </main>
</template>

<style scoped>
.game-hero {
  position: relative;
  isolation: isolate;
  border: 1px solid color-mix(in srgb, var(--accent-1) 22%, transparent);
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--accent-1) 16%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--accent-2) 14%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / 0.78), rgb(248 250 252 / 0.56));
}
:global(.dark) .game-hero {
  background:
    radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--accent-1) 20%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--accent-2) 18%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / 0.82), rgb(15 23 42 / 0.52));
}
.game-search {
  border: 1px solid rgb(148 163 184 / 0.22);
  background: rgb(148 163 184 / 0.07);
}
.game-card {
  border: 1px solid rgb(148 163 184 / 0.2);
  background: color-mix(in srgb, white 82%, transparent);
  box-shadow: 0 5px 18px rgb(15 23 42 / 0.045);
  transition: transform 0.2s, box-shadow 0.2s;
}
.game-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 14px 30px rgb(15 23 42 / 0.11);
}
:global(.dark) .game-card {
  background: rgb(15 23 42 / 0.72);
}
</style>
