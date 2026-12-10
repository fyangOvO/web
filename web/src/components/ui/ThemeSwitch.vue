<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from './AppIcon.vue';
import { useSiteThemes } from '../../composables/useSiteThemes';
import { useTheme } from '../../composables/useTheme';
import { SITE_THEME_META } from '../../composables/siteThemesConfig';
import type { SiteThemeId } from '../../api';

const router = useRouter();
const { active, setActive, config } = useSiteThemes();
const { set: setColor } = useTheme();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

const ids: SiteThemeId[] = ['personal', 'hub'];
const currentMeta = computed(() => SITE_THEME_META[active.value]);

function choose(id: SiteThemeId) {
  open.value = false;
  if (id === active.value) {
    // 点当前主题：回该主题首页
    void router.push(config.value[id].home);
    return;
  }
  setActive(id);
  // 切配色：用该主题配置的色板
  const color = config.value[id]?.colorKey;
  if (color) setColor(color);
  void router.push(config.value[id].home);
}

function onDocClick(e: MouseEvent) {
  if (rootRef.value && !rootRef.value.contains(e.target as Node)) open.value = false;
}
onMounted(() => document.addEventListener('click', onDocClick));
onUnmounted(() => document.removeEventListener('click', onDocClick));
</script>

<template>
  <div ref="rootRef" class="relative theme-switch">
    <button
      type="button"
      class="ts-trigger group flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-all"
      :class="open ? 'ts-open' : ''"
      :aria-label="`切换站点主题，当前：${currentMeta.label}`"
      :title="`当前站点：${currentMeta.label}`"
      @click.stop="open = !open"
    >
      <span class="ts-orb" :class="active === 'hub' ? 'ts-orb-hub' : 'ts-orb-personal'">
        <AppIcon :name="active === 'hub' ? 'sparkle' : 'home'" class="size-3.5" />
      </span>
      <span class="hidden whitespace-nowrap xl:inline">{{ currentMeta.label }}</span>
    </button>

    <Transition name="ts-pop">
      <div
        v-if="open"
        class="ts-panel absolute right-0 top-full z-[60] mt-2 w-[260px] overflow-hidden rounded-2xl border border-white/20 bg-white/95 p-2 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/95"
      >
        <p class="px-2.5 pb-1.5 pt-1 text-[10px] font-medium tracking-widest text-slate-400">
          切换站点主题
        </p>
        <button
          v-for="id in ids"
          :key="id"
          type="button"
          class="ts-option relative flex w-full items-center gap-3 overflow-hidden rounded-xl px-2.5 py-2.5 text-left transition-all"
          :class="active === id ? 'ts-option-active' : 'hover:bg-slate-100 dark:hover:bg-slate-800'"
          @click.stop="choose(id)"
        >
          <span
            class="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow-lg"
            :style="{
              background: id === 'personal'
                ? 'linear-gradient(135deg, var(--accent-1), var(--accent-2))'
                : 'var(--hub-brand)',
            }"
          >
            <AppIcon :name="id === 'personal' ? 'home' : 'sparkle'" class="size-4.5" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
              {{ config[id].name }}
            </span>
            <span class="block truncate text-[11px] text-slate-500 dark:text-slate-400">
              {{ SITE_THEME_META[id].desc }}
            </span>
          </span>
          <span
            v-if="active === id"
            class="grid size-5 shrink-0 place-items-center rounded-full"
            style="background: linear-gradient(135deg, var(--accent-1), var(--accent-2))"
          >
            <AppIcon name="check" class="size-3 text-white" />
          </span>
        </button>
        <p class="px-2.5 pb-0.5 pt-1.5 text-[10px] leading-relaxed text-slate-400">
          切换后网址不变，导航与外观会跟随主题。
        </p>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.ts-trigger {
  border-color: rgba(148, 163, 184, 0.28);
  background: rgba(255, 255, 255, 0.7);
  color: #475569;
}
:global(.dark) .ts-trigger {
  background: rgba(30, 41, 59, 0.7);
  color: #cbd5e1;
}
.ts-trigger.ts-open,
.ts-trigger:hover {
  border-color: rgba(var(--accent-1-rgb), 0.55);
  box-shadow: 0 4px 16px -8px rgba(var(--accent-1-rgb), 0.6);
}
.ts-orb {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 9999px;
  color: #fff;
  box-shadow: 0 3px 10px -3px rgba(0, 0, 0, 0.35);
}
.ts-orb-personal {
  background: linear-gradient(135deg, var(--accent-1), var(--accent-2));
}
.ts-orb-hub {
  background: var(--hub-brand);
}
.ts-option-active {
  background: rgba(var(--accent-1-rgb), 0.12);
  box-shadow: inset 0 0 0 1px rgba(var(--accent-1-rgb), 0.35);
}
.ts-pop-enter-active,
.ts-pop-leave-active {
  transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);
  transform-origin: top right;
}
.ts-pop-enter-from,
.ts-pop-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}
</style>
