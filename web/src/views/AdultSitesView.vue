<script setup lang="ts">
/**
 * 娛樂外鏈導航（純跳轉入口）。
 *
 * 只做一件事：把使用者送到來源站官網。
 * 不解析播放地址、不代理、不緩存、不抓取任何內容。
 */
import { computed, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import { ADULT_CATEGORIES, ADULT_SITES, type AdultCategory } from '../data/adultSites';

const ADULT_KEY = 'adult-sites:adult-confirmed';

const adultConfirmed = ref(localStorage.getItem(ADULT_KEY) === 'yes');
const queryInput = ref('');
const query = ref('');
const activeCategory = ref<AdultCategory | ''>('');

function acceptAdult() {
  adultConfirmed.value = true;
  localStorage.setItem(ADULT_KEY, 'yes');
}

const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  return ADULT_CATEGORIES.map((category) => {
    const items = ADULT_SITES.filter((s) => {
      if (s.category !== category) return false;
      if (activeCategory.value && activeCategory.value !== category) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q) || s.url.toLowerCase().includes(q);
    });
    return { category, items };
  }).filter((g) => g.items.length > 0);
});

const totalSites = computed(() => ADULT_SITES.length);

function runSearch() { query.value = queryInput.value.trim(); }
function clearSearch() { queryInput.value = ''; query.value = ''; activeCategory.value = ''; }
function pickCategory(c: AdultCategory) { activeCategory.value = activeCategory.value === c ? '' : c; }

function faviconOf(url: string) {
  try { return `https://icon.horse/icon/${new URL(url).hostname}`; } catch { return ''; }
}
function hostOf(url: string) {
  try { return new URL(url).hostname; } catch { return url; }
}
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <!-- 外链提示：未確認前不渲染任何站點 -->
    <div v-if="!adultConfirmed" class="mx-auto flex min-h-[65vh] max-w-xl items-center justify-center">
      <section class="glass w-full rounded-3xl p-8 text-center sm:p-12">
        <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-500/10 text-rose-500">
          <AppIcon name="external" class="size-7" />
        </div>
        <p class="mt-5 text-xs font-semibold uppercase tracking-[.28em] ui-text-accent">EXTERNAL LINKS</p>
        <h1 class="mt-2 text-3xl font-bold">娛樂外鏈</h1>
        <p class="mt-4 text-sm leading-7 text-slate-500">
          本頁只提供外部站點連結，不解析、不代理、不緩存任何內容。<br />
          點擊卡片將前往第三方站點，請遵守所在地法律及來源平台條款。
        </p>
        <div class="mt-6 flex justify-center gap-3">
          <RouterLink to="/" class="btn-ghost">返回首頁</RouterLink>
          <button type="button" class="btn-primary" @click="acceptAdult">我知道了，繼續</button>
        </div>
      </section>
    </div>

    <div v-else>
      <header class="adult-hero mb-8 overflow-hidden rounded-[2rem] px-5 py-8 sm:px-9 sm:py-10">
        <div class="relative z-10">
          <p class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] ui-text-accent">
            <AppIcon name="external" class="size-4" /> EXTERNAL LINKS
          </p>
          <h1 class="mt-3 text-4xl font-bold tracking-tight md:text-5xl">娛樂 <span class="text-gradient">外鏈</span></h1>
          <p class="mt-3 max-w-xl text-sm leading-6 text-slate-500 dark:text-slate-400">
            收錄 {{ totalSites }} 個站點的官網連結。本站不解析、不代理、不緩存任何內容，點卡片直接前往來源站。
          </p>
          <p class="mt-2 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
            <AppIcon name="external" class="size-3.5" />
            僅收錄站點首頁入口，不列舉站內分類路徑；內容由來源站提供。
          </p>
        </div>
      </header>

      <section class="glass mb-6 rounded-3xl p-3 sm:p-4">
        <form class="flex flex-wrap gap-2" @submit.prevent="runSearch">
          <div class="adult-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
            <AppIcon name="search" class="size-4 shrink-0 text-slate-400" />
            <input v-model="queryInput" class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
              placeholder="搜尋站點名稱 / 網域" aria-label="搜尋站點" />
          </div>
          <button type="submit" class="btn-primary rounded-2xl px-5">搜尋</button>
          <button v-if="query || activeCategory" type="button" class="btn-ghost rounded-2xl" @click="clearSearch">清除</button>
        </form>
        <div class="mt-3 flex flex-wrap gap-2">
          <button v-for="c in ADULT_CATEGORIES" :key="c" type="button"
            class="rounded-full px-3 py-1.5 text-xs font-medium transition"
            :class="activeCategory === c ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
            @click="pickCategory(c)">{{ c }}</button>
        </div>
      </section>

      <p v-if="!groups.length" class="glass rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
        沒有找到相符的站點，換個關鍵字試試。
      </p>

      <section v-for="g in groups" :key="g.category" class="mb-8">
        <h2 class="mb-3 flex items-center gap-2 text-lg font-semibold">
          <AppIcon name="link" class="size-4 ui-text-accent" />
          {{ g.category }}
          <span class="text-xs font-normal text-slate-400">{{ g.items.length }} 個</span>
        </h2>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <a v-for="item in g.items" :key="item.url" :href="item.url" target="_blank" rel="noopener noreferrer nofollow"
            class="adult-card group flex items-center gap-3 rounded-2xl p-3" :title="item.desc">
            <img :src="faviconOf(item.url)" :alt="item.name" class="size-8 shrink-0 rounded-lg"
              loading="lazy" referrerpolicy="no-referrer" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-semibold">{{ item.name }}</p>
              <p class="truncate text-[10px] text-slate-400">{{ item.desc }}</p>
              <p class="truncate text-[10px] text-slate-300 dark:text-slate-600">{{ hostOf(item.url) }}</p>
            </div>
            <AppIcon name="external" class="size-3.5 shrink-0 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100" />
          </a>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.adult-hero {
  border: 1px solid color-mix(in srgb, var(--accent-1) 22%, transparent);
  background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--accent-1) 15%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--accent-2) 11%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(255 255 255 / .78), rgb(248 250 252 / .56));
}
:global(.dark) .adult-hero {
  background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--accent-1) 19%, transparent), transparent 42%),
    radial-gradient(ellipse at 90% 100%, color-mix(in srgb, var(--accent-2) 13%, transparent), transparent 38%),
    linear-gradient(135deg, rgb(15 23 42 / .82), rgb(15 23 42 / .52));
}
.adult-search { border: 1px solid rgb(148 163 184 / .24); background: rgb(255 255 255 / .72); box-shadow: 0 10px 30px rgb(15 23 42 / .06); }
:global(.dark) .adult-search { background: rgb(15 23 42 / .72); }
.adult-card { background: rgb(255 255 255 / .7); border: 1px solid rgb(148 163 184 / .2); transition: transform .2s, box-shadow .2s; }
.adult-card:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgb(15 23 42 / .12); }
:global(.dark) .adult-card { background: rgb(15 23 42 / .6); }
</style>
