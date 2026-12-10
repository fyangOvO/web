import type Hls from 'hls.js';
import { ref, shallowRef } from 'vue';

export interface LiveLevel {
  index: number;
  /** 上游 NAME，例如 source / 960p60 / 960p / 480p / 240p */
  name: string;
  height: number;
  bitrate: number;
}

const VOLUME_KEY = 'live:volume';
const MUTED_KEY = 'live:muted';

/** 直播流該用的 hls.js 參數：低延遲、追直播邊緣，而不是當點播緩衝整段 */
function liveConfig() {
  return {
    enableWorker: true,
    lowLatencyMode: true,
    backBufferLength: 30,
    maxBufferLength: 20,
    liveSyncDurationCount: 3,
    liveMaxLatencyDurationCount: 10,
    maxLiveSyncPlaybackRate: 1.5,
  };
}

/**
 * 直播播放器：清晰度熱切換 + 線路熱切換，兩者都不斷流。
 *
 * 兩者的做法不同，因為成本完全不同：
 * - 清晰度：上游的 master playlist 裡本來就含全部檔位，所以只要在**同一個 hls 實例**上換 level，
 *   不重載清單、不換 video 元素，畫面完全不斷。這是真正意義上的無縫。
 * - 線路：換的是 CDN 域名，等於另一個流，必須新建實例。做法是在背景把新流跑到「playing」，
 *   再淡入接管、拆掉舊的；失敗就丟掉新的、保留舊畫面。
 */
