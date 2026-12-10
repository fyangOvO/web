<script setup lang="ts">
import { ref } from 'vue';
import { adminUploadImage, adminUploadBannerVideo, type ThemeMedia } from '../../api';

/** 媒体编辑控件：可上传图片/GIF/视频，也可填外链；改动通过 update:media 交回父级保存。 */
const props = defineProps<{
  media: ThemeMedia | undefined;
  label?: string;
}>();
const emit = defineEmits<{ 'update:media': [value: ThemeMedia] }>();

const busy = ref(false);
const error = ref('');
const linkDraft = ref('');

const media = () => props.media?.url ? props.media! : { url: '', type: 'image' as const };
const isVideo = () => {
  const m = media();
  if (m.type === 'video') return true;
  if (m.type === 'image') return false;
  return /\.(mp4|webm|mov)(\?|$)/i.test(m.url);
};
function commit(url: string, type: 'image' | 'video') {
  emit('update:media', { url, type });
}
async function upload(file: File | undefined, video: boolean) {
  if (!file) return;
  busy.value = true;
  error.value = '';
  try {
    const res = video ? await adminUploadBannerVideo(file) : await adminUploadImage(file);
    linkDraft.value = '';
    commit(res.url, video ? 'video' : 'image');
  } catch (e) {
    error.value = e instanceof Error ? e.message : '上传失败';
  } finally {
    busy.value = false;
  }
}
function onImage(e: Event) { void upload((e.target as HTMLInputElement).files?.[0], false); }
function onVideo(e: Event) { void upload((e.target as HTMLInputElement).files?.[0], true); }
function applyLink() {
  const url = linkDraft.value.trim();
  if (!url) return;
  if (!/^(https?:\/\/|\/uploads\/|\/api\/uploads\/)/i.test(url)) {
    error.value = '仅支持 http(s) 外链或站内 /uploads/ 路径';
    return;
  }
  error.value = '';
  commit(url, /\.(mp4|webm|mov)(\?|$)/i.test(url) ? 'video' : 'image');
  linkDraft.value = '';
}
function clear() { commit('', 'image'); }
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white/50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
    <div class="mb-2 flex items-center justify-between">
      <span class="text-xs font-medium text-slate-600 dark:text-slate-300">{{ label || '媒体' }}</span>
      <button v-if="media().url" type="button" class="text-[11px] text-slate-400 hover:text-rose-500" @click="clear">清除</button>
    </div>
    <div v-if="media().url" class="mb-2 overflow-hidden rounded-lg bg-slate-900/40">
      <video v-if="isVideo()" :src="media().url" class="max-h-32 w-full object-cover" muted loop autoplay playsinline />
      <img v-else :src="media().url" alt="预览" class="max-h-32 w-full object-cover" />
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <label class="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] hover:ui-border-accent dark:border-slate-700">
        图片/GIF
        <input type="file" accept="image/*" class="hidden" @change="onImage" />
      </label>
      <label class="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] hover:ui-border-accent dark:border-slate-700">
        视频
        <input type="file" accept="video/mp4,video/webm,video/quicktime" class="hidden" @change="onVideo" />
      </label>
      <input
        v-model="linkDraft"
        class="ui-field min-w-0 flex-1 px-2 py-1.5 text-[11px] font-mono"
        placeholder="或粘贴外链 https://…"
        @keyup.enter="applyLink"
      />
      <button type="button" class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] hover:ui-border-accent dark:border-slate-700" @click="applyLink">应用</button>
    </div>
    <p v-if="busy" class="mt-1 text-[11px] ui-text-accent">上传中…</p>
    <p v-if="error" class="mt-1 text-[11px] text-rose-500">{{ error }}</p>
    <p class="mt-1 text-[10px] text-slate-400">图片 ≤5MB · 视频 ≤50MB；留空则沿用默认渐变外观</p>
  </div>
</template>
