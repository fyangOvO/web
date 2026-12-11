<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import AppIcon from "../ui/AppIcon.vue";
import ThemeToggle from "../ui/ThemeToggle.vue";
import HaloSearch from "../ui/HaloSearch.vue";
import { getProfile, type Profile } from "../../api";
import { useI18n } from "../../composables/useI18n";
import { useSettings } from "../../composables/useSettings";
import ThemeSwitch from "../ui/ThemeSwitch.vue";
import { useSiteThemes } from "../../composables/useSiteThemes";

const route = useRoute();
const { $t } = useI18n();
const scrolled = ref(false);
const open = ref(false);
const profile = ref<Profile | null>(null);

/** 导航栏条目：后台可配，默认文艺单字 */
interface NavItem { to: string; label: string; icon?: string; hidden?: boolean }
const DEFAULT_NAV: NavItem[] = [
  { to: "/", label: "家" },
  { to: "/about", label: "我" },
  { to: "/projects", label: "作" },
  { to: "/blog", label: "文" },
  { to: "/essay", label: "思" },
  { to: "/notes", label: "影" },
  { to: "/manga", label: "漫" },
  { to: "/anime", label: "番" },
  { to: "/photo-gallery", label: "图" },
  { to: "/album", label: "忆" },
  { to: "/nav", label: "趣" },
  { to: "/guestbook", label: "言" },
];
// 订阅全局设置：后台改完保存后前台导航立即响应，无需刷新页面。
const { navItems: savedNavItems, adminPageLinks } = useSettings();
const navItems = computed<NavItem[]>(() =>
  savedNavItems.value.length ? (savedNavItems.value as NavItem[]) : DEFAULT_NAV,
);
// 前台只认「页面管理」的「启用」开关（导航栏配置页的开关即它的代理）：
// enabled=false 的页面入口从顶部导航移除。未在页面清单登记的项（如自定义外链）仍看自身 hidden。
const disabledPaths = computed(
  () => new Set(adminPageLinks.value.filter((l) => !l.enabled).map((l) => l.path)),
);
const registeredPaths = computed(
  () => new Set(adminPageLinks.value.map((l) => l.path)),
);

/** Navbar 是否可見（首屏隱藏，向下滾動顯示） */
const visible = ref(false);

onMounted(async () => {
  try {
    profile.value = await getProfile();
  } catch { /* 忽略 */ }
});

const { isHub, current: activeTheme, navItems: hubNav } = useSiteThemes();

const links = computed<NavItem[]>(() => {
  // 娱乐中心主题：用后台主题配置里的导航项（不再走个人站导航栏配置）
  // visible=false 的项单独隐藏，不影响其他项
  if (isHub.value) {
    return hubNav()
      .filter((n) => n.visible !== false)
      .map((n) => ({ to: n.to, label: n.label, icon: n.icon }));
  }
  // 个人网站：保留原有的后台导航栏配置 + 页面启用开关逻辑，完全不变
  return navItems.value.filter((n) => {
    if (registeredPaths.value.has(n.to)) return !disabledPaths.value.has(n.to);
    return !n.hidden;
  });
});
const mobileLinks = computed(() => [
  ...links.value,
  { to: isHub.value ? "/video" : "/contact", label: isHub.value ? "視" : "讯" },
]);

/** 品牌名 / Logo 首字：跟随当前主题配置 */
const brandName = computed(() => activeTheme.value.name);
const brandShort = computed(() => activeTheme.value.short);

/**
 * 娱乐中心可配置「隐藏整条顶部导航」（hub.hideNavbar）。
 * 隐藏后右上角保留一个极小的悬浮入口，点击临时展开导航（含主题切换器），
 * 避免用户切到娱乐中心后无法切回个人网站。个人站主题永不触发此处。
 */
const navbarHidden = computed(() => isHub.value && activeTheme.value.hideNavbar === true);
const navRevealed = ref(false);

/** 是否首頁（首頁有滿屏輪播需要隱藏 Navbar） */
const isHome = computed(() => route.path === "/" || route.path === "");

let lastScrollY = 0;
const SHOW_THRESHOLD = 80;   // 向下滾動超過此值顯示 Navbar
const HIDE_THRESHOLD = 40;   // 回到頂部少於此值隱藏 Navbar

