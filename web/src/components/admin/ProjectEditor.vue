<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import type { Project } from '../../types';
import AppIcon from '../ui/AppIcon.vue';
import { GITHUB_URL } from '../../composables/useSocialLinks';
import { adminUploadImage, adminUploadNoteImages } from '../../api';
import { showToast } from '../../composables/admin/adminToast';

const props = defineProps<{ project: Project | null }>();
const emit = defineEmits<{ save: [payload: Partial<Project>]; cancel: [] }>();

/** 沒有上傳封面時的預設底色：全部由站點主題色變數派生，不寫死_hex */
const COVER_PRESETS = [
  { value: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))', label: '主题渐变' },
  { value: 'linear-gradient(90deg, var(--accent-1), var(--accent-2))', label: '主题 · 横向' },
  { value: 'linear-gradient(135deg, var(--accent-2), var(--accent-1))', label: '主题 · 反向' },
  { value: 'linear-gradient(160deg, rgba(var(--accent-1-rgb), 0.55), rgba(var(--accent-2-rgb), 0.95))', label: '主题 · 柔光' },
  { value: 'linear-gradient(135deg, rgba(var(--accent-1-rgb), 0.9), rgba(var(--accent-2-rgb), 0.55))', label: '主题 · 薄雾' },
];

const ICON_OPTIONS = [
  { value: 'code', label: '代码' },
  { value: 'layers', label: '层级' },
  { value: 'server', label: '服务器' },
  { value: 'pen', label: '写作' },
  { value: 'book', label: '书籍' },
  { value: 'box', label: '盒子' },
  { value: 'chart', label: '图表' },
  { value: 'grid', label: '网格' },
  { value: 'terminal', label: '终端' },
  { value: 'rocket', label: '火箭' },
  { value: 'home', label: '首页' },
  { value: 'camera', label: '相机' },
  { value: 'coffee', label: '咖啡' },
  { value: 'shield', label: '盾牌' },
];

const form = reactive({
  title: props.project?.title ?? '',
  desc: props.project?.desc ?? '',
  detailsText: (props.project?.details ?? []).join('\n'),
  galleryText: (props.project?.gallery ?? []).join('\n'),
  techText: (props.project?.tech ?? []).join(', '),
  tagsText: (props.project?.tags ?? []).join(', '),
  repo: props.project?.repo ?? GITHUB_URL,
  demo: props.project?.demo ?? '#',
  cover: props.project?.cover ?? '',
  gradient: props.project?.gradient ?? COVER_PRESETS[0].value,
  icon: props.project?.icon ?? 'code',
  featured: props.project?.featured ?? false,
});

/** 舊專案可能存著寫死色值的漸層；保留為「当前值」選項，不被下拉清空 */
const gradientOptions = computed(() => {
  if (form.gradient && !COVER_PRESETS.some((g) => g.value === form.gradient)) {
    return [{ value: form.gradient, label: '当前值（自定义）' }, ...COVER_PRESETS];
  }
  return COVER_PRESETS;
});

const coverUploading = ref(false);
const galleryUploading = ref(false);

async function onGalleryChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  if (!files.length) return;
  galleryUploading.value = true;
  try {
    const { urls } = await adminUploadNoteImages(files);
    const current = form.galleryText.trim() ? form.galleryText.split('\n').filter(Boolean) : [];
    form.galleryText = [...current, ...urls].slice(0, 9).join('\n');
    showToast(`已上传 ${urls.length} 张截图`);
  } catch {
    showToast('截图上传失败');
  } finally {
    galleryUploading.value = false;
    input.value = '';
  }
}

async function onCoverChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  coverUploading.value = true;
  try {
    const { url } = await adminUploadImage(file);
    form.cover = url;
    showToast('封面上传成功');
  } catch {
    showToast('封面上传失败');
  } finally {
    coverUploading.value = false;
    input.value = '';
  }
}

function save() {
  if (!form.title.trim()) return;
  emit('save', {
    id: props.project?.id,
    title: form.title.trim(),
    desc: form.desc.trim(),
    details: form.detailsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12),
    gallery: form.galleryText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 9),
    tech: form.techText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10),
    tags: form.tagsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6),
    repo: form.repo.trim(),
    demo: form.demo.trim(),
    cover: form.cover.trim(),
    gradient: form.gradient,
    icon: form.icon,
    featured: form.featured,
  });
}
</script>

