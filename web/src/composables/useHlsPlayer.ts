import type Hls from 'hls.js';

/**
 * 統一的 HLS / 直鏈播放器綁定。
 *
 * 之前 HuangguoDramaView / OrangeDramaView / ShortDramaView / VideoWatchView 各自
 * 複製了一份 attachHls（連四個 CDN 輪詢都一模一樣）。這裡收斂成一份：
 * - hls.js 是本地依賴（package.json ^1.7.4），動態 import，不依賴外部 CDN
 * - m3u8 走 hls.js（Safari 等原生支援的瀏覽器由 canPlayType 判斷後直接給 src）
 * - mp4/webm 走原生 <video>
 */
export function useHlsPlayer() {
  let instance: InstanceType<typeof Hls> | null = null;

  function destroy() {
    instance?.destroy();
    instance = null;
  }

  /**
   * 把地址綁到 video 元素上。
   * @param onFatal 致命錯誤回調（例如 403、分片 404），由調用方決定提示文案
   * @returns 是否成功綁定（失敗時調用方通常會顯示錯誤）
   */
  async function attach(
    el: HTMLVideoElement,
    src: string,
    onFatal?: (message: string) => void,
  ): Promise<boolean> {
    destroy();
    el.removeAttribute('src');
    el.load();

    const isHls = /\.m3u8(?:[?#]|$)/i.test(src);
    if (!isHls) {
      el.src = src;
      el.load();
      return true;
    }

    /*
     * 判斷順序很重要：必須先試 hls.js，再退回原生。
     *
     * Chrome 對 `application/vnd.apple.mpegurl` 的 canPlayType 會回 "maybe"，
     * 但實際上它沒有 HLS 解碼能力 —— 先信 canPlayType 就會把地址直接塞給
     * <video src>，換來 MEDIA_ERR_SRC_NOT_SUPPORTED（error.code = 4），
     * 而且換線路時表現得像「這條線路壞了」。真正該用原生的是 iOS Safari /
     * 舊版 Safari，那裡 hls.js 的 isSupported() 會回 false。
     */
    try {
      const { default: HlsCtor } = await import('hls.js');
      if (!HlsCtor.isSupported()) {
        el.src = src;
        el.load();
        return true;
      }
      instance = new HlsCtor({ enableWorker: true, lowLatencyMode: false });
      instance.loadSource(src);
      instance.attachMedia(el);
      instance.on(HlsCtor.Events.ERROR, (_event, data) => {
        if (data?.fatal) {
          onFatal?.('HLS 片源載入失敗，請確認地址可公開訪問且未設防盜鏈');
          destroy();
        }
      });
      return true;
    } catch {
      el.src = src;
      el.load();
      return true;
    }
  }

  return { attach, destroy };
}