function onScroll() {
  const y = window.scrollY;
  scrolled.value = y > 10;

  if (!isHome.value) {
    // 非首頁：Navbar 常駐
    visible.value = true;
  } else {
    // 首頁：根據滾動位置 + 方向決定
    if (y <= HIDE_THRESHOLD) {
      // 在頂部 → 隱藏
      visible.value = false;
    } else if (y > SHOW_THRESHOLD || y < lastScrollY - 3) {
      // 向下滾動超過閾值，或向上滾動 → 顯示
      visible.value = true;
    }
  }
  lastScrollY = y;
}

onMounted(() => {
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
});
onUnmounted(() => window.removeEventListener("scroll", onScroll));

/** 路由切換時立即更新 Navbar 可見性 */
watch(
  () => route.path,
  () => {
    navRevealed.value = false; // 临时展开的导航在切换页面后自动收起
    if (!isHome.value) {
      visible.value = true;
    } else {
      visible.value = window.scrollY > SHOW_THRESHOLD;
    }
  }
);

function isActive(to: string) {
  return to === "/" ? route.path === "/" : route.path.startsWith(to);
}
</script>

<template>
  <!-- 娱乐中心隐藏导航时：整条不渲染，仅保留右上角极小悬浮入口 -->
  <button
    v-if="navbarHidden && !navRevealed"
    type="button"
    class="fixed right-3 top-3 z-50 grid size-9 place-items-center rounded-full border border-white/15 bg-slate-900/45 text-white/80 shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:text-white"
    aria-label="显示导航栏"
    title="显示导航栏 / 切换网站主题"
    @click="navRevealed = true"
  >
    <AppIcon name="menu" class="size-4" />
  </button>

  <header
    v-if="!navbarHidden || navRevealed"
    class="app-navbar fixed inset-x-0 top-0 z-50 transition-all duration-500"
    :class="[
      visible || open || navRevealed
        ? 'translate-y-0 opacity-100'
        : '-translate-y-full opacity-0 pointer-events-none',
      scrolled || open || navRevealed ? 'glass shadow-lg shadow-slate-900/5' : 'bg-transparent',
    ]"
  >
    <nav class="shell flex h-16 items-center gap-4">
      <!-- 左侧 Logo -->
      <RouterLink :to="isHub ? '/hub' : '/'" class="group logo-origami-wrap flex shrink-0 items-center gap-2.5">
        <span
          class="logo-origami-grid grid size-9 place-items-center overflow-hidden rounded-xl text-sm font-bold text-white shadow-lg transition-transform duration-500 ease-out group-hover:scale-110 group-hover:[transform-style:preserve-3d]"
          :style="{
            background: profile?.avatar ? 'transparent' : 'linear-gradient(135deg, var(--accent-1), var(--accent-2))',
            boxShadow: profile?.avatar ? '0 4px 16px -4px rgba(0,0,0,0.25)' : '0 8px 24px -6px rgba(var(--accent-1-rgb), 0.45)',
          }"
        >
          <img
            v-if="profile?.avatar"
            :src="profile.avatar"
            :alt="profile?.name || '头像'"
            class="logo-origami-img size-full rounded-xl object-cover"
          />
          <span v-else class="logo-origami-text">{{ isHub ? brandShort : (profile?.avatarText || brandShort) }}</span>
        </span>
        <span class="text-base font-semibold tracking-wide transition-all duration-500 group-hover:tracking-wider">
          {{ isHub ? brandName : (profile?.name || brandName) }}<span :style="{ color: 'var(--accent-1)' }">.sun</span>
        </span>
      </RouterLink>

      <!-- 中间 导航（左右分离） -->
      <div class="hidden flex-1 items-center justify-center gap-0.5 lg:flex">
        <RouterLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium tracking-wide transition-all hover:scale-110"
          :class="
            isActive(l.to)
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          :style="isActive(l.to) ? { color: 'var(--accent-1)', transform: 'scale(1.1)' } : {}"
        >
          <img
            v-if="l.icon"
            :src="l.icon"
            :alt="l.label"
            class="size-4 rounded object-contain"
          />
          <span>{{ l.label }}</span>
        </RouterLink>
      </div>

      <!-- 右侧 站点主题切换 + 搜索 + 配色 + 联系 -->
      <div class="hidden shrink-0 items-center gap-2 lg:flex">
        <button
          v-if="navbarHidden"
          type="button"
          class="grid size-9 place-items-center rounded-full text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-white"
          aria-label="收起导航栏"
          title="收起导航栏"
          @click="navRevealed = false"
        >
          <AppIcon name="minimize" class="size-4" />
        </button>
        <ThemeSwitch />
        <HaloSearch v-if="!isHub" />
        <ThemeToggle />
        <RouterLink
          :to="isHub ? '/video' : '/contact'"
          class="shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold text-white transition-transform hover:scale-105"
          :style="{
            background: 'linear-gradient(90deg, var(--accent-1), var(--accent-2))',
            boxShadow: '0 6px 20px -8px rgba(var(--accent-1-rgb), 0.5)',
          }"
        >
          {{ isHub ? '开始畅看' : $t('contact.title') }}
        </RouterLink>
      </div>

      <!-- 移动端：站点主题切换 + 配色 + 菜单 -->
      <div class="flex flex-1 items-center justify-end gap-2 lg:hidden">
        <button
          v-if="navbarHidden"
          type="button"
          class="grid size-9 place-items-center rounded-full text-slate-400"
          aria-label="收起导航栏"
          @click="navRevealed = false"
        >
          <AppIcon name="minimize" class="size-4" />
        </button>
        <ThemeSwitch />
        <ThemeToggle />
        <button
          type="button"
          class="grid size-9 place-items-center rounded-full border border-slate-200 bg-white/70 text-slate-600 transition-colors ui-hover-accent dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
          :aria-label="open ? $t('common.close') : $t('common.more')"
          @click="open = !open"
        >
          <AppIcon :name="open ? 'close' : 'menu'" class="size-5" />
        </button>
      </div>
    </nav>

    <!-- 移动端菜单：点击菜单外区域关闭 -->
    <Transition name="fade">
      <div
        v-if="open"
        class="fixed inset-x-0 bottom-0 top-16 -z-10 bg-slate-950/30 lg:hidden"
        @click="open = false"
      />
    </Transition>

    <Transition name="fade">
      <div
        v-if="open"
        class="glass max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-slate-200/60 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 dark:border-slate-800"
      >
        <RouterLink
          v-for="l in mobileLinks"
          :key="l.to"
          :to="l.to"
          class="flex min-h-11 items-center rounded-xl px-4 py-2.5 text-sm font-medium transition-colors"
          :class="
            isActive(l.to)
              ? 'dark:text-slate-200'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          "
          :style="
            isActive(l.to)
              ? { color: 'var(--accent-1)', backgroundColor: 'rgba(var(--accent-1-rgb), 0.1)' }
              : {}
          "
          @click="open = false"
        >
          <img v-if="l.icon" :src="l.icon" :alt="l.label" class="mr-2.5 size-4 shrink-0 rounded object-contain" />
          <span class="truncate">{{ l.label }}</span>
        </RouterLink>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
