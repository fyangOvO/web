<script setup lang="ts">
/**
 * 备用首页 / 特效实验室。
 * 不改动主首页：这里把站点已有的背景与点击特效集中展示，背景可自动轮播、可手动切换。
 * 点击特效走 ClickParticles 的本地 preview 通道，不会写回全站设置。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { getProfile } from '../api';
import type { Profile } from '../types';
import AppIcon from '../components/ui/AppIcon.vue';
import GradientText from '../components/ui/GradientText.vue';
import TypewriterText from '../components/ui/TypewriterText.vue';
import ClickParticles from '../components/ui/ClickParticles.vue';
import { useI18n } from '../composables/useI18n';
import { useSettings } from '../composables/useSettings';
import {
  BACKGROUND_TEMPLATES,
  getBackgroundTemplate,
  resolveFxConfig,
  type BackgroundTemplate,
} from '../composables/useBackgroundTemplates';

const { $t } = useI18n();
const { fxBackgrounds } = useSettings();

interface FxOption { key: string; label: string; icon: string }

const FX_OPTIONS: FxOption[] = [
  { key: 'hearts', label: '飘心', icon: 'heart' },
  { key: 'burst', label: '迸射', icon: 'spark' },
  { key: 'sparkle', label: '星芒', icon: 'sparkle' },
  { key: 'firework', label: '烟花', icon: 'zap' },
  { key: 'petal', label: '花瓣', icon: 'heart' },
  { key: 'confetti', label: '彩带', icon: 'layers' },
  { key: 'ripple', label: '涟漪', icon: 'circle' },
  { key: 'custom', label: '图像', icon: 'image' },
];

const profile = ref<Profile | null>(null);
const activeBg = ref('cosmic-portal');
const activeFx = ref('firework');
const autoCycle = ref(true);
const particlesRef = ref<InstanceType<typeof ClickParticles> | null>(null);
let cycleTimer = 0;

/** 后台改了启用列表或顺序后，这里自动跟着变，无需刷新页面 */
const fxConfig = computed(() => resolveFxConfig(fxBackgrounds.value));
const BG_OPTIONS = computed<BackgroundTemplate[]>(() =>
  fxConfig.value.enabled
    .map((key) => getBackgroundTemplate(key))
    .filter((t): t is BackgroundTemplate => !!t),
);
const showcase = computed(() => BG_OPTIONS.value.filter((b) => b.showcase));
const ActiveBg = computed(
  () => getBackgroundTemplate(activeBg.value)?.component ?? BACKGROUND_TEMPLATES[0].component,
);
const currentBg = computed(
  () => getBackgroundTemplate(activeBg.value) ?? BG_OPTIONS.value[0] ?? BACKGROUND_TEMPLATES[0],
);

watch(BG_OPTIONS, (list) => {
  if (!list.some((b) => b.key === activeBg.value)) activeBg.value = list[0]?.key ?? 'aurora';
}, { immediate: true });

function stepBg(delta: number) {
  const list = BG_OPTIONS.value;
  if (list.length < 2) return;
  const i = list.findIndex((b) => b.key === activeBg.value);
  activeBg.value = list[(i + delta + list.length) % list.length].key;
}
function chooseBg(key: string) { activeBg.value = key; }
function previewFx(key: string) {
  activeFx.value = key;
  window.setTimeout(() => {
    particlesRef.value?.emitPreview(window.innerWidth / 2, window.innerHeight * 0.42, true);
  }, 30);
}

function resetCycleTimer() {
  window.clearInterval(cycleTimer);
  cycleTimer = window.setInterval(() => {
    if (autoCycle.value) stepBg(1);
  }, fxConfig.value.interval);
}
watch(() => fxConfig.value.interval, resetCycleTimer);

onMounted(async () => {
  try { profile.value = await getProfile(); } catch { /* 展示页不依赖资料接口 */ }
  resetCycleTimer();
});
onUnmounted(() => window.clearInterval(cycleTimer));
</script>

