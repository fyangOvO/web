<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '../components/ui/AppIcon.vue';
import {
  getFastestMisskonLine,
  getMisskonLines,
  getPhotoAlbumDetail,
  getPhotoGalleryCategories,
  getPhotoGalleryPage,
  getPhotoGallerySources,
  testMisskonLines,
  type MissKonLine,
  type PhotoAlbum,
  type PhotoAlbumDetail,
  type PhotoGalleryCategory,
  type PhotoSource,
} from '../api/photoGallery';

const ADULT_KEY = 'photo-gallery:adult-confirmed';
const FAVORITES_KEY = 'photo-gallery:favorites';
const SOURCE_KEY = 'photo-gallery:source';
const LINE_KEY = 'photo-gallery:misskon-line';
const adultConfirmed = ref(localStorage.getItem(ADULT_KEY) === 'yes');
const sources = ref<PhotoSource[]>([]);
const activeSource = ref('ssimg');
const lines = ref<string[]>([]);
const activeLine = ref('https://misskon.us');
const lineTesting = ref(false);
const lineReport = ref<MissKonLine[]>([]);
const isMisskon = computed(() => activeSource.value.startsWith('misskon'));
const sourceLabel = computed(() => sources.value.find((item) => item.id === activeSource.value)?.label || 'ssimg.xyz');
/** 福利兔只有分类浏览，没有站内搜索接口 */
const searchable = computed(() => activeSource.value !== 'fulitu');
const categories = ref<PhotoGalleryCategory[]>([]);
const category = ref('home');
const queryInput = ref('');
const query = ref('');
const albums = ref<PhotoAlbum[]>([]);
const favorites = ref<PhotoAlbum[]>([]);
const page = ref(1);
const hasMore = ref(false);
const loading = ref(false);
const error = ref('');
const favoritesOnly = ref(false);
const activeAlbum = ref<PhotoAlbumDetail | null>(null);
const albumLoading = ref(false);
const albumError = ref('');
const zoomIndex = ref(-1);
const visibleAlbums = computed(() => favoritesOnly.value ? favorites.value : albums.value);

function acceptAdult() {
  localStorage.setItem(ADULT_KEY, 'yes');
  adultConfirmed.value = true;
  void initialize();
}
function isFavorite(id: string) { return favorites.value.some((item) => item.id === id); }
function toggleFavorite(album: PhotoAlbum) {
  favorites.value = isFavorite(album.id) ? favorites.value.filter((item) => item.id !== album.id) : [album, ...favorites.value].slice(0, 500);
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites.value));
}
async function loadPage(append = false) {
  if (loading.value) return;
  loading.value = true; error.value = '';
  try {
    const result = await getPhotoGalleryPage({
      source: activeSource.value,
      line: isMisskon.value ? activeLine.value : undefined,
      category: category.value,
      page: page.value,
      q: query.value,
    });
    albums.value = append ? [...albums.value, ...result.items] : result.items;
    hasMore.value = result.hasMore;
  } catch (e) { error.value = e instanceof Error ? e.message : '圖集載入失敗'; if (!append) albums.value = []; }
  finally { loading.value = false; }
}

async function loadCategories() {
  try {
    categories.value = await getPhotoGalleryCategories(activeSource.value);
    if (!categories.value.some((item) => item.key === category.value)) {
      category.value = categories.value[0]?.key || (isMisskon.value ? 'latest' : 'home');
    }
  } catch { categories.value = []; }
}

async function loadLines() {
  try {
    lines.value = await getMisskonLines();
    if (lines.value.length && !lines.value.includes(activeLine.value)) {
      activeLine.value = lines.value[0];
      localStorage.setItem(LINE_KEY, activeLine.value);
    }
  } catch { lines.value = []; }
}

