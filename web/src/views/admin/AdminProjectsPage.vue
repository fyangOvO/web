<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ProjectEditor from '../../components/admin/ProjectEditor.vue';
import { useAdminProjects } from '../../composables/admin/useAdminProjects';

/** 后台独立页面：projects，编辑器弹层归位到本页。 */
export default defineComponent({
  components: { AppIcon, ProjectEditor, },
  name: 'AdminProjectsPage',
  setup() {
    return {
      ...useAdminProjects(),
      AppIcon,
      ProjectEditor,
    };
  },
});
</script>

<template>
  <section class="admin-page">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-semibold">项目（{{ projects.length }}）</h2>
          <button type="button" class="btn-primary ui-btn--md" @click="projectEditor = { open: true, project: null }">
            <AppIcon name="plus" class="size-4" />
            新增项目
          </button>
        </div>
        <div class="space-y-3">
          <div v-for="p in projects" :key="p.id" class="glass flex flex-wrap items-center gap-3 rounded-2xl p-5">
            <span
              class="size-10 shrink-0 rounded-xl bg-cover bg-center"
              :style="p.cover ? { backgroundImage: `url(${p.cover})` } : { background: p.gradient }"
            />
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold">{{ p.title }}</span>
                <span v-if="p.featured" class="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">精选</span>
                <span v-for="t in p.tags" :key="t" class="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">{{ t }}</span>
              </div>
              <p class="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{{ p.desc }}</p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button type="button" class="btn-ghost ui-btn--sm" @click="projectEditor = { open: true, project: p }">
                <AppIcon name="edit" class="size-3.5" />
                编辑
              </button>
              <button type="button" class="btn-ghost ui-btn--sm !text-red-500 hover:!border-red-400" @click="removeProject(p)">
                <AppIcon name="trash" class="size-3.5" />
                删除
              </button>
            </div>
          </div>
          <p v-if="!projects.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">暂无项目，点击右上角新增</p>
        </div>

        <!-- 编辑器弹窗（从 AdminLayout 归位） -->
        <ProjectEditor
          v-if="projectEditor.open"
          :project="projectEditor.project"
          @save="saveProject"
          @cancel="projectEditor = { open: false, project: null }"
        />
  </section>
</template>
