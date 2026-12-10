<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import {
  getDramaProviderCategories, getDramaProviderDetail,
  getDramaProviderPlayback, searchDramaProvider,
  // 【已註釋】「來源與線路」面板已註釋，以下接口不再請求
  // getDramaProviderLines, getFastestDramaProviderLine, testDramaProviderLine,
  type DramaProviderDetail, type DramaProviderItem, type DramaProviderPlayback,
} from '../api/shortdrama';

const STORAGE = { line: 'shortdrama:provider-line', shelf: 'shortdrama:orange-shelf', resume: 'shortdrama:resume', autoplay: 'shortdrama:autoplay' };
const FALLBACK_LINE = 'https://11.mbghlkyl.cc';
const CATEGORY_ORDER = ['推薦', '橙果原创', 'AI短剧', '真人短剧', 'AI魔改', 'AI漫剧', '甜宠恋爱', '古装玄幻', '乱伦精选', '屌丝逆袭', '屏丝逆袭', '穿越重生', '虐恋情深', '复仇翻盘', '霸总激情', '惊悚悬疑', '末世生存', '战神归来', '网红明星', '都市邻里', '校园恋爱', '天菜男同'];
const platforms = [{ name: '橙果短剧', active: true }, { name: '红果短剧', active: false }, { name: '抖音短剧', active: false }, { name: '快手短剧', active: false }];

const line = ref(localStorage.getItem(STORAGE.line) || FALLBACK_LINE);
// 【已註釋】「來源與線路」面板已註釋，相關狀態不再使用
// const lines = ref<string[]>([]);
// const lineBusy = ref(false);
// const lineMessage = ref('');
const categories = ref<{ label: string; route: string }[]>([]);
const category = ref('');
const query = ref('');
const results = ref<DramaProviderItem[]>([]);
const loading = ref(false);
const error = ref('');
const shelf = ref<DramaProviderItem[]>([]);
const shelfOnly = ref(false);
const detail = ref<DramaProviderDetail | null>(null);
const playback = ref<DramaProviderPlayback | null>(null);
const episode = ref(1);
const playerOpen = ref(false);
const episodesOpen = ref(true);
const player = ref<HTMLVideoElement | null>(null);
const playingLoad = ref(false);
const playError = ref('');
const gestureOverlay = ref('');
const resume = ref<Record<string, number>>({});
const autoplay = ref<Record<string, boolean>>({});
let hls: { destroy: () => void; loadSource: (src: string) => void; attachMedia: (el: HTMLMediaElement) => void; on: (event: string, cb: (...args: unknown[]) => void) => void; Events?: { ERROR: string } } | null = null;
let holdTimer: ReturnType<typeof setTimeout> | null = null;
let gesture: { x: number; time: number; held: boolean } | null = null;
let targetTime = 0;

const orderedCategories = computed(() => [...categories.value].sort((a, b) => {
  const ai = CATEGORY_ORDER.indexOf(a.label), bi = CATEGORY_ORDER.indexOf(b.label);
  return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
}));
const visibleResults = computed(() => shelfOnly.value ? shelf.value : results.value);
const isFavorite = (slug: string) => shelf.value.some((item) => item.slug === slug);

// 【已註釋】「來源與線路」面板已註釋，線路保存邏輯一併註釋
// function persistLine(value: string) {
//   line.value = value.trim().replace(/\/$/, '');
//   localStorage.setItem(STORAGE.line, line.value);
// }
function toggleFavorite(item: DramaProviderItem) {
  shelf.value = isFavorite(item.slug) ? shelf.value.filter((entry) => entry.slug !== item.slug) : [item, ...shelf.value].slice(0, 500);
  localStorage.setItem(STORAGE.shelf, JSON.stringify(shelf.value));
}
async function loadCategories() {
  try { categories.value = await getDramaProviderCategories(line.value); }
  catch { categories.value = []; }
}

// 【已註釋】「來源與線路」面板已註釋，線路懶載入邏輯不再需要

