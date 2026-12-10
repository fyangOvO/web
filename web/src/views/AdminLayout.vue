<script lang="ts">
import { computed, defineComponent } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import { useSettings } from '../composables/useSettings';
import { initAdminLifecycle, useAdminCore, type AdminDomain } from '../composables/admin/useAdminCore';
import { toast } from '../composables/admin/adminToast';
import { useSiteThemes } from '../composables/useSiteThemes';

interface NavItem {
  key: string;
  label: string;
  icon: string;
  desc: string;
  path?: string;
}
interface NavGroup {
  key: string;
  label: string;
  icon: string;
  desc: string;
  items: NavItem[];
}

export default defineComponent({
  components: { AppIcon, },
  name: 'AdminLayout',
  setup() {
    initAdminLifecycle();
    const core = useAdminCore();
    const router = useRouter();
    const route = useRoute();
    const { adminPageLinks } = useSettings();
    const { themeForPath } = useSiteThemes();

    // 后台侧栏「前台页面」入口：按主题归属拆成个人站页面 / 娱乐页面两组，
    // 这样在个人网站大类只看个人站页面，娱乐中心大类只看娱乐页面。
    const visiblePageLinks = computed(() =>
      adminPageLinks.value
        // 后台侧栏只看「显示」开关（hidden），与前台「启用」开关互不干扰。
        .filter((link) => link.hidden !== true),
    );
    function pageLinkGroup(domain: AdminDomain, key: string, label: string): NavGroup {
      return {
        key,
        label,
        icon: 'globe',
        desc: label,
        items: visiblePageLinks.value
          .filter((link) => themeForPath(link.path) === domain)
          .map((link) => ({
            key: `page-${link.key}`,
            label: link.label,
            icon: link.icon,
            desc: link.path,
            path: link.path,
          })),
      };
    }
    const personalPages = computed(() => pageLinkGroup('personal', 'pages-personal', 'admin.group.personalPages'));
    const hubPages = computed(() => pageLinkGroup('hub', 'pages-hub', 'admin.group.hubPages'));

    // 侧栏 = 当前大类的功能分组 + 该大类的前台页面入口
    // 通用配置（common）不是任何网站主题，不显示前台页面入口，避免混入个人站页面
    const NAV_GROUPS = computed<NavGroup[]>(() => {
      const groups = [...core.domainGroups.value] as NavGroup[];
      const domain = core.activeDomain.value;
      const pageGroup = domain === 'personal' ? personalPages.value : domain === 'hub' ? hubPages.value : null;
      if (pageGroup && pageGroup.items.length) groups.push(pageGroup);
      return groups;
    });

    function onNavClick(item: NavItem) {
      if (item.path) {
        void router.push(item.path);
        core.mobileNavOpen.value = false;
        return;
      }
      core.selectTab(item.key as Parameters<typeof core.selectTab>[0]);
    }

    function isNavActive(item: NavItem) {
      return item.path ? route.path === item.path : core.tab.value === item.key;
    }

    return {
      ...core,
      NAV_GROUPS,
      onNavClick,
      isNavActive,
      router,
      toast,
    };
  },
});
</script>