/* iPhone 灵动岛/刘海屏：fixed 顶栏避开状态栏安全区。
   viewport-fit=cover 后 env(safe-area-inset-top) 才有值，普通机型为 0 不受影响。 */
.app-navbar {
  padding-top: env(safe-area-inset-top, 0px);
}
.fade-enter-active,
.fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

/* === Logo Origami 折纸效果 === */
.logo-origami-wrap {
  perspective: 600px;
}

.logo-origami-grid {
  transform-style: preserve-3d;
  transition:
    transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1),
    box-shadow 0.4s ease;
  will-change: transform;
}

.logo-origami-wrap:hover .logo-origami-grid {
  /* 折纸翻折：先 Y 轴旋转翻折一下，再轻微 X 轴倾斜，配合 scale 放大 */
  transform: perspective(600px) rotateY(-12deg) rotateX(8deg) scale(1.18);
  box-shadow:
    0 12px 32px -8px rgba(var(--accent-1-rgb), 0.55),
    0 0 0 1px rgba(var(--accent-1-rgb), 0.35);
}

/* 翻折时内部分层的细微阴影变化，模拟折纸纸张叠层 */
.logo-origami-wrap:hover .logo-origami-grid::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(135deg, rgba(0, 0, 0, 0.18) 0%, transparent 40%);
  pointer-events: none;
}

.logo-origami-wrap:hover .logo-origami-grid::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(-135deg, rgba(255, 255, 255, 0.15) 0%, transparent 50%);
  pointer-events: none;
}

.logo-origami-img,
.logo-origami-text {
  transition:
    transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1),
    filter 0.4s ease;
}

.logo-origami-wrap:hover .logo-origami-img {
  /* 图片在翻折时也做轻微的反向旋转，产生立体感 */
  transform: translateZ(8px);
  filter: saturate(1.15);
}

.logo-origami-wrap:hover .logo-origami-text {
  transform: translateZ(10px);
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}
</style>
