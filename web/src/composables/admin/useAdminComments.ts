import { adminDeleteComment, adminToggleComment } from '../../api';
import type { Comment } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { comments, notes, refresh } from './useAdminData';

function noteTitleOf(noteId: string): string {
  return notes.value.find((n) => n.id === noteId)?.title ?? noteId;
}

async function toggleComment(c: Comment) {
  try {
    await adminToggleComment(c.id, !c.visible);
    await refresh('comments');
  } catch {
    showToast('操作失败');
  }
}

async function removeComment(c: Comment) {
  if (!(await confirmNow({ title: '删除评论', message: `确定删除「${c.name}」的这条评论？`, danger: true }))) return;
  try {
    await adminDeleteComment(c.id);
    await refresh('comments');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminComments() {
  return { comments, noteTitleOf, toggleComment, removeComment };
}
