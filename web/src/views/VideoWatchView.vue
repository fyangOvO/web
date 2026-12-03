<script setup lang="ts">
/** 播放页：iframe 播放 PeerTube 视频，弹幕/评论由本站后端存储。 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import DanmakuLayer from '../components/ui/DanmakuLayer.vue';
import {
  getDanmaku,
  getVideoComments,
  getVideoDetail,
  postDanmaku,
  postVideoComment,
  searchVideos,
  type DanmakuItem,
  type VideoComment,
  type VideoItem,
} from '../api/video';
import {
  getPlatform,
  isAllowedEmbedUrl,
  isDirectVideoUrl,
  type VideoPlatformKey,
} from '../composables/useVideoPlatforms';
import type Hls from 'hls.js';

const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.id || ''));
const host = computed(() => String(route.query.host || ''));

/** 外部平台模式：embed 为官方白名单 iframe 地址；source 为来源平台 key */
const sourceKey = computed(() => String(route.query.source || '') as VideoPlatformKey);
const isExternal = computed(() => !!sourceKey.value && sourceKey.value !== 'peertube');
const externalPlatform = computed(() => getPlatform(sourceKey.value));
const rawEmbed = computed(() => String(route.query.embed || ''));
const embedUrl = computed(() => (isAllowedEmbedUrl(rawEmbed.value) ? rawEmbed.value : ''));
const externalUrl = computed(() => String(route.query.url || externalPlatform.value.home));
const externalTitle = computed(() => String(route.query.title || externalPlatform.value.label));
const externalAuthor = computed(() => String(route.query.author || externalPlatform.value.label));

/** 片源直连：用户自备的 mp4/webm/m3u8 直链，本站不解析第三方页面 */
const isDirect = computed(() => sourceKey.value === 'direct');
const directUrl = computed(() => (isDirectVideoUrl(externalUrl.value) ? externalUrl.value : ''));
const videoEl = ref<HTMLVideoElement | null>(null);
let hlsInstance: InstanceType<typeof Hls> | null = null;

const video = ref<VideoItem | null>(null);
const loading = ref(true);
const loadError = ref('');
const danmaku = ref<DanmakuItem[]>([]);
const comments = ref<VideoComment[]>([]);
const related = ref<VideoItem[]>([]);

const danmakuLayer = ref<InstanceType<typeof DanmakuLayer> | null>(null);
const danmakuEnabled = ref(true);
const danmakuOpacity = ref(90);
const danmakuText = ref('');
const danmakuColor = ref('#ffffff');
const danmakuSending = ref(false);
const danmakuError = ref('');
const DANMAKU_COLORS = ['#ffffff', '#ff6b6b', '#ffd166', '#4ade80', '#60a5fa', '#c084fc'];

const commentName = ref('');
const commentContent = ref('');
const commentWebsite = ref('');
const commentSending = ref(false);
const commentError = ref('');
const commentSuccess = ref('');

let pollTimer = 0;

const VIEW_COLORS = ['from-cyan-500 to-blue-600', 'from-fuchsia-500 to-purple-600', 'from-amber-500 to-rose-500'];

function formatViews(n: number) {
  if (n >= 100000000) return `${(n / 100000000).toFixed(1)}亿`;
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return String(n);
}

