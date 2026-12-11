<script setup lang="ts">
/**
 * 娱乐天地专属的「工具箱 / 娱乐外链」页。
 *
 * 与前台个人站的 /toolbox、/adult-sites 分开：娱乐中心的卡片指向这里，
 * 用与资源站一致的胶囊 tab 切换两组内容。数据、搜索、筛选与外链跳转
 * 全部照搬现有两页，不解析、不代理、不缓存任何内容，也不改数据源。
 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { TOOL_BOXES, TOOL_GROUPS } from '../data/toolbox';
import { ADULT_CATEGORIES, ADULT_SITES, type AdultCategory } from '../data/adultSites';

const route = useRoute();
const router = useRouter();

type TabKey = 'toolbox' | 'adult';
const TABS: { key: TabKey; label: string; icon: string }[] = [
  { key: 'toolbox', label: '工具箱 / 网址导航', icon: 'tool' },
  { key: 'adult', label: '娱乐外链', icon: 'external' },
];

function tabFromQuery(): TabKey {
  return String(route.query.tab || '') === 'adult' ? 'adult' : 'toolbox';
}
const activeTab = ref<TabKey>(tabFromQuery());

function choose(tab: TabKey) {
  activeTab.value = tab;
  if (route.query.tab !== tab) router.replace({ query: { ...route.query, tab } });
}
watch(() => route.query.tab, (v) => {
  const next: TabKey = String(v || '') === 'adult' ? 'adult' : 'toolbox';
  if (next !== activeTab.value) activeTab.value = next;
});

/* ── 工具箱 ── */
const toolQueryInput = ref('');
const toolQuery = ref('');
const activeBox = ref('');
const activeCategory = ref('');
const toolGroups = computed(() => {
  const q = toolQuery.value.trim().toLowerCase();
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
function runToolSearch() { toolQuery.value = toolQueryInput.value.trim(); }
function clearToolSearch() { toolQueryInput.value = ''; toolQuery.value = ''; activeBox.value = ''; activeCategory.value = ''; }
function pickBox(b: string) { activeBox.value = activeBox.value === b ? '' : b; activeCategory.value = ''; }
function pickCat(c: string) { activeCategory.value = activeCategory.value === c ? '' : c; }

/* ── 娱乐外链 ── */
const ADULT_KEY = 'adult-sites:adult-confirmed';
const adultConfirmed = ref(localStorage.getItem(ADULT_KEY) === 'yes');
const adultQueryInput = ref('');
const adultQuery = ref('');
const activeAdultCategory = ref<AdultCategory | ''>('');
const adultGroups = computed(() => {
  const q = adultQuery.value.trim().toLowerCase();
  return ADULT_CATEGORIES.map((category) => {
    const items = ADULT_SITES.filter((s) => {
      if (s.category !== category) return false;
      if (activeAdultCategory.value && activeAdultCategory.value !== category) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q) || s.url.toLowerCase().includes(q);
    });
    return { category, items };
  }).filter((g) => g.items.length > 0);
});
const totalSites = computed(() => ADULT_SITES.length);
function acceptAdult() { adultConfirmed.value = true; localStorage.setItem(ADULT_KEY, 'yes'); }
function runAdultSearch() { adultQuery.value = adultQueryInput.value.trim(); }
function clearAdultSearch() { adultQueryInput.value = ''; adultQuery.value = ''; activeAdultCategory.value = ''; }
function pickAdultCategory(c: AdultCategory) { activeAdultCategory.value = activeAdultCategory.value === c ? '' : c; }

function faviconOf(url: string) {
  try { return `https://icon.horse/icon/${new URL(url).hostname}`; } catch { return ''; }
}
function hostOf(url: string) {
  try { return new URL(url).hostname; } catch { return url; }
}
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-28">
    <header v-reveal class="border-b border-slate-200/70 pb-7 dark:border-slate-700/60">
      <p class="text-[11px] font-semibold uppercase tracking-[0.35em] ui-text-accent">Links &amp; Toolbox</p>
      <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-5xl">
        工具箱 <span class="text-gradient">/ 娱乐导航</span>
      </h1>
      <p class="mt-3 max-w-2xl text-sm leading-7 text-slate-600 dark:text-slate-400">
        娱乐天地自己的网址导航，与个人站的入口分开。收录 {{ totalLinks }} 个实用网址与 {{ totalSites }} 个站点官网链接，
        用统一风格的 tab 切换；点击卡片直接前往来源站，本站不解析、不代理、不缓存任何内容。
      </p>
      <div class="mt-5 flex flex-wrap items-center gap-2">
        <RouterLink to="/hub" class="inline-flex min-h-9 items-center gap-1.5 rounded-full ui-bg-accent-soft px-3.5 py-1.5 text-[11px] font-medium ui-text-accent transition-transform hover:-translate-y-0.5">
          <AppIcon name="sparkle" class="size-3.5" />返回娱乐中心 →
        </RouterLink>
      </div>
    </header>

    <section v-reveal class="glass mt-8 rounded-2xl p-4 md:p-6">
      <div class="flex flex-wrap items-center gap-2">
        <AppIcon name="grid" class="size-4 ui-text-accent" />
        <h2 class="text-base font-semibold text-slate-800 dark:text-slate-100">内容切换</h2>
        <span class="text-[10px] text-slate-400">胶囊 tab 风格与资源站、动漫频道一致，链接可直接分享到当前 tab</span>
      </div>
      <div class="mt-4 flex gap-2 overflow-x-auto overscroll-x-contain pb-1" role="tablist" aria-label="工具与外链">
        <button
          v-for="t in TABS"
          :key="t.key"
          type="button"
          role="tab"
          :aria-selected="activeTab === t.key"
          class="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium transition-colors"
          :class="activeTab === t.key
            ? 'ui-active-gradient text-white'
            : 'bg-white/70 text-slate-500 ring-1 ring-slate-200 hover:ui-text-accent dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-700'"
          @click="choose(t.key)"
        >
          <AppIcon :name="t.icon" class="size-3.5" />
          {{ t.label }}
        </button>
      </div>
    </section>

    <!-- 工具箱 / 网址导航 -->
    <template v-if="activeTab === 'toolbox'">
      <section class="glass mt-6 rounded-3xl p-3 sm:p-4">
        <form class="flex flex-wrap gap-2" @submit.prevent="runToolSearch">
          <div class="hub-links-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
            <AppIcon name="search" class="size-4 shrink-0 text-slate-400" />
            <input v-model="toolQueryInput" class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
              placeholder="搜索名称 / 网址" aria-label="搜索工具" />
          </div>
          <button type="submit" class="btn-primary rounded-2xl px-5">搜索</button>
          <button v-if="toolQuery || activeBox || activeCategory" type="button" class="btn-ghost rounded-2xl" @click="clearToolSearch">清除</button>
        </form>
        <div class="mt-3 flex flex-wrap gap-2">
          <button v-for="b in TOOL_BOXES" :key="b" type="button"
            class="rounded-full px-3 py-1.5 text-xs font-medium transition"
            :class="activeBox === b ? 'ui-active-gradient text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
            @click="pickBox(b)">{{ b }}</button>
          <button v-for="g in [...new Set(TOOL_GROUPS.map((x) => x.category))]" :key="g" type="button"
            class="rounded-full px-3 py-1.5 text-xs font-medium transition"
            :class="activeCategory === g ? 'ui-active-gradient text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
            @click="pickCat(g)">{{ g }}</button>
        </div>
      </section>

      <p v-if="!toolGroups.length" class="glass mt-6 rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
        没有找到相符的网址，换个关键字试试。
      </p>

      <section v-for="g in toolGroups" :key="g.box + g.category" class="mt-8">
        <h2 class="mb-3 flex items-center gap-2 text-lg font-semibold">
          <AppIcon name="link" class="size-4 ui-text-accent" />
          {{ g.box }} · {{ g.category }}
          <span class="text-xs font-normal text-slate-400">{{ g.items.length }} 个</span>
        </h2>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <a v-for="item in g.items" :key="item.url" :href="item.url" target="_blank" rel="noopener noreferrer"
            class="hub-links-card group flex items-center gap-3 rounded-2xl p-3" :title="item.desc">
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
    </template>

    <!-- 娱乐外链 -->
    <template v-else>
      <div v-if="!adultConfirmed" class="flex justify-center py-10">
        <section class="glass w-full max-w-xl rounded-3xl p-8 text-center sm:p-12">
          <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-500/10 text-rose-500">
            <AppIcon name="external" class="size-7" />
          </div>
          <p class="mt-5 text-xs font-semibold uppercase tracking-[.28em] ui-text-accent">EXTERNAL LINKS</p>
          <h2 class="mt-2 text-3xl font-bold">娱乐外链</h2>
          <p class="mt-4 text-sm leading-7 text-slate-500">
            本页只提供外部站点链接，不解析、不代理、不缓存任何内容。<br />
            点击卡片将前往第三方站点，请遵守所在地法律及来源平台条款。
          </p>
          <div class="mt-6 flex justify-center gap-3">
            <button type="button" class="btn-ghost" @click="choose('toolbox')">去看看工具箱</button>
            <button type="button" class="btn-primary" @click="acceptAdult">我知道了，继续</button>
          </div>
        </section>
      </div>

      <template v-else>
        <section class="glass mt-6 rounded-3xl p-3 sm:p-4">
          <p class="mb-3 flex items-center gap-1.5 px-1 text-xs text-amber-600 dark:text-amber-400">
            <AppIcon name="external" class="size-3.5" />
            仅收录站点首页入口，不列举站内分类路径；内容由来源站提供。
          </p>
          <form class="flex flex-wrap gap-2" @submit.prevent="runAdultSearch">
            <div class="hub-links-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
              <AppIcon name="search" class="size-4 shrink-0 text-slate-400" />
              <input v-model="adultQueryInput" class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
                placeholder="搜索站点名称 / 网域" aria-label="搜索站点" />
            </div>
            <button type="submit" class="btn-primary rounded-2xl px-5">搜索</button>
            <button v-if="adultQuery || activeAdultCategory" type="button" class="btn-ghost rounded-2xl" @click="clearAdultSearch">清除</button>
          </form>
          <div class="mt-3 flex flex-wrap gap-2">
            <button v-for="c in ADULT_CATEGORIES" :key="c" type="button"
              class="rounded-full px-3 py-1.5 text-xs font-medium transition"
              :class="activeAdultCategory === c ? 'ui-active-gradient text-white shadow-sm' : 'bg-white/70 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700'"
              @click="pickAdultCategory(c)">{{ c }}</button>
          </div>
        </section>

        <p v-if="!adultGroups.length" class="glass mt-6 rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
          没有找到相符的站点，换个关键字试试。
        </p>

        <section v-for="g in adultGroups" :key="g.category" class="mt-8">
          <h2 class="mb-3 flex items-center gap-2 text-lg font-semibold">
            <AppIcon name="link" class="size-4 ui-text-accent" />
            {{ g.category }}
            <span class="text-xs font-normal text-slate-400">{{ g.items.length }} 个</span>
          </h2>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <a v-for="item in g.items" :key="item.url" :href="item.url" target="_blank" rel="noopener noreferrer nofollow"
              class="hub-links-card group flex items-center gap-3 rounded-2xl p-3" :title="item.desc">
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
      </template>
    </template>
  </div>
</template>

<style scoped>
.hub-links-search {
  border: 1px solid rgb(148 163 184 / .24);
  background: rgb(255 255 255 / .72);
  box-shadow: 0 10px 30px rgb(15 23 42 / .06);
}
:global(.dark) .hub-links-search { background: rgb(15 23 42 / .72); }
.hub-links-card {
  background: rgb(255 255 255 / .7);
  border: 1px solid rgb(148 163 184 / .2);
  transition: transform .2s, box-shadow .2s;
}
.hub-links-card:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgb(15 23 42 / .12); }
:global(.dark) .hub-links-card { background: rgb(15 23 42 / .6); }
</style>
