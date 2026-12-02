import { adminDeleteNote, adminToggleNote } from '../../api';
import type { Note } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { loading, notes, refresh } from './useAdminData';

async function toggleNote(n: Note) {
  try {
    await adminToggleNote(n.id, !n.visible);
    await refresh('notes');
  } catch {
    showToast('操作失败');
  }
}

async function removeNote(n: Note) {
  if (!(await confirmNow({ title: '删除图文', message: `确定删除图文「${n.title}」？此操作不可恢复。`, danger: true })))
    return;
  try {
    await adminDeleteNote(n.id);
    await refresh('notes');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminNotes() {
  return { loading, notes, toggleNote, removeNote };
}