<template>
  <div class="admin-shell mx-auto w-full max-w-[1440px] px-5 pb-20 pt-28 md:px-10 md:pt-32">
    <!-- 登录态检查 -->
    <div v-if="checking" class="flex min-h-60 items-center justify-center">
      <div class="skeleton h-12 w-64 rounded-2xl" />
    </div>

    <!-- ============ 登录页 ============ -->
    <div v-else-if="!loggedIn" class="mx-auto max-w-md pt-8">
      <div v-reveal class="glass rounded-3xl p-8 md:p-10">
        <div class="flex flex-col items-center text-center">
          <span
            class="grid size-14 place-items-center rounded-2xl ui-icon-accent"
          >
            <AppIcon name="shield" class="size-7" />
          </span>
          <h1 class="mt-4 text-xl font-bold">{{ $t('admin.title') }}</h1>
          <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {{ $t('admin.group.content') }} · {{ $t('admin.group.interaction') }} · {{ $t('admin.group.site') }}
          </p>
        </div>

        <form class="mt-8 space-y-4" @submit.prevent="doLogin">
          <div>
            <label for="admin-pwd" class="mb-1.5 block text-sm font-medium">{{ $t('admin.password') }}</label>
            <div class="relative">
              <input
                id="admin-pwd"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="new-password"
                :placeholder="$t('admin.password')"
                class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 pr-11 text-sm outline-none transition-colors ui-focus-accent dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
              />
              <button
                type="button"
                class="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 transition-colors ui-hover-accent"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                :title="showPassword ? '隐藏密码' : '显示密码'"
                @click="showPassword = !showPassword"
              >
                <AppIcon :name="showPassword ? 'eye-off' : 'eye'" class="size-4" />
              </button>
            </div>
          </div>
          <p v-if="loginError" class="flex items-center gap-1.5 text-sm text-red-500">
            <AppIcon name="alert-circle" class="size-4" />
            {{ loginError }}
          </p>
          <button
            type="submit"
            class="btn-primary w-full justify-center disabled:opacity-60"
            :disabled="loginBusy"
          >
            <AppIcon name="shield" class="size-4" />
            {{ loginBusy ? $t('common.loading') : $t('admin.login') }}
          </button>
        </form>

        <p class="mt-6 rounded-xl ui-bg-accent-soft px-4 py-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {{ $t('admin.passwordHint') }}
        </p>
      </div>
    </div>

    <!-- ============ 管理面板 ============ -->
    <div v-else>
      <div class="admin-hero mb-6 flex flex-wrap items-center justify-between gap-5 rounded-3xl p-5 md:p-6">
        <div class="flex min-w-0 items-center gap-4">
          <span class="grid size-12 shrink-0 place-items-center rounded-2xl ui-icon-accent">
            <AppIcon name="shield" class="size-6" />
          </span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <span>后台管理</span>
              <AppIcon name="chevron-right" class="size-3" />
              <span>{{ $t(currentGroup.label as any) }}</span>
              <AppIcon name="chevron-right" class="size-3" />
              <span class="font-medium ui-text-accent">{{ $t(currentTabMeta.label as any) }}</span>
            </div>
            <h1 class="mt-1 text-2xl font-bold md:text-3xl">后台管理</h1>
            <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
              所有修改会实时保存到 server/data/db.json，刷新前台页面即生效
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="btn-ghost ui-btn--sm" @click="openPwd">
            <AppIcon name="key" class="size-4" />
            修改密码
          </button>
          <button type="button" class="btn-ghost ui-btn--sm" @click="logout">
            <AppIcon name="log-out" class="size-4" />
            退出登录
          </button>
        </div>
      </div>

      <!-- 主题大类切换：个人网站 / 娱乐中心 / 通用配置（固定最后） -->
      <div class="mb-5 flex flex-wrap gap-2 rounded-2xl glass p-2" role="tablist" :aria-label="$t('admin.domain.personal')">
        <button
          v-for="d in DOMAINS"
          :key="d.key"
          type="button"
          role="tab"
          :aria-selected="activeDomain === d.key"
          class="flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all sm:flex-none sm:min-w-[150px]"
          :class="activeDomain === d.key
            ? 'ui-active-gradient shadow-md'
            : 'text-slate-500 hover:bg-slate-500/8 ui-hover-accent dark:text-slate-400'"
          @click="switchDomain(d.key)"
        >
          <AppIcon :name="d.icon" class="size-4 shrink-0" />
          <span>{{ $t(d.label as any) }}</span>
          <span
            v-if="d.key === 'common'"
            class="rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400"
          >固定</span>
        </button>
      </div>

      <!-- 概览卡片：快速了解内容体量并直达对应管理页 -->
      <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          v-for="card in overviewCards"
          :key="card.key"
          type="button"
          class="glass group flex items-center gap-3 rounded-2xl px-4 py-4 text-left transition-all hover:-translate-y-0.5 ui-border-accent-hover hover:shadow-lg"
          @click="selectTab(card.key)"
        >
          <span
            class="grid size-10 shrink-0 place-items-center rounded-xl"
            :class="{
              'ui-bg-accent-soft ui-text-accent': card.tone === 'cyan',
              'ui-progress-track ui-text-accent-2': card.tone === 'violet',
              'bg-amber-500/10 text-amber-600 dark:text-amber-400': card.tone === 'amber',
              'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400': card.tone === 'emerald',
            }"
          >
            <AppIcon :name="card.icon" class="size-5" />
          </span>
          <span class="min-w-0">
            <span class="block text-2xl font-bold leading-tight">{{ card.value }}</span>
            <span class="block truncate text-xs text-slate-500 dark:text-slate-400">{{ card.label }}</span>
          </span>
          <AppIcon name="chevron-right" class="ml-auto size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 ui-group-hover-accent" />
        </button>
      </div>

      <!-- 修改密码弹层 -->
      <div
        v-if="pwdOpen"
        class="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        @click.self="closePwd"
      >
        <div class="modal-surface w-full max-w-md rounded-3xl p-6 md:p-8">
          <div class="mb-4 flex items-center justify-between border-b border-slate-200/70 pb-4 dark:border-slate-700/60">
            <h2 class="flex items-center gap-2 text-lg font-semibold">
              <AppIcon name="key" class="size-5 ui-text-accent" />
              修改后台密码
            </h2>
            <button type="button" class="text-slate-400 hover:text-slate-600" @click="closePwd">
              <AppIcon name="x" class="size-5" />
            </button>
          </div>

          <div class="space-y-4">
            <div>
              <label class="mb-1.5 block text-sm font-medium">旧密码</label>
              <input
                v-model="pwdForm.old"
                type="password"
                autocomplete="current-password"
                class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none ui-focus-accent dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                placeholder="输入当前密码"
              />
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium">新密码</label>
              <input
                v-model="pwdForm.next"
                type="password"
                autocomplete="new-password"
                class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none ui-focus-accent dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                placeholder="6-64 位"
              />
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium">确认新密码</label>
              <input
                v-model="pwdForm.confirm"
                type="password"
                autocomplete="new-password"
                class="w-full rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-sm outline-none ui-focus-accent dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                placeholder="再次输入新密码"
              />
            </div>
            <p v-if="pwdErr" class="text-sm text-red-500">{{ pwdErr }}</p>
          </div>

          <div class="mt-6 flex justify-end gap-2 border-t border-slate-200/70 pt-5 dark:border-slate-700/60">
            <button type="button" class="btn-ghost ui-btn--sm" :disabled="pwdBusy" @click="closePwd">
              <AppIcon name="close" class="size-4" />
              取消
            </button>
            <button type="button" class="btn-primary ui-btn--sm" :disabled="pwdBusy" @click="submitPwd">
              <AppIcon name="check" class="size-4" />
              {{ pwdBusy ? '提交中…' : '确认修改' }}
            </button>
          </div>
        </div>
      </div>

      <!-- 移动端：顶部概览条 + 抽屉开关 -->
      <div class="mb-4 flex items-center gap-2 lg:hidden">
        <button
          type="button"
          class="glass inline-flex flex-1 items-center gap-2.5 rounded-xl px-3.5 py-3 text-left"
          @click="mobileNavOpen = true"
        >
          <AppIcon :name="currentTabMeta.icon" class="size-4 shrink-0 ui-text-accent" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold">{{ $t(currentTabMeta.label as any) }}</span>
            <span class="block truncate text-xs text-slate-500 dark:text-slate-400">{{ $t(currentTabMeta.desc as any) }}</span>
          </span>
          <AppIcon name="menu" class="size-4 shrink-0 text-slate-400" />
        </button>
      </div>

      <!-- 移动端抽屉 -->
      <div v-if="mobileNavOpen" class="fixed inset-0 z-50 lg:hidden" @click.self="mobileNavOpen = false">
        <div class="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" @click="mobileNavOpen = false" />
        <aside class="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-white p-4 shadow-2xl dark:bg-slate-900">
          <div class="mb-4 flex items-center justify-between">
            <span class="font-semibold">功能导航</span>
            <button type="button" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" @click="mobileNavOpen = false">
              <AppIcon name="x" class="size-5" />
            </button>
          </div>
          <nav class="space-y-1">
            <div v-for="g in NAV_GROUPS" :key="g.key">
              <!-- 分组头：点击折叠/展开，与桌面端共用状态 -->
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                @click="toggleGroup(g.key)"
              >
                <AppIcon :name="g.icon" class="size-4 shrink-0 text-slate-400" />
                <span class="flex-1 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  {{ $t(g.label as any) }}
                </span>
                <span class="text-[10px] text-slate-400">{{ g.items.length }}</span>
                <AppIcon
                  name="chevron-down"
                  class="size-3.5 shrink-0 text-slate-400 transition-transform duration-200"
                  :class="expandedGroups[g.key] ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expandedGroups[g.key]" class="mt-0.5 space-y-1 pl-2">
                <button
                  v-for="t in g.items"
                  :key="t.key"
                  type="button"
                  class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors"
                  :class="
                    isNavActive(t)
                      ? 'ui-active-gradient'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  "
                  @click="onNavClick(t)"
                >
                  <AppIcon :name="t.icon" class="size-4 shrink-0" />
                  {{ t.path ? t.label : $t(t.label as any) }}
                </button>
              </div>
            </div>
          </nav>
        </aside>
      </div>

      <!-- ===== 主体：左栏分组导航 + 右侧内容 ===== -->
      <div class="flex items-start gap-6" :class="sidebarCollapsed ? '' : 'lg:gap-7'">
        <!-- 左栏（桌面端） -->
        <aside
          v-if="!sidebarCollapsed"
          class="sticky top-24 hidden max-h-[calc(100vh-8rem)] w-64 shrink-0 overflow-y-auto lg:block"
        >
          <div class="glass rounded-2xl p-3">
            <nav class="space-y-1">
              <div v-for="g in NAV_GROUPS" :key="g.key">
                <!-- 分组头：点击折叠/展开 -->
                <button
                  type="button"
                  class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-500/5 dark:hover:bg-slate-400/5"
                  @click="toggleGroup(g.key)"
                >
                  <AppIcon :name="g.icon" class="size-4 shrink-0 text-slate-400" />
                  <span class="flex-1 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    {{ $t(g.label as any) }}
                  </span>
                  <AppIcon
                    name="chevron-down"
                    class="size-3.5 shrink-0 text-slate-400 transition-transform duration-200"
                    :class="expandedGroups[g.key] ? '' : '-rotate-90'"
                  />
                </button>

                <!-- 分组子项 -->
                <div v-show="expandedGroups[g.key]" class="mt-0.5 space-y-0.5 pl-1.5">
                  <button
                    v-for="t in g.items"
                    :key="t.key"
                    type="button"
                    class="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-all"
                    :class="
                      isNavActive(t)
                        ? 'ui-active-gradient'
                        : 'text-slate-600 hover:bg-slate-500/8 ui-hover-accent dark:text-slate-300'
                    "
                    @click="onNavClick(t)"
                  >
                    <AppIcon :name="t.icon" class="size-4 shrink-0" />
                    <span class="truncate">{{ t.path ? t.label : $t(t.label as any) }}</span>
                  </button>
                </div>
              </div>
            </nav>
          </div>
        </aside>

        <!-- 右侧内容区 -->
        <div class="min-w-0 flex-1">
          <!-- 内容区标题条 -->
          <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <button
                v-if="sidebarCollapsed"
                type="button"
                class="glass hidden size-9 shrink-0 place-items-center rounded-xl text-slate-500 transition-colors ui-hover-accent lg:grid dark:text-slate-400"
                title="展开导航栏"
                @click="sidebarCollapsed = false"
              >
                <AppIcon name="menu" class="size-4" />
              </button>
              <span class="grid size-10 shrink-0 place-items-center rounded-xl ui-bg-accent-soft ui-text-accent ui-bg-accent-soft ui-text-accent">
                <AppIcon :name="currentTabMeta.icon" class="size-5" />
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h2 class="truncate text-lg font-semibold">{{ $t(currentTabMeta.label as any) }}</h2>
                  <span class="hidden rounded-full bg-slate-500/10 px-2 py-0.5 text-[10px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                    {{ $t(currentGroup.label as any) }}
                  </span>
                </div>
                <p class="truncate text-xs text-slate-500 dark:text-slate-400">{{ $t(currentTabMeta.desc as any) }}</p>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button
                v-if="!sidebarCollapsed"
                type="button"
                class="glass hidden size-9 place-items-center rounded-xl text-slate-500 transition-colors ui-hover-accent lg:grid dark:text-slate-400"
                title="收起导航栏"
                @click="sidebarCollapsed = true"
              >
                <AppIcon name="chevrons-left" class="size-4" />
              </button>
              <!-- 快速切换：直达其他页面，不用回左侧找 -->
              <div class="relative">
                <select
                  class="glass cursor-pointer appearance-none rounded-xl py-2 pr-8 pl-3.5 text-sm font-medium text-slate-600 outline-none transition-colors ui-hover-accent dark:text-slate-300"
                  :value="tab"
                  @change="selectTab(($event.target as HTMLSelectElement).value as any)"
                >
                  <template v-for="g in NAV_GROUPS" :key="g.key">
                    <optgroup v-if="g.items.some((i) => !i.path)" :label="$t(g.label as any)">
                      <option v-for="t in g.items.filter((i) => !i.path)" :key="t.key" :value="t.key">
                        {{ $t(t.label as any) }}
                      </option>
                    </optgroup>
                  </template>
                </select>
                <AppIcon
                  name="chevron-down"
                  class="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-slate-400"
                />
              </div>
            </div>
          </div>

          <!-- ===== 文章管理 ===== -->
          <!-- 独立路由页面 -->
          <RouterView />
        </div>
      </div>
    </div>

    <!-- Toast -->
    <Transition name="toast">
      <div
        v-if="toast"
        class="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-6 py-3 text-sm font-medium text-white shadow-2xl dark:bg-slate-100 dark:text-slate-900"
      >
        {{ toast }}
      </div>
    </Transition>

  </div>
</template>

<style scoped>
.admin-hero {
  background: linear-gradient(120deg, rgba(6, 182, 212, 0.12), rgba(37, 99, 235, 0.09));
  border: 1px solid rgba(6, 182, 212, 0.2);
}
:global(.dark) .admin-hero {
  background: linear-gradient(120deg, rgba(6, 182, 212, 0.09), rgba(37, 99, 235, 0.07));
  border-color: rgba(34, 211, 238, 0.16);
}
:deep(.admin-page) .glass {
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
:deep(.admin-page) .glass:hover {
  transform: translateY(-1px);
  border-color: rgba(6, 182, 212, 0.3);
  box-shadow: 0 12px 28px -20px rgba(8, 145, 178, 0.55);
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 10px);
}
</style>