async function search() {
  loading.value = true; error.value = ''; shelfOnly.value = false;
  try {
    const data = await searchDramaProvider({ line: line.value, q: query.value.trim(), category: category.value });
    results.value = data.items;
    if (!data.items.length) error.value = '這個分類目前沒有找到短劇';
  } catch (e) { results.value = []; error.value = e instanceof Error ? e.message : '來源搜索失敗'; }
  finally { loading.value = false; }
}
// 【已註釋】「來源與線路」面板已註釋，線路測速操作一併註釋
// async function pickFastest() {
//   lineBusy.value = true; lineMessage.value = '正在讀取發布頁並測速…';
//   try {
//     const data = await getFastestDramaProviderLine();
//     lines.value = data.lines.filter((entry) => entry.ok).map((entry) => entry.url);
//     if (!data.selected) { lineMessage.value = data.error || '沒有可用線路'; return; }
//     persistLine(data.selected);
//     const best = data.lines.find((entry) => entry.url === data.selected);
//     lineMessage.value = `已切換最快線路 · ${best?.elapsedMs ?? 0} ms · ${best?.bytes ?? 0} bytes`;
//     await loadCategories(); await search();
//   } catch (e) { lineMessage.value = e instanceof Error ? e.message : '線路讀取失敗'; }
//   finally { lineBusy.value = false; }
// }
// async function testLine() {
//   lineBusy.value = true;
//   try {
//     const result = await testDramaProviderLine(line.value);
//     lineMessage.value = result.ok ? `正常 · HTTP ${result.status} · ${result.elapsedMs} ms · ${result.bytes} bytes` : `失敗 · ${result.error || `HTTP ${result.status}`}`;
//   } catch (e) { lineMessage.value = e instanceof Error ? e.message : '測試失敗'; }
//   finally { lineBusy.value = false; }
// }
async function chooseCategory(path: string) { category.value = path; shelfOnly.value = false; await search(); }

async function openDrama(item: DramaProviderItem) {
  playerOpen.value = true; detail.value = null; playback.value = null; playError.value = '';
  try {
    detail.value = await getDramaProviderDetail(item.slug, line.value);
    episode.value = detail.value.episodes.some((row) => row.number === resume.value[item.slug]) ? resume.value[item.slug] : detail.value.episodes[0]?.number || 1;
    await selectEpisode(episode.value);
  } catch (e) { playError.value = e instanceof Error ? e.message : '短劇詳情讀取失敗'; }
}
async function selectEpisode(number: number) {
  if (!detail.value) return;
  episode.value = number;
  resume.value = { ...resume.value, [detail.value.slug]: number };
  localStorage.setItem(STORAGE.resume, JSON.stringify(resume.value));
  playingLoad.value = true; playError.value = '';
  hls?.destroy(); hls = null;
  try {
    playback.value = await getDramaProviderPlayback(detail.value.slug, number, line.value);
    await nextTick();
    const el = player.value;
    if (!el || !playback.value) return;
    el.removeAttribute('src'); el.load();
    const src = playback.value.url;
    if (/\.m3u8(?:$|[?#])/i.test(src) && !el.canPlayType('application/vnd.apple.mpegurl')) {
      if (!await attachHls(src, el)) { el.src = src; playError.value = 'HLS.js CDN 無法載入，已嘗試原生播放'; }
    } else el.src = src;
    el.load();
  } catch (e) { playError.value = e instanceof Error ? e.message : '播放地址取得失敗'; }
  finally { playingLoad.value = false; }
}
async function attachHls(src: string, el: HTMLVideoElement) {
  const cdns = [
    'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.20/hls.min.js',
    'https://unpkg.com/hls.js@1.5.20/dist/hls.min.js',
    'https://cdn.bootcdn.net/ajax/libs/hls.js/1.5.20/hls.min.js',
  ];
  for (const url of cdns) try {
    let Ctor = (window as Window & { Hls?: new (options?: object) => typeof hls }).Hls;
    if (!Ctor) await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script'); script.src = url; script.async = true;
      script.onload = () => resolve(); script.onerror = () => { script.remove(); reject(Error('CDN unavailable')); };
      document.head.appendChild(script);
    });
    Ctor = (window as Window & { Hls?: new (options?: object) => typeof hls }).Hls;
    if (!Ctor) continue;
    const instance = new (Ctor as new (options?: object) => NonNullable<typeof hls>)({ enableWorker: true });
    hls = instance; instance.loadSource(src); instance.attachMedia(el);
    instance.on(instance.Events?.ERROR || 'hlsError', (...args: unknown[]) => {
      if ((args[1] as { fatal?: boolean } | undefined)?.fatal) { instance.destroy(); hls = null; el.src = src; }
    });
    return true;
  } catch { /* rotate to next CDN */ }
  return false;
}
function toggleAutoplay() {
  if (!detail.value) return;
  autoplay.value = { ...autoplay.value, [detail.value.slug]: !autoplay.value[detail.value.slug] };
  localStorage.setItem(STORAGE.autoplay, JSON.stringify(autoplay.value));
}
function onEnded() {
  if (!detail.value || !autoplay.value[detail.value.slug]) return;
  const next = detail.value.episodes.find((row) => row.number > episode.value);
  if (next) void selectEpisode(next.number);
}
function onPointerDown(event: PointerEvent) {
  if (!player.value) return;
  gesture = { x: event.clientX, time: player.value.currentTime, held: false };
  holdTimer = setTimeout(() => { if (!gesture) return; gesture.held = true; if (player.value) player.value.playbackRate = 3; gestureOverlay.value = '長按快進 3×'; }, 450);
}
function onPointerMove(event: PointerEvent) {
  if (!gesture || !player.value) return;
  const dx = event.clientX - gesture.x;
  if (Math.abs(dx) < 12 || gesture.held) return;
  if (holdTimer) clearTimeout(holdTimer);
  targetTime = Math.max(0, Math.min(player.value.duration || 0, gesture.time + dx / Math.max(1, player.value.clientWidth) * (player.value.duration || 0)));
  gestureOverlay.value = `${Math.floor(targetTime)}s · ${dx > 0 ? '+' : ''}${Math.round(dx / 8)}s`;
}
function onPointerUp() {
  if (holdTimer) clearTimeout(holdTimer);
  if (player.value && gesture?.held) player.value.playbackRate = 1;
  else if (player.value && gesture && gestureOverlay.value) player.value.currentTime = targetTime;
  gesture = null;
  setTimeout(() => { gestureOverlay.value = ''; }, 650);
}
function doubleTap() { if (!player.value) return; if (player.value.paused) void player.value.play(); else player.value.pause(); }
function closePlayer() { player.value?.pause(); hls?.destroy(); hls = null; playerOpen.value = false; }
function onKeydown(event: KeyboardEvent) { if (event.key === 'Escape' && playerOpen.value) closePlayer(); }

