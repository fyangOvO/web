import { adminDeleteMessage, adminToggleMessage } from '../../api';
import type { Message } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { messages, refresh } from './useAdminData';

async function toggleMessage(m: Message) {
  try {
    await adminToggleMessage(m.id, !m.visible);
    await refresh('messages');
  } catch {
    showToast('操作失败');
  }
}

async function removeMessage(m: Message) {
  if (!(await confirmNow({ title: '删除留言', message: `确定删除「${m.name}」的这条留言？`, danger: true }))) return;
  try {
    await adminDeleteMessage(m.id);
    await refresh('messages');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminMessages() {
  return { messages, toggleMessage, removeMessage };
}
