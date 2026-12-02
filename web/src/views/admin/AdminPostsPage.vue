<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import PostEditor from '../../components/admin/PostEditor.vue';
import { useAdminPosts } from '../../composables/admin/useAdminPosts';

/** 后台独立页面：posts，编辑器弹层归位到本页。 */
export default defineComponent({
  components: { AppIcon, PostEditor, },
  name: 'AdminPostsPage',
  setup() {
    return {
      ...useAdminPosts(),
      AppIcon,
      PostEditor,
    };
  },
});
</script>

<template>
  <section class="admin-page">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-semibold">文章（{{ posts.length }}）</h2>
          <div class="flex items-center gap-2">
            <div class="flex rounded-full border border-slate-200 p-0.5 text-xs dark:border-slate-700">
              <button
                v-for="c in postFilters"
                :key="c"
                type="button"
                class="rounded-full px-3 py-1.5 font-medium transition-colors"
                :class="
                  postFilter === c
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white'
                    : 'text-slate-500 hover:text-cyan-600 dark:text-slate-400'
                "
                @click="postFilter = c"
              >
                {{ c === 'all' ? '全部' : c === 'blog' ? '博客' : '随笔' }}
              </button>
            </div>
            <button type="button" class="btn-primary !px-5 !py-2.5 text-sm" @click="postEditor = { open: true, post: null }">
              <AppIcon name="plus" class="size-4" />
              新增文章
            </button>
          </div>
        </div>
        <div class="space-y-3">
          <div v-for="p in filteredPosts" :key="p.id" class="glass flex flex-wrap items-center gap-3 rounded-2xl p-5">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="
                    (p.category ?? 'blog') === 'blog'
                      ? 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                  "
                >
                  {{ (p.category ?? 'blog') === 'blog' ? '博客' : '随笔' }}
                </span>
                <span class="truncate font-semibold">{{ p.title }}</span>
                <span v-for="t in p.tags" :key="t" class="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-700 dark:text-cyan-400">{{ t }}</span>
              </div>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {{ p.date }} · {{ p.readMinutes }} 分钟阅读 · id: {{ p.id }}
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="postEditor = { open: true, post: p }">
                <AppIcon name="edit" class="size-3.5" />
                编辑
              </button>
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs !text-red-500 hover:!border-red-400" @click="removePost(p)">
                <AppIcon name="trash" class="size-3.5" />
                删除
              </button>
            </div>
          </div>
          <p v-if="!filteredPosts.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">暂无文章，点击右上角新增</p>
        </div>

        <!-- 编辑器弹窗（从 AdminLayout 归位） -->
        <PostEditor
          v-if="postEditor.open"
          :post="postEditor.post"
          @save="savePost"
          @cancel="postEditor = { open: false, post: null }"
        />
  </section>
</template>
