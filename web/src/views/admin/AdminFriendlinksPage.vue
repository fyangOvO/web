<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useAdminFriendlinks } from '../../composables/admin/useAdminFriendlinks';

/** 后台独立页面：friendlinks，只暴露本页模板需要的状态。 */
export default defineComponent({
  components: { AppIcon, },
  name: 'AdminFriendlinksPage',
  setup() {
    return { ...useAdminFriendlinks(), AppIcon };
  },
});
</script>

<template>
  <section class="admin-page">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-semibold">友链（{{ friendLinks.length }}）</h2>
          <button type="button" class="btn-primary !px-5 !py-2.5 text-sm" @click="openFriendForm()">
            <AppIcon name="plus" class="size-4" />
            新增友链
          </button>
        </div>

        <form
          v-if="friendFormOpen"
          class="glass mb-5 rounded-2xl p-5"
          @submit.prevent="saveFriendLink"
        >
          <div class="grid gap-4 sm:grid-cols-2">
            <input
              v-model="friendForm.name"
              type="text"
              maxlength="30"
              placeholder="站点名称 *"
              class="rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
            />
            <input
              v-model="friendForm.url"
              type="url"
              maxlength="200"
              placeholder="网址 https://… *"
              class="rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
            />
          </div>
          <input
            v-model="friendForm.desc"
            type="text"
            maxlength="120"
            placeholder="一句话简介"
            class="mt-4 w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
          />
          <p v-if="friendErr" class="mt-2 text-xs text-red-500">{{ friendErr }}</p>
          <div class="mt-4 flex justify-end gap-3">
            <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="friendFormOpen = false">
              <AppIcon name="close" class="size-3.5" />
              取消
            </button>
            <button type="submit" class="btn-primary !px-5 !py-2 text-xs">
              <AppIcon name="check" class="size-3.5" />
              保存
            </button>
          </div>
        </form>

        <div class="space-y-3">
          <div v-for="l in friendLinks" :key="l.id" class="glass flex flex-wrap items-center gap-3 rounded-2xl p-5" :class="{ 'opacity-60': !l.visible }">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="truncate font-semibold">{{ l.name }}</span>
                <a
                  :href="l.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="link-underline max-w-[45%] truncate text-xs text-cyan-600 dark:text-cyan-400"
                >
                  {{ l.url }}
                </a>
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="l.visible ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'"
                >
                  {{ l.visible ? '展示中' : '待审核' }}
                </span>
              </div>
              <p v-if="l.desc" class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ l.desc }}</p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="openFriendForm(l)">
                <AppIcon name="edit" class="size-3.5" />
                编辑
              </button>
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="toggleFriendLink(l)">
                <AppIcon :name="l.visible ? 'eye-off' : 'eye'" class="size-3.5" />
                {{ l.visible ? '隐藏' : '显示' }}
              </button>
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs !text-red-500 hover:!border-red-400" @click="removeFriendLink(l)">
                <AppIcon name="trash" class="size-3.5" />
                删除
              </button>
            </div>
          </div>
          <p v-if="!friendLinks.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">暂无友链</p>
        </div>
  </section>
</template>