async function chooseSource(id: string) {
  if (activeSource.value === id) return;
  activeSource.value = id;
  localStorage.setItem(SOURCE_KEY, id);
  category.value = id === 'ssimg' ? 'home' : 'latest';
  page.value = 1; query.value = ''; queryInput.value = '';
  favoritesOnly.value = false; lineReport.value = [];
  albums.value = []; hasMore.value = false;
  if (isMisskon.value) await loadLines();
  await loadCategories();
  await loadPage();
}

function chooseLine(line: string) {
  activeLine.value = line;
  localStorage.setItem(LINE_KEY, line);
  page.value = 1; albums.value = [];
  void loadPage();
}

async function runLineTest(auto = true) {
  if (lineTesting.value) return;
  lineTesting.value = true;
  try {
    const rows = await testMisskonLines();
    lineReport.value = rows;
    const best = rows.filter((row) => row.ok).sort((a, b) => a.ms - b.ms)[0];
    if (best) {
      activeLine.value = best.line;
      localStorage.setItem(LINE_KEY, best.line);
      if (!auto) { page.value = 1; albums.value = []; await loadPage(); }
    }
  } catch (e) { error.value = e instanceof Error ? e.message : '线路测速失败'; }
  finally { lineTesting.value = false; }
}

async function useFastestLine() {
  try {
    const result = await getFastestMisskonLine();
    chooseLine(result.line);
  } catch (e) { error.value = e instanceof Error ? e.message : '线路测速失败'; }
}

