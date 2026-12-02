<script setup lang="ts">
/** 覆盖在播放器上的弹幕层：只负责滚动展示，不接管 iframe 的点击。 */
import { ref, watch } from 'vue';
import type { DanmakuItem } from '../../api/video';

const props = defineProps<{
  items: DanmakuItem[];
  enabled: boolean;
  opacity: number;
}>();

interface Flying {
  key: string;
  text: string;
  color: string;
  track: number;
  duration: number;
  variant: 'history' | 'fresh';
}

const TRACKS = 8;
const flying = ref<Flying[]>([]);
// 用 id 去重替代「只看最后一条」：显式投放与轮询拉回不会让同一条弹幕上屏两次
const seenIds = new Set<string>();
const trackLastUsed = Array.from({ length: TRACKS }, () => 0);
let initialized = false;

/** 选最久没用过的轨道，避免新弹幕压在刚发出的那条上。 */
function pickTrack(): number {
  let best = 0;
  for (let i = 1; i < TRACKS; i++) if (trackLastUsed[i] < trackLastUsed[best]) best = i;
  trackLastUsed[best] = Date.now();
  return best;
}

function spawn(d: DanmakuItem, variant: Flying['variant']) {
  seenIds.add(d.id);
  if (!props.enabled) return;
  const fresh = variant === 'fresh';
  flying.value.push({
    key: `${d.id}-${variant}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: d.text,
    color: d.color || '#ffffff',
    track: pickTrack(),
    duration: fresh ? 7.5 : 8 + Math.random() * 4,
    variant,
  });
  if (flying.value.length > 40) flying.value.splice(0, flying.value.length - 40);
}

/** 新弹幕直接投放：不靠 items 数组原地 push 触发，也不打断已在飞行的弹幕。 */
function fire(d: DanmakuItem) {
  spawn(d, 'fresh');
}
defineExpose({ fire });

watch(
  () => props.items,
  (list) => {
    if (!list?.length) return;
    const unseen = list.filter((d) => !seenIds.has(d.id));
    if (!initialized) {
      initialized = true;
      // 首次进入只补最后 6 条，其余标记已见，避免轮询把全部历史逐批补上
      unseen.slice(-6).forEach((d) => spawn(d, 'history'));
      list.forEach((d) => seenIds.add(d.id));
      return;
    }
    unseen.forEach((d) => spawn(d, 'history'));
  },
  // items 会原地 push，引用不变，仍需深度监听才能发现新到达的弹幕
  { immediate: true, deep: true },
);

watch(
  () => props.enabled,
  (on) => { if (!on) flying.value = []; },
);

function remove(key: string) {
  const i = flying.value.findIndex((f) => f.key === key);
  if (i >= 0) flying.value.splice(i, 1);
}
</script>

<template>
  <div
    v-if="enabled"
    class="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    :style="{ opacity: opacity / 100 }"
    aria-hidden="true"
  >
    <span
      v-for="f in flying"
      :key="f.key"
      class="danmaku-item absolute whitespace-nowrap text-sm font-semibold"
      :class="{ 'danmaku-item--fresh': f.variant === 'fresh' }"
      :style="{
        top: `${6 + f.track * 11}%`,
        color: f.color,
        animationDuration: `${f.duration}s`,
      }"
      @animationend="remove(f.key)"
    >{{ f.text }}</span>
  </div>
</template>

<style scoped>
.danmaku-item {
  left: 100%;
  text-shadow: 0 1px 3px rgba(0, 0, 0, .95), 0 0 7px rgba(0, 0, 0, .7);
  animation-name: danmaku-fly;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}
/* 新发出的弹幕独立版本：入场淡入回弹 + 发光，不改动已在飞行的旧弹幕 */
.danmaku-item--fresh {
  animation-name: danmaku-fly-fresh;
  text-shadow: 0 0 9px currentColor, 0 1px 3px rgba(0, 0, 0, .95);
}
@keyframes danmaku-fly {
  from { transform: translateX(0); }
  to { transform: translateX(calc(-160vw - 100%)); }
}
@keyframes danmaku-fly-fresh {
  0% { transform: translateX(0) scale(.86); opacity: 0; }
  7% { transform: translateX(-7vw) scale(1.08); opacity: 1; }
  15% { transform: translateX(-15vw) scale(1); opacity: 1; }
  100% { transform: translateX(calc(-160vw - 100%)) scale(1); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .danmaku-item { animation: none; display: none; }
}
</style>