<template>
  <div class="relative min-h-screen overflow-x-hidden">
    <!-- 背景舞台：只挂一个背景组件，轮播时淡入淡出 -->
    <div aria-hidden="true" class="pointer-events-none fixed inset-0 -z-[5] overflow-hidden">
      <div class="absolute inset-0 bg-slate-50 dark:bg-slate-950" />
      <Transition name="fx-cross" mode="out-in">
        <component :is="ActiveBg" :key="activeBg" />
      </Transition>
      <div class="absolute inset-0 bg-white/45 dark:bg-slate-950/55" />
      <div
        class="absolute inset-0"
        :style="{ background: 'radial-gradient(120% 90% at 50% 0%, rgba(var(--accent-1-rgb),.12), transparent 60%)' }"
      />
    </div>

    <ClickParticles ref="particlesRef" :effect-override="activeFx" :auto-listen="false" />

    <!-- ============ Hero ============ -->
    <section class="shell flex min-h-[calc(100vh-4rem)] flex-col justify-center pb-56 pt-28 md:pt-20">
      <div class="grid items-center gap-14 lg:grid-cols-[1.1fr_.9fr]">
        <div>
          <div v-reveal class="glass inline-flex items-center gap-2.5 rounded-full px-4 py-1.5 text-xs font-medium tracking-wider text-slate-600 dark:text-slate-300">
            <span class="size-2 animate-pulse rounded-full bg-[rgb(var(--accent-1-rgb))]" />
            ALT HOME · 特效实验室
          </div>

          <h1 v-reveal class="mt-7 text-4xl font-bold leading-tight tracking-tight md:text-6xl">
            <span class="block text-slate-900 dark:text-white">{{ $t('home.heroGreeting') }}</span>
            <GradientText shimmer class="fx-name block text-5xl md:text-7xl">
              {{ profile?.name ?? '柳絮' }}
            </GradientText>
          </h1>

          <p v-reveal class="mt-5 min-h-8 text-lg font-medium text-slate-700 dark:text-slate-200 md:text-xl">
            <TypewriterText :phrases="profile?.tagline?.length ? profile.tagline : ['让每一帧都有生命力']" />
          </p>
          <p v-reveal class="mt-5 max-w-xl leading-relaxed text-slate-600 dark:text-slate-400">
            这是一页备用的炫酷首页：{{ BG_OPTIONS.length }} 种背景、8 种点击特效，全部沿用站点的主题配色。点击下方的效果按钮可以直接在当前画面试放。
          </p>

          <div v-reveal class="mt-9 flex flex-wrap gap-3">
            <RouterLink to="/" class="btn-primary inline-flex items-center gap-2">
              <AppIcon name="home" class="size-4" />
              回到主站
            </RouterLink>
            <RouterLink to="/projects" class="btn-ghost inline-flex items-center gap-2">
              看看作品
              <AppIcon name="arrow-right" class="size-4" />
            </RouterLink>
          </div>

          <div v-reveal class="mt-12 flex flex-wrap gap-3">
            <div
              v-for="s in profile?.stats ?? []"
              :key="s.label"
              class="glass min-w-24 rounded-xl px-4 py-3 text-center"
            >
              <div class="text-gradient text-xl font-bold">{{ s.value }}</div>
              <div class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{{ s.label }}</div>
            </div>
          </div>
        </div>

        <!-- 轨道头像 -->
        <div v-reveal class="relative mx-auto grid size-64 place-items-center md:size-80">
          <div class="fx-orbit fx-orbit-outer" />
          <div class="fx-orbit fx-orbit-mid" />
          <div class="fx-orbit fx-orbit-inner" />
          <div class="fx-core glass grid size-32 place-items-center rounded-full md:size-40">
            <img
              v-if="profile?.avatar"
              :src="profile.avatar"
              :alt="profile.name"
              class="size-full rounded-full object-cover"
            />
            <span v-else class="text-gradient text-4xl font-bold">{{ profile?.avatarText ?? '序' }}</span>
          </div>
          <span class="fx-satellite fx-sat-1">Vue 3</span>
          <span class="fx-satellite fx-sat-2">Canvas</span>
          <span class="fx-satellite fx-sat-3">Motion</span>
        </div>
      </div>

      <div class="mt-14 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <AppIcon name="chevron-down" class="size-4 animate-bounce" />
        向下查看更多特效
      </div>
    </section>

    <!-- ============ 特效矩阵 ============ -->
    <section class="shell relative pb-56">
      <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.25em] ui-text-accent">Effect Matrix</p>
          <h2 class="mt-2 text-2xl font-bold text-slate-900 dark:text-white md:text-3xl">特效矩阵</h2>
          <p class="mt-2 text-sm text-slate-600 dark:text-slate-400">点一张卡片，全屏背景就切到对应效果。</p>
        </div>
        <span class="glass rounded-full px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400">
          当前：{{ currentBg.label }} · {{ currentBg.sub }}
        </span>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          v-for="b in showcase"
          :key="b.key"
          type="button"
          class="glass group overflow-hidden rounded-2xl p-3 text-left transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
          :class="activeBg === b.key ? 'ring-2 ring-[rgb(var(--accent-1-rgb))]' : 'ring-1 ring-slate-200 dark:ring-slate-700'"
          @click="chooseBg(b.key)"
        >
          <div class="fx-preview" :class="`fxp-${b.previewClass}`">
            <i /><i /><i />
          </div>
          <div class="mt-3 flex items-center justify-between">
            <div>
              <div class="text-sm font-semibold text-slate-800 dark:text-slate-100">{{ b.label }}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400">{{ b.sub }}</div>
            </div>
            <AppIcon
              name="arrow-right"
              class="size-4 text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-[rgb(var(--accent-1-rgb))]"
            />
          </div>
        </button>
      </div>
    </section>

    <!-- ============ 底部控制台 ============ -->
    <div class="fixed bottom-4 left-1/2 z-40 w-[min(94vw,960px)] -translate-x-1/2">
      <div class="glass rounded-2xl p-3 shadow-xl backdrop-blur-xl">
        <div class="flex items-center justify-between gap-3 px-1">
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">
            舞台背景 · <span class="text-[rgb(var(--accent-1-rgb))]">{{ currentBg.label }}</span>
          </span>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-colors"
            :class="autoCycle ? 'bg-[rgb(var(--accent-1-rgb))] text-white' : 'bg-slate-200/70 text-slate-600 dark:bg-slate-700/70 dark:text-slate-200'"
            @click="autoCycle = !autoCycle"
          >
            <AppIcon :name="autoCycle ? 'pause' : 'play'" class="size-3" />
            {{ autoCycle ? '自动轮播中' : '已暂停' }}
          </button>
        </div>

        <div class="fx-chips mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
          <button
            v-for="b in BG_OPTIONS"
            :key="b.key"
            type="button"
            class="shrink-0 rounded-full px-3 py-1.5 text-[11px] font-medium transition-all"
            :class="activeBg === b.key
              ? 'bg-gradient-to-r from-[rgb(var(--accent-1-rgb))] to-[rgb(var(--accent-2-rgb))] text-white shadow-sm'
              : 'bg-white/70 text-slate-600 ring-1 ring-slate-200 hover:text-[rgb(var(--accent-1-rgb))] dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-600'"
            :title="b.sub"
            @click="chooseBg(b.key)"
          >
            {{ b.label }}
          </button>
        </div>

        <div class="mt-2 flex items-center gap-2 border-t border-slate-200/70 px-1 pt-2 dark:border-slate-700/70">
          <span class="shrink-0 text-[11px] font-semibold text-slate-700 dark:text-slate-200">点击特效</span>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="f in FX_OPTIONS"
              :key="f.key"
              type="button"
              class="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] transition-all"
              :class="activeFx === f.key
                ? 'bg-[rgb(var(--accent-1-rgb))]/15 text-[rgb(var(--accent-1-rgb))] ring-1 ring-[rgb(var(--accent-1-rgb))]'
                : 'text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-700/60'"
              @click="previewFx(f.key)"
            >
              <AppIcon :name="f.icon" class="size-3" />
              {{ f.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fx-cross-enter-active,
.fx-cross-leave-active { transition: opacity .85s ease; }
.fx-cross-enter-from,
.fx-cross-leave-to { opacity: 0; }

.fx-name { letter-spacing: -0.03em; animation: fx-name-pulse 5s ease-in-out infinite; }
@keyframes fx-name-pulse { 0%, 100% { filter: saturate(1); } 50% { filter: saturate(1.5); } }

/* 轨道 */
.fx-orbit {
  position: absolute;
  border-radius: 9999px;
  border: 1px solid rgba(var(--accent-1-rgb), .35);
}
.fx-orbit-outer {
  inset: 0;
  border-style: dashed;
  animation: fx-spin 26s linear infinite;
}
.fx-orbit-mid {
  inset: 14%;
  border-color: rgba(var(--accent-2-rgb), .45);
  animation: fx-spin 17s linear infinite reverse;
}
.fx-orbit-inner {
  inset: 27%;
  border-style: dotted;
  border-color: rgba(var(--accent-1-rgb), .55);
  animation: fx-spin 11s linear infinite;
}
.fx-core { position: relative; z-index: 1; overflow: hidden; box-shadow: 0 20px 60px -18px rgba(var(--accent-1-rgb), .55); }
.fx-satellite {
  position: absolute;
  border-radius: 9999px;
  padding: 4px 10px;
  font-size: 10px;
  font-weight: 600;
  color: rgb(var(--accent-1-rgb));
  background: rgba(255, 255, 255, .8);
  box-shadow: 0 4px 16px -6px rgba(var(--accent-1-rgb), .5);
  animation: fx-float 4s ease-in-out infinite;
}
.dark .fx-satellite { background: rgba(15, 23, 42, .82); }
.fx-sat-1 { top: 4%; left: 8%; }
.fx-sat-2 { right: -2%; top: 38%; animation-delay: .8s; }
.fx-sat-3 { bottom: 6%; left: 14%; animation-delay: 1.6s; }
@keyframes fx-spin { to { transform: rotate(360deg); } }
@keyframes fx-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }

/* 卡片预览：纯 CSS，避免一次挂载多个 canvas */
.fx-preview {
  position: relative;
  height: 96px;
  overflow: hidden;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(var(--accent-1-rgb), .1), rgba(var(--accent-2-rgb), .14));
}
.fx-preview i { position: absolute; display: block; }
.fxp-aurora i {
  width: 90px; height: 90px; border-radius: 50%; filter: blur(18px);
  background: rgba(var(--accent-1-rgb), .7);
  animation: fx-drift 5s ease-in-out infinite alternate;
}
.fxp-aurora i:nth-child(2) { left: 40%; background: rgba(var(--accent-2-rgb), .65); animation-delay: .7s; }
.fxp-aurora i:nth-child(3) { right: -10px; background: rgba(var(--accent-1-rgb), .5); animation-delay: 1.4s; }
.fxp-blackhole i {
  inset: 18px; border-radius: 50%; border: 2px solid rgba(var(--accent-2-rgb), .7);
  box-shadow: 0 0 22px rgba(var(--accent-1-rgb), .45), inset 0 0 20px rgba(15, 23, 42, .35);
  animation: fx-spin 7s linear infinite;
}
.fxp-blackhole i:nth-child(2) { inset: 34px; border-style: dashed; animation-duration: 4s; animation-direction: reverse; }
.fxp-blackhole i:nth-child(3) { inset: 44px; background: #0f172a; border: 0; animation: none; }
.fxp-neural i {
  width: 8px; height: 8px; border-radius: 50%; background: rgb(var(--accent-1-rgb));
  box-shadow: 0 0 12px rgba(var(--accent-1-rgb), .8);
  animation: fx-float 3s ease-in-out infinite;
}
.fxp-neural i:nth-child(1) { left: 18%; top: 30%; }
.fxp-neural i:nth-child(2) { left: 52%; top: 60%; animation-delay: .9s; }
.fxp-neural i:nth-child(3) { right: 15%; top: 25%; animation-delay: 1.8s; }
.fxp-falling-stars i {
  width: 2px; height: 26px; background: linear-gradient(to bottom, transparent, rgb(var(--accent-1-rgb)));
  transform: rotate(35deg); animation: fx-fall 2.2s linear infinite;
}
.fxp-falling-stars i:nth-child(2) { left: 40%; animation-delay: .8s; }
.fxp-falling-stars i:nth-child(3) { left: 72%; animation-delay: 1.5s; }
.fxp-flickering-grid i,
.fxp-interactive-grid i {
  inset: 12px;
  background-image: linear-gradient(rgba(var(--accent-1-rgb), .35) 1px, transparent 1px),
    linear-gradient(90deg, rgba(var(--accent-1-rgb), .35) 1px, transparent 1px);
  background-size: 16px 16px;
  animation: fx-flicker 2.6s ease-in-out infinite;
}
.fxp-flickering-grid i:nth-child(2) { opacity: .5; animation-delay: .8s; }
.fxp-ribbon i {
  width: 150%; height: 34px; left: -25%; top: 30%; border-radius: 50%;
  background: linear-gradient(90deg, transparent, rgba(var(--accent-1-rgb), .6), rgba(var(--accent-2-rgb), .6), transparent);
  filter: blur(6px); animation: fx-ribbon 5s ease-in-out infinite;
}
.fxp-ribbon i:nth-child(2) { top: 52%; animation-delay: .9s; }
.fxp-ribbon i:nth-child(3) { top: 68%; animation-delay: 1.8s; }
.fxp-thunderstorm i {
  inset: 0;
  background: radial-gradient(circle at 50% 0%, rgba(var(--accent-1-rgb), .55), transparent 60%);
  animation: fx-flash 3.4s steps(1) infinite;
}
.fxp-thunderstorm i:nth-child(2) { inset: 40% 46% 20% 46%; background: rgba(255, 255, 255, .9); clip-path: polygon(50% 0, 100% 55%, 62% 55%, 78% 100%, 18% 48%, 52% 48%); animation: fx-flash 3.4s steps(1) .3s infinite; }
.fxp-snowfall i {
  width: 10px; height: 10px; border-radius: 50%;
  background: rgb(var(--accent-1-rgb)); opacity: .8;
  animation: fx-snow 4s linear infinite;
}
.fxp-snowfall i:nth-child(2) { left: 45%; animation-duration: 5.5s; animation-delay: 1.2s; transform: scale(.7); }
.fxp-snowfall i:nth-child(3) { right: 18%; animation-duration: 3.6s; animation-delay: 2.1s; transform: scale(1.2); }
/* 五种介质动效：纯 CSS 微缩预览 */
.fxp-soap-bubbles i {
  width: 34px; height: 34px; border-radius: 50%;
  border: 1px solid rgba(var(--accent-1-rgb), .85);
  background: radial-gradient(circle at 32% 28%, rgba(255,255,255,.6), transparent 42%),
    linear-gradient(135deg, rgba(var(--accent-1-rgb), .35), rgba(var(--accent-2-rgb), .3));
  animation: fx-bubble-up 4.4s ease-in infinite;
}
.fxp-soap-bubbles i:nth-child(2) { left: 42%; width: 24px; height: 24px; animation-delay: .9s; }
.fxp-soap-bubbles i:nth-child(3) { right: 12%; width: 42px; height: 42px; animation-delay: 1.8s; }
.fxp-dandelion-field i {
  width: 26px; height: 26px; border-radius: 50%; bottom: 14px;
  background: radial-gradient(circle, rgba(var(--accent-1-rgb), .95) 16%, rgba(var(--accent-2-rgb), .4) 46%, transparent 70%);
  box-shadow: 0 0 0 1px rgba(var(--accent-1-rgb), .25);
  animation: fx-dandelion 5s ease-in-out infinite;
}
.fxp-dandelion-field i:nth-child(2) { left: 45%; bottom: 8px; animation-delay: 1.2s; }
.fxp-dandelion-field i:nth-child(3) { right: 12%; bottom: 18px; animation-delay: 2.1s; }
.fxp-lava-bubble {
  background: linear-gradient(180deg, #2a0806, #450d0a);
}
.fxp-lava-bubble i {
  width: 46px; height: 46px; border-radius: 50%;
  background: radial-gradient(circle at 40% 36%, rgba(var(--accent-1-rgb), .95), rgba(var(--accent-2-rgb), .5) 48%, rgba(90,12,8,.9) 80%);
  box-shadow: 0 0 20px rgba(var(--accent-1-rgb), .45);
  animation: fx-lava 4.5s ease-in-out infinite;
}
.fxp-lava-bubble i:nth-child(2) { left: 44%; width: 30px; height: 30px; animation-delay: 1.1s; }
.fxp-lava-bubble i:nth-child(3) { right: 10%; width: 38px; height: 38px; animation-delay: 2.2s; }
.fxp-ink-bloom i {
  width: 54px; height: 54px; border-radius: 46% 54% 60% 40%;
  background: radial-gradient(circle, rgba(var(--accent-2-rgb), .85), rgba(var(--accent-1-rgb), .25) 62%, transparent 72%);
  filter: blur(5px);
  animation: fx-ink 6s ease-out infinite;
}
.fxp-ink-bloom i:nth-child(2) { left: 40%; animation-delay: 1.4s; }
.fxp-ink-bloom i:nth-child(3) { right: 8%; animation-delay: 2.8s; }
.fxp-aurora-veil i {
  width: 26px; height: 150%; top: -22%; border-radius: 50%;
  background: linear-gradient(180deg, transparent, rgba(var(--accent-1-rgb), .7) 28%, rgba(var(--accent-2-rgb), .55) 66%, transparent);
  filter: blur(7px);
  animation: fx-veil 5s ease-in-out infinite alternate;
}
.fxp-aurora-veil i:nth-child(2) { left: 42%; animation-delay: .9s; }
.fxp-aurora-veil i:nth-child(3) { right: 8%; animation-delay: 1.8s; }
@keyframes fx-drift { from { transform: translate(-10px, 8px) scale(.9); } to { transform: translate(30px, -12px) scale(1.15); } }
@keyframes fx-fall { from { top: -30px; } to { top: 120px; } }
@keyframes fx-flicker { 0%, 100% { opacity: .9; } 45% { opacity: .35; } 55% { opacity: 1; } }
@keyframes fx-ribbon { 0%, 100% { transform: translateY(-8px) skewX(-12deg); } 50% { transform: translateY(10px) skewX(12deg); } }
@keyframes fx-flash { 0%, 88%, 100% { opacity: .25; } 90%, 94% { opacity: 1; } }
@keyframes fx-snow { from { top: -12px; transform: translateX(0) rotate(0); } to { top: 108px; transform: translateX(24px) rotate(180deg); } }
@keyframes fx-bubble-up { from { top: 92px; transform: translateX(0) scale(.85); opacity: .3; } 50% { opacity: .9; } to { top: -34px; transform: translateX(16px) scale(1.05); opacity: 0; } }
@keyframes fx-dandelion { 0% { transform: translate(0, 0) scale(.7); opacity: .25; } 40% { transform: translate(8px, -16px) scale(1); opacity: .85; } 100% { transform: translate(30px, -56px) scale(.6); opacity: 0; } }
@keyframes fx-lava { 0%, 100% { transform: scale(.85); opacity: .7; } 45% { transform: scale(1.08); opacity: 1; } 62% { transform: scale(.6); opacity: .35; } }
@keyframes fx-ink { 0% { transform: scale(.2); opacity: .1; } 40% { opacity: .85; } 100% { transform: scale(2.2) rotate(40deg); opacity: 0; } }
@keyframes fx-veil { from { transform: skewX(-22deg) translateX(-8px); opacity: .6; } to { transform: skewX(20deg) translateX(10px); opacity: 1; } }

@media (prefers-reduced-motion: reduce) {
  .fx-name, .fx-orbit, .fx-satellite, .fx-preview i { animation: none !important; }
}
</style>
