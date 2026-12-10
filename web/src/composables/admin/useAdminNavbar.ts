import { ref } from 'vue';
import { adminUploadImage } from '../../api';
import { showToast } from './adminToast';
import { useAdminSettings } from './useAdminSettings';
import { useSettings } from '../useSettings';

/* 模块级单例：草稿在切换页面后保留；不再 watch tab，由页面 onMounted 主动加载 */
interface NavEditItem {
  to: string;
  label: string;
  icon: string;
  hidden?: boolean;
}

const navDraft = ref<NavEditItem[]>([]);
const navDraftLoaded = ref(false);

/** 前台导航显示以「页面管理」的 enabled 为唯一数据源；本页开关就是它的代理。
 *  没有对应 adminPageLink 的项（如自定义外链）才回退到 navItems.hidden。 */
function resolveVisible(n: { to: string; hidden?: boolean }, links: { path: string; enabled: boolean }[]): boolean {
  const hit = links.find((l) => l.path === n.to);
  return hit ? hit.enabled !== false : !n.hidden;
}

function loadNavDraft() {
  const { navItems } = useAdminSettings();
  const links = useSettings().adminPageLinks.value;
  navDraft.value = navItems.value.map((n) => ({
    ...n,
    icon: (n as any).icon || '',
    hidden: !resolveVisible(n, links),
  }));
  navDraftLoaded.value = true;
}

function navMove(from: number, dir: -1 | 1) {
  const to = from + dir;
  if (to < 0 || to >= navDraft.value.length) return;
  const arr = navDraft.value;
  [arr[from], arr[to]] = [arr[to], arr[from]];
  navDraft.value = [...arr];
}

function navAdd() {
  navDraft.value.push({ to: '/', label: '', icon: '' });
}

function navRemove(i: number) {
  navDraft.value.splice(i, 1);
}

async function handleNavIconUpload(i: number, file?: File) {
  if (!file) return;
  try {
    const { url } = await adminUploadImage(file);
    navDraft.value[i].icon = url;
  } catch {
    showToast('上传失败');
  }
}

async function saveNavDraft() {
  const { updateSettings } = useAdminSettings();
  const settings = useSettings();
  const cleaned = navDraft.value
    .map((n) => ({ to: n.to.trim(), label: n.label.trim(), icon: n.icon?.trim() || '', hidden: !!n.hidden }))
    .filter((n) => n.to && n.label)
    .slice(0, 30);
  if (!cleaned.length) {
    showToast('至少保留一项');
    return;
  }
  try {
    // 本页开关 = 页面管理的「启用」：按 path 把开关状态写回 adminPageLinks.enabled。
    // 只更新 navDraft 里出现的 path，不动其余页面（未登记在本页开关里的项保持原样）。
    const visibleByPath = new Map(cleaned.map((n) => [n.to, !n.hidden] as const));
    const links = settings.adminPageLinks.value.map((l) =>
      visibleByPath.has(l.path) ? { ...l, enabled: visibleByPath.get(l.path)! } : { ...l },
    );
    await updateSettings({ navItems: cleaned, adminPageLinks: links });
    showToast('导航栏已更新，前台即时生效');
  } catch {
    showToast('保存失败');
  }
}

export function useAdminNavbar() {
  return {
    navDraft,
    navDraftLoaded,
    loadNavDraft,
    navMove,
    navAdd,
    navRemove,
    handleNavIconUpload,
    saveNavDraft,
  };
}
