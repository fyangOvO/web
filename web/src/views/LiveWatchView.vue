<script setup lang="ts">
/**
 * 直播間：播放器 + 線路/清晰度熱切換 + 聊天。
 *
 * 三個設計重點：
 * 1. 播放器高度跟著畫面比例走（最高 75vh），直式畫面不會被硬拉成 16:9 留黑邊。
 * 2. 清晰度在同一條 HLS 實例上換 level，不換地址、不重載，畫面不斷。
 * 3. 換線路是另一條流，所以在背景跑到可播再淡入接管；失敗保留原畫面並回滾 UI。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { getLiveChat, getLiveDetail, type LiveChatMessage, type LiveDetail } from '../api/liveCam';
import { useLivePlayer } from '../composables/useLivePlayer';

const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.id || ''));

const detail = ref<LiveDetail | null>(null);
const loading = ref(true);
const loadError = ref('');

const player = useLivePlayer();
const { levels, currentLevel, loading: buffering, muted, volume, videoRef } = player;
/** 這條流播完了。來源站對未登入訪客只發一小段預告，播完就停在最後一格 */
const ended = player.ended;

/** 目前選中的線路索引；換線失敗時要能回滾 */
const lineIndex = ref(0);
const lineSwitching = ref(false);
const toast = ref('');

/** 目前要播的地址（換線、重播都用得到） */
const currentPlaylist = computed(() => detail.value?.playlists?.[lineIndex.value] ?? null);

const messages = ref<LiveChatMessage[]>([]);
const chatError = ref('');

const STATUS_LABEL: Record<string, string> = {  public: '免費',
  groupShow: '付費',
  p2p: '一對一',
  private: '私秀',
  exclusivePrivate: '專屬私秀',
  idle: '空閒',
  offline: '離線',
};

const aspect = computed(() => {
  const w = detail.value?.width || 0;
  const h = detail.value?.height || 0;
  if (w > 0 && h > 0) return w / h;
  return 9 / 16; // 直播站以直式為主，拿不到就按直式排版
});

