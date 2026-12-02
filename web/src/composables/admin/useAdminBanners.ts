import { ref } from 'vue';
import {
  adminCreateBanner,
  adminDeleteBanner,
  adminPatchBanner,
  adminUpdateBanner,
  adminUploadBannerVideo,
  adminUploadImage,
  type Banner,
} from '../../api';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { banners, refresh } from './useAdminData';

/* 模块级单例：表单草稿在切换页面后保留 */
const bannerFormOpen = ref(false);
const bannerEditingId = ref('');
const bannerForm = ref<Partial<Banner>>({});
const bannerErr = ref('');
const bannerLoading = ref(false);
const bannerVideoUploading = ref(false);

function defaultBannerForm(): Partial<Banner> {
  return {
    title: '',
    subtitle: '',
    desc: '',
    to: '/',
    image: '',
    video: '',
    gradient: 'from-cyan-700 via-sky-800 to-blue-900',
    kind: 'custom',
    sort: 0,
    visible: true,
    showKind: true,
    showTitle: true,
    showSubtitle: true,
    showDesc: false,
    titleSize: 48,
    titleWeight: 'bold',
    titleColor: '#ffffff',
    subtitleSize: 16,
    subtitleColor: 'rgba(255,255,255,0.85)',
    descSize: 14,
    descColor: 'rgba(255,255,255,0.75)',
    textPosition: 'left',
    textAlign: 'left',
    textOffsetY: 0,
  };
}

function openBannerForm(b?: Banner) {
  bannerErr.value = '';
  if (b) {
    bannerEditingId.value = b.id;
    bannerForm.value = { ...b };
  } else {
    bannerEditingId.value = '';
    bannerForm.value = defaultBannerForm();
  }
  bannerFormOpen.value = true;
}

async function saveBanner() {
  bannerErr.value = '';
  // 标题允许为空（纯图/视频轮播场景）；副标题/描述同样可空。
  bannerLoading.value = true;
  try {
    if (bannerEditingId.value) {
      await adminUpdateBanner(bannerEditingId.value, bannerForm.value);
    } else {
      await adminCreateBanner(bannerForm.value);
    }
    bannerFormOpen.value = false;
    await refresh('banners');
    showToast('已保存');
  } catch (e: any) {
    bannerErr.value = e?.response?.data?.error || '保存失败';
  } finally {
    bannerLoading.value = false;
  }
}

async function toggleBannerVisible(b: Banner) {
  try {
    await adminPatchBanner(b.id, { visible: !b.visible });
    await refresh('banners');
  } catch {
    showToast('操作失败');
  }
}

async function removeBanner(b: Banner) {
  if (!(await confirmNow({ title: '删除轮播项', message: `确定删除「${b.title}」？`, danger: true }))) return;
  try {
    await adminDeleteBanner(b.id);
    await refresh('banners');
    showToast('已删除');
  } catch {
    showToast('删除失败');
  }
}

async function handleBannerImageUpload(file: File) {
  try {
    const { url } = await adminUploadImage(file);
    bannerForm.value.image = url;
  } catch {
    showToast('上传失败');
  }
}

/** 上传轮播背景视频（mp4/webm/mov，≤50MB）。存在视频时前台优先用视频做底图。 */
async function handleBannerVideoUpload(file: File) {
  if (bannerVideoUploading.value) return;
  bannerVideoUploading.value = true;
  try {
    const { url } = await adminUploadBannerVideo(file);
    bannerForm.value.video = url;
    showToast('视频上传成功');
  } catch (e: any) {
    showToast(e?.response?.data?.error || '视频上传失败');
  } finally {
    bannerVideoUploading.value = false;
  }
}

export function useAdminBanners() {
  return {
    banners,
    bannerFormOpen,
    bannerEditingId,
    bannerForm,
    bannerErr,
    bannerLoading,
    bannerVideoUploading,
    defaultBannerForm,
    openBannerForm,
    saveBanner,
    toggleBannerVisible,
    removeBanner,
    handleBannerImageUpload,
    handleBannerVideoUpload,
  };
}
