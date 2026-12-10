<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { usePageGuard } from '../../composables/usePageGuard';
import AppIcon from './AppIcon.vue';

const { state, submit, cancel } = usePageGuard();
const inputEl = ref<HTMLInputElement | null>(null);

// 弹窗出现后自动聚焦密码框，用户打开即可输入
watch(() => state.visible, (v) => {
  if (v) void nextTick(() => inputEl.value?.focus());
});

function onKeydown(e: KeyboardEvent) {
  if (!state.visible) return;
  if (e.key === 'Escape') cancel();
  if (e.key === 'Enter') submit();
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="state.visible"
        class="fixed inset-0 z-[9999] flex items-center justify-center p-4"
        @keydown="onKeydown"
      >
        <div class="modal-backdrop absolute inset-0" />

        <div
          class="modal-surface relative w-full max-w-sm overflow-hidden rounded-2xl p-6"
          role="dialog"
          aria-modal="true"
        >
          <div class="ui-active-gradient absolute inset-x-0 top-0 h-1" />

          <div class="mb-4 flex items-start gap-3">
            <div class="ui-bg-accent-soft ui-text-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
              <AppIcon name="lock" class="size-5" />
            </div>
            <div class="flex-1 pt-0.5">
              <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">{{ state.label }}</h3>
              <p class="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{{ state.message }}</p>
            </div>
          </div>

          <form @submit.prevent="submit">
            <input
              v-model="state.input"
              type="password"
              autocomplete="current-password"
              ref="inputEl"
              placeholder="请输入密码"
              class="ui-field w-full px-3 py-2.5 text-sm"
            />
            <p v-if="state.error" class="mt-2 text-xs text-rose-500">{{ state.error }}</p>

            <div class="mt-5 flex justify-end gap-2">
              <button type="button" class="btn-ghost ui-btn--sm" @click="cancel">取消</button>
              <button type="submit" class="btn-primary ui-btn--sm">
                <AppIcon name="check" class="size-3.5" />
                进入
              </button>
            </div>
          </form>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
