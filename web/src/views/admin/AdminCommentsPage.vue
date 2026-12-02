<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useAdminComments } from '../../composables/admin/useAdminComments';

/** 后台独立页面：comments，只暴露本页模板需要的状态。 */
export default defineComponent({
  components: { AppIcon, },
  name: 'AdminCommentsPage',
  setup() {
    return { ...useAdminComments(), AppIcon };
  },
});
</script>

<template>
  <section class="admin-page">
        <h2 class="mb-4 font-semibold">评论（{{ comments.length }}）</h2>
        <div class="space-y-3">
          <div v-for="c in comments" :key="c.id" class="glass rounded-2xl p-5" :class="{ 'opacity-60': !c.visible }">
            <div class="flex flex-wrap items-center gap-3">
              <span class="font-semibold">{{ c.name }}</span>
              <span class="rounded-full bg-red-500/10 px-2 py-0.5 text-xs text-red-500">评论于「{{ noteTitleOf(c.noteId) }}」</span>
              <span class="text-xs text-slate-400">{{ new Date(c.date).toLocaleString() }}</span>
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                :class="c.visible ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'"
              >
                {{ c.visible ? '公开中' : '已隐藏' }}
              </span>
              <span class="ml-auto flex items-center gap-2">
                <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="toggleComment(c)">
                  <AppIcon :name="c.visible ? 'eye-off' : 'eye'" class="size-3.5" />
                  {{ c.visible ? '隐藏' : '显示' }}
                </button>
                <button type="button" class="btn-ghost !px-4 !py-2 text-xs !text-red-500 hover:!border-red-400" @click="removeComment(c)">
                  <AppIcon name="trash" class="size-3.5" />
                  删除
                </button>
              </span>
            </div>
            <p class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{{ c.content }}</p>
          </div>
          <p v-if="!comments.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">暂无评论</p>
        </div>
  </section>
</template>
