<script lang="ts">
import { defineComponent, ref } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import { ADMIN_LINK_ICONS } from '../../composables/useAdminPageLinks';
import { useAdminSettings } from '../../composables/admin/useAdminSettings';

/** 后台独立页面：配置后台侧栏里显示哪些前台页面入口。 */
export default defineComponent({
  components: { AppIcon, ToggleSwitch },
  name: 'AdminPagesPage',
  setup() {
    const settings = useAdminSettings();
    const newLabel = ref('');
    const newPath = ref('');
    const newIcon = ref('link');
    const newError = ref('');

    function addPage() {
      newError.value = '';
      if (!settings.addAdminPageLink(newLabel.value, newPath.value, newIcon.value)) {
        newError.value = '请填写名称，并输入以 / 开头的站内路径';
        return;
      }
      newLabel.value = '';
      newPath.value = '';
      newIcon.value = 'link';
    }

    return {
      ...settings,
      ADMIN_LINK_ICONS,
      newLabel,
      newPath,
      newIcon,
      newError,
      addPage,
      AppIcon,
      ToggleSwitch,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-1 font-semibold">页面导航配置</h2>
    <p class="mb-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      这里管理后台左侧栏「前台页面」分组。新增页面请先在
      <code class="rounded bg-slate-500/10 px-1 py-0.5">useAdminPageLinks.ts</code>
      的页面登记表里补一条，它会自动出现在这里；勾选启用后点保存即可直达该路由。
    </p>

    <div class="glass rounded-2xl p-5">
      <div v-if="!adminPageLinksForm.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        还没有页面入口，可在下方新增
      </div>

      <div v-else class="space-y-2.5">
        <div
          v-for="(item, i) in adminPageLinksForm"
          :key="item.key"
          class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/60 p-2.5 dark:border-slate-700 dark:bg-slate-900/60"
        >
          <!-- 排序 -->
          <div class="flex shrink-0 flex-col gap-0.5">
            <button
              type="button"
              :disabled="i === 0"
              class="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-cyan-600 disabled:opacity-30 dark:hover:bg-slate-700"
              title="上移"
              @click="moveAdminPageLink(item.key, -1)"
            >
              <AppIcon name="chevron-up" class="size-3" />
            </button>
            <button
              type="button"
              :disabled="i === adminPageLinksForm.length - 1"
              class="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-cyan-600 disabled:opacity-30 dark:hover:bg-slate-700"
              title="下移"
              @click="moveAdminPageLink(item.key, 1)"
            >
              <AppIcon name="chevron-down" class="size-3" />
            </button>
          </div>

          <span class="w-5 shrink-0 text-center text-xs font-mono text-slate-400">{{ i + 1 }}</span>

          <!-- 图标 -->
          <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
            <AppIcon :name="item.icon" class="size-4" />
          </span>
          <select
            class="ui-field shrink-0 px-2 py-1.5 text-xs"
            style="width: 6rem"
            :value="item.icon"
            title="图标"
            @change="updateAdminPageLink(item.key, { icon: ($event.target as HTMLSelectElement).value })"
          >
            <option v-for="icon in ADMIN_LINK_ICONS" :key="icon" :value="icon">{{ icon }}</option>
          </select>

          <!-- 名称 -->
          <input
            :value="item.label"
            type="text"
            maxlength="16"
            placeholder="显示名称"
            class="ui-field shrink-0 px-2.5 py-1.5 text-sm"
            style="width: 7rem"
            @input="updateAdminPageLink(item.key, { label: ($event.target as HTMLInputElement).value })"
          />

          <span class="shrink-0 text-xs text-slate-400">→</span>

          <!-- 路由 -->
          <input
            :value="item.path"
            type="text"
            maxlength="120"
            placeholder="/fx"
            class="ui-field min-w-0 flex-1 px-3 py-1.5 text-sm"
            style="width: 0"
            @input="updateAdminPageLink(item.key, { path: ($event.target as HTMLInputElement).value })"
          />

          <!-- 启用 -->
          <ToggleSwitch
            :model-value="item.enabled"
            class="shrink-0 scale-75"
            :title="item.enabled ? '已启用' : '已停用'"
            @update:model-value="toggleAdminPageLink(item.key)"
          />

          <!-- 删除（登记表里的页面只能停用） -->
          <button
            type="button"
            class="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20"
            title="删除自定义入口"
            @click="removeAdminPageLink(item.key)"
          >
            <AppIcon name="x" class="size-4" />
          </button>
        </div>
      </div>

      <!-- 新增自定义入口 -->
      <div class="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
        <p class="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">新增自定义入口</p>
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="newLabel" type="text" maxlength="16" placeholder="名称" class="ui-field px-2.5 py-1.5 text-sm" style="width: 6rem" />
          <input v-model="newPath" type="text" maxlength="120" placeholder="/your-page" class="ui-field min-w-0 flex-1 px-3 py-1.5 text-sm" style="width: 0" />
          <select v-model="newIcon" class="ui-field px-2 py-1.5 text-xs" style="width: 6rem">
            <option v-for="icon in ADMIN_LINK_ICONS" :key="icon" :value="icon">{{ icon }}</option>
          </select>
          <button type="button" class="btn-ghost ui-btn--sm" @click="addPage">
            <AppIcon name="plus" class="size-3.5" />
            新增
          </button>
        </div>
        <p v-if="newError" class="mt-2 text-xs text-rose-500">{{ newError }}</p>
      </div>

      <div class="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <button type="button" class="btn-ghost ui-btn--sm" @click="resetAdminPageLinks">
          <AppIcon name="refresh-cw" class="size-3.5" />
          还原默认
        </button>
        <button type="button" class="btn-primary ui-btn--sm" :disabled="adminPageLinksSaving" @click="saveAdminPageLinks">
          <AppIcon name="check" class="size-3.5" />
          {{ adminPageLinksSaving ? '保存中…' : '保存页面导航' }}
        </button>
      </div>
    </div>
  </section>
</template>