const liveDuration = ref('');
let durationTimer = 0;
let chatTimer = 0;

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}天${h}小時`;
  if (h > 0) return `${h}小時${m}分`;
  if (m > 0) return `${m}分${s}秒`;
  return `${s}秒`;
}

function tickDuration() {
  if (!detail.value?.startedAt) { liveDuration.value = ''; return; }
  const started = new Date(detail.value.startedAt).getTime();
  if (!Number.isFinite(started)) { liveDuration.value = ''; return; }
  liveDuration.value = formatDuration(Date.now() - started);
}

function showToast(text: string) {
  toast.value = text;
  window.setTimeout(() => { if (toast.value === text) toast.value = ''; }, 2600);
}

function levelLabel(index: number): string {
  if (index < 0) return '自動';
  const lv = levels.value.find((l) => l.index === index);
  if (!lv) return '自動';
  // 上游的 source 檔位就是原畫，直接標示比較直觀
  if (lv.name === 'source') return '原畫';
  return lv.height ? `${lv.height}p` : lv.name;
}

function pickLevel(index: number) {
  player.setLevel(index);
  showToast(index < 0 ? '已切回自動清晰度' : `已切換到 ${levelLabel(index)}`);
}

/**
 * 換線路。
 * 先換 UI 再播；失敗要回滾索引，否則按鈕會顯示成已切換但其實還在舊線路。
 */
async function pickLine(index: number) {
  if (index === lineIndex.value || lineSwitching.value) return;
  const playlist = detail.value?.playlists?.[index];
  if (!playlist) return;

  const previous = lineIndex.value;
  lineIndex.value = index;
  lineSwitching.value = true;
  const ok = await player.switchLine(playlist.url);
  lineSwitching.value = false;

  if (ok) {
    showToast(`已切換到${playlist.label}`);
  } else {
    lineIndex.value = previous;
    showToast('這條線路沒連上，已保留原線路');
  }
}

async function loadChat() {
  try {
    const res = await getLiveChat(id.value, 60);
    // 上游回的是最新在後，直接整批替換即可（舊訊息本來就滾出去了）
    messages.value = res.messages;
    chatError.value = '';
  } catch (e: any) {
    chatError.value = e?.response?.data?.error ?? '聊天記錄載入失敗';
  }
}

function messageTone(m: LiveChatMessage): string {
  if (m.type === 'tip') return 'tip';
  if (m.type === 'lovense') return 'lovense';
  if (m.type === 'goal' || m.type === 'newKing') return 'system';
  return 'text';
}

async function boot() {
  loading.value = true;
  loadError.value = '';
  try {
    const d = await getLiveDetail(id.value);
    detail.value = d;
    lineIndex.value = 0;
    loading.value = false;

    // 等 DOM 出現再綁播放器
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    const el = videoRef.value;
    const src = d.playlists[0]?.url;
    if (el && src) {
      await player.play(el, src, (msg) => { loadError.value = ''; showToast(msg); });
    } else if (!src) {
      loadError.value = d.isLive ? '這位主播目前沒有可播放的線路' : '主播已離線';
    }

    tickDuration();
    durationTimer = window.setInterval(tickDuration, 1000);

    await loadChat();
    chatTimer = window.setInterval(loadChat, 12000);
  } catch (e: any) {
    loading.value = false;
    loadError.value = e?.response?.data?.error ?? '直播間載入失敗';
  }
}

/** 影片真的開始播之後再量比例，避免拿到 0 導致容器塌掉 */
const realAspect = ref(0);
function onLoadedMetadata() {
  const el = videoRef.value;
  if (el && el.videoWidth && el.videoHeight) {
    realAspect.value = el.videoWidth / el.videoHeight;
  }
}

const stageAspect = computed(() => {
  if (realAspect.value > 0) return realAspect.value;
  return aspect.value;
});

/**
 * 舞台尺寸。
 *
 * 直播站以直式畫面為主，直接 aspect-ratio + width:100% 會讓高度爆出螢幕，
 * 所以把寬度同時夾在「容器寬」與「75vh × 比例」之間：
 * 直式時由高度反推寬度並置中，橫式時自然吃滿容器寬。
 */
const stageStyle = computed(() => {
  const ar = stageAspect.value || 0.5625;
  return {
    aspectRatio: String(ar),
    width: `min(100%, calc(75vh * ${ar}))`,
  };
});

watch(messages, () => { /* 聊天面板靠 CSS 自動貼底 */ });

onMounted(boot);

onBeforeUnmount(() => {
  window.clearInterval(durationTimer);
  window.clearInterval(chatTimer);
  player.destroy();
});

function goBack() {
  router.push({ name: 'live' });
}
</script>

<template>
  <main class="shell min-h-screen pb-16 pt-20 md:pt-24">
    <button type="button" class="btn-ghost ui-btn--xs" @click="goBack">
      <AppIcon name="chevron-left" class="size-4" />
      返回直播頻道
    </button>

    <div v-if="loading" class="mt-6 space-y-4">
      <div class="mx-auto w-full max-w-md animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" style="aspect-ratio: 3 / 4" />
      <div class="h-5 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
    </div>

    <div
      v-else-if="!detail"
      class="glass mt-6 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      <AppIcon name="alert-circle" class="size-8 text-rose-400" />
      {{ loadError || '找不到這位主播' }}
      <button type="button" class="btn-ghost" @click="boot">重試</button>
    </div>

    <div v-else class="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <!-- 播放區 -->
      <section class="min-w-0">
        <div
          class="live-stage relative mx-auto w-full overflow-hidden rounded-2xl bg-black"
          :style="stageStyle"
        >
          <video
            ref="videoRef"
            class="absolute inset-0 size-full bg-black object-contain"
            controls
            playsinline
            preload="metadata"
            @loadedmetadata="onLoadedMetadata"
          />

          <!-- 緩衝指示 -->
          <div
            v-if="buffering"
            class="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur"
          >
            <AppIcon name="refresh-cw" class="size-3 animate-spin" />
            緩衝中…
          </div>

          <!-- 換線路中 -->
          <div
            v-if="lineSwitching"
            class="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-black/35 backdrop-blur-[1px]"
          >
            <span class="flex items-center gap-2 rounded-full bg-black/70 px-3.5 py-2 text-xs font-medium text-white">
              <AppIcon name="refresh-cw" class="size-3.5 animate-spin" />
              正在切換線路…
            </span>
          </div>

          <!-- 直播中斷：自動重連 -->
          <div
            v-if="ended && detail.isLive"
            class="absolute inset-0 z-30 grid place-items-center bg-slate-950/88 px-6 text-center"
          >
            <div class="max-w-sm space-y-2.5">
              <AppIcon name="refresh-cw" class="mx-auto size-8 animate-spin text-slate-400" />
              <p class="text-sm font-medium text-slate-100">直播連線已中斷</p>
              <p class="text-xs leading-relaxed text-slate-400">
                正在重新連接，若持續失敗可換一條線路試試。
              </p>
              <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button type="button" class="live-action" @click="player.play(videoRef!, currentPlaylist?.url ?? '')">
                  <AppIcon name="refresh-cw" class="size-3.5" />
                  重新播放
                </button>
                <a
                  :href="`https://zh.virtualtaboo.live/en/${detail.username}`"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="live-action"
                >
                  <AppIcon name="external" class="size-3.5" />
                  來源站
                </a>
              </div>
            </div>
          </div>

          <!-- 離線遮罩 -->
          <div
            v-if="!detail.isLive"
            class="absolute inset-0 z-20 grid place-items-center bg-slate-950/85 px-6 text-center"
          >
            <div class="space-y-2">
              <AppIcon name="moon" class="mx-auto size-8 text-slate-500" />
              <p class="text-sm font-medium text-slate-200">主播目前不在線</p>
              <p class="text-xs text-slate-500">開播後重新整理即可觀看</p>
            </div>
          </div>
        </div>

        <!-- 控制條：線路 / 清晰度 / 音量 -->
        <div class="glass mt-3 flex flex-wrap items-center gap-2 rounded-xl p-2.5">
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <span class="shrink-0 text-[11px] font-medium text-slate-400">線路</span>
            <button
              v-for="(p, i) in detail.playlists"
              :key="p.key"
              type="button"
              class="live-pill rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors"
              :class="i === lineIndex ? 'is-active' : ''"
              :disabled="lineSwitching"
              @click="pickLine(i)"
            >
              {{ p.label }}
            </button>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <span class="text-[11px] font-medium text-slate-400">清晰度</span>
            <button
              type="button"
              class="live-pill rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors"
              :class="currentLevel < 0 ? 'is-active' : ''"
              @click="pickLevel(-1)"
            >
              自動
            </button>
            <button
              v-for="lv in levels"
              :key="lv.index"
              type="button"
              class="live-pill rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors"
              :class="currentLevel === lv.index ? 'is-active' : ''"
              @click="pickLevel(lv.index)"
            >
              {{ levelLabel(lv.index) }}
            </button>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              class="live-pill grid size-8 place-items-center rounded-lg"
              :title="muted ? '取消靜音' : '靜音'"
              @click="player.toggleMute()"
            >
              <AppIcon :name="muted ? 'volume' : 'volume'" class="size-4" :class="muted ? 'opacity-40' : ''" />
            </button>
            <input
              :value="muted ? 0 : volume"
              type="range"
              min="0"
              max="1"
              step="0.02"
              class="w-20 accent-[rgb(var(--accent-1-rgb))]"
              aria-label="音量"
              @input="player.setVolume(Number(($event.target as HTMLInputElement).value))"
            />
          </div>
        </div>

        <p v-if="toast" class="mt-2 text-xs text-[rgb(var(--accent-1-rgb))]">{{ toast }}</p>
        <p v-if="loadError" class="mt-2 text-xs text-rose-500">{{ loadError }}</p>

        <!-- 主播資訊 -->
        <div class="mt-5 flex items-start gap-3">
          <img
            v-if="detail.avatar"
            :src="detail.avatar"
            :alt="detail.username"
            class="size-12 shrink-0 rounded-full object-cover ring-2 ring-[rgb(var(--accent-1-rgb))]"
            referrerpolicy="no-referrer"
          />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-xl font-bold tracking-tight">{{ detail.username }}</h1>
              <span
                class="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white"
                :class="detail.isLive ? 'bg-rose-500' : 'bg-slate-500'"
              >
                {{ detail.isLive ? '直播中' : '離線' }}
              </span>
              <span v-if="detail.isHd" class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">HD</span>
              <span v-if="detail.isVr" class="rounded bg-violet-500 px-1.5 py-0.5 text-[10px] font-bold text-white">VR</span>
            </div>

            <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span v-if="detail.country">{{ detail.country }}</span>
              <span>{{ STATUS_LABEL[detail.status] ?? detail.status }}</span>
              <span v-if="detail.viewers">{{ detail.viewers.toLocaleString() }} 人在看</span>
              <span v-if="liveDuration">已播 {{ liveDuration }}</span>
              <span v-if="detail.topBestPlace">TOP {{ detail.topBestPlace }}</span>
            </div>

            <p v-if="detail.topic" class="mt-2 text-sm text-slate-600 dark:text-slate-300">{{ detail.topic }}</p>
          </div>
        </div>

        <!-- 標籤與資料 -->
        <div v-if="detail.tags.length || detail.description" class="glass mt-4 rounded-xl p-4">
          <div v-if="detail.tags.length" class="flex flex-wrap gap-1.5">
            <span
              v-for="t in detail.tags.slice(0, 14)"
              :key="t"
              class="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-700/70 dark:text-slate-300"
            >
              {{ t }}
            </span>
          </div>
          <p v-if="detail.description" class="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {{ detail.description }}
          </p>
        </div>

        <!-- 價格 -->
        <div
          v-if="detail.privateRate || detail.p2pRate || detail.spyRate || detail.publicRecordingsRate"
          class="glass mt-3 flex flex-wrap gap-x-5 gap-y-1.5 rounded-xl p-4 text-xs text-slate-600 dark:text-slate-300"
        >
          <span v-if="detail.privateRate">私秀 {{ detail.privateRate }} / 分</span>
          <span v-if="detail.p2pRate">一對一 {{ detail.p2pRate }} / 分</span>
          <span v-if="detail.spyRate">窺視 {{ detail.spyRate }} / 分</span>
          <span v-if="detail.publicRecordingsRate">錄像 {{ detail.publicRecordingsRate }} / 分</span>
        </div>
      </section>

      <!-- 聊天 -->
      <aside class="min-w-0">
        <div class="glass flex h-[70vh] flex-col rounded-xl p-3 lg:sticky lg:top-24 lg:h-[calc(100vh-8rem)]">
          <div class="mb-2 flex shrink-0 items-center justify-between">
            <h2 class="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <AppIcon name="message" class="size-3.5 text-[rgb(var(--accent-1-rgb))]" />
              聊天
            </h2>
            <span class="text-[11px] text-slate-400">{{ messages.length }} 條</span>
          </div>

          <div v-if="chatError" class="py-6 text-center text-xs text-rose-500">{{ chatError }}</div>

          <div v-else class="live-chat flex-1 space-y-1.5 overflow-y-auto pr-1">
            <div v-if="!messages.length" class="py-10 text-center text-xs text-slate-400">
              暫無聊天記錄
            </div>
            <div
              v-for="m in messages"
              :key="m.id"
              class="live-msg rounded-lg px-2.5 py-1.5 text-[13px] leading-snug"
              :class="`is-${messageTone(m)}`"
            >
              <span
                v-if="m.level"
                class="mr-1 rounded bg-amber-200/70 px-1 text-[10px] font-bold text-amber-900 dark:bg-amber-500/30 dark:text-amber-200"
              >
                Lv.{{ m.level }}
              </span>
              <span v-if="m.username" class="mr-1 font-semibold text-[rgb(var(--accent-1-rgb))]">{{ m.username }}</span>
              <span v-if="m.type === 'tip'" class="text-orange-500">打賞 {{ m.amount }} 代幣</span>
              <span v-if="m.type === 'lovense'" class="text-violet-500">玩具 {{ m.text }}</span>
              <span v-else-if="m.type === 'text'" class="text-slate-700 dark:text-slate-200">{{ m.text }}</span>
              <span v-else-if="m.type === 'goal' || m.type === 'newKing'" class="text-slate-500">{{ m.text }}</span>
            </div>
          </div>

          <p class="mt-2 shrink-0 border-t border-slate-200/60 pt-2 text-[10px] leading-relaxed text-slate-400 dark:border-slate-700/60">
            聊天為唯讀同步，發言請至來源站；本站不代理任何帳號操作。
          </p>
        </div>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.live-stage {
  max-height: 75vh;
  margin-inline: auto;
}
.live-pill {
  border: 1px solid rgb(148 163 184 / 0.3);
  background: rgb(255 255 255 / 0.65);
  color: rgb(51 65 85);
}
:global(.dark) .live-pill {
  border-color: rgb(71 85 105 / 0.7);
  background: rgb(15 23 42 / 0.55);
  color: rgb(203 213 225);
}
.live-pill.is-active {
  border-color: transparent;
  background-image: linear-gradient(to right, rgb(var(--accent-1-rgb)), rgb(var(--accent-2-rgb)));
  color: #fff;
}
.live-pill:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.live-action {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  border-radius: 9999px;
  border: 1px solid rgb(255 255 255 / 0.25);
  background: rgb(255 255 255 / 0.1);
  padding: 0.375rem 0.75rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: #fff;
  transition: background-color 0.15s;
}
.live-action:hover {
  background: rgb(255 255 255 / 0.2);
}
.live-msg.is-tip {
  background: linear-gradient(135deg, rgb(255 244 229 / 0.9), rgb(255 230 199 / 0.85));
}
:global(.dark) .live-msg.is-tip {
  background: rgb(120 53 15 / 0.45);
}
.live-msg.is-lovense {
  background: rgb(237 233 254 / 0.8);
}
:global(.dark) .live-msg.is-lovense {
  background: rgb(76 29 149 / 0.4);
}
.live-msg.is-system {
  background: rgb(241 245 249 / 0.7);
  text-align: center;
  font-size: 11px;
}
:global(.dark) .live-msg.is-system {
  background: rgb(30 41 59 / 0.6);
}
.live-msg.is-text {
  background: rgb(248 250 252 / 0.8);
}
:global(.dark) .live-msg.is-text {
  background: rgb(30 41 59 / 0.5);
}
.live-chat::-webkit-scrollbar {
  width: 4px;
}
.live-chat::-webkit-scrollbar-thumb {
  background: rgb(148 163 184 / 0.45);
  border-radius: 4px;
}
</style>
