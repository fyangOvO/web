import { ref } from 'vue';
import type { AlbumLayout } from '../../api';
import {
  adminCreateAlbumCategory,
  adminDeleteAlbumCategory,
  adminDeleteAlbumPhoto,
  adminGetAlbumPhotos,
  adminUpdateAlbumCategory,
  adminUpdateAlbumPhoto,
  adminUploadAlbumPhotos,
  type AlbumCategory,
  type AlbumPhoto,
} from '../../api/album';
import { useSettings } from '../useSettings';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { albumCategories, refresh } from './useAdminData';

const { albumLayout } = useSettings();

/* 模块级单例：分类/照片/表单草稿在切换页面后保留 */
const albumPhotos = ref<AlbumPhoto[]>([]);
const albumEditingCat = ref<AlbumCategory | null>(null);
const albumFormOpen = ref(false);
const albumForm = ref({
  title: '',
  cover: '',
  desc: '',
  sort: 0,
  password: '',
  passwordConfirm: '',
  clearPassword: false,
  /** 分類級獨立版面配置；null 表示跟隨全局配置 */
  layout: null as AlbumLayout | null,
});
const albumUploading = ref(false);
const albumDragActive = ref(false);
const albumUploadCatId = ref('');
const albumCurrentCat = ref<AlbumCategory | null>(null);
const albumPhotoFormOpen = ref(false);
const albumPhotoForm = ref<{ id: string; caption: string; categoryId: string; sort: number }>({
  id: '',
  caption: '',
  categoryId: '',
  sort: 0,
});

/* ---------------- 相册分类 / 照片 ---------------- */

async function loadAlbum() {
  await refresh('albumCategories');
}

function openAlbumCatForm(cat?: AlbumCategory) {
  albumEditingCat.value = cat ?? null;
  albumForm.value = cat
    ? {
        title: cat.title,
        cover: cat.cover,
        desc: cat.desc,
        sort: cat.sort,
        password: '',
        passwordConfirm: '',
        clearPassword: false,
        // 深拷貝避免編輯彈窗直接修改到列表中的分類物件
        layout: cat.layout ? JSON.parse(JSON.stringify(cat.layout)) : null,
      }
    : {
        title: '',
        cover: '',
        desc: '',
        sort: 0,
        password: '',
        passwordConfirm: '',
        clearPassword: false,
        layout: null,
      };
  albumFormOpen.value = true;
}

/** 分類「使用獨立版面配置」開關：開啟時以當前全局配置為初值，關閉時提交 null 清除。 */
function onCategoryLayoutToggle(enabled: boolean) {
  albumForm.value.layout = enabled
    ? {
        wall: { ...albumLayout.value.wall },
        photos: { ...albumLayout.value.photos },
      }
    : null;
}

async function saveAlbumCategory() {
  if (!albumForm.value.title.trim()) {
    showToast('标题不能为空');
    return;
  }
  try {
    if (albumEditingCat.value) {
      await adminUpdateAlbumCategory(albumEditingCat.value.id, albumForm.value);
      showToast('已更新');
    } else {
      await adminCreateAlbumCategory(albumForm.value);
      showToast('已创建');
    }
    albumFormOpen.value = false;
    await loadAlbum();
  } catch {
    showToast('保存失败');
  }
}

async function removeAlbumCategory(cat: AlbumCategory) {
  if (
    !(await confirmNow({
      title: '删除相册分类',
      message: `确定删除相册分类「${cat.title}」？该分类下所有照片也会被删除。`,
      danger: true,
    }))
  )
    return;
  try {
    await adminDeleteAlbumCategory(cat.id);
    if (albumCurrentCat.value?.id === cat.id) {
      albumCurrentCat.value = null;
      albumPhotos.value = [];
    }
    await loadAlbum();
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

function openAlbumPhotos(cat: AlbumCategory) {
  albumCurrentCat.value = cat;
  adminGetAlbumPhotos(cat.id)
    .then((data) => {
      albumPhotos.value = Array.isArray(data) ? data : [];
    })
    .catch(() => {
      albumPhotos.value = [];
    });
}

async function uploadAlbumPhotos(files: FileList | null) {
  if (!files || !files.length) return;
  if (!albumUploadCatId.value) {
    showToast('请先选择相册分类');
    return;
  }
  albumUploading.value = true;
  try {
    const uploaded = await adminUploadAlbumPhotos(albumUploadCatId.value, Array.from(files));
    showToast(`已上传 ${uploaded.length} 张`);
    // 如果当前正在查看该分类，刷新照片列表
    if (albumCurrentCat.value?.id === albumUploadCatId.value) {
      await openAlbumPhotos(albumCurrentCat.value);
    }
  } catch (e: any) {
    showToast(e?.response?.data?.error || '上传失败');
  } finally {
    albumUploading.value = false;
  }
}

function onAlbumDragEnter(e: DragEvent) {
  if (!albumCurrentCat.value) return;
  e.preventDefault();
  e.stopPropagation();
  albumDragActive.value = true;
}

function onAlbumDragLeave(e: DragEvent) {
  e.preventDefault();
  e.stopPropagation();
  // 只有真正离开容器才清除（子元素 dragleave 不触发）
  if (e.currentTarget === e.target) {
    albumDragActive.value = false;
  }
}

async function onAlbumDrop(e: DragEvent) {
  e.preventDefault();
  e.stopPropagation();
  albumDragActive.value = false;
  if (!albumCurrentCat.value) return;
  const files = e.dataTransfer?.files;
  if (!files || !files.length) return;
  albumUploadCatId.value = albumCurrentCat.value.id;
  await uploadAlbumPhotos(files);
}

function openPhotoForm(p: AlbumPhoto) {
  albumPhotoForm.value = { id: p.id, caption: p.caption, categoryId: p.categoryId, sort: p.sort };
  albumPhotoFormOpen.value = true;
}

async function savePhotoForm() {
  try {
    await adminUpdateAlbumPhoto(albumPhotoForm.value.id, {
      caption: albumPhotoForm.value.caption,
      categoryId: albumPhotoForm.value.categoryId,
      sort: Number(albumPhotoForm.value.sort) || 0,
    });
    albumPhotoFormOpen.value = false;
    if (albumCurrentCat.value) await openAlbumPhotos(albumCurrentCat.value);
    showToast('已更新');
  } catch {
    showToast('保存失败');
  }
}

async function removePhoto(p: AlbumPhoto) {
  if (!(await confirmNow({ title: '删除照片', message: '确定删除这张照片？', danger: true }))) return;
  try {
    await adminDeleteAlbumPhoto(p.id);
    if (albumCurrentCat.value) await openAlbumPhotos(albumCurrentCat.value);
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

function handleAlbumCoverUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showToast('图片不能超过 2MB');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    albumForm.value.cover = String(reader.result || '');
  };
  reader.readAsDataURL(file);
  input.value = '';
}

export function useAdminAlbum() {
  return {
    albumCategories,
    albumPhotos,
    albumUploading,
    albumDragActive,
    albumUploadCatId,
    albumCurrentCat,
    albumEditingCat,
    albumFormOpen,
    albumForm,
    albumPhotoFormOpen,
    albumPhotoForm,
    openAlbumCatForm,
    onCategoryLayoutToggle,
    saveAlbumCategory,
    removeAlbumCategory,
    openAlbumPhotos,
    uploadAlbumPhotos,
    onAlbumDragEnter,
    onAlbumDragLeave,
    onAlbumDrop,
    openPhotoForm,
    savePhotoForm,
    removePhoto,
    handleAlbumCoverUpload,
  };
}
