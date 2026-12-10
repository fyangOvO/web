<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppNavbar from './components/layout/AppNavbar.vue';
import AppFooter from './components/layout/AppFooter.vue';
import AnimatedBackground from './components/ui/AnimatedBackground.vue';
import BackToTop from './components/ui/BackToTop.vue';
import MusicFloatingBall from './components/ui/MusicFloatingBall.vue';
import MusicLyricWindow from './components/ui/MusicLyricWindow.vue';
import SiteCompanion from './components/ui/SiteCompanion.vue';
import ToastContainer from './components/ui/ToastContainer.vue';
import ConfirmDialog from './components/ui/ConfirmDialog.vue';
import PageGuardDialog from './components/ui/PageGuardDialog.vue';
import GlobalLoading from './components/ui/GlobalLoading.vue';
import { useSettings } from './composables/useSettings';
import { useMusic } from './composables/useMusic';
import { useFontLoader } from './composables/useFontLoader';
import { setLang } from './composables/useI18n';
import { useSiteThemes } from './composables/useSiteThemes';
import { useTheme } from './composables/useTheme';

const route = useRoute();
const router = useRouter();
const { fancyButtons, siteLanguage, loaded, themeConfig } = useSettings();
const { initMusic } = useMusic();
const { active, isHub, init: initSiteThemes, syncFromPath } = useSiteThemes();
const { set: setColor } = useTheme();

const isAdmin = computed(() => route.path.startsWith('/admin'));

// 双主题外壳初始化：恢复上次选择 + 按当前路由推断外壳
initSiteThemes();
syncFromPath(route.path);

// 路由切换时自动套用对应主题外壳
watch(
  () => route.path,
  (path: string) => { if (!path.startsWith('/admin')) syncFromPath(path); },
);

// 主题外壳切换时应用该主题配置的配色
watch(active, (id) => {
  const key = id as 'personal' | 'hub';
  const color = themeConfig.value?.[key]?.colorKey;
  if (color) setColor(color as Parameters<typeof setColor>[0]);
});

// 根据站点设置切换 fancy-mode（云雾特效按钮），但 /admin 后台页面不应用
watchEffect(() => {
  document.documentElement.classList.toggle('fancy-mode', fancyButtons.value && !isAdmin.value);
});

// 语言同步：settings 加载完成后同步到 i18n
watchEffect(() => {
  if (loaded.value && siteLanguage.value) {
    setLang(siteLanguage.value);
  }
});

// 视频站备用入口：任何页面 Alt+Shift+V 直达（入口隐藏时仍可用）
function onSecretShortcut(e: KeyboardEvent) {
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
  if (e.key?.toLowerCase() !== 'v') return;
  if (route.path.startsWith('/video')) return;
  e.preventDefault();
  void router.push('/video');
}
onMounted(() => window.addEventListener('keydown', onSecretShortcut));
onUnmounted(() => window.removeEventListener('keydown', onSecretShortcut));

// 初始化单例音乐播放器（音频元素与事件监听）
initMusic();
useFontLoader();
</script>

<template>
  <div
    class="min-h-screen text-slate-800 transition-colors duration-300 dark:text-slate-200"
    :class="isHub && !isAdmin ? 'site-theme-hub' : 'site-theme-personal'"
  >
    <!-- 全页面动态虚化背景：admin 后台页面不显示 -->
    <AnimatedBackground v-if="!isAdmin" />
    <AppNavbar />
    <RouterView v-slot="{ Component }">
      <Transition name="page" mode="out-in">
        <component :is="Component" />
      </Transition>
    </RouterView>
    <!-- 页脚：娱乐主题下不显示（个人介绍/导航/联系方式属于个人站；娱乐页自带版权说明） -->
    <AppFooter v-if="isAdmin || !isHub" />
    <BackToTop />
    <!-- 音乐悬浮球与歌词窗：admin 后台 / 娱乐中心主题不显示（娱乐主题主打大气简单） -->
    <MusicFloatingBall v-if="!isAdmin && !isHub" />
    <MusicLyricWindow v-if="!isAdmin && !isHub" />
    <SiteCompanion v-if="!isAdmin && !isHub" />
    <!-- 全局提示组件（Teleport 到 body，不受 z-index 影响） -->
    <ToastContainer />
    <ConfirmDialog />
    <PageGuardDialog />
    <GlobalLoading />
  </div>
</template>