onMounted(async () => {
  try { const raw = JSON.parse(localStorage.getItem(STORAGE.shelf) || '[]'); shelf.value = Array.isArray(raw) ? raw : []; } catch { shelf.value = []; }
  try { resume.value = JSON.parse(localStorage.getItem(STORAGE.resume) || '{}'); } catch { resume.value = {}; }
  try { autoplay.value = JSON.parse(localStorage.getItem(STORAGE.autoplay) || '{}'); } catch { autoplay.value = {}; }
  // 【已註釋】「來源與線路」面板已註釋，不再請求發布頁線路接口
  // try {
  //   const result = await getDramaProviderLines(); lines.value = result.lines;
  //   if (!localStorage.getItem(STORAGE.line) && lines.value[0]) persistLine(lines.value[0]);
  // } catch { lines.value = []; }
  await loadCategories();
  await search();
  window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => { window.removeEventListener('keydown', onKeydown); hls?.destroy(); });
</script>

<template>
  <main class="min-h-screen px-4 pb-20 pt-24 text-slate-800 dark:text-slate-100 md:px-8 md:pt-32">
    <div class="mx-auto max-w-7xl">
      <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div><p class="text-xs font-semibold uppercase tracking-[.28em] ui-text-accent">SHORT DRAMA · PLATFORM</p><h1 class="mt-2 text-3xl font-bold md:text-5xl">短劇<span class="text-gradient">平台館</span></h1><p class="mt-2 text-sm text-slate-500">獨立整理平台、分類與播放來源；後續可持續接入其他平台。</p></div>
        <RouterLink to="/video" class="btn-ghost inline-flex items-center gap-2"><AppIcon name="play" class="size-4" />影视研究所</RouterLink>
      </header>

      <nav class="mb-5 flex flex-wrap gap-2" aria-label="短劇平台">
        <button v-for="platform in platforms" :key="platform.name" type="button" :disabled="!platform.active" class="rounded-full border px-4 py-2 text-xs" :class="platform.active ? 'ui-border-accent ui-bg-accent-soft ui-text-accent' : 'border-slate-200 text-slate-400 dark:border-slate-700'">{{ platform.name }}<span v-if="!platform.active" class="ml-1 text-[9px]">接入中</span></button>
        <RouterLink to="/huangguo-drama" class="rounded-full border border-slate-200 px-4 py-2 text-xs text-slate-500 transition hover:ui-border-accent hover:ui-text-accent dark:border-slate-700">黃果劇場</RouterLink>
      </nav>

      <section class="glass mb-5 rounded-2xl p-4">
        <div class="flex flex-wrap gap-2">
          <input v-model="query" class="ui-field min-w-0 flex-1 px-4 py-3 text-sm" placeholder="搜索短劇名稱、演員或關鍵詞" @keyup.enter="search" />
          <button type="button" class="btn-primary" @click="search"><AppIcon name="search" class="mr-1 inline size-4" />搜索</button>
          <button type="button" class="btn-ghost" @click="shelfOnly = !shelfOnly">{{ shelfOnly ? '全部作品' : `我的收藏 (${shelf.length})` }}</button>
        </div>
        <!-- 【已註釋】橙果短劇來源與線路面板（含前台樣式）已停用 -->
        <!-- <details class="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <summary class="cursor-pointer text-xs font-medium">橙果短劇來源與線路</summary>
          <div class="mt-3 flex flex-wrap gap-2">
            <input :value="line" class="ui-field min-w-0 flex-1 px-3 py-2 text-xs" @change="persistLine(($event.target as HTMLInputElement).value)" />
            <a href="https://cgdj1.com/" target="_blank" rel="noopener noreferrer" class="btn-ghost ui-btn--xs">發布頁</a>
            <button type="button" class="btn-ghost ui-btn--xs" :disabled="lineBusy" @click="testLine">測試目前線路</button>
            <button type="button" class="btn-primary ui-btn--xs" :disabled="lineBusy" @click="pickFastest">{{ lineBusy ? '測速中…' : '發布頁測速選最快' }}</button>
          </div>
          <p v-if="lineMessage" class="mt-2 text-[10px] text-slate-500">{{ lineMessage }}</p>
          <div class="mt-2 flex flex-wrap gap-1.5"><button v-for="entry in lines" :key="entry" type="button" class="rounded-full bg-slate-100 px-2 py-1 text-[10px] dark:bg-slate-800" @click="persistLine(entry)">{{ entry }}</button></div>
        </details> -->
      </section>

      <nav class="mb-6 flex flex-wrap gap-1.5" aria-label="短劇分類">
        <button v-for="item in orderedCategories" :key="item.route" type="button" class="rounded-full border px-3 py-1.5 text-[11px] transition-colors" :class="category === item.route ? 'ui-border-accent ui-bg-accent-soft ui-text-accent' : 'border-slate-200 bg-white/60 text-slate-500 hover:ui-text-accent dark:border-slate-700 dark:bg-slate-900/50'" @click="chooseCategory(item.route)">{{ item.label }}</button>
      </nav>

      <section>
        <div class="mb-3 flex items-center justify-between"><h2 class="text-lg font-semibold">{{ shelfOnly ? '我的收藏' : query ? `「${query}」搜索結果` : orderedCategories.find((item) => item.route === category)?.label || '推薦短劇' }}</h2><span class="text-xs text-slate-400">{{ visibleResults.length }} 部</span></div>
        <p v-if="loading" class="glass rounded-xl p-10 text-center text-sm text-slate-400">正在載入短劇…</p>
        <p v-else-if="error && !shelfOnly" class="glass rounded-xl p-10 text-center text-sm text-rose-500">{{ error }}</p>
        <p v-else-if="!visibleResults.length" class="glass rounded-xl p-10 text-center text-sm text-slate-400">沒有作品，試試其他分類或關鍵詞。</p>
        <div v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <article v-for="item in visibleResults" :key="item.slug" class="glass flex gap-3 rounded-2xl p-3 transition hover:-translate-y-0.5 hover:shadow-lg">
            <div class="h-36 w-24 shrink-0 overflow-hidden rounded-xl">
              <GeneratedCover :seed="item.slug" :title="item.title" :image="item.cover" variant="poster" icon="film" :show-title="false" />
            </div>
            <div class="flex min-w-0 flex-1 flex-col"><h3 class="truncate text-sm font-semibold">{{ item.title }}</h3><p class="mt-1 text-[11px] text-slate-400">{{ item.channel || '橙果短劇' }} · {{ item.episodes || '多' }} 集</p><p class="mt-1 text-[10px] text-slate-400">熱度 {{ item.heat || '—' }}</p><div class="mt-auto flex gap-2 pt-3"><button type="button" class="btn-primary ui-btn--xs" @click="openDrama(item)">播放／詳情</button><button type="button" class="btn-ghost ui-btn--xs" @click="toggleFavorite(item)">{{ isFavorite(item.slug) ? '已收藏' : '收藏' }}</button></div></div>
          </article>
        </div>
      </section>
    </div>

    <Teleport to="body">
      <div v-if="playerOpen" class="fixed inset-0 z-[100] overflow-y-auto bg-slate-950 text-white">
        <div class="mx-auto min-h-screen w-full max-w-[1500px] px-3 py-3 sm:px-6">
          <div class="mb-3 flex items-center gap-3"><button type="button" class="btn-ghost text-white" @click="closePlayer">返回</button><div class="min-w-0 flex-1"><h2 class="truncate text-sm font-semibold">{{ detail?.title || '載入詳情…' }}</h2><p class="text-[10px] text-slate-400">{{ playback?.title || `第 ${episode} 集` }}</p></div><button type="button" class="rounded-full border border-white/20 px-3 py-1.5 text-xs" @click="toggleAutoplay">自動連播：{{ detail && autoplay[detail.slug] ? '開' : '關' }}</button></div>
          <div class="relative w-full overflow-hidden rounded-xl bg-black" style="touch-action:pan-y" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="onPointerUp" @pointerleave="onPointerUp" @dblclick.prevent="doubleTap" @contextmenu.prevent>
            <video ref="player" class="aspect-video max-h-[74vh] w-full object-contain" controls playsinline preload="metadata" :poster="playback?.poster || detail?.poster || undefined" @ended="onEnded" />
            <div v-if="gestureOverlay" class="pointer-events-none absolute inset-x-0 top-4 text-center"><span class="rounded-full bg-black/70 px-4 py-2 text-sm">{{ gestureOverlay }}</span></div>
            <div v-if="playingLoad" class="pointer-events-none absolute inset-0 grid place-items-center bg-black/30 text-sm">正在取得這一集的新播放地址…</div>
          </div>
          <p class="mt-2 text-center text-[10px] text-slate-400">長按 3 倍速 · 左右拖動進度 · 雙擊播放／暫停 · 切集即時刷新授權地址</p>
          <p v-if="playError" class="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{{ playError }}</p>
          <section class="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
            <button type="button" class="flex w-full items-center text-left text-sm font-semibold" @click="episodesOpen = !episodesOpen">選集 <span class="ml-2 text-xs font-normal text-slate-400">{{ detail?.episodes.length || 0 }} 集</span><span class="ml-auto">{{ episodesOpen ? '收起⌃' : '展開⌄' }}</span></button>
            <div v-show="episodesOpen" class="mt-3 grid max-h-56 grid-cols-5 gap-2 overflow-y-auto sm:grid-cols-10 md:grid-cols-14"><button v-for="ep in detail?.episodes || []" :key="ep.number" type="button" class="rounded-lg px-2 py-2 text-xs" :class="episode === ep.number ? 'bg-orange-500' : 'bg-white/10 hover:bg-white/20'" @click="selectEpisode(ep.number)">{{ ep.number }}</button></div>
            <div class="mt-3 flex justify-between"><button class="btn-ghost text-white" :disabled="!detail?.episodes.some((ep) => ep.number < episode)" @click="selectEpisode(detail?.episodes.filter((ep) => ep.number < episode).slice(-1)[0]?.number || 1)">上一集</button><button class="btn-ghost text-white" :disabled="!detail?.episodes.some((ep) => ep.number > episode)" @click="selectEpisode(detail?.episodes.find((ep) => ep.number > episode)?.number || episode)">下一集</button></div>
          </section>
          <p v-if="detail?.description" class="mx-auto mt-4 max-w-4xl whitespace-pre-wrap text-sm leading-7 text-slate-300">{{ detail.description }}</p>
        </div>
      </div>
    </Teleport>
  </main>
</template>
