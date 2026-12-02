<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useAdminContacts } from '../../composables/admin/useAdminContacts';

/** 后台独立页面：contacts，只暴露本页模板需要的状态。 */
export default defineComponent({
  components: { AppIcon, },
  name: 'AdminContactsPage',
  setup() {
    return { ...useAdminContacts(), AppIcon };
  },
});
</script>

<template>
  <section class="admin-page">
        <h2 class="mb-4 font-semibold">联系来信（{{ contacts.length }}）</h2>
        <div class="space-y-3">
          <div v-for="c in contacts" :key="c.id" class="glass rounded-2xl p-5" :class="{ 'opacity-60': c.read }">
            <div class="flex flex-wrap items-center gap-3">
              <span class="font-semibold">{{ c.name }}</span>
              <a :href="`mailto:${c.email}`" class="text-xs text-cyan-600 dark:text-cyan-400">{{ c.email }}</a>
              <span class="text-xs text-slate-400">{{ new Date(c.date).toLocaleString() }}</span>
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                :class="c.read ? 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'"
              >
                {{ c.read ? '已读' : '未读' }}
              </span>
              <span class="ml-auto flex items-center gap-2">
                <button v-if="!c.read" type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="markContactRead(c)">
                  <AppIcon name="check" class="size-3.5" />
                  标记已读
                </button>
                <button type="button" class="btn-ghost !px-4 !py-2 text-xs !text-red-500 hover:!border-red-400" @click="removeContact(c)">
                  <AppIcon name="trash" class="size-3.5" />
                  删除
                </button>
              </span>
            </div>
            <p class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{{ c.message }}</p>
          </div>
          <p v-if="!contacts.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">暂无来信</p>
        </div>
  </section>
</template>