async function initialize() {
  try { sources.value = await getPhotoGallerySources(); } catch { sources.value = []; }
  await loadCategories();
  if (isMisskon.value) await loadLines();
  await loadPage();
}
function runSearch() { query.value = queryInput.value.trim(); page.value = 1; favoritesOnly.value = false; void loadPage(); }
function selectCategory(key: string) { category.value = key; page.value = 1; query.value = ''; queryInput.value = ''; favoritesOnly.value = false; void loadPage(); }
async function loadMore() { if (!hasMore.value || loading.value) return; page.value += 1; await loadPage(true); }
async function openAlbum(album: PhotoAlbum) {
  activeAlbum.value = null; albumError.value = ''; albumLoading.value = true; zoomIndex.value = -1;
  try {
    activeAlbum.value = await getPhotoAlbumDetail(activeSource.value, album.url, isMisskon.value ? activeLine.value : undefined);
  } catch (e) { albumError.value = e instanceof Error ? e.message : '圖集內容讀取失敗'; }
  finally { albumLoading.value = false; }
}
function closeAlbum() { activeAlbum.value = null; zoomIndex.value = -1; }
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && zoomIndex.value >= 0) zoomIndex.value = -1;
  else if (event.key === 'Escape' && activeAlbum.value) closeAlbum();
  else if (zoomIndex.value >= 0 && event.key === 'ArrowRight') zoomIndex.value = Math.min((activeAlbum.value?.images.length || 1) - 1, zoomIndex.value + 1);
  else if (zoomIndex.value > 0 && event.key === 'ArrowLeft') zoomIndex.value -= 1;
}
onMounted(() => {
  try { const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]'); favorites.value = Array.isArray(raw) ? raw : []; } catch { favorites.value = []; }
  try {
    const savedSource = localStorage.getItem(SOURCE_KEY);
    if (savedSource) activeSource.value = savedSource;
    const savedLine = localStorage.getItem(LINE_KEY);
    if (savedLine) activeLine.value = savedLine;
  } catch { /* localStorage 不可用时用默认值 */ }
  if (activeSource.value !== 'ssimg') category.value = 'latest';
  if (adultConfirmed.value) void initialize();
  window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <main class="shell min-h-screen pb-20 pt-24 md:pt-32">
    <div v-if="!adultConfirmed" class="mx-auto flex min-h-[65vh] max-w-xl items-center justify-center">
      <section class="glass w-full rounded-3xl p-8 text-center sm:p-12">
        <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-500/10 text-rose-500"><AppIcon name="image" class="size-7" /></div>
        <p class="mt-5 text-xs font-semibold uppercase tracking-[.28em] ui-text-accent">18+ PHOTO GALLERY</p>
        <h1 class="mt-2 text-3xl font-bold">圖片收藏館</h1>
        <p class="mt-4 text-sm leading-7 text-slate-500">本頁包含成人分級（R15／R18）圖片。只有年滿 18 歲並確認後才會載入外部圖集。</p>
        <div class="mt-6 flex justify-center gap-3"><RouterLink to="/" class="btn-ghost">返回首頁</RouterLink><button type="button" class="btn-primary" @click="acceptAdult">我已年滿 18 歲，繼續</button></div>
      </section>
    </div>

    <div v-else class="gallery-page">
      <header class="gallery-hero mb-8 flex flex-wrap items-end justify-between gap-5 overflow-hidden rounded-[2rem] p-6 sm:p-9">
        <div class="relative z-10"><p class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.32em] ui-text-accent"><AppIcon name="sparkle" class="size-4" /> PHOTO COLLECTION</p><h1 class="mt-3 text-4xl font-bold tracking-tight md:text-6xl">圖片<span class="text-gradient">收藏館</span></h1><p class="mt-3 max-w-lg text-sm leading-6 text-slate-500">把喜歡的片刻收進專屬圖庫，探索分類並建立自己的收藏清單。</p></div>
        <button type="button" class="gallery-favorite-toggle relative z-10 inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold" @click="favoritesOnly = !favoritesOnly"><AppIcon name="heart" class="size-4" />{{ favoritesOnly ? '瀏覽全部' : `我的收藏 · ${favorites.length}` }}</button>
      </header>

      <!-- 图集来源切换：ssimg 原图库 + 两个 MissKon 浏览模式 -->
      <nav class="mb-4 flex flex-wrap gap-2" aria-label="图集来源">
        <button
          v-for="source in sources"
          :key="source.id"
          type="button"
          class="rounded-full border px-4 py-2 text-xs transition-colors"
          :class="activeSource === source.id ? 'ui-border-accent ui-bg-accent-soft ui-text-accent' : 'border-slate-200 bg-white/60 text-slate-500 hover:ui-text-accent dark:border-slate-700 dark:bg-slate-900/50'"
          @click="chooseSource(source.id)"
        >{{ source.label }}</button>
      </nav>

      <!-- MissKon 线路：发布页自动发现，可测速自动切最快 -->
      <section v-if="isMisskon" class="glass mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-3">
        <span class="text-[11px] font-semibold text-slate-500">线路</span>
        <select
          class="ui-field min-w-0 flex-1 px-3 py-2 text-xs"
          :value="activeLine"
          aria-label="MissKon 线路"
          @change="chooseLine(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="line in lines" :key="line" :value="line">{{ line.replace('https://', '') }}</option>
          <option v-if="!lines.length" :value="activeLine">{{ activeLine.replace('https://', '') }}</option>
        </select>
        <button type="button" class="btn-ghost ui-btn--xs" :disabled="lineTesting" @click="useFastestLine">⚡最快</button>
        <button type="button" class="btn-ghost ui-btn--xs" :disabled="lineTesting" @click="runLineTest(false)">{{ lineTesting ? '测速中…' : '测速' }}</button>
        <p v-if="lineReport.length" class="w-full text-[10px] leading-relaxed text-slate-400">
          {{ lineReport.map((row) => `${row.line.replace('https://', '')} ${row.ok ? row.ms + 'ms' : '不可用'}`).join(' · ') }}
        </p>
      </section>

      <section v-if="searchable" class="gallery-toolbar glass mb-6 rounded-3xl p-3 sm:p-4">
        <form class="flex flex-wrap gap-2" @submit.prevent="runSearch"><div class="gallery-search flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-4"><AppIcon name="search" class="size-4 shrink-0 text-slate-400" /><input v-model="queryInput" class="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none" placeholder="搜尋圖集名稱或標籤" /></div><button type="submit" class="btn-primary rounded-2xl px-5">搜尋圖集</button><button v-if="query" type="button" class="btn-ghost rounded-2xl" @click="queryInput = ''; query = ''; page = 1; void loadPage()">清除</button></form>
      </section>

      <nav class="mb-6 flex flex-wrap gap-2" aria-label="圖集分類">
        <button v-for="item in categories" :key="item.key" type="button" class="rounded-full border px-4 py-2 text-xs transition-colors" :class="category === item.key && !favoritesOnly ? 'ui-border-accent ui-bg-accent-soft ui-text-accent' : 'border-slate-200 bg-white/60 text-slate-500 hover:ui-text-accent dark:border-slate-700 dark:bg-slate-900/50'" @click="selectCategory(item.key)">{{ item.label }}</button>
      </nav>

      <div class="mb-3 flex items-center justify-between"><h2 class="text-lg font-semibold">{{ favoritesOnly ? '我的收藏' : query ? `「${query}」搜索結果` : categories.find((item) => item.key === category)?.label || '首頁' }}</h2><span class="text-xs text-slate-400">{{ visibleAlbums.length }} 個圖集</span></div>
      <p v-if="error && !visibleAlbums.length" class="glass rounded-2xl p-10 text-center text-sm text-rose-500">{{ error }}</p>
      <div v-else-if="!visibleAlbums.length && !loading" class="glass rounded-2xl p-12 text-center text-sm text-slate-400">{{ favoritesOnly ? '收藏清單目前是空的' : '沒有找到圖集' }}</div>
      <div v-else class="columns-2 gap-3 sm:columns-3 lg:columns-4 xl:columns-5">
        <article v-for="album in visibleAlbums" :key="album.id" class="gallery-card mb-4 break-inside-avoid overflow-hidden rounded-2xl">
          <button type="button" class="group block w-full text-left" @click="openAlbum(album)"><div class="overflow-hidden bg-slate-100 dark:bg-slate-800"><img :src="album.cover" :alt="album.title" class="gallery-cover max-h-[32rem] w-full object-cover transition duration-500 group-hover:scale-[1.035]" loading="lazy" referrerpolicy="unsafe-url" /></div><span class="block px-4 pt-3 text-sm font-semibold leading-6">{{ album.title }}</span></button>
          <div class="flex items-center justify-between px-4 pb-3 pt-2"><span class="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">{{ album.category }}</span><button type="button" class="rounded-full p-2 transition hover:bg-rose-500/10" :class="isFavorite(album.id) ? 'text-rose-500' : 'text-slate-400'" :aria-label="isFavorite(album.id) ? '取消收藏' : '加入收藏'" @click="toggleFavorite(album)"><AppIcon name="heart" class="size-4" /></button></div>
        </article>
      </div>
      <div class="mt-7 flex justify-center"><button v-if="hasMore && !favoritesOnly" type="button" class="btn-ghost" :disabled="loading" @click="loadMore">{{ loading ? '載入中…' : '載入更多' }}</button><p v-else-if="loading" class="text-xs text-slate-400">載入中…</p></div>
      <p class="mt-10 text-center text-[10px] text-slate-400">圖片由 {{ sourceLabel }} 提供；收藏僅儲存圖集連結與標題，不會下載圖片。</p>
    </div>

    <Teleport to="body">
      <div v-if="albumLoading || albumError || activeAlbum" class="fixed inset-0 z-[90] overflow-y-auto bg-slate-950/95 p-3 text-white sm:p-6" @click.self="closeAlbum">
        <div class="mx-auto max-w-6xl">
          <div class="sticky top-0 z-10 mb-4 flex items-center gap-3 bg-slate-950/90 py-3 backdrop-blur"><button type="button" class="btn-ghost text-white" @click="closeAlbum">返回</button><div class="min-w-0 flex-1"><h2 class="truncate text-sm font-semibold">{{ activeAlbum?.title || '圖集詳情' }}</h2><p class="text-[10px] text-slate-400">{{ activeAlbum?.images.length || 0 }} 張圖片</p></div><a v-if="activeAlbum" :href="activeAlbum.url" target="_blank" rel="noopener noreferrer" class="btn-ghost text-white">原始頁</a></div>
          <p v-if="albumLoading" class="py-24 text-center text-sm text-slate-400">正在載入圖集…</p>
          <p v-else-if="albumError" class="py-24 text-center text-sm text-rose-300">{{ albumError }}</p>
          <div v-else-if="activeAlbum" class="columns-1 gap-3 sm:columns-2 lg:columns-3">
            <button v-for="(src, index) in activeAlbum.images" :key="src" type="button" class="mb-3 block w-full break-inside-avoid cursor-zoom-in" @click="zoomIndex = index"><img :src="src" :alt="`${activeAlbum.title} ${index + 1}`" class="h-auto w-full rounded-lg bg-black/30" :loading="index < 2 ? 'eager' : 'lazy'" decoding="async" referrerpolicy="unsafe-url" /></button>
          </div>
        </div>
      </div>
      <div v-if="zoomIndex >= 0 && activeAlbum" class="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-3" @click.self="zoomIndex = -1">
        <button type="button" class="absolute right-4 top-4 rounded-full bg-white/10 px-4 py-2 text-sm" @click="zoomIndex = -1">關閉 ✕</button>
        <button type="button" class="absolute left-3 rounded-full bg-white/10 px-4 py-3" :disabled="zoomIndex === 0" @click="zoomIndex = Math.max(0, zoomIndex - 1)">‹</button>
        <img :src="activeAlbum.images[zoomIndex]" :alt="`${activeAlbum.title} ${zoomIndex + 1}`" class="max-h-[92vh] max-w-[88vw] object-contain" referrerpolicy="unsafe-url" />
        <span class="absolute bottom-4 rounded-full bg-black/60 px-3 py-1 text-xs">{{ zoomIndex + 1 }} / {{ activeAlbum.images.length }}</span>
        <button type="button" class="absolute right-3 rounded-full bg-white/10 px-4 py-3" :disabled="zoomIndex >= activeAlbum.images.length - 1" @click="zoomIndex = Math.min(activeAlbum.images.length - 1, zoomIndex + 1)">›</button>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.gallery-hero { position: relative; isolation: isolate; border: 1px solid color-mix(in srgb, var(--ui-accent) 20%, transparent); background: radial-gradient(ellipse at 90% 10%, color-mix(in srgb, var(--ui-accent) 15%, transparent), transparent 38%), linear-gradient(135deg, color-mix(in srgb, var(--ui-accent) 7%, white), rgba(255,255,255,.62)); }
:global(.dark) .gallery-hero { background: radial-gradient(ellipse at 90% 10%, color-mix(in srgb, var(--ui-accent) 20%, transparent), transparent 38%), linear-gradient(135deg, color-mix(in srgb, var(--ui-accent) 10%, #0f172a), rgba(15,23,42,.72)); }
.gallery-favorite-toggle { border: 1px solid color-mix(in srgb, var(--ui-accent) 25%, transparent); background: color-mix(in srgb, var(--ui-accent) 9%, transparent); color: var(--ui-accent); }
.gallery-search { border: 1px solid rgb(148 163 184 / .22); background: rgb(148 163 184 / .07); }
.gallery-card { border: 1px solid rgb(148 163 184 / .2); background: color-mix(in srgb, white 82%, transparent); box-shadow: 0 5px 18px rgb(15 23 42 / .045); transition: transform .2s, box-shadow .2s; }
.gallery-card:hover { transform: translateY(-3px); box-shadow: 0 14px 30px rgb(15 23 42 / .11); }
:global(.dark) .gallery-card { background: rgb(15 23 42 / .72); }
.gallery-cover { height: auto; }
</style>