function formatDuration(sec: number) {
  if (!sec) return '--:--';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

async function loadDanmaku() {
  try {
    danmaku.value = await getDanmaku(id.value);
  } catch { /* 弹幕拉取失败时保留现有画面 */ }
}

async function loadComments() {
  try {
    comments.value = await getVideoComments(id.value);
  } catch { /* 评论失败时显示空列表 */ }
}

async function sendDanmaku() {
  const text = danmakuText.value.trim();
  danmakuError.value = '';
  if (!text) return;
  if (text.length > 40) {
    danmakuError.value = '弹幕最多 40 字';
    return;
  }
  danmakuSending.value = true;
  try {
    const item = await postDanmaku({ videoId: id.value, text, color: danmakuColor.value, time: 0 });
    danmaku.value.push(item);
    // 直接投放新弹幕，避免依赖数组原地 push 触发 deep watch 才上屏
    danmakuLayer.value?.fire(item);
    danmakuText.value = '';
  } catch (e: any) {
    danmakuError.value = e?.response?.data?.error ?? '发送失败，请稍后重试';
  } finally {
    danmakuSending.value = false;
  }
}

async function sendComment() {
  commentError.value = '';
  commentSuccess.value = '';
  const name = commentName.value.trim();
  const content = commentContent.value.trim();
  if (!name) return (commentError.value = '请填写昵称');
  if (name.length > 20) return (commentError.value = '昵称最多 20 字');
  if (content.length < 2 || content.length > 500) return (commentError.value = '评论需为 2~500 字');

  commentSending.value = true;
  try {
    const item = await postVideoComment({
      videoId: id.value,
      name,
      content,
      website: commentWebsite.value,
    });
    if (item?.id && item.id !== 'spam') {
      comments.value.unshift(item);
      commentContent.value = '';
    }
    commentSuccess.value = '评论已发布';
  } catch (e: any) {
    commentError.value = e?.response?.data?.error ?? '评论失败，请稍后重试';
  } finally {
    commentSending.value = false;
  }
}

function open(v: VideoItem) {
  sessionStorage.setItem('video:last', JSON.stringify(v));
  router.push({ name: 'video-watch', params: { id: v.id }, query: { host: v.host } });
}

/** HLS 用 hls.js 挂在原生 video 上；不支持的浏览器交给系统原生播放。 */
async function initDirectPlayer() {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const el = videoEl.value;
  if (!el || !directUrl.value) return;
  if (!/\.m3u8(?:[?#]|$)/i.test(directUrl.value)) {
    el.src = directUrl.value;
    return;
  }
  try {
    const { default: HlsCtor } = await import('hls.js');
    if (HlsCtor.isSupported()) {
      hlsInstance = new HlsCtor({ enableWorker: true, lowLatencyMode: false });
      hlsInstance.loadSource(directUrl.value);
      hlsInstance.attachMedia(el);
      hlsInstance.on(HlsCtor.Events.ERROR, (_evt, data) => {
        if (data?.fatal) {
          loadError.value = 'HLS 片源加载失败，请检查地址是否可公开访问';
          hlsInstance?.destroy();
          hlsInstance = null;
        }
      });
    } else {
      el.src = directUrl.value;
    }
  } catch {
    el.src = directUrl.value;
  }
}

onMounted(async () => {
  loading.value = true;
  if (isExternal.value) {
    // 外部模式：不请求 PeerTube 详情，直接构造展示数据
    video.value = {
      id: id.value,
      shortId: id.value,
      title: externalTitle.value,
      desc: isDirect.value
        ? '片源由你提供，本站直接播放；弹幕与评论保存在本站。'
        : embedUrl.value
          ? '使用平台官方播放器播放，弹幕与评论保存在本站。'
          : '该平台未提供公开嵌入，请通过下方官方入口观看；弹幕与评论保存在本站。',
      duration: 0,
      views: 0,
      likes: 0,
      cover: '',
      author: externalAuthor.value,
      avatar: '',
      host: sourceKey.value,
      embedUrl: embedUrl.value,
      sourceUrl: externalUrl.value,
      publishedAt: '',
      category: '',
      nsfw: false,
    };
    loading.value = false;
  } else {
    try {
      video.value = await getVideoDetail(id.value, host.value);
    } catch {
      try {
        const cached = JSON.parse(sessionStorage.getItem('video:last') || 'null');
        if (cached?.id === id.value) video.value = cached as VideoItem;
      } catch { /* 缓存损坏则忽略 */ }
      if (!video.value) loadError.value = '视频信息加载失败，源实例可能暂时不可用';
    } finally {
      loading.value = false;
    }
  }

  if (isDirect.value && directUrl.value) {
    await initDirectPlayer();
  }
  await Promise.all([loadDanmaku(), loadComments()]);
  if (video.value && !isExternal.value) {
    const term = video.value.category || video.value.author || 'travel';
    searchVideos(term, '-views')
      .then((list) => { related.value = list.filter((v) => v.id !== id.value).slice(0, 6); })
      .catch(() => { related.value = []; });
  }
  pollTimer = window.setInterval(loadDanmaku, 10000);
});

onUnmounted(() => {
  window.clearInterval(pollTimer);
  hlsInstance?.destroy();
  hlsInstance = null;
});
</script>

<template>
  <div class="shell pb-16 pt-20 md:pt-24">
    <button type="button" class="btn-ghost ui-btn--xs" @click="router.push({ name: 'video' })">
      <AppIcon name="chevron-left" class="size-4" />
      返回视频首页
    </button>

    <div v-if="loading" class="mt-6 space-y-4">
      <div class="aspect-video animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
      <div class="h-5 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
    </div>

    <div
      v-else-if="loadError"
      class="glass mt-6 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="alert-circle" class="size-8 text-rose-400" />
      {{ loadError }}
      <button type="button" class="btn-ghost" @click="router.push({ name: 'video' })">回到列表</button>
    </div>

    <template v-else-if="video">
      <div class="mt-6 grid gap-7 lg:grid-cols-[1fr_310px]">
        <div class="min-w-0">
          <!-- 播放器 + 弹幕层 -->
          <div class="relative aspect-video overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-slate-200 dark:ring-slate-700">
            <!-- 片源直连：用户自备可公开访问的 mp4/webm/m3u8 直链 -->
            <video
              v-if="isDirect && directUrl"
              ref="videoEl"
              class="absolute inset-0 size-full bg-black"
              controls
              playsinline
              preload="metadata"
              :title="video.title"
            />
            <iframe
              v-else-if="video.embedUrl"
              :src="video.embedUrl"
              class="absolute inset-0 size-full border-0"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              allowfullscreen
              referrerpolicy="no-referrer"
              :title="video.title"
            />
            <div v-else-if="isDirect" class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-sm text-slate-300">
              <AppIcon name="alert-circle" class="size-8 text-rose-400" />
              片源地址无效，请返回视频首页重新粘贴 http(s) 直链
            </div>
            <div v-else class="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-slate-900 to-slate-800 px-6 text-center text-white">
              <span
                class="grid size-14 place-items-center rounded-2xl bg-gradient-to-br shadow-lg"
                :class="externalPlatform.tone"
              >
                <AppIcon :name="externalPlatform.icon" class="size-7" />
              </span>
              <div>
                <p class="text-base font-semibold">{{ externalPlatform.label }} · 弹幕房间</p>
                <p class="mt-1 text-xs text-slate-400">该平台不支持站内嵌入，视频请在官方页面观看</p>
              </div>
              <a
                :href="externalUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-transform hover:scale-105"
              >
                <AppIcon name="external" class="size-4" />
                前往{{ externalPlatform.label }}观看
              </a>
            </div>
            <DanmakuLayer ref="danmakuLayer" :items="danmaku" :enabled="danmakuEnabled" :opacity="danmakuOpacity" />
          </div>

          <!-- 弹幕控制台 -->
          <div class="glass mt-3 flex flex-wrap items-center gap-2 rounded-xl p-3">
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors"
              :class="danmakuEnabled
                ? 'bg-[rgb(var(--accent-1-rgb))] text-white'
                : 'bg-slate-200/70 text-slate-600 dark:bg-slate-700/70 dark:text-slate-200'"
              @click="danmakuEnabled = !danmakuEnabled"
            >
              <AppIcon name="eye" v-if="danmakuEnabled" class="size-3.5" />
              <AppIcon name="eye-off" v-else class="size-3.5" />
              {{ danmakuEnabled ? '弹幕开' : '弹幕关' }}
            </button>
            <div class="flex shrink-0 items-center gap-1.5" title="弹幕透明度">
              <AppIcon name="palette" class="size-3.5 text-slate-400" />
              <input v-model.number="danmakuOpacity" type="range" min="30" max="100" class="w-20 accent-[rgb(var(--accent-1-rgb))]" />
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <button
                v-for="c in DANMAKU_COLORS"
                :key="c"
                type="button"
                class="size-5 rounded-full ring-2 transition-transform"
                :class="danmakuColor === c ? 'ring-[rgb(var(--accent-1-rgb))] scale-110' : 'ring-white/50 dark:ring-slate-600'"
                :style="{ background: c }"
                :title="`弹幕颜色 ${c}`"
                @click="danmakuColor = c"
              />
            </div>
            <input
              v-model="danmakuText"
              class="ui-field min-w-0 flex-1"
              type="text"
              maxlength="40"
              placeholder="发个友善的弹幕，回车发送…"
              @keyup.enter="sendDanmaku"
            />
            <button type="button" class="btn-primary shrink-0" :disabled="danmakuSending" @click="sendDanmaku">
              <AppIcon name="send" class="size-4" />
              发送
            </button>
          </div>
          <p v-if="danmakuError" class="mt-2 text-xs text-rose-500">{{ danmakuError }}</p>

          <!-- 视频信息 -->
          <section class="mt-8">
            <h1 class="text-xl font-bold leading-snug text-slate-900 dark:text-white md:text-2xl">{{ video.title }}</h1>
            <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
              <span class="flex items-center gap-1.5">
                <img v-if="video.avatar" :src="video.avatar" :alt="video.author" class="size-6 rounded-full object-cover" />
                <AppIcon v-else name="user" class="size-4" />
                {{ video.author }}
              </span>
              <template v-if="!isExternal">
                <span class="flex items-center gap-1"><AppIcon name="eye" class="size-3.5" />{{ formatViews(video.views) }} 播放</span>
                <span class="flex items-center gap-1"><AppIcon name="heart" class="size-3.5" />{{ formatViews(video.likes) }} 点赞</span>
                <span class="flex items-center gap-1"><AppIcon name="play" class="size-3.5" />{{ formatDuration(video.duration) }}</span>
              </template>
              <span v-if="video.publishedAt" class="flex items-center gap-1">
                <AppIcon name="calendar" class="size-3.5" />{{ video.publishedAt.slice(0, 10) }}
              </span>
            </div>
            <p v-if="video.desc" class="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {{ video.desc }}
            </p>
            <a
              v-if="video.sourceUrl"
              :href="video.sourceUrl"
              target="_blank"
              rel="noopener"
              class="mt-4 inline-flex items-center gap-1.5 text-xs text-[rgb(var(--accent-1-rgb))] hover:underline"
            >
              前往源站观看 <AppIcon name="external" class="size-3.5" />
            </a>
          </section>

          <!-- 评论区 -->
          <section class="mt-10 border-t border-slate-200 pt-8 dark:border-slate-700">
            <h2 class="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
              <AppIcon name="message" class="size-5 text-[rgb(var(--accent-1-rgb))]" />
              评论 <span class="text-sm font-normal text-slate-400">{{ comments.length }}</span>
            </h2>

            <form class="glass mt-5 space-y-3 rounded-2xl p-5" novalidate @submit.prevent="sendComment">
              <div class="flex flex-wrap gap-3">
                <input v-model="commentName" class="ui-field w-40" type="text" maxlength="20" placeholder="你的昵称" aria-label="昵称" />
                <input v-model="commentWebsite" type="text" tabindex="-1" autocomplete="off" class="hidden" aria-hidden="true" />
              </div>
              <textarea
                v-model="commentContent"
                class="ui-field min-h-24 w-full resize-none"
                maxlength="500"
                placeholder="说点什么吧，友善交流～"
                aria-label="评论内容"
              />
              <div class="flex items-center justify-between gap-3">
                <p class="text-xs text-slate-400">{{ commentContent.length }}/500</p>
                <button type="submit" class="btn-primary" :disabled="commentSending">
                  <AppIcon name="send" class="size-4" />
                  {{ commentSending ? '发布中…' : '发布评论' }}
                </button>
              </div>
              <p v-if="commentError" class="text-xs text-rose-500">{{ commentError }}</p>
              <p v-if="commentSuccess" class="text-xs text-emerald-500">{{ commentSuccess }}</p>
            </form>

            <div v-if="comments.length" class="mt-6 space-y-4">
              <article
                v-for="c in comments"
                :key="c.id"
                class="flex gap-3 rounded-xl border border-slate-200/70 bg-white/60 p-4 dark:border-slate-700/70 dark:bg-slate-900/50"
              >
                <span
                  class="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-sm font-bold text-white"
                  :class="VIEW_COLORS[c.name.charCodeAt(0) % VIEW_COLORS.length]"
                >{{ c.name.slice(0, 1) }}</span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-baseline justify-between gap-2">
                    <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">{{ c.name }}</span>
                    <span class="shrink-0 text-[11px] text-slate-400">{{ c.date.slice(0, 10) }}</span>
                  </div>
                  <p class="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {{ c.content }}
                  </p>
                </div>
              </article>
            </div>
            <p v-else class="mt-6 rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400 dark:border-slate-700">
              还没有评论，来抢沙发吧
            </p>
          </section>
        </div>

        <!-- 相关推荐 -->
        <aside>
          <div class="glass sticky top-24 rounded-2xl p-4">
            <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <AppIcon name="layers" class="size-4 text-[rgb(var(--accent-1-rgb))]" />
              相关推荐
            </h2>
            <div v-if="related.length" class="space-y-3">
              <button
                v-for="v in related"
                :key="v.id"
                type="button"
                class="group flex w-full gap-2 rounded-xl p-1 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
                @click="open(v)"
              >
                <div class="relative size-24 shrink-0 overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-800">
                  <img v-if="v.cover" :src="v.cover" :alt="v.title" class="size-full object-cover" />
                  <span class="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">
                    {{ formatDuration(v.duration) }}
                  </span>
                </div>
                <span class="min-w-0 flex-1">
                  <span class="line-clamp-2 text-xs font-medium leading-snug text-slate-700 dark:text-slate-200">{{ v.title }}</span>
                  <span class="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                    <AppIcon name="eye" class="size-3" />{{ formatViews(v.views) }}
                  </span>
                </span>
              </button>
            </div>
            <p v-else class="py-8 text-center text-xs text-slate-400">推荐加载中…</p>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
