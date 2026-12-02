import { ref, watch } from 'vue';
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
import { DEFAULT_ALBUM_LAYOUT, useSettings } from '../useSettings';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { albumCategories, refresh } from './useAdminData';

const { albumLayout, updateSettings } = useSettings();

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

/** 相冊牆擺放風格 */
const WALL_LAYOUT_OPTIONS: { value: AlbumLayout['wall']['layout']; label: string; desc: string }[] = [
  { value: 'grid', label: '整齊網格', desc: '等高卡片整齊對齊，最規整' },
  { value: 'masonry', label: '瀑布流', desc: '卡片高度隨封面比例變化，錯落自然' },
  { value: 'tilt', label: '錯落貼牆', desc: '網格基礎上加輕微旋轉，像貼在牆上' },
];

/** 相冊內照片擺放風格 */
const PHOTO_LAYOUT_OPTIONS: { value: AlbumLayout['photos']['layout']; label: string; desc: string }[] = [
  { value: 'masonry', label: '瀑布流', desc: '保留原圖比例，錯落排布' },
  { value: 'grid', label: '等寬網格', desc: '等寬排列，可統一裁剪比例' },
];

const WALL_COL_OPTIONS: { value: AlbumLayout['wall']['columns']; label: string }[] = [
  { value: 'auto', label: '自適應' },
  { value: 2, label: '2 列' },
  { value: 3, label: '3 列' },
  { value: 4, label: '4 列' },
  { value: 5, label: '5 列' },
];

const PHOTO_COL_OPTIONS: { value: AlbumLayout['photos']['columns']; label: string }[] = [
  { value: 'auto', label: '自適應' },
  { value: 2, label: '2 列' },
  { value: 3, label: '3 列' },
  { value: 4, label: '4 列' },
  { value: 5, label: '5 列' },
  { value: 6, label: '6 列' },
];

const WALL_SIZE_OPTIONS: { value: AlbumLayout['wall']['size']; label: string }[] = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
];

const PHOTO_GAP_OPTIONS: { value: AlbumLayout['photos']['gap']; label: string }[] = [
  { value: 'sm', label: '緊湊' },
  { value: 'md', label: '適中' },
  { value: 'lg', label: '寬鬆' },
];

const PHOTO_RATIO_OPTIONS: { value: AlbumLayout['photos']['ratio']; label: string }[] = [
  { value: 'original', label: '原始比例' },
  { value: 'square', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
];

/** 分段按鈕的選中 / 未選中樣式 */
function segClass(active: boolean) {
  return active
    ? 'border-transparent text-white shadow-sm'
    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300';
}
function segStyle(active: boolean) {
  return active ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' } : undefined;
}

/** 表單副本：改動先存本地，點「保存配置」才寫回後台 */
const albumLayoutForm = ref<AlbumLayout>({
  wall: { ...DEFAULT_ALBUM_LAYOUT.wall },
  photos: { ...DEFAULT_ALBUM_LAYOUT.photos },
});

const albumLayoutSaving = ref(false);

/** 設定載入或保存後同步到表單；watch 只建立一次 */
let albumLayoutWatched = false;

async function saveAlbumLayout() {
  if (albumLayoutSaving.value) return;
  albumLayoutSaving.value = true;
  try {
    await updateSettings({ albumLayout: albumLayoutForm.value });
    showToast('版面配置已保存，重新整理前台即可看到效果');
  } catch {
    showToast('保存失敗，請重試');
  } finally {
    albumLayoutSaving.value = false;
  }
}

function resetAlbumLayout() {
  albumLayoutForm.value = {
    wall: { ...DEFAULT_ALBUM_LAYOUT.wall },
    photos: { ...DEFAULT_ALBUM_LAYOUT.photos },
  };
}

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
      }
    : { title: '', cover: '', desc: '', sort: 0, password: '', passwordConfirm: '', clearPassword: false };
  albumFormOpen.value = true;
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
  if (!albumLayoutWatched) {
    watch(
      () => albumLayout.value,
      (v) => {
        albumLayoutForm.value = { wall: { ...v.wall }, photos: { ...v.photos } };
      },
      { immediate: true },
    );
    albumLayoutWatched = true;
  }

  return {
    albumCategories,
    albumPhotos,
    albumUploading,
    albumDragActive,
    albumUploadCatId,
    albumCurrentCat,
    WALL_LAYOUT_OPTIONS,
    PHOTO_LAYOUT_OPTIONS,
    WALL_COL_OPTIONS,
    PHOTO_COL_OPTIONS,
    WALL_SIZE_OPTIONS,
    PHOTO_GAP_OPTIONS,
    PHOTO_RATIO_OPTIONS,
    segClass,
    segStyle,
    albumLayoutForm,
    albumLayoutSaving,
    saveAlbumLayout,
    resetAlbumLayout,
    albumEditingCat,
    albumFormOpen,
    albumForm,
    albumPhotoFormOpen,
    albumPhotoForm,
    openAlbumCatForm,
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
