<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { useSiteThemes } from '../composables/useSiteThemes';
import { DEFAULT_HUB_CARDS, HUB_CARD_GRADIENTS } from '../composables/siteThemesConfig';
import type { HubCardConfig, ThemeMedia } from '../api';

const router = useRouter();
const { current } = useSiteThemes();
const hubHome = computed(() => current.value.hubHome ?? {});

/** 背景媒体：优先用 backgrounds 数组轮播，否则回退单张 background；都没有时用默认渐变/光晕/网格 */
const backgrounds = computed<ThemeMedia[]>(() => {
  const list = hubHome.value.backgrounds ?? [];
  if (Array.isArray(list) && list.length) return list.filter((m) => m?.url);
  const single = hubHome.value.background;
  return single?.url ? [single] : [];
});
const hasBackground = computed(() => backgrounds.value.length > 0);

/** 背景模糊度（纯展示样式）：配置 0-24px，配合 scale 抵消模糊导致的边缘透底 */
const bgBlur = computed(() => {
  const v = hubHome.value.backgroundBlur;
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(24, v)) : 0;
});
const bgMediaStyle = computed(() => ({
  filter: bgBlur.value ? `blur(${bgBlur.value}px)` : '',
  transform: bgBlur.value ? `scale(${(1 + bgBlur.value / 100).toFixed(3)})` : '',
}));

/** 当前轮播到的背景索引（纯展示状态，不影响导航/资源逻辑） */
const activeBg = ref(0);
let bgTimer: ReturnType<typeof setInterval> | undefined;
function stopBgTimer() { if (bgTimer) { clearInterval(bgTimer); bgTimer = undefined; } }
function startBgTimer() {
  stopBgTimer();
  if (backgrounds.value.length <= 1) return;
  bgTimer = setInterval(() => {
    activeBg.value = (activeBg.value + 1) % backgrounds.value.length;
  }, 6500);
}
watch(() => backgrounds.value.length, () => { if (activeBg.value >= backgrounds.value.length) activeBg.value = 0; startBgTimer(); });
onMounted(startBgTimer);
onBeforeUnmount(stopBgTimer);

/** 英雄区文字：配置里的 \n 换行 */
const heroBadge = computed(() => hubHome.value.heroBadge || '小说 · 漫画 · 视频 · 短剧 · 直播');
const heroTitleLines = computed(() => (hubHome.value.heroTitle || '随时随地\n开启你的娱乐时间').split('\n'));
const heroSubtitle = computed(() => hubHome.value.heroSubtitle || '小说、漫画、视频、动漫、短剧、直播，一站式聚合。简洁大气，点开即看。');

/** 板块卡片：后台配置优先，缺省回退默认；隐藏项不渲染 */
const cards = computed<HubCardConfig[]>(() => {
  const list = hubHome.value.cards?.length ? hubHome.value.cards : DEFAULT_HUB_CARDS;
  return list.filter((c) => c.visible !== false);
});

/** 判断媒体是否为视频：优先用配置 type，否则按扩展名 */
function isVideo(m?: ThemeMedia): boolean {
  if (!m?.url) return false;
  if (m.type === 'video') return true;
  if (m.type === 'image') return false;
  return /\.(mp4|webm|mov)(\?|$)/i.test(m.url);
}
function cardGradient(card: HubCardConfig): string {
  return HUB_CARD_GRADIENTS[card.key] || 'linear-gradient(135deg, var(--accent-1), var(--accent-2))';
}

function go(path: string) { void router.push(path); }
</script>

<template>
  <main class="hub-home relative min-h-screen overflow-hidden">
    <!-- 背景媒体：后台配置图片/GIF/视频，多张时自动轮播；未配置时用默认渐变 + 光晕 + 网格 -->
    <template v-if="hasBackground">
      <template v-for="(bg, i) in backgrounds" :key="`${bg.url}-${i}`">
        <video
          v-if="isVideo(bg)"
          class="hub-media-bg"
          :class="{ 'is-active': i === activeBg }"
          :style="bgMediaStyle"
          :src="bg.url"
          autoplay muted loop playsinline preload="metadata"
          aria-hidden="true"
        />
        <img
          v-else
          class="hub-media-bg"
          :class="{ 'is-active': i === activeBg }"
          :style="bgMediaStyle"
          :src="bg.url"
          alt="" aria-hidden="true"
        />
      </template>
      <div class="hub-media-veil" aria-hidden="true" />
    </template>
    <template v-else>
      <div class="hub-glow hub-glow-1" aria-hidden="true" />
      <div class="hub-glow hub-glow-2" aria-hidden="true" />
      <div class="hub-grid-bg" aria-hidden="true" />
    </template>

    <div class="shell relative z-10 mx-auto pb-24 pt-32 md:pt-40">
      <!-- 英雄区 -->
      <header class="hub-hero hub-enter">
        <div class="hub-badge inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-1.5 text-xs font-medium tracking-wider">
          <AppIcon name="sparkle" class="size-3.5" />
          {{ heroBadge }}
        </div>
        <h1 class="hub-title mt-6 font-black leading-tight text-white">
          <span
            v-for="(line, i) in heroTitleLines"
            :key="i"
            :class="i === 0 ? 'hub-kicker-light' : ''"
            class="block"
          >{{ line }}</span>
        </h1>
        <p class="mt-5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
          {{ heroSubtitle }}
        </p>
      </header>

      <!-- 板块卡片 -->
      <div class="mt-14 grid gap-5 sm:grid-cols-2">
        <article
          v-for="card in cards"
          :key="card.key"
          v-reveal
          class="hub-card group relative cursor-pointer overflow-hidden rounded-3xl border border-slate-200/70 bg-white/70 p-6 backdrop-blur-md dark:border-slate-700/60 dark:bg-slate-900/60"
          @click="go(card.path)"
        >
          <!-- 卡片封面媒体：配置图片/GIF/视频；未配置时用渐变图标 -->
          <template v-if="card.media?.url">
            <video
              v-if="isVideo(card.media)"
              class="hub-card-media"
              :src="card.media.url"
              autoplay muted loop playsinline preload="metadata"
              aria-hidden="true"
            />
            <img v-else class="hub-card-media" :src="card.media.url" alt="" aria-hidden="true" />
            <div class="hub-card-media-veil" aria-hidden="true" />
          </template>
          <div v-else class="hub-card-glow" :style="{ background: cardGradient(card) }" />

          <div class="relative z-10 flex items-start gap-4">
            <span
              class="grid size-14 shrink-0 place-items-center rounded-2xl text-white shadow-xl transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-6"
              :style="{ background: cardGradient(card) }"
            >
              <AppIcon :name="card.icon || 'sparkle'" class="size-7" />
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="text-xl font-bold text-slate-900 dark:text-white">{{ card.title }}</h2>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ card.subtitle }}</p>
            </div>
            <AppIcon name="external" class="size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
          <div class="relative z-10 mt-5 flex flex-wrap gap-2">
            <button
              v-for="l in card.links"
              :key="l.to"
              type="button"
              class="hub-link rounded-full border border-slate-200 bg-white/70 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
              @click.stop="go(l.to)"
            >
              {{ l.label }}
            </button>
          </div>
        </article>
      </div>

      <p class="hub-foot mt-10 text-center text-xs text-slate-400">
        娱乐中心 · 内容来自各来源站公开入口，本站仅作聚合导航，版权归原作者所有
      </p>
    </div>
  </main>
