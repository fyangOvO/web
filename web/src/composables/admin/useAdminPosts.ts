import { computed, ref } from 'vue';
import { adminCreatePost, adminDeletePost, adminUpdatePost } from '../../api';
import type { Post } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { posts, refresh } from './useAdminData';

/* 模块级单例：离开页面再回来时筛选条件与编辑器草稿保留 */
const postFilter = ref<'all' | 'blog' | 'essay'>('all');
const postFilters = ['all', 'blog', 'essay'] as const;
const filteredPosts = computed(() =>
  postFilter.value === 'all'
    ? posts.value
    : posts.value.filter((p) => (p.category ?? 'blog') === postFilter.value),
);
const postEditor = ref<{ open: boolean; post: Post | null }>({ open: false, post: null });

async function savePost(payload: Partial<Post>) {
  try {
    if (payload.id) await adminUpdatePost(payload.id, payload);
    else await adminCreatePost(payload);
    postEditor.value = { open: false, post: null };
    await refresh('posts');
    showToast('文章已保存');
  } catch (e: any) {
    showToast(e?.response?.data?.error ?? '保存失败');
  }
}

async function removePost(p: Post) {
  if (!(await confirmNow({ title: '删除文章', message: `确定删除文章「${p.title}」？此操作不可恢复。`, danger: true })))
    return;
  try {
    await adminDeletePost(p.id);
    await refresh('posts');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminPosts() {
  return { posts, postFilter, postFilters, filteredPosts, postEditor, savePost, removePost };
}
