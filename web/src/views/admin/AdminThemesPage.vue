<script lang="ts">
import { defineComponent, ref, watch } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useSettings } from '../../composables/useSettings';
import {
  ADMIN_PAGE_CATALOG,
  ADMIN_LINK_ICONS,
} from '../../composables/useAdminPageLinks';
import { DEFAULT_THEMES_CONFIG, SITE_THEME_META } from '../../composables/siteThemesConfig';
import type { SiteThemeConfig, SiteThemeId, ThemesConfig } from '../../api';
import { showToast } from '../../composables/admin/adminToast';

const COLORS: { key: SiteThemeConfig['colorKey']; label: string; from: string; to: string }[] = [
  { key: 'light', label: '晴朗', from: '#06b6d4', to: '#2563eb' },
  { key: 'dark', label: '星夜', from: '#22d3ee', to: '#60a5fa' },
  { key: 'sunset', label: '日落', from: '#fb923c', to: '#f43f5e' },
  { key: 'forest', label: '森野', from: '#10b981', to: '#0d9488' },
  { key: 'grape', label: '葡萄', from: '#a855f7', to: '#ec4899' },
];

export default defineComponent({
  name: 'AdminThemesPage',
  components: { AppIcon },
  setup() {
    const settings = useSettings();
    const editingId = ref<SiteThemeId>('personal');
    const busy = ref(false);
    // 草稿：深拷贝当前配置，改动后点保存才写回
    const draft = ref<ThemesConfig>(JSON.parse(JSON.stringify(DEFAULT_THEMES_CONFIG)));
    const initialized = ref(false);

    watch(
      () => settings.loaded.value,
      (ok) => {
        if (ok && !initialized.value) {
          draft.value = JSON.parse(JSON.stringify(settings.themeConfig.value));
          initialized.value = true;
        }
      },
      { immediate: true },
    );
    // 已加载后再进入本页也刷新草稿
    if (settings.loaded.value) {
      draft.value = JSON.parse(JSON.stringify(settings.themeConfig.value));
      initialized.value = true;
    }

    const theme = () => draft.value[editingId.value];
    const meta = () => SITE_THEME_META[editingId.value];
    const isHub = () => editingId.value === 'hub';

    function choose(id: SiteThemeId) { editingId.value = id; }

    function addNav() {
      theme().nav.push({ to: '/', label: '新页面' });
    }
    function removeNav(i: number) { theme().nav.splice(i, 1); }
    function moveNav(i: number, dir: number) {
      const arr = theme().nav;
      const j = i + dir;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }

    function togglePage(key: string) {
      const arr = theme().pageKeys;
      const i = arr.indexOf(key);
      if (i >= 0) arr.splice(i, 1);
      else arr.push(key);
    }

    function toggleNavVisible(i: number) {
      const item = theme().nav[i];
      item.visible = item.visible === false;
    }

    async function save() {
      busy.value = true;
      try {
        await settings.saveThemeConfig(JSON.parse(JSON.stringify(draft.value)));
        showToast('主题配置已保存');
      } catch {
        showToast('保存失败，请稍后重试');
      } finally {
        busy.value = false;
      }
    }

    function resetTheme() {
      draft.value[editingId.value] = JSON.parse(JSON.stringify(DEFAULT_THEMES_CONFIG[editingId.value]));
      showToast('已恢复该主题默认配置（记得点保存）');
    }

    return {
      settings, editingId, busy, draft, initialized, theme, meta, choose,
      isHub, addNav, removeNav, moveNav, togglePage, toggleNavVisible,
      save, resetTheme,
      ADMIN_PAGE_CATALOG, ADMIN_LINK_ICONS, SITE_THEME_META, COLORS,
      ids: ['personal', 'hub'] as SiteThemeId[],
      AppIcon,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="mb-1 font-semibold">站点主题管理</h2>
        <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          两个主题共用同一套页面与数据，各自独立配置品牌名、导航、包含页面与配色。切换外壳后网址不变；进入娱乐类页面会自动切到娱乐中心外壳。个人网站原有导航配置不受此处影响。
        </p>
      </div>
      <button
        type="button"
        class="shrink-0 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105 disabled:opacity-50"
        :style="{ background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }"
        :disabled="busy"
        @click="save"
      >
        {{ busy ? '保存中…' : '保存主题配置' }}
      </button>
    </div>

    <!-- 主题切换标签 -->
    <div class="mb-5 flex gap-2">
      <button
        v-for="id in ids"
        :key="id"
        type="button"
        class="flex flex-1 items-center gap-3 rounded-2xl border p-4 text-left transition-all sm:flex-none sm:min-w-[220px]"
        :class="editingId === id
          ? 'ui-border-accent ui-bg-accent-faint shadow-md'
          : 'border-slate-200 bg-white/60 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/60'"
        @click="choose(id)"
      >
        <span
          class="grid size-10 shrink-0 place-items-center rounded-xl text-white shadow"
          :style="{ background: id === 'personal' ? 'linear-gradient(135deg,var(--accent-1),var(--accent-2))' : 'var(--hub-brand)' }"
        >
          <AppIcon :name="SITE_THEME_META[id].icon" class="size-5" />
        </span>
        <span class="min-w-0">
          <span class="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{{ SITE_THEME_META[id].label }}</span>
          <span class="block truncate text-[11px] text-slate-500 dark:text-slate-400">{{ draft[id].name }}</span>
        </span>
      </button>
    </div>

    <div class="glass rounded-2xl p-5">
      <div class="mb-4 flex items-center justify-between">
        <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
          正在配置：{{ meta().label }}
        </h3>
        <button type="button" class="text-xs text-slate-400 hover:text-rose-500" @click="resetTheme">恢复默认</button>
      </div>

      <!-- 基本信息 -->
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-500">品牌名称</span>
          <input v-model="theme().name" maxlength="30" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-500">Logo 首字</span>
          <input v-model="theme().short" maxlength="4" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-500">首页路径</span>
          <input v-model="theme().home" class="ui-field w-full px-3 py-2 text-sm font-mono" placeholder="/ 或 /hub" />
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-500">一句话副标题</span>
          <input v-model="theme().tagline" maxlength="80" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
      </div>

      <!-- 配色 -->
      <div class="mt-5">
        <p class="mb-2 text-xs font-medium text-slate-500">主题配色（进入该主题外壳时自动应用）</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in COLORS"
            :key="c.key"
            type="button"
            class="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all"
            :class="theme().colorKey === c.key ? 'ui-border-accent ui-bg-accent-faint font-semibold' : 'border-slate-200 dark:border-slate-700'"
            @click="theme().colorKey = c.key"
          >
            <span class="size-5 rounded-full" :style="{ background: `linear-gradient(135deg,${c.from},${c.to})` }" />
            {{ c.label }}
          </button>
        </div>
      </div>

      <!-- 导航项 -->
      <div class="mt-6">
        <div class="mb-2 flex items-center justify-between">
          <p class="text-xs font-medium text-slate-500">顶部导航项（可排序 / 增删，路径为站内路由）</p>
          <button type="button" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:ui-border-accent dark:border-slate-700" @click="addNav">+ 新增</button>
        </div>
        <div class="space-y-2">
          <div v-for="(n, i) in theme().nav" :key="i" class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/60 p-2 dark:border-slate-700 dark:bg-slate-900/60" :class="n.visible === false ? 'opacity-60' : ''">
            <div class="flex flex-col gap-0.5">
              <button type="button" :disabled="i === 0" class="grid size-5 place-items-center text-xs text-slate-400 disabled:opacity-30" @click="moveNav(i,-1)">↑</button>
              <button type="button" :disabled="i === theme().nav.length-1" class="grid size-5 place-items-center text-xs text-slate-400 disabled:opacity-30" @click="moveNav(i,1)">↓</button>
            </div>
            <button
              type="button"
              class="grid size-7 shrink-0 place-items-center rounded-lg text-xs"
              :class="n.visible === false ? 'bg-slate-200 text-slate-500 dark:bg-slate-700' : 'ui-bg-accent-soft ui-text-accent'"
              :title="n.visible === false ? '当前隐藏，点击显示' : '当前显示，点击隐藏'"
              @click="toggleNavVisible(i)"
            >
              <AppIcon :name="n.visible === false ? 'x' : 'check'" class="size-3.5" />
            </button>
            <input v-model="n.label" maxlength="10" class="ui-field w-20 px-2 py-1.5 text-sm" placeholder="文字" />
            <input v-model="n.to" class="ui-field min-w-0 flex-1 px-2 py-1.5 font-mono text-xs" placeholder="/path" />
            <button type="button" class="grid size-7 place-items-center rounded-lg text-slate-400 hover:text-rose-500" @click="removeNav(i)"><AppIcon name="trash" class="size-3.5" /></button>
          </div>
          <p class="text-[11px] text-slate-400">左侧勾选框：✓ 显示 / ✕ 隐藏（仅娱乐中心主题生效，个人站导航不受影响）</p>
          <p v-if="!theme().nav.length" class="py-4 text-center text-xs text-slate-400">还没有导航项</p>
        </div>
      </div>

      <!-- 包含页面 -->
      <div class="mt-6">
        <p class="mb-2 text-xs font-medium text-slate-500">包含的页面（勾选后归入该主题，进入时自动套用外壳；直链始终可访问）</p>
        <div class="grid max-h-64 gap-1.5 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 p-2 sm:grid-cols-2 dark:border-slate-700">
          <button
            v-for="p in ADMIN_PAGE_CATALOG"
            :key="p.key"
            type="button"
            class="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors"
            :class="theme().pageKeys.includes(p.key) ? 'ui-bg-accent-soft font-medium text-slate-800 dark:text-slate-100' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'"
            @click="togglePage(p.key)"
          >
            <AppIcon :name="theme().pageKeys.includes(p.key) ? 'check' : 'circle'" class="size-3.5 shrink-0" />
            <span class="truncate">{{ p.label }}</span>
          </button>
        </div>
      </div>

      <!-- 娱乐中心首页的视觉配置已拆到「娱乐中心 → 娱乐配置」独立页面 -->
      <div v-if="isHub()" class="mt-7 border-t border-slate-200 pt-5 dark:border-slate-700">
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl ui-bg-accent-faint p-4">
          <div>
            <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">首页视觉与板块卡片</h3>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              动态背景、英雄区文字、板块卡片已移至「娱乐中心 → 娱乐配置」独立页面管理。
            </p>
          </div>
          <RouterLink to="/admin/hub-config" class="btn-primary ui-btn--sm shrink-0">
            <AppIcon name="sparkle" class="size-4" />
            前往配置
          </RouterLink>
        </div>
      </div>
    </div>
  </section>
</template>
