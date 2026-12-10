import { reactive } from 'vue';
import type { RouteLocationNormalized } from 'vue-router';
import { useSettings } from './useSettings';
import type { AdminPageLink } from '../api';

/**
 * 前台页面进入拦截：后台「页面导航配置」里给某页打开「拦截」并设独立密码后，
 * 进入该页需先输入密码。验证通过的记录存 sessionStorage，本次会话内不再拦截。
 *
 * 这是自用站点的轻量访问控制（与相册的服务端校验不同定位），密码随站点设置下发，
 * 前端校验；不要把它当成高安全边界。
 */

/** 已解锁的页面 key 集合（sessionStorage，key 为 页面 key + 密码指纹） */
const UNLOCKED_KEY = 'page-guard-unlocked';
const unlocked = reactive<Set<string>>(new Set());

function loadUnlocked() {
  if (unlocked.size) return;
  try {
    const raw = sessionStorage.getItem(UNLOCKED_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.forEach((k) => typeof k === 'string' && unlocked.add(k));
    }
  } catch { /* 忽略损坏的缓存 */ }
}

function persistUnlocked() {
  try {
    sessionStorage.setItem(UNLOCKED_KEY, JSON.stringify([...unlocked]));
  } catch { /* 隐私模式下 sessionStorage 可能不可用 */ }
}

/** 把登记表的 path 模板（含 :id 动态段）编译成匹配正则 */
function pathPattern(pattern: string): RegExp {
  const escaped = pattern
    .split('/')
    .map((seg) => (seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${escaped}/?$`);
}

/** 按当前路由找命中的拦截配置（精确路径优先，动态路由兜底） */
function matchLockedLink(to: RouteLocationNormalized): AdminPageLink | null {
  const { adminPageLinks } = useSettings();
  const links = adminPageLinks.value || [];
  // 精确匹配优先
  const exact = links.find((l) => l.locked && l.path === to.path);
  if (exact) return exact;
  // 动态段匹配
  return links.find((l) => l.locked && l.path.includes(':') && pathPattern(l.path).test(to.path)) || null;
}

/** 解锁指纹：key + 密码，密码改了要重新验证 */
function fingerprint(link: AdminPageLink): string {
  return `${link.key}:${link.password || ''}`;
}

interface GuardState {
  visible: boolean;
  label: string;
  message: string;
  error: string;
  input: string;
}
const state = reactive<GuardState>({
  visible: false,
  label: '',
  message: '',
  error: '',
  input: '',
});
let resolver: ((ok: boolean) => void) | null = null;

function finish(ok: boolean) {
  if (!resolver) return;
  const done = resolver;
  resolver = null;
  state.visible = false;
  done(ok);
}

/** 密码正确才放行；错误时保持弹窗、提示重试 */
function submit() {
  if (!resolver || !currentLink) return;
  if (state.input !== (currentLink.password || '')) {
    state.error = '密码错误，请重试';
    state.input = '';
    return;
  }
  unlocked.add(fingerprint(currentLink));
  persistUnlocked();
  finish(true);
}

/** 用户主动放弃进入 */
function cancel() {
  finish(false);
}

let currentLink: AdminPageLink | null = null;

/** 路由守卫：需要拦截且未解锁时弹窗，await 用户输入结果 */
export async function guardPage(to: RouteLocationNormalized): Promise<boolean> {
  const { loaded, fetchSettings } = useSettings();
  if (!loaded.value) await fetchSettings();

  const link = matchLockedLink(to);
  if (!link) return true;

  loadUnlocked();
  if (unlocked.has(fingerprint(link))) return true;

  currentLink = link;
  state.label = link.label;
  state.message = `「${link.label}」需要密码才能进入`;
  state.input = '';
  state.error = '';
  state.visible = true;

  return new Promise<boolean>((resolve) => {
    resolver = resolve;
  });
}

export function usePageGuard() {
  return { state, submit, cancel, guardPage };
}
