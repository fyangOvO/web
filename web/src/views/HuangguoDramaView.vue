<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import DramaSourceSwitcher from '../components/video/DramaSourceSwitcher.vue';
import GenericMediaSources from '../components/video/GenericMediaSources.vue';
import {
  getFastestHuangguoLine, getHuangguoCategories, getHuangguoDetail, getHuangguoLines, getHuangguoPlayback, searchHuangguo, testHuangguoLine,
  getFastestMangoDramaLine, getMangoDramaCategories, getMangoDramaDetail, getMangoDramaLines, getMangoDramaPlayback, searchMangoDrama, testMangoDramaLine,
  type HuangguoDetail, type HuangguoItem, type HuangguoPlayback,
} from '../api/shortdrama';

type Provider = 'huangguo' | 'mango';
const LINE_KEYS: Record<Provider, string> = { huangguo: 'huangguo:line', mango: 'mango:line' };
const DEFAULT_LINES: Record<Provider, string> = { huangguo: 'https://huangguoai.world', mango: 'https://crr4kx031.mgcf596b7w.cc' };
const DEFAULT_CATEGORY: Record<Provider, string> = { huangguo: 'updates', mango: 'drama|0|1' };
const provider = ref<Provider>(localStorage.getItem('huangguo:provider') === 'mango' ? 'mango' : 'huangguo');
const line = ref(localStorage.getItem(LINE_KEYS[provider.value]) || DEFAULT_LINES[provider.value]);
const lines = ref<string[]>([]), categories = ref<{ label: string; route: string }[]>([]), category = ref(DEFAULT_CATEGORY[provider.value]);
const query = ref(''), items = ref<HuangguoItem[]>([]), loading = ref(false), busy = ref(false), notice = ref(''), error = ref('');
const favoriteItems = ref<HuangguoItem[]>([]), favoritesOnly = ref(false), ageConfirmed = ref(localStorage.getItem('huangguo:adult-confirmed') === 'yes');
const selected = ref<HuangguoDetail | null>(null), playback = ref<HuangguoPlayback | null>(null), selectedEpisode = ref(1), player = ref<HTMLVideoElement | null>(null);
const autoplayByTitle = ref<Record<string, boolean>>({}), resumeByTitle = ref<Record<string, number>>({}), episodeListOpen = ref(true), speed = ref(1), quality = ref('auto');
let hls: any = null;
const visible = computed(() => favoritesOnly.value ? favoriteItems.value : items.value);
const isFavorite = (id: string) => favoriteItems.value.some((item) => item.slug === id);
function saveLine(value: string) { line.value = value.trim().replace(/\/$/, ''); localStorage.setItem(LINE_KEYS[provider.value], line.value); }
function toggleFavorite(item: HuangguoItem | HuangguoDetail) {
  const id = item.slug;
  const detail = item as HuangguoDetail;
  const card = item as HuangguoItem;
  const route = 'detailRoute' in item ? card.detailRoute : detail.id;
  const count = Array.isArray(item.episodes) ? item.episodes.length : item.episodes;
  const channelName = provider.value === 'mango' ? '芒果短劇' : '黃果劇場';
  favoriteItems.value = isFavorite(id) ? favoriteItems.value.filter((x) => x.slug !== id) : [{ slug: id, title: item.title, cover: item.cover || detail.poster || '', channel: item.type === 'photo' ? '圖集' : channelName, episodes: count || 0, heat: 0, detailRoute: route, playRoute: route, type: item.type }, ...favoriteItems.value].slice(0, 500);
  localStorage.setItem('huangguo:favorites', JSON.stringify(favoriteItems.value));
}
async function getLines() { return provider.value === 'mango' ? getMangoDramaLines() : getHuangguoLines(); }
async function loadCategories() {
  try { categories.value = provider.value === 'mango' ? (await getMangoDramaCategories()).map((item) => ({ label: item.label, route: item.key })) : await getHuangguoCategories(line.value); }
  catch { categories.value = []; }
}
async function search(nextUrl = '') {
  loading.value = true; error.value = ''; favoritesOnly.value = false;
  try {
    if (provider.value === 'mango') {
      const result = await searchMangoDrama({ line: line.value, q: query.value.trim(), category: category.value || DEFAULT_CATEGORY.mango, page: nextUrl || 1 });
      items.value = nextUrl ? [...items.value, ...result.items] : result.items;
      hasMore.value = result.hasMore; nextPage.value = result.nextPage;
    } else {
      const result = await searchHuangguo({ line: line.value, q: query.value.trim(), category: category.value, ...(nextUrl ? { pageUrl: nextUrl } : {}) });
      items.value = nextUrl ? [...items.value, ...result.items] : result.items;
      hasMore.value = result.hasMore; nextPage.value = result.nextUrl;
    }
    if (!items.value.length) error.value = '沒有找到作品，請試其他分類或關鍵詞。';
  } catch (e) { error.value = e instanceof Error ? e.message : '來源暫時無法讀取'; if (!nextUrl) items.value = []; }
  finally { loading.value = false; }
}
const hasMore = ref(false), nextPage = ref('');
async function chooseCategory(key: string) { category.value = key; query.value = ''; items.value = []; await search(); }
async function switchProvider(next: Provider) {
  if (next === provider.value) return;
  provider.value = next; localStorage.setItem('huangguo:provider', next);
  line.value = localStorage.getItem(LINE_KEYS[next]) || DEFAULT_LINES[next];
  category.value = DEFAULT_CATEGORY[next]; query.value = ''; items.value = []; selected.value = null; playback.value = null;
  hasMore.value = false; nextPage.value = ''; notice.value = ''; error.value = ''; favoritesOnly.value = false;
  await loadCategories(); await search();
}
async function testLine() { busy.value = true; notice.value = '正在測試線路…'; try { const r = provider.value === 'mango' ? await testMangoDramaLine(line.value) : await testHuangguoLine(line.value); notice.value = r.ok ? `可用 · HTTP ${r.status} · ${r.elapsedMs} ms · ${r.bytes} bytes` : `失敗 · ${r.error || '網站未回應'}`; } catch (e) { notice.value = e instanceof Error ? e.message : '測試失敗'; } finally { busy.value = false; } }
async function fastest() { busy.value = true; notice.value = '讀取發布頁並逐條測速…'; try { const r = provider.value === 'mango' ? await getFastestMangoDramaLine() : await getFastestHuangguoLine(); lines.value = r.lines.filter((x) => x.ok).map((x) => x.url); if (!r.selected) { notice.value = r.error || '目前沒有可用線路'; return; } saveLine(r.selected); const winner = r.lines.find((x) => x.url === r.selected); notice.value = `已選最快線路 · ${winner?.elapsedMs || 0} ms`; await loadCategories(); await search(); } catch (e) { notice.value = e instanceof Error ? e.message : '發布頁讀取失敗'; } finally { busy.value = false; } }
async function openItem(item: HuangguoItem) { selected.value = null; playback.value = null; try { selected.value = provider.value === 'mango' ? await getMangoDramaDetail(item.slug, line.value) : await getHuangguoDetail(item.detailRoute, line.value); selectedEpisode.value = resumeByTitle.value[selected.value.slug] || selected.value.current || selected.value.episodes[0]?.number || 1; if (selected.value.type === 'video') await playEpisode(selectedEpisode.value); } catch (e) { error.value = e instanceof Error ? e.message : '詳情載入失敗'; } }
async function playEpisode(number: number, autoStart = false) {
  if (!selected.value) return; const ep = selected.value.episodes.find((x) => x.number === number); if (!ep?.videoId) { notice.value = '這一集暫時沒有可播放的集數資訊'; return; }
  selectedEpisode.value = number; resumeByTitle.value = { ...resumeByTitle.value, [selected.value.slug]: number }; localStorage.setItem('huangguo:resume', JSON.stringify(resumeByTitle.value));
  hls?.destroy(); hls = null; playback.value = null; notice.value = '正在取得當集播放授權…';
  try {
    playback.value = provider.value === 'mango' ? await getMangoDramaPlayback(selected.value.slug, number, line.value) : await getHuangguoPlayback(ep.videoId, line.value); await nextTick(); const el = player.value; if (!el || !playback.value) return;
    el.src = ''; el.load(); if (autoStart) el.addEventListener('canplay', () => { void el.play().catch(() => {}); }, { once: true }); const src = playback.value.url;
    const isHls = /\.m3u8(?:[?#]|$)/i.test(src) || src.includes('/api/mangadrama/hls') || src.includes('/api/huangguo/hls');
    if (isHls && !el.canPlayType('application/vnd.apple.mpegurl')) await attachHls(src, el); else el.src = src;
    el.playbackRate = speed.value; notice.value = ep.vip ? 'VIP 集數：目前來源只提供站點允許的試看內容。' : '';
  } catch (e) { notice.value = e instanceof Error ? e.message : '播放地址取得失敗'; }
}
async function switchSeason(url: string) { try { selected.value = provider.value === 'mango' ? await getMangoDramaDetail(url, line.value) : await getHuangguoDetail(url, line.value); selectedEpisode.value = selected.value.current || selected.value.episodes[0]?.number || 1; if (selected.value.type === 'video') await playEpisode(selectedEpisode.value); } catch (e) { notice.value = e instanceof Error ? e.message : '切換季數失敗'; } }
async function attachHls(src: string, el: HTMLVideoElement) {
  const urls = ['https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js','https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.20/hls.min.js','https://unpkg.com/hls.js@1.5.20/dist/hls.min.js','https://cdn.bootcdn.net/ajax/libs/hls.js/1.5.20/hls.min.js'];
  for (const url of urls) try {
    if (!(window as any).Hls) await new Promise<void>((resolve, reject) => { const s = document.createElement('script'); s.src = url; s.onload = () => resolve(); s.onerror = () => reject(Error('HLS 播放器載入失敗')); document.head.appendChild(s); });
    const Hls = (window as any).Hls; if (!Hls?.isSupported()) continue; hls = new Hls({ enableWorker: true }); hls.loadSource(src); hls.attachMedia(el);
    hls.on(Hls.Events.MANIFEST_PARSED, () => { if (quality.value !== 'auto') setQuality(quality.value); }); return;
  } catch { /* rotate CDN */ }
  el.src = src; notice.value = 'HLS.js CDN 無法載入，已改用瀏覽器原生播放。';
}
function setQuality(value: string) { quality.value = value; if (!hls) return; if (value === 'auto') hls.currentLevel = -1; else { const target = Number(value); const levels = hls.levels || []; let index = -1; levels.forEach((l: any, i: number) => { if (Math.abs(Number(l.height) - target) < Math.abs(Number(levels[index]?.height || 10000) - target)) index = i; }); if (index >= 0) hls.currentLevel = index; } }
function toggleAutoplay() { if (!selected.value) return; const key = selected.value.slug; autoplayByTitle.value = { ...autoplayByTitle.value, [key]: !autoplayByTitle.value[key] }; localStorage.setItem('huangguo:autoplay', JSON.stringify(autoplayByTitle.value)); }
function switchPlaybackLine(value: string) { saveLine(value); if (selected.value) void playEpisode(selectedEpisode.value); }
function onEnded() { if (!selected.value || !autoplayByTitle.value[selected.value.slug]) return; const next = selected.value.episodes.find((e) => e.number > selectedEpisode.value); if (next) void playEpisode(next.number, true); }
function closeDetail() { player.value?.pause(); hls?.destroy(); hls = null; selected.value = null; playback.value = null; }
function confirmAge() { ageConfirmed.value = true; localStorage.setItem('huangguo:adult-confirmed', 'yes'); void getLines().then((r) => { lines.value = r.lines; }).catch(() => {}); void loadCategories().then(() => search()); }
onMounted(async () => {
  try { const saved = JSON.parse(localStorage.getItem('huangguo:favorites') || '[]'); favoriteItems.value = Array.isArray(saved) ? saved : []; } catch { favoriteItems.value = []; }
  try { resumeByTitle.value = JSON.parse(localStorage.getItem('huangguo:resume') || '{}'); } catch { resumeByTitle.value = {}; }
  try { autoplayByTitle.value = JSON.parse(localStorage.getItem('huangguo:autoplay') || '{}'); } catch { autoplayByTitle.value = {}; }
  if (!ageConfirmed.value) return;
  try { const result = await getLines(); lines.value = result.lines; } catch { lines.value = [DEFAULT_LINES[provider.value]]; }
  await loadCategories(); await search();
});
onBeforeUnmount(() => hls?.destroy());
</script>

<template>
  <main class="min-h-screen px-4 pb-20 pt-24 text-slate-800 dark:text-slate-100 md:px-8 md:pt-32">
    <DramaSourceSwitcher />
    <GenericMediaSources kind="shortdrama" />
    <div class="mx-auto max-w-7xl">
      <header class="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p class="text-xs font-semibold uppercase tracking-[.28em] ui-text-accent">HUANGGUO · DRAMA & GALLERY</p><h1 class="mt-2 text-3xl font-bold md:text-5xl">黃果<span class="text-gradient">劇場</span></h1><p class="mt-2 text-sm text-slate-500">短劇、分集與圖集收藏。播放密鑰即時取得，網站不保存播放令牌。</p></div><div class="flex flex-wrap items-center gap-2"><button class="btn-ghost ui-btn--xs" :class="provider === 'huangguo' ? 'ui-border-accent ui-text-accent' : ''" @click="switchProvider('huangguo')">黃果來源</button><button class="btn-ghost ui-btn--xs" :class="provider === 'mango' ? 'ui-border-accent ui-text-accent' : ''" @click="switchProvider('mango')">芒果短劇</button><RouterLink to="/orange-drama" class="btn-ghost ui-btn--xs">橙果短劇</RouterLink></div></header>
      <section class="glass mb-5 rounded-2xl p-4"><div class="flex flex-wrap gap-2"><input v-model="query" class="ui-field min-w-0 flex-1 px-4 py-3 text-sm" :placeholder="provider === 'mango' ? '搜索芒果短劇／視頻' : '搜索作品（至少輸入 2 個字）'" @keyup.enter="search()"/><button class="btn-primary" @click="search()"><AppIcon name="search" class="mr-1 inline size-4"/>搜索</button><button class="btn-ghost" @click="favoritesOnly = !favoritesOnly">{{ favoritesOnly ? '全部作品' : `我的收藏 (${favoriteItems.length})` }}</button></div>
        <details class="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700"><summary class="cursor-pointer text-xs font-medium">{{ provider === 'mango' ? '芒果短劇' : '黃果' }}來源與線路</summary><div class="mt-3 flex flex-wrap gap-2"><input :value="line" class="ui-field min-w-0 flex-1 px-3 py-2 text-xs" @change="saveLine(($event.target as HTMLInputElement).value)"/><a :href="provider === 'mango' ? 'https://www.mg1050.cc' : 'https://huangguo-publish.com'" target="_blank" rel="noopener noreferrer" class="btn-ghost ui-btn--xs">發布頁</a><button class="btn-ghost ui-btn--xs" :disabled="busy" @click="testLine">測試目前線路</button><button class="btn-primary ui-btn--xs" :disabled="busy" @click="fastest">{{ busy ? '測速中…' : '發布頁測速選最快' }}</button></div><p v-if="notice" class="mt-2 text-xs text-slate-500">{{ notice }}</p><div class="mt-2 flex flex-wrap gap-1.5"><button v-for="entry in lines" :key="entry" class="rounded-full bg-slate-100 px-2 py-1 text-[10px] dark:bg-slate-800" @click="saveLine(entry); loadCategories(); search()">{{ entry }}</button></div></details></section>
      <nav class="mb-6 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto" :aria-label="provider === 'mango' ? '芒果分類' : '黃果分類'"><button v-for="c in categories" :key="c.route" class="rounded-full border px-3 py-1.5 text-[11px]" :class="category === c.route ? 'ui-border-accent ui-bg-accent-soft ui-text-accent' : 'border-slate-200 text-slate-500 dark:border-slate-700'" @click="chooseCategory(c.route)">{{ c.label }}</button></nav>
      <p v-if="provider === 'huangguo' && query.trim().length === 1" class="mb-3 text-xs text-amber-600">黃果站內搜索至少需要 2 個字。</p>
      <div class="mb-3 flex items-center justify-between"><h2 class="text-lg font-semibold">{{ favoritesOnly ? '我的收藏' : query ? `「${query}」搜索結果` : categories.find((c) => c.route === category)?.label || '最近更新' }}</h2><span class="text-xs text-slate-400">{{ visible.length }} 項</span></div>
      <p v-if="loading" class="glass rounded-xl p-10 text-center text-sm text-slate-400">正在讀取黃果劇場…</p><p v-else-if="error && !favoritesOnly" class="glass rounded-xl p-10 text-center text-sm text-rose-500">{{ error }}</p><p v-else-if="!visible.length" class="glass rounded-xl p-10 text-center text-sm text-slate-400">目前沒有作品</p>
      <div v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><article v-for="item in visible" :key="item.slug" class="glass flex gap-3 rounded-2xl p-3 transition hover:-translate-y-0.5 hover:shadow-lg"><div class="h-36 w-24 shrink-0 overflow-hidden rounded-xl"><GeneratedCover :seed="item.slug" :title="item.title" :image="item.cover" variant="poster" icon="film" :show-title="false"/></div><div class="flex min-w-0 flex-1 flex-col"><h3 class="line-clamp-2 text-sm font-semibold">{{ item.title }}</h3><p class="mt-1 text-[11px] text-slate-400">{{ item.channel }}<span v-if="item.type === 'photo'"> · 圖集</span></p><div class="mt-auto flex gap-2 pt-3"><button class="btn-primary ui-btn--xs" @click="openItem(item)">{{ item.type === 'photo' ? '查看圖集' : '詳情／播放' }}</button><button class="btn-ghost ui-btn--xs" @click="toggleFavorite(item)">{{ isFavorite(item.slug) ? '已收藏' : '收藏' }}</button></div></div></article></div>
      <div v-if="hasMore && !favoritesOnly" class="mt-5 text-center"><button class="btn-ghost" :disabled="loading" @click="search(nextPage)">載入更多</button></div>
    </div>
    <Teleport to="body"><div v-if="selected" class="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/95 p-3 text-white sm:p-6"><div class="mx-auto max-w-6xl"><header class="mb-3 flex items-center gap-3"><button class="btn-ghost text-white" @click="closeDetail">返回</button><div class="min-w-0 flex-1"><h2 class="truncate font-semibold">{{ selected.title }}</h2><p class="text-xs text-slate-400">{{ selected.type === 'photo' ? `${selected.images?.length || 0} 張圖片` : `第 ${selectedEpisode} 集${selected.episodes.find((e) => e.number === selectedEpisode)?.vip ? ' · VIP 試看' : ''}` }}</p></div><button class="rounded-full border border-white/20 px-3 py-2 text-xs" @click="toggleFavorite(selected)">{{ isFavorite(selected.slug) ? '已收藏' : '收藏' }}</button><button v-if="selected.type === 'video'" class="rounded-full border border-white/20 px-3 py-2 text-xs" @click="toggleAutoplay">自動連播：{{ autoplayByTitle[selected.slug] ? '開' : '關' }}</button></header>
      <template v-if="selected.type === 'photo'"><div class="mx-auto max-w-4xl space-y-2"><img v-for="(src, i) in selected.images || []" :key="src" :src="src" :loading="i < 2 ? 'eager' : 'lazy'" class="mx-auto block h-auto w-full" referrerpolicy="unsafe-url"/></div></template>
      <template v-else><div class="overflow-hidden rounded-xl bg-black"><video ref="player" class="max-h-[72vh] w-full" controls playsinline preload="metadata" :poster="selected.poster" @ended="onEnded"/></div><div class="mt-3 flex flex-wrap items-center gap-2"><label class="text-xs text-slate-300">速度 <select v-model.number="speed" class="rounded-lg bg-slate-800 px-2 py-1" @change="player && (player.playbackRate = speed)"><option :value="1">1×</option><option :value="1.25">1.25×</option><option :value="1.5">1.5×</option><option :value="2">2×</option><option :value="3">3×</option></select></label><label class="text-xs text-slate-300">清晰度 <select :value="quality" class="rounded-lg bg-slate-800 px-2 py-1" @change="setQuality(($event.target as HTMLSelectElement).value)"><option value="auto">自動</option><option value="480">480P</option><option value="720">720P</option></select></label><label class="text-xs text-slate-300">線路 <select :value="line" class="max-w-52 rounded-lg bg-slate-800 px-2 py-1" @change="switchPlaybackLine(($event.target as HTMLSelectElement).value)"><option v-for="entry in lines" :key="entry" :value="entry">{{ entry.replace('https://','') }}</option><option v-if="!lines.includes(line)" :value="line">{{ line }}</option></select></label><button class="btn-ghost text-white" @click="testLine">測試目前線路</button><span v-if="playback" class="text-[10px] text-slate-400">本集授權有效約 {{ playback.expires }} 秒</span></div><p v-if="notice" class="mt-2 text-xs text-amber-300">{{ notice }}</p><section v-if="selected.seasons && selected.seasons.length > 1" class="mt-4 rounded-xl border border-white/10 bg-white/5 p-3"><label class="text-sm">季數切換 <select class="ml-2 max-w-[75%] rounded-lg bg-slate-800 px-3 py-2 text-xs" :value="selected.id" @change="switchSeason(($event.target as HTMLSelectElement).value)"><option v-for="season in selected.seasons" :key="season.url" :value="season.url">{{ season.title }}</option></select></label></section><section class="mt-4 rounded-xl border border-white/10 bg-white/5 p-3"><button class="flex w-full text-left text-sm font-semibold" @click="episodeListOpen = !episodeListOpen">劇集列表 <span class="ml-2 text-xs font-normal text-slate-400">{{ selected.episodes.length }} 集</span><span class="ml-auto">{{ episodeListOpen ? '收起⌃' : '展開⌄' }}</span></button><div v-show="episodeListOpen" class="mt-3 grid max-h-56 grid-cols-5 gap-2 overflow-y-auto sm:grid-cols-10"> <button v-for="ep in selected.episodes" :key="ep.number" class="rounded-lg px-2 py-2 text-xs" :class="selectedEpisode === ep.number ? 'bg-orange-500' : 'bg-white/10'" @click="playEpisode(ep.number)">{{ ep.number }}<span v-if="ep.vip" class="ml-1 text-[9px] text-amber-300">VIP</span></button></div></section><p v-if="selected.description" class="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-300">{{ selected.description }}</p></template>
    </div></div><div v-if="!ageConfirmed" class="fixed inset-0 z-[200] grid place-items-center bg-slate-950/90 p-4 text-white"><section class="max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 text-center"><h2 class="text-xl font-bold">觀看提示</h2><p class="mt-3 text-sm leading-6 text-slate-300">劇場內容由第三方提供，請遵守所在地法律及來源平台條款。</p><button class="btn-primary mt-5" @click="confirmAge">我知道了，進入</button><RouterLink to="/shortdrama" class="btn-ghost ml-2">離開</RouterLink></section></div></Teleport>
  </main>
</template>
