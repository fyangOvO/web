import { computed, ref } from 'vue';
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios';

let pendingCount = 0;
const loading = ref(false);
let fetchInstalled = false;

function begin(): void {
  pendingCount += 1;
  loading.value = true;
}

function finish(): void {
  pendingCount = Math.max(0, pendingCount - 1);
  if (pendingCount === 0) loading.value = false;
}

export function useGlobalLoading() {
  return {
    loading: computed(() => loading.value),
  };
}

/**
 * 少量页面仍用原生 fetch 调 /api（首页轮播、搜索框等），这里统一纳入全局 loading。
 * 非 /api 请求不处理，避免影响播放器拉取 m3u8/媒体分片。
 */
export function installFetchLoading(): void {
  if (fetchInstalled || typeof window === 'undefined') return;
  fetchInstalled = true;

  const originalFetch = window.fetch;
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;

    if (!url.startsWith('/api/')) {
      return originalFetch.call(window, input, init);
    }

    begin();
    return originalFetch.call(window, input, init).then(
      (response) => {
        finish();
        return response;
      },
      (error: unknown) => {
        finish();
        throw error;
      },
    );
  }) as typeof window.fetch;
}

type TrackedConfig = InternalAxiosRequestConfig & { __globalLoadingTracked?: boolean };

/**
 * 给 axios 实例挂上全局 loading 计数。
 * 只作用在请求层，各页面与组件的业务逻辑完全不用改。
 */
export function attachGlobalLoading(instance: AxiosInstance): void {
  instance.interceptors.request.use(
    (config) => {
      const tracked = config as TrackedConfig;
      if (!tracked.__globalLoadingTracked) {
        tracked.__globalLoadingTracked = true;
        begin();
      }
      return config;
    },
    (error) => Promise.reject(error),
  );

  instance.interceptors.response.use(
    (response) => {
      const tracked = response.config as TrackedConfig;
      if (tracked.__globalLoadingTracked) {
        tracked.__globalLoadingTracked = false;
        finish();
      }
      return response;
    },
    (error) => {
      const tracked = (error as { config?: TrackedConfig } | undefined)?.config;
      if (tracked?.__globalLoadingTracked) {
        tracked.__globalLoadingTracked = false;
        finish();
      }
      return Promise.reject(error);
    },
  );
}
