import { adminDeleteNote, adminToggleNote, adminReorderNotes, adminUpdateNote } from '../../api';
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

async function moveNote(index: number, delta: number) {
  const list = [...notes.value];
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  try {
    await adminReorderNotes(list.map((n, i) => ({ id: n.id, sort: i })));
    notes.value = list.map((n, i) => ({ ...n, sort: i }));
    showToast('顺序已保存');
  } catch {
    showToast('排序失败，请重试');
  }
}

async function saveNoteAuthor(n: Note, author: string) {
  const name = String(author || '').trim().slice(0, 20);
  if (n.author === name) return;
  try {
    const updated = await adminUpdateNote(n.id, { author: name });
    n.author = updated.author;
    showToast('作者已更新');
  } catch {
    showToast('保存失败，请重试');
  }
}

export function useAdminNotes() {
  return { loading, notes, toggleNote, removeNote, moveNote, saveNoteAuthor };
}
