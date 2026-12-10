<script setup lang="ts">
import { useGlobalLoading } from '../../composables/useGlobalLoading';

const { loading } = useGlobalLoading();
</script>

<template>
  <Teleport to="body">
    <Transition name="global-loading">
      <!--
        顶部非阻塞胶囊：只给一个「載入中」视觉反馈，绝不全屏盖住内容。
        pointer-events-none 让滚轮 / 触摸 / 点击全部穿透到页面——全网搜索等多个来源
        并发时要跑十几秒，旧版全屏遮罩 + @wheel.prevent 会把整页滚动锁死，
        用户只能跑去侧边栏滚，体验很卡。这里保留反馈但不拦截任何输入。
      -->
      <div
        v-if="loading"
        class="pointer-events-none fixed inset-x-0 top-3 z-[10000] flex items-center justify-center"
        role="status"
        aria-live="polite"
      >
        <div
          class="flex items-center gap-2.5 rounded-full bg-white/95 px-4 py-2 shadow-lg ring-1 ring-black/5 dark:bg-slate-800/95 dark:text-slate-100 dark:ring-white/10"
        >
          <span
            class="global-loading-spinner size-4 shrink-0 rounded-full border-2 border-slate-200 border-t-emerald-500 dark:border-slate-600 dark:border-t-emerald-400"
          ></span>
          <span class="text-xs font-medium tracking-wide">載入中…</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.global-loading-spinner {
  animation: global-loading-spin 0.8s linear infinite;
}

@keyframes global-loading-spin {
  to {
    transform: rotate(360deg);
  }
}

.global-loading-enter-active,
.global-loading-leave-active {
  transition: opacity 0.2s ease;
}

.global-loading-enter-from,
.global-loading-leave-to {
  opacity: 0;
}
</style>
