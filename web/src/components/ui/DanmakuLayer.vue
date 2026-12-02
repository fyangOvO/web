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
}

const flying = ref<Flying[]>([]);
let lastId = '';
let trackCursor = 0;

function push(d: DanmakuItem) {
  flying.value.push({
    key: `${d.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: d.text,
    color: d.color || '#ffffff',
    track: trackCursor++ % 8,
    duration: 8 + Math.random() * 4,
  });
  if (flying.value.length > 40) flying.value.splice(0, flying.value.length - 40);
}

watch(
  () => props.items,
  (list) => {
    if (!list?.length) return;
    const newest = list[list.length - 1];
    if (newest.id === lastId) return;
    // 首次进入只补最后 6 条，避免历史弹幕一次铺满画面
    const fresh = lastId ? [newest] : list.slice(-6);
    lastId = newest.id;
    fresh.forEach(push);
  },
  // items 会原地 push 新弹幕，引用不变，必须深度监听才能立刻上屏
  { immediate: true, deep: true },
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
@keyframes danmaku-fly {
  from { transform: translateX(0); }
  to { transform: translateX(calc(-160vw - 100%)); }
}
@media (prefers-reduced-motion: reduce) {
  .danmaku-item { animation: none; display: none; }
}
</style>
