import { adminDeleteContact, adminMarkContactRead } from '../../api';
import type { ContactMessage } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { contacts, refresh } from './useAdminData';

async function markContactRead(c: ContactMessage) {
  try {
    await adminMarkContactRead(c.id, true);
    await refresh('contacts');
  } catch {
    showToast('操作失败');
  }
}

async function removeContact(c: ContactMessage) {
  if (!(await confirmNow({ title: '删除来信', message: `确定删除「${c.name}」的来信？`, danger: true }))) return;
  try {
    await adminDeleteContact(c.id);
    await refresh('contacts');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminContacts() {
  return { contacts, markContactRead, removeContact };
}
