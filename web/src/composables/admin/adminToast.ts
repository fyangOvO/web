import { ref } from 'vue';

/** 后台全局提示：所有页面共用同一条 toast，避免多实例各显示一份。 */
export const toast = ref('');

let toastTimer = 0;

/**
 * 显示全局提示。连续调用时先清掉旧定时器，
 * 防止上一次的回调把刚弹出的新提示提前清空。
 */
export function showToast(msg: string): void {
  toast.value = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.value = '';
    toastTimer = 0;
  }, 2600);
}
