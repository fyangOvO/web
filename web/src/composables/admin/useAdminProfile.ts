import { ref, watch } from 'vue';
import { adminUpdateProfile } from '../../api';
import { showToast } from './adminToast';
import { loadProfile, profile } from './useAdminData';

/* 模块级单例：资料表单草稿在切换页面后保留 */
const pf = ref({
  name: '',
  title: '',
  location: '',
  email: '',
  avatarText: '',
  avatar: '',
  bio: '',
  tagline: '',
  hobbies: '',
  socials: '',
  stats: '',
});

function splitLines(text: string) {
  return text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitComma(text: string) {
  return text
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function syncProfileForm() {
  const p = profile.value;
  if (!p) return;
  pf.value = {
    name: p.name,
    title: p.title,
    location: p.location,
    email: p.email,
    avatarText: p.avatarText,
    avatar: p.avatar || '',
    bio: (p.bio ?? []).join('\n'),
    tagline: (p.tagline ?? []).join('\n'),
    hobbies: (p.hobbies ?? []).join(', '),
    socials: (p.socials ?? []).map((s) => `${s.name}=${s.url}`).join('\n'),
    stats: (p.stats ?? []).map((s) => `${s.label}=${s.value}`).join('\n'),
  };
}

async function handleAvatarUpload(file: File) {
  if (!file.type.startsWith('image/')) {
    showToast('请上传图片文件');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast('图片不能超过 2MB');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    pf.value.avatar = reader.result as string;
  };
  reader.readAsDataURL(file);
}

async function saveProfile() {
  if (!pf.value.name.trim()) {
    showToast('姓名不能为空');
    return;
  }
  try {
    await adminUpdateProfile({
      name: pf.value.name.trim(),
      title: pf.value.title.trim(),
      location: pf.value.location.trim(),
      email: pf.value.email.trim(),
      avatarText: pf.value.avatarText.trim() || pf.value.name.trim().slice(0, 1),
      avatar: pf.value.avatar.trim(),
      bio: splitLines(pf.value.bio),
      tagline: splitLines(pf.value.tagline),
      hobbies: splitComma(pf.value.hobbies),
      socials: splitLines(pf.value.socials).map((line) => {
        const i = line.indexOf('=');
        return i > 0
          ? { name: line.slice(0, i).trim(), url: line.slice(i + 1).trim() }
          : { name: line, url: '#' };
      }),
      stats: splitLines(pf.value.stats).map((line) => {
        const i = line.indexOf('=');
        return i > 0
          ? { label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() }
          : { label: line, value: '0' };
      }),
    });
    await loadProfile();
    showToast('资料已保存');
  } catch (e: any) {
    showToast(e?.response?.data?.error ?? '保存失败');
  }
}

/** 资料同步 watch 只建立一次 */
let profileWatched = false;

export function useAdminProfile() {
  if (!profileWatched) {
    watch(profile, syncProfileForm, { immediate: true });
    profileWatched = true;
  }
  return { pf, handleAvatarUpload, saveProfile };
}
