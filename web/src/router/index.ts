import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { guardPage } from '../composables/usePageGuard';

// VITE_APP_VARIANT=user  → 只保留前台页面（后台路由剔除）
// VITE_APP_VARIANT=admin → 只保留后台路由（根路径直达后台首页）
// 未设置时保持原有完整路由：本地 8888 开发与原部署行为完全不变。
const APP_VARIANT = (import.meta.env.VITE_APP_VARIANT as string) || '';

const allRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: () => import('../views/HomeView.vue'),
    meta: { title: '个人主页 · 技术作品集' },
  },
  {
    // 备用首页：集中展示站点背景与点击特效，不影响主首页
    path: '/fx',
    name: 'fx-home',
    component: () => import('../views/FxHomeView.vue'),
    meta: { title: '炫酷首页 · 特效实验室' },
  },
  {
    // 娱乐中心首页（主题二：小说/漫画/视频/短剧/直播聚合入口）
    path: '/hub',
    name: 'hub',
    component: () => import('../views/HubView.vue'),
    meta: { title: '娱乐中心' },
  },
  {
    // 统一收藏中心：汇总各板块的收藏/想看清单
    path: '/favorites',
    name: 'favorites',
    component: () => import('../views/FavoritesView.vue'),
    meta: { title: '我的收藏' },
  },
  {
    path: '/video',
    name: 'video',
    component: () => import('../views/VideoView.vue'),
    meta: { title: '视频研究所' },
  },
  {
    // 资源站独立前台页：从影视页侧栏拆出，用 tab 切换各资源站目录
    path: '/resources',
    name: 'resources',
    component: () => import('../views/ResourceSitesView.vue'),
    meta: { title: '资源站导航' },
  },
  {
    path: '/video/watch/:id',
    name: 'video-watch',
    component: () => import('../views/VideoWatchView.vue'),
    meta: { title: '正在播放' },
  },
  {
    path: '/parse',
    name: 'webparse',
    component: () => import('../views/WebParseView.vue'),
    meta: { title: '網頁解析' },
  },
  {
    path: '/live',
    name: 'live',
    component: () => import('../views/LiveView.vue'),
    meta: { title: '直播頻道' },
  },
  {
    path: '/live/watch/:id',
    name: 'live-watch',
    component: () => import('../views/LiveWatchView.vue'),
    meta: { title: '直播間' },
  },
  {
    path: '/novel',
    name: 'novel',
    component: () => import('../views/NovelCityView.vue'),
    meta: { title: '小说多源书城' },
  },
  {
    path: '/novel/classic',
    name: 'novel-classic',
    component: () => import('../views/NovelView.vue'),
    meta: { title: '小说阅读室' },
  },
  {
    path: '/manga',
    name: 'manga',
    component: () => import('../views/MangaView.vue'),
    meta: { title: '漫画阅读室' },
  },
  {
    path: '/manga/read-online',
    name: 'manga-online',
    component: () => import('../views/MangaOnlineView.vue'),
    meta: { title: '漫畫線上閱讀' },
  },
  {
    path: '/anime',
    name: 'anime',
    component: () => import('../views/AnimeView.vue'),
    meta: { title: '动漫频道' },
  },
  {
    path: '/shortdrama',
    name: 'shortdrama',
    component: () => import('../views/ShortDramaView.vue'),
    meta: { title: '短剧剧场' },
  },
  {
    path: '/orange-drama',
    name: 'orange-drama',
    component: () => import('../views/OrangeDramaView.vue'),
    meta: { title: '橙果短剧平台馆' },
  },
  {
    path: '/huangguo-drama',
    name: 'huangguo-drama',
    component: () => import('../views/HuangguoDramaView.vue'),
    meta: { title: '黃果劇場' },
  },
  {
    path: '/photo-gallery',
    name: 'photo-gallery',
    component: () => import('../views/PhotoGalleryView.vue'),
    meta: { title: '图片研究所' },
  },
  {
    path: '/games',
    name: 'games',
    component: () => import('../views/GameCardsView.vue'),
    meta: { title: 'game時代' },
  },
  {
    path: '/ai',
    name: 'ai-tools',
    component: () => import('../views/AiToolsView.vue'),
    meta: { title: 'AI 聊天 / 搜索' },
  },
  {
    path: '/toolbox',
    name: 'toolbox',
    component: () => import('../views/ToolboxView.vue'),
    meta: { title: '工具箱 / 网址导航' },
  },
  {
    path: '/adult-sites',
    name: 'adult-sites',
    component: () => import('../views/AdultSitesView.vue'),
    meta: { title: '娛樂外鏈' },
  },
  {
    path: '/hub-links',
    name: 'hub-links',
    component: () => import('../views/HubLinksView.vue'),
    meta: { title: '娱乐天地 · 工具与外链' },
  },
  {
    path: '/novel/shelf',
    name: 'novel-shelf',
    component: () => import('../views/NovelShelfView.vue'),
    meta: { title: '我的书架' },
  },
  {
    path: '/novel/read/:id/:chapterId',
    name: 'novel-read',
    component: () => import('../views/NovelReadView.vue'),
    meta: { title: '正在阅读' },
  },
  {
    path: '/novel/source/book',
    name: 'novel-source-book',
    component: () => import('../views/NovelSourceBookView.vue'),
    meta: { title: '書籍詳情與閱讀' },
  },
  {
    path: '/about',
    name: 'about',
    component: () => import('../views/AboutView.vue'),
    meta: { title: '关于我' },
  },
  {
    path: '/projects',
    name: 'projects',
    component: () => import('../views/ProjectsView.vue'),
    meta: { title: '项目作品' },
  },
  {
    path: '/blog',
    name: 'blog',
    component: () => import('../views/BlogView.vue'),
    meta: { title: '博客文章' },
  },
  {
    path: '/blog/:id',
    name: 'blog-post',
    component: () => import('../views/BlogPostView.vue'),
    meta: { title: '文章详情' },
  },
  {
    path: '/essay',
    name: 'essay',
    component: () => import('../views/EssayView.vue'),
    meta: { title: '随笔' },
  },
  {
    path: '/essay/:id',
    name: 'essay-post',
    component: () => import('../views/BlogPostView.vue'),
    meta: { title: '随笔详情' },
  },
  {
    path: '/notes',
    name: 'notes',
    component: () => import('../views/NotesView.vue'),
    meta: { title: '图文' },
  },
  {
    path: '/nav',
    name: 'nav',
    component: () => import('../views/NavView.vue'),
    meta: { title: '网址导航' },
  },
  {
    path: '/guestbook',
    name: 'guestbook',
    component: () => import('../views/GuestbookView.vue'),
    meta: { title: '留言板' },
  },
  {
    path: '/contact',
    name: 'contact',
    component: () => import('../views/ContactView.vue'),
    meta: { title: '联系我' },
  },
  {
    path: '/album',
    name: 'album',
    component: () => import('../views/AlbumView.vue'),
    meta: { title: '私密相册' },
  },
  {
    path: '/album/:id',
    name: 'album-detail',
    component: () => import('../views/AlbumDetailView.vue'),
    meta: { title: '相册详情' },
  },
  {
    path: '/verse',
    name: 'verse',
    component: () => import('../views/VerseView.vue'),
    meta: { title: '拾句' },
  },
  {
    path: '/plans',
    name: 'plans',
    component: () => import('../views/PlansView.vue'),
    meta: { title: '计划' },
  },
  {
    path: '/calendar',
    name: 'calendar',
    component: () => import('../views/CalendarView.vue'),
    meta: { title: '日历 · 黄历详情' },
  },
  {
    path: '/plans/:id',
    name: 'plan-detail',
    component: () => import('../views/PlanDetailView.vue'),
    meta: { title: '计划详情' },
  },
  {
    path: '/travel',
    redirect: '/plans',
  },
  {
    path: '/privacy',
    name: 'privacy',
    component: () => import('../views/PrivacyView.vue'),
    meta: { title: '隐私政策' },
  },
  {
    path: '/admin',
    // 保留 ?tab=xxx，由 AdminLayout 迁移到 /admin/xxx，避免旧收藏夹失效
    redirect: (to) => ({ path: '/admin/posts', query: to.query }),
    component: () => import('../views/AdminLayout.vue'),
    meta: { title: '后台管理' },
    children: [
      { path: 'posts', name: 'admin-posts', component: () => import('../views/admin/AdminPostsPage.vue') },
      { path: 'projects', name: 'admin-projects', component: () => import('../views/admin/AdminProjectsPage.vue') },
      { path: 'notes', name: 'admin-notes', component: () => import('../views/admin/AdminNotesPage.vue') },
      { path: 'album', name: 'admin-album', component: () => import('../views/admin/AdminAlbumPage.vue') },
      { path: 'plans', name: 'admin-plans', component: () => import('../views/admin/AdminPlansPage.vue') },
      { path: 'calendar', name: 'admin-calendar', component: () => import('../views/admin/AdminCalendarPage.vue') },
      { path: 'banners', name: 'admin-banners', component: () => import('../views/admin/AdminBannersPage.vue') },
      { path: 'comments', name: 'admin-comments', component: () => import('../views/admin/AdminCommentsPage.vue') },
      { path: 'messages', name: 'admin-messages', component: () => import('../views/admin/AdminMessagesPage.vue') },
      { path: 'friendlinks', name: 'admin-friendlinks', component: () => import('../views/admin/AdminFriendlinksPage.vue') },
      { path: 'contacts', name: 'admin-contacts', component: () => import('../views/admin/AdminContactsPage.vue') },
      { path: 'nav', name: 'admin-nav', component: () => import('../views/admin/AdminNavPage.vue') },
      { path: 'navbar', name: 'admin-navbar', component: () => import('../views/admin/AdminNavbarPage.vue') },
      { path: 'pages', name: 'admin-pages', component: () => import('../views/admin/AdminPagesPage.vue') },
      { path: 'themes', name: 'admin-themes', component: () => import('../views/admin/AdminThemesPage.vue') },
      { path: 'hub-config', name: 'admin-hub-config', component: () => import('../views/admin/AdminHubConfigPage.vue') },
      { path: 'sources', name: 'admin-sources', component: () => import('../views/admin/AdminSourcesPage.vue') },
      { path: 'source-doc', name: 'admin-source-doc', component: () => import('../views/admin/SourceDocPage.vue') },
      { path: 'source-config', name: 'admin-source-config', component: () => import('../views/admin/SourceConfigPage.vue') },
      { path: 'visitor', name: 'admin-visitor', component: () => import('../views/admin/AdminVisitorStatsPage.vue') },
      { path: 'profile', name: 'admin-profile', component: () => import('../views/admin/AdminProfilePage.vue') },
      // 旧「站点设置」入口兼容，跳到拆分后的第一页
      { path: 'settings', redirect: '/admin/click-fx' },
      { path: 'album-layout', name: 'admin-album-layout', component: () => import('../views/admin/AdminAlbumLayoutPage.vue') },
      { path: 'language', name: 'admin-language', component: () => import('../views/admin/AdminLanguagePage.vue') },
      { path: 'font', name: 'admin-font', component: () => import('../views/admin/AdminFontPage.vue') },
      { path: 'click-fx', name: 'admin-click-fx', component: () => import('../views/admin/AdminClickEffectPage.vue') },
      { path: 'music', name: 'admin-music', component: () => import('../views/admin/AdminMusicPage.vue') },
      { path: 'background', name: 'admin-background', component: () => import('../views/admin/AdminBackgroundPage.vue') },
      { path: 'fx-templates', name: 'admin-fx-templates', component: () => import('../views/admin/AdminFxBackgroundsPage.vue') },
      { path: 'companion', name: 'admin-companion', component: () => import('../views/admin/AdminCompanionPage.vue') },
      { path: ':pathMatch(.*)*', redirect: '/admin/posts' },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
];

const routes: RouteRecordRaw[] =
  APP_VARIANT === 'admin'
    ? [
        { path: '/', redirect: '/admin/posts' },
        ...allRoutes.filter((r) => r.path === '/admin'),
        { path: '/:pathMatch(.*)*', redirect: '/admin/posts' },
      ]
    : APP_VARIANT === 'user'
      ? [
          ...allRoutes.filter((r) => r.path !== '/admin'),
          { path: '/:pathMatch(.*)*', redirect: '/' },
        ]
      : allRoutes;

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(_to, _from, savedPosition) {
    return savedPosition ?? { top: 0 };
  },
});

// 页面进入拦截：后台「页面导航配置」里打开「拦截」并设密码的页面，需验证后放行。
// 后台路由不拦截，避免把自己锁在门外。
router.beforeEach(async (to) => {
  if (to.path.startsWith('/admin')) return true;
  return guardPage(to);
});

router.afterEach((to) => {
  const base = '柳絮 · 个人主页';
  document.title = to.meta.title ? `${String(to.meta.title)} | ${base}` : base;
});
