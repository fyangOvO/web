import { ref } from 'vue';
import {
  adminCreateFriendLink,
  adminDeleteFriendLink,
  adminUpdateFriendLink,
} from '../../api';
import type { FriendLink } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { friendLinks, refresh } from './useAdminData';

/* 模块级单例：离开页面再回来时表单草稿保留 */
const friendForm = ref({ name: '', url: '', desc: '' });
const friendFormOpen = ref(false);
const friendEditingId = ref('');
const friendErr = ref('');

function openFriendForm(l?: FriendLink) {
  friendErr.value = '';
  if (l) {
    friendEditingId.value = l.id ?? '';
    friendForm.value = { name: l.name, url: l.url, desc: l.desc ?? '' };
  } else {
    friendEditingId.value = '';
    friendForm.value = { name: '', url: '', desc: '' };
  }
  friendFormOpen.value = true;
}

async function saveFriendLink() {
  friendErr.value = '';
  if (!friendForm.value.name.trim() || !friendForm.value.url.trim()) {
    friendErr.value = '请填写名称与网址';
    return;
  }
  try {
    const payload = {
      name: friendForm.value.name.trim(),
      url: friendForm.value.url.trim(),
      desc: friendForm.value.desc.trim(),
    };
    if (friendEditingId.value) await adminUpdateFriendLink(friendEditingId.value, payload);
    else await adminCreateFriendLink(payload);
    friendFormOpen.value = false;
    await refresh('friendLinks');
    showToast('友链已保存');
  } catch (e: any) {
    friendErr.value = e?.response?.data?.error ?? '保存失败';
  }
}

async function toggleFriendLink(l: FriendLink) {
  try {
    await adminUpdateFriendLink(l.id!, { visible: !l.visible });
    await refresh('friendLinks');
  } catch {
    showToast('操作失败');
  }
}

async function removeFriendLink(l: FriendLink) {
  if (!(await confirmNow({ title: '删除友链', message: `确定删除友链「${l.name}」？`, danger: true }))) return;
  try {
    await adminDeleteFriendLink(l.id!);
    await refresh('friendLinks');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminFriendlinks() {
  return {
    friendLinks,
    friendForm,
    friendFormOpen,
    friendErr,
    openFriendForm,
    saveFriendLink,
    toggleFriendLink,
    removeFriendLink,
  };
}
