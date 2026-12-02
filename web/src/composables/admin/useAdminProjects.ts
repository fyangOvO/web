import { ref } from 'vue';
import { adminCreateProject, adminDeleteProject, adminUpdateProject } from '../../api';
import type { Project } from '../../types';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { projects, refresh } from './useAdminData';

/* 模块级单例：离开页面再回来时编辑器草稿保留 */
const projectEditor = ref<{ open: boolean; project: Project | null }>({ open: false, project: null });

async function saveProject(payload: Partial<Project>) {
  try {
    if (payload.id) await adminUpdateProject(payload.id, payload);
    else await adminCreateProject(payload);
    projectEditor.value = { open: false, project: null };
    await refresh('projects');
    showToast('项目已保存');
  } catch (e: any) {
    showToast(e?.response?.data?.error ?? '保存失败');
  }
}

async function removeProject(p: Project) {
  if (!(await confirmNow({ title: '删除项目', message: `确定删除项目「${p.title}」？此操作不可恢复。`, danger: true })))
    return;
  try {
    await adminDeleteProject(p.id);
    await refresh('projects');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

export function useAdminProjects() {
  return { projects, projectEditor, saveProject, removeProject };
}
