<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useAdminProfile } from '../../composables/admin/useAdminProfile';

/** 后台独立页面：profile，只暴露本页模板需要的状态。 */
export default defineComponent({
  components: { AppIcon, },
  name: 'AdminProfilePage',
  setup() {
    return { ...useAdminProfile(), AppIcon };
  },
});
</script>

<template>
  <section class="admin-page">
        <h2 class="mb-4 font-semibold">个人资料</h2>
        <div class="glass rounded-3xl p-6 md:p-8">
          <!-- 头像上传 -->
          <div class="mb-6 flex flex-wrap items-center gap-5 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-700 dark:bg-slate-800/40">
            <div
              class="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 text-2xl font-bold text-white shadow-lg shadow-cyan-500/30"
            >
              <img
                v-if="pf.avatar"
                :src="pf.avatar"
                alt="头像预览"
                class="size-full object-cover"
              />
              <span v-else>{{ pf.avatarText || '序' }}</span>
            </div>
            <div class="min-w-0 flex-1">
              <p class="font-medium">头像</p>
              <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                建议 200×200 方形图片，≤2MB。上传后保存资料才会生效。
              </p>
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 transition-colors hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:text-slate-300 dark:hover:text-cyan-400">
                  <input
                    type="file"
                    accept="image/*"
                    class="hidden"
                    @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleAvatarUpload(f); }"
                  />
                  <AppIcon name="upload" class="size-4" />
                  {{ pf.avatar ? '更换头像' : '上传头像' }}
                </label>
                <button
                  v-if="pf.avatar"
                  type="button"
                  class="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-600"
                  @click="pf.avatar = ''"
                >
                  <AppIcon name="trash" class="size-3.5" />
                  移除头像
                </button>
              </div>
            </div>
          </div>

          <div class="grid gap-5 sm:grid-cols-2">
            <div>
              <label class="mb-1.5 block text-sm font-medium">姓名 *</label>
              <input v-model="pf.name" type="text" class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium">职位</label>
              <input v-model="pf.title" type="text" class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium">坐标</label>
              <input v-model="pf.location" type="text" class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium">邮箱</label>
              <input v-model="pf.email" type="email" class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
            </div>
          </div>

          <div class="mt-5">
            <label class="mb-1.5 block text-sm font-medium">个人简介（每行一段）</label>
            <textarea v-model="pf.bio" rows="4" class="w-full resize-y rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
          </div>

          <div class="mt-5">
            <label class="mb-1.5 block text-sm font-medium">打字机标语（每行一句）</label>
            <textarea v-model="pf.tagline" rows="3" class="w-full resize-y rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
          </div>

          <div class="mt-5">
            <label class="mb-1.5 block text-sm font-medium">兴趣爱好（逗号分隔）</label>
            <input v-model="pf.hobbies" type="text" class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
          </div>

          <div class="mt-5">
            <label class="mb-1.5 block text-sm font-medium">社交链接（每行：名称=网址）</label>
            <textarea v-model="pf.socials" rows="3" placeholder="GitHub=https://github.com/you" class="w-full resize-y rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 font-mono text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
          </div>

          <div class="mt-5">
            <label class="mb-1.5 block text-sm font-medium">数据统计（每行：标签=数值）</label>
            <textarea v-model="pf.stats" rows="3" placeholder="年开发经验=5+" class="w-full resize-y rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 font-mono text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200" />
          </div>

          <div class="mt-8 flex justify-end">
            <button type="button" class="btn-primary" @click="saveProfile">
              <AppIcon name="check" class="size-4" />
              保存资料
            </button>
          </div>
        </div>
  </section>
</template>