export function useLivePlayer() {
  const levels = ref<LiveLevel[]>([]);
  const currentLevel = ref(-1); // -1 = 自動
  const loading = ref(false);
  const error = ref('');
  /** 流播完了。來源站對未登入訪客只發一小段廣告/預告，清單帶 ENDLIST，播完就會停在這裡 */
  const ended = ref(false);
  const muted = ref(readMuted());
  const volume = ref(readVolume());

  let hls: InstanceType<typeof Hls> | null = null;
  let video: HTMLVideoElement | null = null;
  let container: HTMLElement | null = null;
  let HlsCtor: typeof Hls | null = null;
  let switching = false;

  const videoRef = shallowRef<HTMLVideoElement | null>(null);

  function readVolume(): number {
    const raw = Number(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : 0.8;
  }

  function readMuted(): boolean {
    // 預設帶聲：只有使用者明確關過才靜音
    return localStorage.getItem(MUTED_KEY) === '1';
  }

  async function ensureHls() {
    if (!HlsCtor) {
      const mod = await import('hls.js');
      HlsCtor = mod.default;
    }
    return HlsCtor;
  }

  function syncVolume(el: HTMLVideoElement) {
    el.volume = volume.value;
    el.muted = muted.value;
  }

  function bindVideo(el: HTMLVideoElement) {
    video = el;
    videoRef.value = el;
    syncVolume(el);
    el.addEventListener('volumechange', () => {
      muted.value = el.muted;
      // 靜音時 volume 仍會保留，只在有聲時記錄，避免記成 0
      if (!el.muted) volume.value = el.volume;
      localStorage.setItem(MUTED_KEY, el.muted ? '1' : '0');
      localStorage.setItem(VOLUME_KEY, String(el.volume));
    });
  }

  function readLevels(instance: InstanceType<typeof Hls>) {
    const list: LiveLevel[] = [];
    const raw = instance.levels || [];
    for (let i = 0; i < raw.length; i++) {
      const lv = raw[i] as { height?: number; bitrate?: number; name?: string; attrs?: Record<string, unknown> };
      const attrs = lv.attrs || {};
      let height = Number(lv.height) || 0;
      if (!height && typeof attrs.RESOLUTION === 'string') {
        height = Number(String(attrs.RESOLUTION).split('x')[1]) || 0;
      }
      list.push({
        index: i,
        name: String(lv.name || attrs.NAME || (height ? `${height}p` : `檔位 ${i + 1}`)),
        height,
        bitrate: Number(lv.bitrate) || 0,
      });
    }
    levels.value = list;
  }

  /** 把選定的檔位套到指定實例上；-1 代表交還自動 */
  function applyLevel(instance: InstanceType<typeof Hls> | null, level: number) {
    if (!instance) return;
    try {
      if (level < 0) {
        instance.nextLevel = -1;
        instance.autoLevelCapping = -1;
        return;
      }
      // 先封頂再指定：只設 nextLevel 的話，自動模式會在下個片段把手動選擇搶回去
      instance.autoLevelCapping = level;
      instance.nextLevel = level;
    } catch { /* 清單尚未就緒時忽略，MANIFEST_PARSED 後會再套一次 */ }
  }

  function destroy() {
    try { hls?.destroy(); } catch { /* 實例可能已失效 */ }
    hls = null;
    levels.value = [];
    currentLevel.value = -1;
    ended.value = false;
    video = null;
    videoRef.value = null;
  }

  /**
   * 綁定一條線路並起播。
   * @param onFatal 致命錯誤回調
   */
  async function play(el: HTMLVideoElement, src: string, onFatal?: (msg: string) => void): Promise<void> {
    destroy();
    loading.value = true;
    error.value = '';
    ended.value = false;
    bindVideo(el);
    container = el.parentElement;

    const Ctor = await ensureHls();
    const isHls = /\.m3u8(?:[?#]|$)/i.test(src);

    if (!isHls) {
      el.src = src;
      el.load();
      void el.play().catch(() => {});
      loading.value = false;
      return;
    }

    // Safari 原生就能播 HLS，交給系統解碼更省電；缺點是拿不到 level 清單
    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = src;
      el.load();
      void el.play().catch(() => {});
      loading.value = false;
      return;
    }

    if (!Ctor.isSupported()) {
      error.value = '目前瀏覽器不支援 HLS 播放';
      loading.value = false;
      return;
    }

    const instance = new Ctor(liveConfig());
    hls = instance;
    instance.loadSource(src);
    instance.attachMedia(el);

    instance.on(Ctor.Events.MANIFEST_PARSED, () => {
      readLevels(instance);
      applyLevel(instance, currentLevel.value);
      void el.play().catch(() => {});
    });
    instance.on(Ctor.Events.LEVEL_SWITCHED, () => {
      // 自動模式下把目前實際檔位反映到 UI，讓使用者知道現在播的是哪一檔
      if (currentLevel.value < 0 && instance.currentLevel >= 0) {
        currentLevel.value = -1;
      }
    });
    instance.on(Ctor.Events.ERROR, (_evt, data) => {
      if (!data?.fatal) return;
      switch (data.type) {
        case Ctor.ErrorTypes.NETWORK_ERROR:
          instance.startLoad();
          break;
        case Ctor.ErrorTypes.MEDIA_ERROR:
          instance.recoverMediaError();
          break;
        default:
          error.value = '直播流載入失敗，可換條線路再試';
          loading.value = false;
          onFatal?.(error.value);
          break;
      }
    });

    el.addEventListener('playing', () => { loading.value = false; }, { once: true });
    // 直播流正常不會「播完」；真的 ended 就代表這條流是有限長度的預告片
    el.addEventListener('ended', () => {
      loading.value = false;
      ended.value = true;
    });
  }

  /** 熱切換清晰度：同一個實例換 level，不重載、不中斷 */
  function setLevel(level: number) {
    currentLevel.value = level;
    applyLevel(hls, level);
  }

  /** 目前實際在播的檔位（自動模式下由 hls.js 決定） */
  function activeLevel(): LiveLevel | null {
    if (!hls || hls.currentLevel < 0) return null;
    return levels.value.find((l) => l.index === hls!.currentLevel) ?? null;
  }

  /**
   * 熱切換線路：背景把新流跑到可播，再淡入接管。
   * 失敗時保留原本畫面，回傳 false 讓呼叫端提示。
   */
  async function switchLine(src: string): Promise<boolean> {
    if (!video || !container || switching) return false;
    if (!/\.m3u8(?:[?#]|$)/i.test(src)) return false;

    const Ctor = await ensureHls();
    if (!Ctor.isSupported()) return false;

    switching = true;
    ended.value = false;
    const old = video;
    const oldHls = hls;
    const level = currentLevel.value;

    const next = document.createElement('video');
    next.playsInline = true;
    next.autoplay = false;
    next.preload = 'auto';
    next.muted = true; // 預載期間靜音，避免兩路聲音重疊
    next.setAttribute('playsinline', '');
    next.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;' +
      'opacity:0;transition:opacity .3s;z-index:20;';
    container.appendChild(next);

    let done = false;

    const abort = () => {
      if (done) return;
      done = true;
      switching = false;
      try { next.remove(); } catch { /* 可能已被移除 */ }
      return false;
    };

    return new Promise<boolean>((resolve) => {
      const finish = () => {
        if (done) return;
        done = true;

        // 對齊直播邊緣，否則新流會從很舊的位置開始播
        try {
          const target = instance.liveSyncPosition;
          if (target != null && Math.abs(next.currentTime - target) > 0.6) next.currentTime = target;
        } catch { /* 拿不到位置就按預設 */ }

        // 音訊交接：沿用使用者的音量與靜音狀態
        next.volume = volume.value;
        next.muted = muted.value;
        next.style.opacity = '1';

        setTimeout(() => {
          try { oldHls?.destroy(); } catch { /* 已失效 */ }
          try { old.remove(); } catch { /* 已移除 */ }

          hls = instance;
          video = next;
          videoRef.value = next;
          bindVideo(next);
          next.addEventListener('ended', () => { ended.value = true; });
          readLevels(instance);
          applyLevel(instance, level);
          switching = false;
          resolve(true);
        }, 320);
      };

      const instance = new Ctor(liveConfig());
      instance.loadSource(src);
      instance.attachMedia(next);
      instance.on(Ctor.Events.MANIFEST_PARSED, () => {
        readLevels(instance);
        applyLevel(instance, level);
        void next.play().catch(() => { /* 自動播放可能被攔，等 playing 事件 */ });
      });
      instance.on(Ctor.Events.ERROR, (_evt, data) => {
        if (!data?.fatal) return;
        try { instance.destroy(); } catch { /* 已失效 */ }
        abort();
        resolve(false);
      });

      next.addEventListener('playing', finish, { once: true });

      // 9 秒還沒播起來就當失敗，別讓使用者卡在切換中
      setTimeout(() => {
        if (done) return;
        try { instance.destroy(); } catch { /* 已失效 */ }
        abort();
        resolve(false);
      }, 9000);
    });
  }

  function setMuted(next: boolean) {
    muted.value = next;
    if (video) video.muted = next;
    localStorage.setItem(MUTED_KEY, next ? '1' : '0');
  }

  function setVolume(next: number) {
    const v = Math.min(Math.max(next, 0), 1);
    volume.value = v;
    if (video) {
      video.volume = v;
      // 拖動音量條通常就是想聽聲音
      if (v > 0 && video.muted) setMuted(false);
    }
    localStorage.setItem(VOLUME_KEY, String(v));
  }

  function toggleMute() {
    setMuted(!muted.value);
  }

  return {
    levels,
    currentLevel,
    loading,
    error,
    ended,
    muted,
    volume,
    videoRef,
    play,
    destroy,
    setLevel,
    activeLevel,
    switchLine,
    setMuted,
    setVolume,
    toggleMute,
  };
}
