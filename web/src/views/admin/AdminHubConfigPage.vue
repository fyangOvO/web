<script lang="ts">
/**
 * AdminHubConfigPage — 娱乐中心专属配置页
 *
 * 只管理 themeConfig.hub 的「顶部导航项」「首页背景」「英雄区文字」「板块卡片」，
 * 个人网站主题（themeConfig.personal）一行不碰。数据整包保存，与主题管理页共用同一份配置源。
 */
import { defineComponent, ref, watch } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import MediaPicker from '../../components/admin/MediaPicker.vue';
import { useSettings } from '../../composables/useSettings';
import { DEFAULT_THEMES_CONFIG } from '../../composables/siteThemesConfig';
import type { HubCardConfig, SiteThemeConfig, ThemeMedia } from '../../api';
import { showToast } from '../../composables/admin/adminToast';

const DEFAULT_HUB_HOME = DEFAULT_THEMES_CONFIG.hub.hubHome!;

export default defineComponent({
  name: 'AdminHubConfigPage',
  components: { AppIcon, MediaPicker },
  setup() {
    const settings = useSettings();
    const busy = ref(false);
    // 草稿：深拷贝当前 hub 配置，改动后点保存才写回
    const hub = ref<SiteThemeConfig>(JSON.parse(JSON.stringify(DEFAULT_THEMES_CONFIG.hub)));
    const initialized = ref(false);

    function adoptFromSettings() {
      const src = settings.themeConfig.value?.hub;
      if (!src) return;
      const next = JSON.parse(JSON.stringify(src)) as SiteThemeConfig;
      if (!Array.isArray(next.nav)) next.nav = JSON.parse(JSON.stringify(DEFAULT_THEMES_CONFIG.hub.nav));
      if (!next.hubHome) next.hubHome = JSON.parse(JSON.stringify(DEFAULT_HUB_HOME));
      hub.value = next;
      initialized.value = true;
    }

    watch(
      () => settings.loaded.value,
      (ok) => { if (ok && !initialized.value) adoptFromSettings(); },
      { immediate: true },
    );
    if (settings.loaded.value) adoptFromSettings();

    /** 首页配置：草稿缺字段时用默认补齐 */
    function home() {
      const h = hub.value.hubHome!;
      if (!Array.isArray(h.cards) || !h.cards.length) {
        h.cards = JSON.parse(JSON.stringify(DEFAULT_HUB_HOME.cards));
      }
      // 兼容旧的单张 background：首次进入时迁移为轮播数组的第一项
      if (!Array.isArray(h.backgrounds)) {
        h.backgrounds = h.background?.url ? [JSON.parse(JSON.stringify(h.background))] : [];
      }
      if (typeof h.backgroundBlur !== 'number' || !Number.isFinite(h.backgroundBlur)) {
        h.backgroundBlur = DEFAULT_HUB_HOME.backgroundBlur ?? 0;
      }
      return h;
    }

    function addNav() { hub.value.nav.push({ to: '/', label: '新页面' }); }
    function removeNav(i: number) { hub.value.nav.splice(i, 1); }
    function moveNav(i: number, dir: number) {
      const arr = hub.value.nav;
      const j = i + dir;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    function toggleNavVisible(i: number) {
      const item = hub.value.nav[i];
      item.visible = item.visible === false;
    }
    function setBackground(m: ThemeMedia) { home().background = m; }
    function setBackgroundBlur(value: string | number) {
      const n = Number(value);
      home().backgroundBlur = Number.isFinite(n) ? Math.max(0, Math.min(24, Math.round(n))) : 0;
    }
    function setBackgroundAt(i: number, m: ThemeMedia) { home().backgrounds![i] = m; }
    function addBackground() { home().backgrounds!.push({ url: '', type: 'image' }); }
    function removeBackground(i: number) { home().backgrounds!.splice(i, 1); }
    function moveBackground(i: number, dir: number) {
      const arr = home().backgrounds!;
      const j = i + dir;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    function setCardMedia(card: HubCardConfig, m: ThemeMedia) { card.media = m; }
    function addCard() {
      const h = home();
      const cards = h.cards ?? [];
      const used = new Set(cards.map((c) => c.key));
      let n = cards.length + 1;
      while (used.has(`custom-${n}`)) n += 1;
      cards.push({
        key: `custom-${n}`,
        title: '新卡片',
        subtitle: '点击编辑标题与入口',
        icon: 'sparkle',
        path: '/',
        visible: true,
        links: [{ label: '入口', to: '/' }],
      });
      h.cards = cards;
    }
    function removeCard(i: number) { home().cards?.splice(i, 1); }

    async function save() {
      busy.value = true;
      try {
        // 整包写回：只替换 hub，personal 与其他设置保持原样
        const next = JSON.parse(JSON.stringify(settings.themeConfig.value));
        next.hub = JSON.parse(JSON.stringify(hub.value));
        await settings.saveThemeConfig(next);
        showToast('娱乐中心配置已保存');
      } catch {
        showToast('保存失败，请稍后重试');
      } finally {
        busy.value = false;
      }
    }

    function resetHub() {
      hub.value = JSON.parse(JSON.stringify(DEFAULT_THEMES_CONFIG.hub));
      showToast('已恢复娱乐中心默认配置（记得点保存）');
    }

    return {
      settings, busy, hub, home, initialized,
      addNav, removeNav, moveNav, toggleNavVisible,
      setBackground, setBackgroundBlur, setBackgroundAt, addBackground, removeBackground, moveBackground,
      setCardMedia, addCard, removeCard, save, resetHub,
      AppIcon, MediaPicker,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="mb-1 font-semibold">娱乐中心配置</h2>
        <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          仅作用于娱乐中心主题：顶部导航项、首页动态背景、英雄区文字与板块卡片。个人网站主题不受影响；保存后刷新前台即生效。
        </p>
      </div>
      <button
        type="button"
        class="shrink-0 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105 disabled:opacity-50"
        style="background: var(--hub-brand)"
        :disabled="busy"
        @click="save"
      >
        {{ busy ? '保存中…' : '保存娱乐中心配置' }}
      </button>
    </div>

    <div class="glass rounded-2xl p-5">
      <!-- 整条顶部导航显隐 -->
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/50 p-3 dark:border-slate-700 dark:bg-slate-900/40">
        <div>
          <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">显示顶部导航栏</h3>
          <p class="mt-0.5 text-[11px] text-slate-400">关闭后娱乐中心整条顶部导航（含右侧按钮）都不显示；右上角会保留一个极小入口，点击可临时展开并切换网站主题。</p>
        </div>
        <button
          type="button"
          class="relative h-6 w-11 shrink-0 rounded-full transition-colors"
          :class="hub.hideNavbar !== true ? 'ui-bg-accent-soft' : 'bg-slate-300 dark:bg-slate-600'"
          :aria-pressed="hub.hideNavbar !== true"
          @click="hub.hideNavbar = hub.hideNavbar !== true"
        >
          <span
            class="absolute top-0.5 size-5 rounded-full bg-white shadow transition-all"
            :class="hub.hideNavbar !== true ? 'left-[22px]' : 'left-0.5'"
          />
        </button>
      </div>

      <div class="mb-4 flex items-center justify-between">
        <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">顶部导航项</h3>
        <div class="flex items-center gap-3">
          <button type="button" class="text-xs text-slate-400 hover:text-rose-500" @click="resetHub">恢复默认</button>
          <button type="button" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:ui-border-accent dark:border-slate-700" @click="addNav">+ 新增</button>
        </div>
      </div>
      <div class="space-y-2">
        <div
          v-for="(n, i) in hub.nav"
          :key="i"
          class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/60 p-2 dark:border-slate-700 dark:bg-slate-900/60"
          :class="n.visible === false ? 'opacity-60' : ''"
        >
          <div class="flex flex-col gap-0.5">
            <button type="button" :disabled="i === 0" class="grid size-5 place-items-center text-xs text-slate-400 disabled:opacity-30" @click="moveNav(i,-1)">↑</button>
            <button type="button" :disabled="i === hub.nav.length-1" class="grid size-5 place-items-center text-xs text-slate-400 disabled:opacity-30" @click="moveNav(i,1)">↓</button>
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
        <p class="text-[11px] text-slate-400">左侧勾选框：✓ 显示 / ✕ 隐藏（仅娱乐中心生效，个人站导航不受影响）</p>
        <p v-if="!hub.nav.length" class="py-4 text-center text-xs text-slate-400">还没有导航项</p>
      </div>

      <!-- 首页背景媒体（多张轮播） -->
      <div class="mt-7 border-t border-slate-200 pt-5 dark:border-slate-700">
        <div class="mb-3 flex items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">首页动态背景轮播</h3>
            <p class="mt-0.5 text-[11px] text-slate-400">图片 / GIF / 视频可混排，前台按顺序每 6.5 秒切换一张；全部留空则用默认渐变光晕。</p>
          </div>
          <button type="button" class="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:ui-border-accent dark:border-slate-700" @click="addBackground">+ 新增背景</button>
        </div>
        <div class="space-y-3">
          <div
            v-for="(bg, bi) in home().backgrounds"
            :key="bi"
            class="rounded-xl border border-slate-200 bg-white/40 p-2.5 dark:border-slate-700 dark:bg-slate-900/40"
          >
            <div class="mb-2 flex items-center gap-2">
              <span class="text-xs font-medium text-slate-600 dark:text-slate-300">背景 {{ bi + 1 }}</span>
              <div class="ml-auto flex items-center gap-1">
                <button type="button" :disabled="bi === 0" class="grid size-6 place-items-center rounded text-xs text-slate-400 hover:ui-text-accent disabled:opacity-30" title="上移" @click="moveBackground(bi,-1)">↑</button>
                <button type="button" :disabled="bi === home().backgrounds!.length-1" class="grid size-6 place-items-center rounded text-xs text-slate-400 hover:ui-text-accent disabled:opacity-30" title="下移" @click="moveBackground(bi,1)">↓</button>
                <button type="button" class="grid size-6 place-items-center rounded text-slate-400 hover:text-rose-500" title="删除" @click="removeBackground(bi)"><AppIcon name="trash" class="size-3.5" /></button>
              </div>
            </div>
            <MediaPicker :media="bg" :label="`背景 ${bi + 1}`" @update:media="setBackgroundAt(bi, $event)" />
          </div>
          <p v-if="!home().backgrounds!.length" class="py-4 text-center text-xs text-slate-400">还没有背景，点「新增背景」添加</p>
        </div>
        <!-- 背景模糊度 -->
        <div class="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/40 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900/40">
          <span class="text-xs font-medium text-slate-600 dark:text-slate-300">背景模糊</span>
          <input
            type="range" min="0" max="24" step="1"
            class="min-w-[160px] flex-1 accent-[rgb(var(--accent-1))]"
            :value="home().backgroundBlur ?? 0"
            @input="setBackgroundBlur(($event.target as HTMLInputElement).value)"
          />
          <span class="w-12 shrink-0 text-right text-xs tabular-nums text-slate-500">{{ home().backgroundBlur ?? 0 }}px</span>
          <button type="button" class="shrink-0 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 hover:ui-border-accent dark:border-slate-700" @click="setBackgroundBlur(0)">重置</button>
        </div>
        <p class="mt-1.5 text-[11px] text-slate-400">数值越大背景越虚化（0 为清晰），配合放大抵消模糊导致的边缘透底；保存后刷新前台生效。</p>
      </div>

      <!-- 英雄区文字 -->
      <div class="mt-6">
        <h3 class="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">英雄区文字</h3>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1 block text-xs font-medium text-slate-500">顶部小标签</span>
            <input v-model="home().heroBadge" maxlength="80" class="ui-field w-full px-3 py-2 text-sm" />
          </label>
          <label class="block">
            <span class="mb-1 block text-xs font-medium text-slate-500">副标题描述</span>
            <input v-model="home().heroSubtitle" maxlength="160" class="ui-field w-full px-3 py-2 text-sm" />
          </label>
          <label class="block sm:col-span-2">
            <span class="mb-1 block text-xs font-medium text-slate-500">主标题（用 | 或换行分隔多行；第一行套渐变色）</span>
            <input
              :value="(home().heroTitle || '').replace(/\n/g, '|')"
              class="ui-field w-full px-3 py-2 text-sm"
              placeholder="随时随地|开启你的娱乐时间"
              @input="home().heroTitle = ($event.target as HTMLInputElement).value.replace(/\|/g, '\n')"
            />
          </label>
        </div>
      </div>

      <!-- 板块卡片 -->
      <div class="mt-7 border-t border-slate-200 pt-5 dark:border-slate-700">
        <h3 class="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-100">板块卡片（逐项编辑）</h3>
        <p class="mb-3 text-[11px] text-slate-400">每张卡片的标题、副标题、封面媒体、跳转路径、显示/隐藏与子链接都可单独配置；可新增卡片（如游戏直播），关闭显示后前台不渲染该卡片。</p>
        <div class="space-y-3">
          <details
            v-for="(card, ci) in home().cards"
            :key="card.key"
            class="rounded-xl border border-slate-200 bg-white/50 dark:border-slate-700 dark:bg-slate-900/40"
          >
            <summary class="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm">
              <button
                type="button"
                class="grid size-6 shrink-0 place-items-center rounded-lg text-xs"
                :class="card.visible === false ? 'bg-slate-200 text-slate-500 dark:bg-slate-700' : 'ui-bg-accent-soft ui-text-accent'"
                :title="card.visible === false ? '当前隐藏，点击显示' : '当前显示，点击隐藏'"
                @click.stop="card.visible = card.visible === false"
              >
                <AppIcon :name="card.visible === false ? 'x' : 'check'" class="size-3.5" />
              </button>
              <span class="font-medium" :class="card.visible === false ? 'text-slate-400 line-through' : 'text-slate-700 dark:text-slate-200'">{{ card.title }}</span>
              <span class="ml-auto text-[11px] text-slate-400">{{ card.visible === false ? '已隐藏' : '显示中' }}</span>
              <button
                type="button"
                class="grid size-6 shrink-0 place-items-center rounded-lg text-slate-400 hover:text-rose-500"
                title="删除卡片"
                @click.stop="removeCard(ci)"
              >
                <AppIcon name="trash" class="size-3.5" />
              </button>
              <AppIcon name="plus" class="size-3.5 text-slate-400" />
            </summary>
            <div class="space-y-3 border-t border-slate-200 p-3 dark:border-slate-700">
              <div class="grid gap-3 sm:grid-cols-2">
                <label class="block">
                  <span class="mb-1 block text-xs font-medium text-slate-500">卡片标题</span>
                  <input v-model="card.title" maxlength="24" class="ui-field w-full px-3 py-2 text-sm" />
                </label>
                <label class="block">
                  <span class="mb-1 block text-xs font-medium text-slate-500">副标题</span>
                  <input v-model="card.subtitle" maxlength="60" class="ui-field w-full px-3 py-2 text-sm" />
                </label>
                <label class="block">
                  <span class="mb-1 block text-xs font-medium text-slate-500">主跳转路径</span>
                  <input v-model="card.path" class="ui-field w-full px-3 py-2 font-mono text-xs" placeholder="/novel" />
                </label>
                <label class="block">
                  <span class="mb-1 block text-xs font-medium text-slate-500">图标名（book / image / film / zap …）</span>
                  <input v-model="card.icon" class="ui-field w-full px-3 py-2 font-mono text-xs" />
                </label>
              </div>
              <MediaPicker
                :media="card.media"
                :label="`「${card.title}」封面媒体`"
                @update:media="setCardMedia(card, $event)"
              />
              <div>
                <p class="mb-1 text-xs font-medium text-slate-500">子链接（标签文字 + 路径）</p>
                <div class="space-y-1.5">
                  <div v-for="(l, li) in card.links" :key="li" class="flex items-center gap-2">
                    <input v-model="l.label" maxlength="12" class="ui-field w-24 px-2 py-1.5 text-xs" placeholder="文字" />
                    <input v-model="l.to" class="ui-field min-w-0 flex-1 px-2 py-1.5 font-mono text-xs" placeholder="/path" />
                    <button type="button" class="grid size-7 place-items-center rounded-lg text-slate-400 hover:text-rose-500" @click="card.links.splice(li, 1)"><AppIcon name="trash" class="size-3.5" /></button>
                  </div>
                  <button type="button" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:ui-border-accent dark:border-slate-700" @click="card.links.push({ label: '新链接', to: '/' })">+ 新增子链接</button>
                </div>
              </div>
            </div>
          </details>
        </div>
        <button
          type="button"
          class="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500 hover:ui-border-accent hover:ui-text-accent dark:border-slate-600"
          @click="addCard"
        >
          + 新增卡片（如游戏直播）
        </button>
      </div>
    </div>
  </section>
</template>
