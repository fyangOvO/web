/**
 * photoswipe-thumbs-plugin@1.1.3 未隨包發布 TypeScript 類型聲明。
 * 此處僅聲明本項目用到的構造函數簽名。
 */
declare module 'photoswipe-thumbs-plugin' {
  export interface PhotoSwipeThumbsOptions {
    /** 縮略圖容器自定義 class，默認 pswp__thumbs */
    containerClassName?: string;
    /** 是否裁剪縮略圖，默認 true */
    thumbCropped?: boolean;
    [key: string]: unknown;
  }

  export default class PhotoSwipeThumbs {
    constructor(lightbox: unknown, options?: PhotoSwipeThumbsOptions);
    destroy(): void;
  }
}