</template>

<style scoped>
/* 四大板块的品牌渐变色集中在此，改配色只需动这一处；卡片配置里用 key 查表 */
.hub-home {
  --hub-novel: linear-gradient(135deg, #0ea5e9, #6366f1);
  --hub-manga: linear-gradient(135deg, #f97316, #ec4899);
  --hub-video: linear-gradient(135deg, #8b5cf6, #2563eb);
  --hub-drama: linear-gradient(135deg, #ec4899, #f59e0b);
  --hub-favorites: linear-gradient(135deg, #f59e0b, #ec4899);
  background:
    radial-gradient(120% 90% at 50% -10%, rgba(99,102,241,0.16) 0%, transparent 55%),
    radial-gradient(90% 80% at 100% 20%, rgba(236,72,153,0.1) 0%, transparent 55%);
}
/* 自定义背景媒体：铺满、裁切、不遮挡内容；多张叠加，仅当前项淡入 */
.hub-media-bg {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; pointer-events: none;
  opacity: 0; transition: opacity 1.4s ease;
}
.hub-media-bg.is-active { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .hub-media-bg { transition: none; }
}
.hub-media-veil {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(to bottom, rgba(2,6,23,0.45), rgba(2,6,23,0.72));
}
.hub-glow { position: absolute; border-radius: 50%; filter: blur(90px); pointer-events: none; }
.hub-glow-1 {
  width: 460px; height: 460px; top: -160px; left: -120px;
  background: radial-gradient(circle, rgba(99,102,241,0.28), transparent 70%);
  animation: hubFloat 14s ease-in-out infinite;
}
.hub-glow-2 {
  width: 380px; height: 380px; top: 120px; right: -120px;
  background: radial-gradient(circle, rgba(236,72,153,0.22), transparent 70%);
  animation: hubFloat 18s ease-in-out infinite reverse;
}
.hub-grid-bg {
  position: absolute; inset: 0; pointer-events: none; opacity: 0.35;
  background-image:
    linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: linear-gradient(to bottom, black, transparent 75%);
}
.hub-enter { animation: hubEnter 0.7s cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes hubEnter {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: translateY(0); }
}
.hub-title { font-size: clamp(2.4rem, 7vw, 5rem); line-height: 1.05; letter-spacing: -0.03em; }
.hub-kicker-light {
  background: var(--hub-brand-light);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.hub-card { transition: transform 0.35s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.35s ease; }
.hub-card-glow {
  position: absolute; inset: 0; opacity: 0; pointer-events: none;
  -webkit-mask-image: radial-gradient(120% 100% at 0% 0%, black, transparent 60%);
  mask-image: radial-gradient(120% 100% at 0% 0%, black, transparent 60%);
  transition: opacity 0.35s ease;
}
/* 卡片封面媒体：背景铺满，叠一层渐变保证文字可读 */
.hub-card-media {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; pointer-events: none; opacity: 0.85;
  transition: transform 0.5s ease;
}
.hub-card:hover .hub-card-media { transform: scale(1.05); }
.hub-card-media-veil {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(135deg, rgba(15,23,42,0.55), rgba(15,23,42,0.25));
}
.hub-card:hover { transform: translateY(-6px); box-shadow: 0 24px 50px -22px rgba(0,0,0,0.4); }
.hub-card:hover .hub-card-glow { opacity: 0.16; }
.hub-link { transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease, color 0.2s ease; }
.hub-link:hover { transform: translateY(-2px); background: rgba(var(--accent-1-rgb), 0.12); }
@keyframes hubFloat {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(30px, 24px); }
}
@media (prefers-reduced-motion: reduce) {
  .hub-glow { animation: none; }
}
</style>
