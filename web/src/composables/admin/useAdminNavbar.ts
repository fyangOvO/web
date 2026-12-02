import { ref } from 'vue';
import { adminUploadImage } from '../../api';
import { showToast } from './adminToast';
import { useAdminSettings } from './useAdminSettings';

/* 模块级单例：草稿在切换页面后保留；不再 watch tab，由页面 onMounted 主动加载 */
interface NavEditItem {
  to: string;
  label: string;
  icon: string;
  hidden?: boolean;
}

const navDraft = ref<NavEditItem[]>([]);
const navDraftLoaded = ref(false);

function loadNavDraft() {
  const { navItems } = useAdminSettings();
  navDraft.value = navItems.value.map((n) => ({ ...n, icon: (n as any).icon || '' }));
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
  const cleaned = navDraft.value
    .map((n) => ({ to: n.to.trim(), label: n.label.trim(), icon: n.icon?.trim() || '', hidden: !!n.hidden }))
    .filter((n) => n.to && n.label)
    .slice(0, 30);
  if (!cleaned.length) {
    showToast('至少保留一项');
    return;
  }
  try {
    await updateSettings({ navItems: cleaned });
    showToast('导航栏已更新，刷新前台即可看到效果');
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
