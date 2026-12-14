/**
 * 全站访客行为采集（无侵入式：全局注册，不改动任何业务页面代码）
 * - view：每次路由切换（首次进入也算一次）
 * - watch：进入内容详情页（视频播放 / 小说阅读 / 漫画动漫详情 / 短剧直播观看等）
 * - click：全站点击，节流上报（同 800ms 内只算一次，避免连点刷屏）
 * 上报走 sendBeacon / fetch keepalive，不阻塞页面、不影响跳转；IP 由服务端从请求读取。
 */
import type { Router } from 'vue-router';

type Action = 'view' | 'click' | 'watch';

const ENDPOINT = '/api/visitor/track';

/** 内容详情页路径：进入这些页面算一次「观看」 */
const WATCH_PATHS: RegExp[] = [
  /^\/video\/watch\//,
  /^\/novel\/read\//,
  /^\/novel\/source\/book/,
  /^\/manga\/read-online/,
  /^\/manga-online\//,
  /^\/anime\/watch\//,
  /^\/live\/watch\//,
  /^\/shortdrama\/watch\//,
  /^\/orange-drama\/watch\//,
  /^\/huangguo-drama\/watch\//,
];

function isWatchPath(path: string): boolean {
  return WATCH_PATHS.some((re) => re.test(path));
}

function send(action: Action, path: string) {
  const payload = JSON.stringify({ action, path });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(ENDPOINT, blob)) return;
    }
  } catch {
    /* sendBeacon 不可用时降级 fetch */
  }
  try {
    void fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => { /* 采集失败不影响用户 */ });
  } catch {
    /* 忽略 */
  }
}

let clickTimer = 0;
function onDocumentClick() {
  const now = Date.now();
  if (now - clickTimer < 800) return;
  clickTimer = now;
  send('click', location.pathname);
}

let inited = false;
/** 在 main.ts 挂载路由后调用一次 */
export function installVisitorTracking(router: Router) {
  if (inited) return;
  inited = true;

  // 首次进入：当前路由即一次浏览（afterEach 只管后续切换）
  send('view', location.pathname);
  if (isWatchPath(location.pathname)) send('watch', location.pathname);

  router.afterEach((to) => {
    const path = String(to.path || location.pathname);
    send('view', path);
    if (isWatchPath(path)) send('watch', path);
  });

  // 后台页面点击不计入（避免管理员操作污染数据）
  document.addEventListener('click', () => {
    if (location.pathname.startsWith('/admin')) return;
    onDocumentClick();
  }, { passive: true });
}
