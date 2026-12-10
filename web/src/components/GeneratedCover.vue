<script setup lang="ts">
/**
 * 通用程序化封面（零外部依赖 / 零网络请求）。
 *
 * - 传入 image 时优先显示真实封面，自动加 no-referrer，加载失败回退到程序化封面；
 * - 无图或加载失败时，用 seed 稳定生成渐变配色，叠加图标 / 标题 / 首字，
 *   保证小说、漫画、视频、图文作品在任何情况下都有「像封面」的视觉块。
 * - 配色完全由本地 hash 计算，不抓取、不热链任何第三方图片。
 */
import { computed, ref, watch } from 'vue';
import AppIcon from './ui/AppIcon.vue';

interface Props {
  /** 稳定标识（id 优先，其次标题）：决定渐变配色 */
  seed: string;
  /** 叠加在封面上的标题 */
  title: string;
  /** 真实封面地址；为空或加载失败时自动回退到程序化封面 */
  image?: string;
  /** 程序化封面的图标名（AppIcon name） */
  icon?: string;
  /** 竖海报版式顶部小标签 */
  label?: string;
  /** 竖海报版式底部副标题 */
  subtitle?: string;
  /** 版式：book 方封面 / poster 竖海报 / wide 横幅 */
  variant?: 'book' | 'poster' | 'wide';
  /** 是否叠加标题文字 */
  showTitle?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  image: '',
  icon: 'book',
  label: '',
  subtitle: '',
  variant: 'book',
  showTitle: true,
});

/** 图片加载失败标记；image 变化后重置，允许重试新地址 */
const imageFailed = ref(false);
watch(() => props.image, () => { imageFailed.value = false; });
const hasImage = computed(() => Boolean(props.image) && !imageFailed.value);

function onImageError(): void {
  imageFailed.value = true;
}

/** FNV-1a：同一 seed 恒定得到同一配色，不同内容区分明显 */
function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 由 seed 派生渐变角度与色相，纯本地计算 */
const coverStyle = computed(() => {
  const hash = hashSeed(props.seed || props.title || 'cover');
  const hue = hash % 360;
  const nextHue = (hue + 34) % 360;
  const angle = [120, 135, 150, 45][(hash >>> 9) % 4];
  return {
    backgroundImage: `linear-gradient(${angle}deg, hsl(${hue}, 68%, 57%) 0%, hsl(${nextHue}, 72%, 43%) 100%)`,
  };
});

const highlightStyle = {
  backgroundImage: 'radial-gradient(circle at 24% 18%, rgba(255,255,255,0.3), transparent 58%)',
};

/** 首字水印：海报 / 横幅版式用 */
const initial = computed(() => {
  const value = (props.title || '').trim();
  return value ? value.slice(0, 1).toUpperCase() : '·';
});
</script>

<template>
  <div class="relative size-full overflow-hidden" :style="coverStyle">
    <!-- 纹理层：高光 + 点阵 + 圆环，纯本地渲染 -->
    <div class="pointer-events-none absolute inset-0" :style="highlightStyle" />
    <div class="dot-grid pointer-events-none absolute inset-0 opacity-25" />

    <template v-if="variant === 'book'">
      <div class="pointer-events-none absolute -right-6 -top-6 size-20 rounded-full border-[8px] border-white/25" />
      <div class="pointer-events-none absolute -bottom-8 -left-6 size-20 rounded-full bg-black/15" />
    </template>
    <template v-else>
      <span class="pointer-events-none absolute -bottom-6 -right-3 select-none text-[6rem] font-black leading-none text-white/15">{{ initial }}</span>
      <div class="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full border-[12px] border-white/20" />
      <div class="pointer-events-none absolute -bottom-12 -left-8 size-28 rounded-full bg-black/15" />
    </template>

    <!-- 真实封面：加载失败即回退到上面的程序化封面 -->
    <img
      v-if="hasImage"
      :src="image"
      :alt="title"
      loading="lazy"
      referrerpolicy="no-referrer"
      class="absolute inset-0 size-full object-cover"
      @error="onImageError"
    />
    <div
      v-if="hasImage"
      class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent"
    />

    <!-- 方封面：图标 + 标题 -->
    <div
      v-if="variant === 'book'"
      class="relative flex size-full flex-col items-center justify-center gap-1.5 px-1.5 text-center text-white"
    >
      <AppIcon :name="icon" class="size-6 shrink-0 opacity-90" />
      <span v-if="showTitle" class="line-clamp-2 text-xs font-semibold leading-tight drop-shadow">{{ title }}</span>
    </div>

    <!-- 竖海报：分类 + 标题 + 副标题 -->
    <div
      v-else-if="variant === 'poster'"
      class="relative flex size-full flex-col justify-between p-2 text-white"
    >
      <span v-if="label" class="text-[9px] font-medium uppercase tracking-[0.18em] text-white/80">{{ label }}</span>
      <span v-else class="block h-3" />
      <span v-if="showTitle" class="line-clamp-3 text-sm font-bold leading-tight drop-shadow">{{ title }}</span>
      <span v-if="subtitle" class="truncate text-[9px] text-white/80">{{ subtitle }}</span>
    </div>

    <!-- 横幅：首字水印 + 图标 + 标题 -->
    <div
      v-else
      class="relative flex size-full flex-col justify-end gap-1 p-2.5 text-white"
    >
      <AppIcon v-if="icon" :name="icon" class="size-4 shrink-0 opacity-80" />
      <span v-if="showTitle" class="relative line-clamp-2 text-xs font-semibold leading-tight drop-shadow">{{ title }}</span>
    </div>
  </div>
</template>
