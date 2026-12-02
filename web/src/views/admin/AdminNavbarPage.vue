<script lang="ts">
import { defineComponent, onMounted } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import { useAdminNavbar } from '../../composables/admin/useAdminNavbar';

/** 后台独立页面：navbar，进入页面时主动加载导航草稿（不再依赖 tab watch）。 */
export default defineComponent({
  components: { AppIcon, ToggleSwitch, },
  name: 'AdminNavbarPage',
  setup() {
    const navbar = useAdminNavbar();
    onMounted(navbar.loadNavDraft);
    return {
      navDraft: navbar.navDraft,
      loadNavDraft: navbar.loadNavDraft,
      navMove: navbar.navMove,
      navAdd: navbar.navAdd,
      navRemove: navbar.navRemove,
      handleNavIconUpload: navbar.handleNavIconUpload,
      saveNavDraft: navbar.saveNavDraft,
      AppIcon,
      ToggleSwitch,
    };
  },
});
</script>

<template>
  <section class="admin-page">
        <h2 class="mb-1 font-semibold">导航栏配置</h2>
        <p class="mb-4 text-xs text-slate-500 dark:text-slate-400">
          左侧 Logo · 中间导航（居中） · 右侧搜索 + 联系。建议文字精简为文艺单字。修改后刷新前台即可生效。
        </p>

        <div
          class="glass rounded-2xl p-5"
        >
          <div v-if="!navDraft.length" class="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            还没有导航项，点击下方「+ 新增」添加
          </div>

          <div v-else class="space-y-2.5">
            <div
              v-for="(item, i) in navDraft"
              :key="i"
              class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/60 p-2.5 dark:border-slate-700 dark:bg-slate-900/60"
            >
              <!-- 排序箭头 -->
              <div class="flex flex-col gap-0.5">
                <button
                  type="button"
                  :disabled="i === 0"
                  class="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-cyan-600 disabled:opacity-30 dark:hover:bg-slate-700"
                  @click="navMove(i, -1)"
                >
                  <AppIcon name="chevron-up" class="size-3" />
                </button>
                <button
                  type="button"
                  :disabled="i === navDraft.length - 1"
                  class="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-cyan-600 disabled:opacity-30 dark:hover:bg-slate-700"
                  @click="navMove(i, 1)"
                >
                  <AppIcon name="chevron-down" class="size-3" />
                </button>
              </div>

              <!-- 预览序号 -->
              <span class="w-6 text-center text-xs font-mono text-slate-400">{{ i + 1 }}</span>

              <!-- 图标 -->
              <label class="group relative grid size-9 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed border-slate-300 text-slate-400 transition-colors hover:border-cyan-400 hover:text-cyan-500 dark:border-slate-600">
                <img v-if="item.icon" :src="item.icon" class="size-full object-cover" />
                <AppIcon v-else name="image" class="size-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  class="hidden"
                  @change="(e) => handleNavIconUpload(i, (e.target as HTMLInputElement).files?.[0])"
                />
                <span
                  v-if="item.icon"
                  class="absolute inset-0 grid place-items-center bg-black/40 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100"
                >
                  换图
                </span>
              </label>
              <button
                v-if="item.icon"
                type="button"
                class="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-slate-400 hover:text-red-500"
                @click="item.icon = ''"
                title="清除图标"
              >
                <AppIcon name="x" class="size-3" />
                清除
              </button>

              <!-- 标签 / 文字 -->
              <input
                v-model="item.label"
                type="text"
                maxlength="10"
                placeholder="文字"
                class="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              />

              <!-- 预览 -->
              <span class="text-xs text-slate-400">→</span>

              <!-- 路由 / 地址 -->
              <input
                v-model="item.to"
                type="text"
                maxlength="100"
                placeholder="/ 或 https://..."
                class="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              />

              <!-- 显示/隐藏 -->
              <ToggleSwitch
                :model-value="!item.hidden"
                class="shrink-0 scale-75"
                @update:model-value="(v) => (item.hidden = !v)"
              />

              <!-- 删 -->
              <button
                type="button"
                class="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20"
                @click="navRemove(i)"
                title="删除"
              >
                <AppIcon name="x" class="size-4" />
              </button>
            </div>
          </div>

          <div class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="navAdd">
              <AppIcon name="plus" class="size-3.5" />
              新增一项
            </button>
            <div class="flex gap-2">
              <button type="button" class="btn-ghost !px-4 !py-2 text-xs" @click="loadNavDraft">
                <AppIcon name="refresh-cw" class="size-3.5" />
                重置
              </button>
              <button type="button" class="btn-primary !px-5 !py-2 text-xs" @click="saveNavDraft">
                <AppIcon name="check" class="size-3.5" />
                保存导航栏
              </button>
            </div>
          </div>
        </div>
  </section>
</template>
