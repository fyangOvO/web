<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useAdminNotes } from '../../composables/admin/useAdminNotes';

/** 后台独立页面：notes，只暴露本页模板需要的状态。 */
export default defineComponent({
  components: { AppIcon, },
  name: 'AdminNotesPage',
  setup() {
    return { ...useAdminNotes(), AppIcon };
  },
});
</script>

<template>
  <section class="admin-page">
        <h2 class="mb-4 font-semibold">图文笔记（{{ notes.length }}）</h2>
        <div class="space-y-3">
          <div v-for="n in notes" :key="n.id" class="glass flex flex-wrap items-center gap-4 rounded-2xl p-4" :class="{ 'opacity-60': !n.visible }">
            <img
              :src="n.images[0]"
              :alt="n.title"
              class="h-16 w-14 shrink-0 rounded-xl object-cover"
              loading="lazy"
            />
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold">{{ n.title }}</span>
                <span v-if="n.images.length > 1" class="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <AppIcon name="layers" class="size-3" />
                  {{ n.images.length }} 图
                </span>
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="n.visible ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'"
                >
                  {{ n.visible ? '公开中' : '已隐藏' }}
                </span>
              </div>
              <p class="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                {{ n.date }} · {{ n.likes }} 赞 · {{ n.author }}
                <span v-for="t in n.tags" :key="t" class="ml-1 text-red-500">#{{ t }}</span>
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="toggleNote(n)">
                <AppIcon :name="n.visible ? 'eye-off' : 'eye'" class="size-3.5" />
                {{ n.visible ? '隐藏' : '显示' }}
              </button>
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs !text-red-500 hover:!border-red-400" @click="removeNote(n)">
                <AppIcon name="trash" class="size-3.5" />
                删除
              </button>
            </div>
          </div>
          <p v-if="!notes.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">暂无图文，可在「图文」专栏页发布</p>
        </div>
  </section>
</template>
