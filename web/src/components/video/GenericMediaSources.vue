<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import Hls from 'hls.js';
import AppIcon from '../ui/AppIcon.vue';
import { getGenericMediaSources, getGenericMediaCategories, getGenericMediaList, getGenericMediaDetail, playGenericMedia, searchGenericMedia } from '../../api';
const props = withDefaults(defineProps<{ kind?: 'video' | 'shortdrama' | 'live' }>(), { kind: 'video' });

type Source = { id: string; label: string; home: string; compatibility?: string };
type Item = { id: string; title: string; url: string; cover: string; category: string; meta: string };
type Episode = { id: string; title: string; url: string };
const sources = ref<Source[]>([]), sourceId = ref(''), categories = ref<{key:string;label:string}[]>([]), category = ref('');
const items = ref<Item[]>([]), detail = ref<{title:string;cover:string;description:string;sources:{label:string;url:string}[];episodes?:Episode[]}|null>(null);
const query = ref(''), error = ref(''), busy = ref(false), playerUrl = ref(''), line = ref(0), player = ref<HTMLVideoElement|null>(null);
let hls: Hls | null = null;
const source = () => sources.value.find((s) => s.id === sourceId.value);
async function loadSources() { try { sources.value = await getGenericMediaSources(props.kind); if (!sourceId.value) sourceId.value = sources.value[0]?.id || ''; } catch { error.value = '通用短剧源暂不可用'; } }
async function loadCategories() { if (!sourceId.value) return; try { categories.value = await getGenericMediaCategories(props.kind, sourceId.value); category.value ||= categories.value[0]?.key || ''; await loadList(); } catch (e:any) { error.value = e?.response?.data?.error || '分类读取失败'; } }
async function loadList() { if (!sourceId.value) return; busy.value=true; error.value=''; try { const r= query.value.trim() ? await searchGenericMedia(props.kind,{source:sourceId.value,q:query.value.trim()}) : await getGenericMediaList(props.kind,{source:sourceId.value,category:category.value,page:1}); items.value=r.items; } catch(e:any) { error.value=e?.response?.data?.error || '列表读取失败'; items.value=[]; } finally { busy.value=false; } }
async function open(item: Item) { error.value=''; playerUrl.value=''; try { detail.value=await getGenericMediaDetail(props.kind,{source:sourceId.value,url:item.url}); } catch(e:any) { error.value=e?.response?.data?.error || '详情读取失败'; } }
async function play(url: string, index=0) { error.value=''; try { const c=source()?.compatibility; const result=['legado-8k','legado-x15'].includes(c||'') ? await playGenericMedia(props.kind,{source:sourceId.value,url,line:index}) : {url,type:/\.m3u8(?:[?#]|$)/i.test(url)?'m3u8':'mp4'}; playerUrl.value=result.url; line.value=index; await new Promise((r)=>setTimeout(r,0)); if (!player.value) return; hls?.destroy(); hls=null; if (result.type==='m3u8' && Hls.isSupported()) { hls=new Hls(); hls.loadSource(result.url); hls.attachMedia(player.value); } else player.value.src=result.url; void player.value.play().catch(()=>{}); } catch(e:any) { error.value=e?.response?.data?.error || '播放地址获取失败'; } }
watch(sourceId,()=>{ detail.value=null; items.value=[]; categories.value=[]; category.value=''; void loadCategories(); });
watch(category,()=>{ if (category.value && !query.value) void loadList(); });
onMounted(loadSources);
</script>

<template>
  <section v-if="sources.length" class="glass mt-6 rounded-2xl p-4 md:p-6">
    <div class="flex flex-wrap items-center gap-2"><AppIcon name="film" class="size-4 ui-text-accent"/><h2 class="text-sm font-semibold">通用规则源</h2><select v-model="sourceId" class="ui-field ml-auto max-w-56 px-2 py-1.5 text-xs"><option v-for="s in sources" :key="s.id" :value="s.id">{{ s.label }}</option></select></div>
    <div class="mt-3 flex flex-wrap gap-2"><button v-for="c in categories" :key="c.key" class="rounded-full px-3 py-1 text-[11px]" :class="category===c.key?'bg-sky-500 text-white':'bg-slate-500/10'" @click="query='';category=c.key">{{ c.label }}</button><form class="ml-auto flex gap-1" @submit.prevent="loadList"><input v-model="query" class="ui-field min-w-0 px-2 py-1 text-xs" placeholder="搜索片名"><button class="btn-ghost ui-btn--xs">搜索</button></form></div>
    <p v-if="error" class="mt-3 text-xs text-rose-500">{{ error }}</p>
    <div v-if="detail" class="mt-4 rounded-xl bg-black/5 p-3 dark:bg-white/5"><button class="btn-ghost ui-btn--xs mb-2" @click="detail=null">返回列表</button><h3 class="text-sm font-semibold">{{ detail.title }}</h3><p v-if="detail.description" class="mt-1 text-xs text-slate-500">{{ detail.description }}</p><div v-if="detail.episodes?.length" class="mt-3 flex flex-wrap gap-2"><button v-for="(ep,i) in detail.episodes" :key="ep.id" class="btn-ghost ui-btn--xs" @click="play(ep.url,i)">{{ ep.title }}</button></div><div v-else-if="detail.sources?.length" class="mt-3 flex flex-wrap gap-2"><button v-for="(s,i) in detail.sources" :key="s.url" class="btn-ghost ui-btn--xs" @click="play(s.url,i)">{{ s.label }}</button></div><video v-if="playerUrl" ref="player" controls playsinline class="mt-3 max-h-[65vh] w-full rounded-lg bg-black" /></div>
    <p v-else-if="busy" class="py-8 text-center text-xs text-slate-400">正在读取…</p>
    <div v-else class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6"><button v-for="item in items" :key="item.id" class="overflow-hidden rounded-xl border border-slate-200 text-left dark:border-slate-700" @click="open(item)"><img v-if="item.cover" :src="item.cover" class="aspect-[3/4] w-full object-cover" loading="lazy" alt=""><span class="block truncate p-2 text-xs">{{ item.title }}</span></button></div>
  </section>
</template>
