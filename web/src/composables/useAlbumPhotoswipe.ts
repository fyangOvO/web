import { onBeforeUnmount, onMounted, shallowRef } from 'vue';
import PhotoSwipeLightbox from 'photoswipe/lightbox';
import 'photoswipe/style.css';
import PhotoSwipeThumbs from 'photoswipe-thumbs-plugin';
import 'photoswipe-thumbs-plugin/style.css';

const GALLERY_SELECTOR = '#album-photo-grid';
const CHILD_SELECTOR = 'a.pswp-item';
/** 視頻 slide 使用固定 1280×720（與試點素材一致），該類 slide 不支持縮放。 */
const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;

/** 轉義 data-* 中的 URL，避免拼進 HTML 時產生注入。 */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[ch] || ch;
  });
}

/** 生成視頻 slide 的 HTML（PhotoSwipe v5 的 html 類型 slide）。 */
function buildVideoHtml(src: string): string {
  return `<video class="pswp-video" controls autoplay playsinline src="${escapeHtml(src)}"></video>`;
}

/**
 * 相冊詳情頁的 PhotoSwipe v5 封裝。
 * - DOM 委託：點擊 <a class="pswp-item"> 自動打開，支持縮放/拖拽/手勢/縮略圖導航
 * - 視頻項以 html slide 納入同一個畫廊（data-pswp-type="html"）
 * - 自註冊全屏按鈕（v5 已移除內置全屏按鈕）
 * - 元件卸載時 destroy，避免 SPA 切換頁面的內存洩漏
 *
 * 注意：PhotoSwipeLightbox.init() 只綁定「調用時已存在」的 gallery 元素，
 * 而詳情頁網格是 v-if 異步渲染的，因此對外暴露 init()，由頁面在照片就緒後
 * （nextTick 之後）再調用；onMounted 中若網格已存在則立即初始化。
 */
export function useAlbumPhotoswipe() {
  const lightbox = shallowRef<PhotoSwipeLightbox | null>(null);
  let initialized = false;
  let disposed = false;

  function createLightbox(): void {
    if (disposed || lightbox.value) return;

    const lb = new PhotoSwipeLightbox({
      gallery: GALLERY_SELECTOR,
      children: CHILD_SELECTOR,
      pswpModule: () => import('photoswipe'),
      wheelToZoom: true,
      padding: { top: 24, bottom: 88, left: 12, right: 12 },
      bgOpacity: 0.92,
      showHideAnimationType: 'zoom',
    });

    // v5 的 itemData 過濾器第二個參數是 index（不是元素）；
    // 需要讀取 data-* 必須用 domItemData 過濾器。
    lb.addFilter('domItemData', (data, element, linkEl) => {
      const el = (linkEl || element) as HTMLElement | undefined;
      if (el?.dataset?.pswpType === 'html') {
        return {
          ...data,
          html: buildVideoHtml(el.dataset.videoSrc || ''),
          type: 'html',
          width: VIDEO_WIDTH,
          height: VIDEO_HEIGHT,
        };
      }
      return data;
    });

    // v5 移除了內置全屏按鈕，這裡手動註冊一個。
    lb.on('uiRegister', () => {
      const pswp = lb.pswp;
      if (!pswp) return;
      pswp.ui?.registerElement({
        name: 'fullscreen',
        order: 9,
        isButton: true,
        ariaLabel: '全屏',
        html:
          '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>',
        onClick: () => {
          const el = pswp.element;
          if (!el) return;
          if (document.fullscreenElement) {
            void document.exitFullscreen?.();
          } else {
            void el.requestFullscreen?.();
          }
        },
      });
    });

    // 必須在 lb.init() 之前註冊插件
    new PhotoSwipeThumbs(lb);
    lightbox.value = lb;
  }

  /** 在網格 DOM 就緒後綁定點擊事件；可重複調用（冪等）。 */
  function init(): void {
    if (disposed) return;
    createLightbox();
    if (!initialized && lightbox.value) {
      lightbox.value.init();
      initialized = true;
    }
  }

  /** 手動從指定下標打開（視頻項右上角放大按鈕使用）。 */
  function openAt(index: number): void {
    init();
    lightbox.value?.loadAndOpen(index);
  }

  onMounted(() => {
    createLightbox();
    // keep-alive 復用等場景下網格可能已存在，直接完成初始化
    if (document.querySelector(GALLERY_SELECTOR)) init();
  });

  onBeforeUnmount(() => {
    disposed = true;
    lightbox.value?.destroy();
    lightbox.value = null;
    initialized = false;
  });

  return { init, openAt, lightbox };
}
