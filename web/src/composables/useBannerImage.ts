import { ref } from 'vue';
import fallbackImage from '../assets/banner-fallback.svg';

/**
 * 轮播图片兜底：没有图片、或图片地址加载失败时统一显示主题 SVG。
 * key 用 banner id（编辑弹窗用 'form'），避免不同卡片之间互相影响。
 */
export function useBannerImageFallback() {
  const failed = ref<Record<string, boolean>>({});

  function markFailed(key: string) {
    failed.value[key] = true;
  }

  function reset(key?: string) {
    if (key) delete failed.value[key];
    else failed.value = {};
  }

  function resolve(key: string, image?: string) {
    return !image || failed.value[key] ? fallbackImage : image;
  }

  return { failed, markFailed, reset, resolve };
}
