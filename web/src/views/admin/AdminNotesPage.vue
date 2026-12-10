<script lang="ts">
import { defineComponent } from 'vue';
import type { Note } from '../../types';
import AppIcon from '../../components/ui/AppIcon.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import { useAdminNotes } from '../../composables/admin/useAdminNotes';
import { useAdminSettings } from '../../composables/admin/useAdminSettings';

const NOTES_LAYOUT_OPTIONS = [
  { value: 'masonry', label: '瀑布流', desc: '保留原图比例，错落排布' },
  { value: 'grid', label: '整齐网格', desc: '等宽卡片，可统一裁剪比例' },
];
const NOTES_COL_OPTIONS = [
  { value: 'auto', label: '自适应' },
  { value: 2, label: '2 列' },
  { value: 3, label: '3 列' },
  { value: 4, label: '4 列' },
];
const NOTES_GAP_OPTIONS = [
  { value: 'sm', label: '紧凑' },
  { value: 'md', label: '适中' },
  { value: 'lg', label: '宽松' },
];
const NOTES_RATIO_OPTIONS = [
  { value: 'original', label: '原始' },
  { value: 'square', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
];

type LayoutField = 'layout' | 'columns' | 'gap' | 'ratio';

/** 后台独立页面：notes，暴露本页需要的图文管理与版面配置状态。 */
export default defineComponent({
  components: { AppIcon, UiSegmented, ToggleSwitch },
  name: 'AdminNotesPage',
  setup() {
    const adminNotes = useAdminNotes();
    const adminSettings = useAdminSettings();

    function setNotesLayoutField(field: LayoutField, value: string | number) {
      Object.assign(adminSettings.notesLayoutForm.value, { [field]: value });
    }

    function saveNoteAuthorFromEvent(n: Note, event: Event) {
      adminNotes.saveNoteAuthor(n, (event.target as HTMLInputElement).value);
    }

    return {
      ...adminNotes,
      ...adminSettings,
      AppIcon,
      UiSegmented,
      ToggleSwitch,
      NOTES_LAYOUT_OPTIONS,
      NOTES_COL_OPTIONS,
      NOTES_GAP_OPTIONS,
      NOTES_RATIO_OPTIONS,
      setNotesLayoutField,
      saveNoteAuthorFromEvent,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <!-- 图文版面配置 -->
    <div class="mb-5 rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="flex items-center gap-1.5 font-semibold">
            <AppIcon name="sliders" class="size-4" />
            图文版面
          </h3>
          <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            控制前台图文笔记的排列、封面比例，以及作者/日期/点赞是否显示
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <a href="/notes" target="_blank" rel="noopener" class="btn-ghost ui-btn--xs ui-btn--square">
            <AppIcon name="external" class="size-3.5" />
            前台预览
          </a>
          <button type="button" class="btn-ghost ui-btn--xs ui-btn--square" @click="resetNotesLayout">
            还原默认
          </button>
          <button
            type="button"
            class="btn-primary ui-btn--square ui-btn--compact"
            :disabled="notesLayoutSaving"
            @click="saveNotesLayout"
          >
            <AppIcon :name="notesLayoutSaving ? 'refresh-cw' : 'check'" class="size-3.5" />
            {{ notesLayoutSaving ? '保存中…' : '保存配置' }}
          </button>
        </div>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <div>
          <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">排列方式</label>
          <UiSegmented
            :options="NOTES_LAYOUT_OPTIONS"
            :model-value="notesLayoutForm.layout"
            aria-label="排列方式"
            @update:model-value="setNotesLayoutField('layout', $event)"
          />
          <p class="mt-1.5 text-xs text-slate-400">
            {{ NOTES_LAYOUT_OPTIONS.find((o) => o.value === notesLayoutForm.layout)?.desc }}
          </p>
        </div>
        <div>
          <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">列数</label>
          <UiSegmented
            :options="NOTES_COL_OPTIONS"
            :model-value="notesLayoutForm.columns"
            aria-label="列数"
            @update:model-value="setNotesLayoutField('columns', $event)"
          />
        </div>
        <div>
          <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">间距</label>
          <UiSegmented
            :options="NOTES_GAP_OPTIONS"
            :model-value="notesLayoutForm.gap"
            aria-label="间距"
            @update:model-value="setNotesLayoutField('gap', $event)"
          />
        </div>
        <div>
          <label class="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">封面比例（网格模式生效）</label>
          <UiSegmented
            :options="NOTES_RATIO_OPTIONS"
            :model-value="notesLayoutForm.ratio"
            aria-label="封面比例"
            @update:model-value="setNotesLayoutField('ratio', $event)"
          />
        </div>
      </div>

      <div class="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200/70 pt-4 dark:border-slate-700/60">
        <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <ToggleSwitch v-model="notesLayoutForm.showAuthor" />
          显示作者头像与署名
        </label>
        <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <ToggleSwitch v-model="notesLayoutForm.showDate" />
          显示日期
        </label>
        <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <ToggleSwitch v-model="notesLayoutForm.showLikes" />
          显示点赞
        </label>
      </div>
    </div>

    <h2 class="mb-4 font-semibold">图文笔记（{{ notes.length }}）</h2>
    <p class="mb-3 text-xs text-slate-500 dark:text-slate-400">
      用上下箭头调整顺序；作者留空后会自动使用「个人资料」里的姓名，头像始终跟随个人资料。
    </p>
    <div class="space-y-3">
      <div
        v-for="(n, i) in notes"
        :key="n.id"
        class="glass flex flex-wrap items-center gap-4 rounded-2xl p-4"
        :class="{ 'opacity-60': !n.visible }"
      >
        <img
          :src="n.images[0]"
          :alt="n.title"
          class="h-16 w-14 shrink-0 rounded-xl object-cover"
          loading="lazy"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-semibold">{{ n.title }}</span>
            <span
              v-if="n.images.length > 1"
              class="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            >
              <AppIcon name="layers" class="size-3" />
              {{ n.images.length }} 图
            </span>
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              :class="
                n.visible
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
              "
            >
              {{ n.visible ? '公开中' : '已隐藏' }}
            </span>
          </div>
          <p class="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
            {{ n.date }} · {{ n.likes }} 赞
            <span v-for="t in n.tags" :key="t" class="ml-1 text-red-500">#{{ t }}</span>
          </p>
          <div class="mt-2 flex items-center gap-2">
            <label class="shrink-0 text-xs text-slate-400">作者</label>
            <input
              :value="n.author"
              type="text"
              maxlength="20"
              placeholder="留空跟随个人资料"
              class="ui-field ui-btn--sm min-w-0 max-w-48"
              @change="saveNoteAuthorFromEvent(n, $event)"
            />
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="btn-ghost ui-btn--sm ui-btn--square"
            :disabled="i === 0"
            aria-label="上移"
            @click="moveNote(i, -1)"
          >
            <AppIcon name="arrow-up" class="size-3.5" />
          </button>
          <button
            type="button"
            class="btn-ghost ui-btn--sm ui-btn--square"
            :disabled="i === notes.length - 1"
            aria-label="下移"
            @click="moveNote(i, 1)"
          >
            <AppIcon name="chevron-down" class="size-3.5" />
          </button>
          <button type="button" class="btn-ghost ui-btn--sm" @click="toggleNote(n)">
            <AppIcon :name="n.visible ? 'eye-off' : 'eye'" class="size-3.5" />
            {{ n.visible ? '隐藏' : '显示' }}
          </button>
          <button
            type="button"
            class="btn-ghost ui-btn--sm !text-red-500 hover:!border-red-400"
            @click="removeNote(n)"
          >
            <AppIcon name="trash" class="size-3.5" />
            删除
          </button>
        </div>
      </div>
      <p v-if="!notes.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        暂无图文，可在「图文」专栏页发布
      </p>
    </div>
  </section>
</template>