<template>
  <div class="modal-backdrop fixed inset-0 z-50 overflow-y-auto p-4" @click.self="emit('cancel')">
    <div
      class="modal-surface mx-auto my-6 w-full max-w-2xl rounded-3xl p-6 shadow-2xl md:p-8"
      role="dialog"
      aria-label="编辑项目"
    >
      <div class="flex items-center justify-between border-b border-slate-200/70 pb-4 dark:border-slate-700/60">
        <h2 class="flex items-center gap-2 text-lg font-bold">
          <AppIcon :name="project ? 'pen' : 'plus'" class="size-5 text-[rgb(var(--accent-1-rgb))]" />
          {{ project ? '编辑项目' : '新增项目' }}
        </h2>
        <button
          type="button"
          class="grid size-9 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          aria-label="关闭"
          @click="emit('cancel')"
        >
          <AppIcon name="close" class="size-5" />
        </button>
      </div>

      <div class="mt-6 space-y-5">
        <div>
          <label class="mb-1.5 block text-sm font-medium">项目名称 *</label>
          <input
            v-model="form.title"
            type="text"
            maxlength="60"
            placeholder="项目名称"
            class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
          />
        </div>

        <div>
          <label class="mb-1.5 block text-sm font-medium">项目描述</label>
          <textarea
            v-model="form.desc"
            rows="3"
            maxlength="300"
            placeholder="一句话介绍项目"
            class="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
          />
        </div>

        <div>
          <label class="mb-1.5 block text-sm font-medium">图文详情要点（每行一条）</label>
          <textarea
            v-model="form.detailsText"
            rows="6"
            placeholder="核心玩法、实现规模、验证结果…"
            class="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
          />
        </div>

        <div>
          <div class="mb-1.5 flex items-center justify-between gap-3">
            <label class="text-sm font-medium">项目截图（每行一个图片地址）</label>
            <label
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg ui-bg-accent-soft ui-text-accent px-3 py-1.5 text-xs font-medium"
            >
              <AppIcon name="upload" class="size-3.5" />
              {{ galleryUploading ? '上传中…' : '上传截图' }}
              <input
                type="file"
                accept="image/*"
                multiple
                class="hidden"
                :disabled="galleryUploading"
                @change="onGalleryChange"
              />
            </label>
          </div>
          <textarea
            v-model="form.galleryText"
            rows="3"
            placeholder="/uploads/example.png"
            class="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
          />
        </div>

        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-sm font-medium">技术栈（逗号分隔）</label>
            <input
              v-model="form.techText"
              type="text"
              placeholder="Vue 3, TypeScript"
              class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-sm font-medium">标签（逗号分隔）</label>
            <input
              v-model="form.tagsText"
              type="text"
              placeholder="全栈, 开源"
              class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
            />
          </div>
        </div>

        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-sm font-medium">仓库链接</label>
            <input
              v-model="form.repo"
              type="url"
              class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-sm font-medium">演示链接</label>
            <input
              v-model="form.demo"
              type="url"
              class="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm outline-none focus:border-[rgb(var(--accent-1-rgb))] dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
            />
          </div>
        </div>

        <div>
          <div class="mb-1.5 flex items-baseline justify-between gap-3">
            <label class="text-sm font-medium">项目封面</label>
            <span class="text-xs text-slate-400">可上传自定义图片，留空则使用下方预设样式</span>
          </div>

          <div
            class="relative h-40 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700"
            :style="form.cover ? undefined : { background: form.gradient }"
          >
            <img
              v-if="form.cover"
              :src="form.cover"
              alt="项目封面预览"
              class="h-full w-full object-cover"
            />
            <template v-else>
              <div class="dot-grid absolute inset-0 opacity-50" />
              <div class="absolute inset-0 grid place-items-center text-white/95">
                <AppIcon :name="form.icon" class="size-12 drop-shadow-lg" />
              </div>
            </template>
            <div class="absolute inset-x-0 bottom-0 flex justify-end gap-2 bg-gradient-to-t from-black/45 to-transparent p-3">
              <label
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition hover:bg-white/30"
              >
                <AppIcon name="upload" class="size-3.5" />
                {{ coverUploading ? '上传中…' : form.cover ? '更换图片' : '上传图片' }}
                <input
                  type="file"
                  accept="image/*"
                  class="hidden"
                  :disabled="coverUploading"
                  @change="onCoverChange"
                />
              </label>
              <button
                v-if="form.cover"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg bg-black/40 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition hover:bg-black/60"
                @click="form.cover = ''"
              >
                <AppIcon name="x" class="size-3.5" />
                移除
              </button>
            </div>
          </div>

          <div class="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1.5 block text-xs text-slate-500">无图片时的底色</label>
              <select v-model="form.gradient" class="ui-field">
                <option v-for="g in gradientOptions" :key="g.value" :value="g.value">{{ g.label }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1.5 block text-xs text-slate-500">无图片时的图标</label>
              <select v-model="form.icon" class="ui-field">
                <option v-for="ic in ICON_OPTIONS" :key="ic.value" :value="ic.value">{{ ic.label }}</option>
              </select>
            </div>
          </div>
        </div>

        <label class="flex cursor-pointer items-center gap-3 text-sm">
          <input v-model="form.featured" type="checkbox" class="size-4 accent-[rgb(var(--accent-1-rgb))]" />
          <span>设为精选项目（显示在首页）</span>
        </label>
      </div>

      <div class="mt-8 flex justify-end gap-3 border-t border-slate-200/70 pt-5 dark:border-slate-700/60">
        <button type="button" class="btn-ghost" @click="emit('cancel')">
          <AppIcon name="close" class="size-4" />
          取消
        </button>
        <button type="button" class="btn-primary" @click="save">
          <AppIcon name="check" class="size-4" />
          保存
        </button>
      </div>
    </div>
  </div>
</template>
