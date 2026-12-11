<script setup lang="ts">
/**
 * 资源站导航：从影视页左侧栏独立出来的前台页。
 * 用与动漫频道一致的胶囊 tab 切换各资源站，目录搜索/详情/播放仍复用现有组件，
 * 没有改动任何解析逻辑；只是把入口从侧栏搬到独立页面。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import ResourceCatalogPanel from '../components/video/ResourceCatalogPanel.vue';
import {
  getCatalogProviders,
  getCatalogSources,
  type CatalogProvider,
  type CatalogResource,
  type CatalogSource,
} from '../api/videoCatalog';

const route = useRoute();
const router = useRouter();

const sources = ref<CatalogSource[]>([]);
const providers = ref<CatalogProvider[]>([]);
const loading = ref(true);
const error = ref('');

const resourceEntries = computed<CatalogResource[]>(() => [
  ...sources.value.map((s) => ({
    key: `sakura:${s.id}`,
    type: 'sakura' as const,
    id: s.id,
    label: s.label,
    home: s.home,
    categories: s.categories,
  })),
  ...providers.value.map((p) => ({
    key: `aggregate:${p.id}`,
    type: 'aggregate' as const,
    id: p.id,
    label: p.label,
    home: p.home,
    categories: [],
  })),
]);

/** 选中的资源站写入地址栏 ?r=，方便直接分享某个站点的目录 */
const activeKey = ref(String(route.query.r || ''));
const activeResource = computed(() => resourceEntries.value.find((r) => r.key === activeKey.value) ?? null);

function resourceIcon(type: CatalogResource['type']): string {
  return type === 'sakura' ? 'spark' : 'database';
}

function choose(key: string) {
  activeKey.value = key;
  if (route.query.r !== key) router.replace({ query: { ...route.query, r: key } });
}

// 浏览器前进/后退时跟着地址栏走
watch(
  () => route.query.r,
  (value) => {
    const key = String(value || '');
    if (key && key !== activeKey.value && resourceEntries.value.some((r) => r.key === key)) {
      activeKey.value = key;
    }
  },
);

onMounted(async () => {
  loading.value = true;
  error.value = '';
  try {
    const [sourceList, providerList] = await Promise.all([getCatalogSources(), getCatalogProviders()]);
    sources.value = sourceList;
    providers.value = providerList;
    const fromQuery = String(route.query.r || '');
    if (!fromQuery || !resourceEntries.value.some((r) => r.key === fromQuery)) {
      const first = resourceEntries.value[0];
      if (first) choose(first.key);
    } else {
      activeKey.value = fromQuery;
    }
  } catch {
    error.value = '资源站列表加载失败，请稍后重试';
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="shell pb-16 pt-24 md:pt-28">
    <header v-reveal class="border-b border-slate-200/70 pb-7 dark:border-slate-700/60">
      <p class="text-[11px] font-semibold uppercase tracking-[0.35em] ui-text-accent">Resource Stations</p>
      <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-5xl">
        资源<span class="text-gradient">站</span>导航
      </h1>
      <p class="mt-3 max-w-2xl text-sm leading-7 text-slate-600 dark:text-slate-400">
        樱花目录与聚合资源站已从影视研究所的侧栏拆出，在这里用统一风格的 tab 切换。
        目录搜索、详情与本站播放沿用同一套能力，站点的分享链接可以直接指向当前 tab。
      </p>
      <div class="mt-5 flex flex-wrap items-center gap-2">
        <RouterLink to="/video" class="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/70 px-3.5 py-1.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200 transition-transform hover:-translate-y-0.5 dark:bg-slate-800/70 dark:text-slate-400 dark:ring-slate-700">
          <AppIcon name="film" class="size-3.5" />影视研究所 →
        </RouterLink>
        <RouterLink to="/anime" class="inline-flex min-h-9 items-center gap-1.5 rounded-full ui-bg-accent-soft px-3.5 py-1.5 text-[11px] font-medium ui-text-accent transition-transform hover:-translate-y-0.5">
          <AppIcon name="sparkle" class="size-3.5" />动漫频道 →
        </RouterLink>
      </div>
    </header>

    <section v-reveal class="glass mt-8 rounded-2xl p-4 md:p-6">
      <div class="flex flex-wrap items-center gap-2">
        <AppIcon name="database" class="size-4 ui-text-accent" />
        <h2 class="text-base font-semibold text-slate-800 dark:text-slate-100">资源站切换</h2>
        <span class="text-[10px] text-slate-400">点击胶囊 tab 切换目录，风格与动漫频道一致</span>
      </div>

      <div v-if="loading" class="mt-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <div v-for="i in 6" :key="i" class="h-10 animate-pulse rounded-full bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
      <p v-else-if="error" class="mt-4 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-500">{{ error }}</p>
      <template v-else>
        <div class="mt-4 flex gap-2 overflow-x-auto overscroll-x-contain pb-1" role="tablist" aria-label="资源站">
          <button
            v-for="r in resourceEntries"
            :key="r.key"
            type="button"
            role="tab"
            :aria-selected="activeKey === r.key"
            class="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium transition-colors"
            :class="activeKey === r.key
              ? 'ui-active-gradient text-white'
              : 'bg-white/70 text-slate-500 ring-1 ring-slate-200 hover:ui-text-accent dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-700'"
            @click="choose(r.key)"
          >
            <AppIcon :name="resourceIcon(r.type)" class="size-3.5" />
            {{ r.label }}
          </button>
        </div>
        <p class="mt-2 text-[10px] leading-relaxed text-slate-400">
          共 {{ resourceEntries.length }} 个资源站；目录与播放能力和影视页相同，只是入口独立成页，方便分享与收藏。
        </p>
      </template>
    </section>

    <ResourceCatalogPanel v-if="activeResource" :key="activeResource.key" :resource="activeResource" />
  </div>
</template>

<style scoped>
/* 独立页面交给整页滚动，不再沿用影视页侧栏里的内部滚动高度 */
:deep(.catalog-card-scroll) {
  max-height: none;
  overflow: visible;
}
</style>
