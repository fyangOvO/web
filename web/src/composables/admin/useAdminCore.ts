import { computed, onMounted, onUnmounted, ref, watch, type WatchStopHandle } from 'vue';
import {
  adminLogin,
  adminMe,
  adminLogout,
  adminChangePassword,
  setAdminToken,
  adminGetCalendar,
  onAdminUnauthorized,
} from '../../api';
import { router } from '../../router';
import { showToast } from './adminToast';
import { useSettings } from '../useSettings';
import { ADMIN_QUICK_LINKS } from './useAdminQuickLinks';
import {
  albumCategories,
  banners,
  comments,
  contacts,
  errMsg,
  friendLinks,
  is401,
  loadAll,
  loadProfile,
  messages,
  notes,
  planItems,
  posts,
  projects,
} from './useAdminData';

type Tab =
  | 'posts'
  | 'projects'
  | 'notes'
  | 'comments'
  | 'friendlinks'
  | 'messages'
  | 'contacts'
  | 'nav'
  | 'album'
  | 'profile'
  | 'navbar'
  | 'banners'
  | 'plans'
  | 'calendar'
  | 'pages'
  | 'sources'
  | 'source-doc'
  | 'source-config'
  | 'themes'
  | 'hub-config'
  | 'album-layout'
  | 'language'
  | 'font'
  | 'click-fx'
  | 'music'
  | 'background'
  | 'fx-templates'
  | 'companion'
  | 'visitor';

/**
 * 后台主题大类（导航顶层分类）。
 * 预留扩展：将来新增主题时，在 DOMAINS 追加一项、并给对应功能分组标注 domain 即可。
 * common（通用配置）约定固定在最后，不参与顺序调整。
 */
export type AdminDomain = 'personal' | 'hub' | 'analytics' | 'common';

export interface DomainDef {
  key: AdminDomain;
  label: string;
  icon: string;
}

export const DOMAINS: DomainDef[] = [
  { key: 'personal', label: 'admin.domain.personal', icon: 'user' },
  { key: 'hub', label: 'admin.domain.hub', icon: 'sparkle' },
  { key: 'analytics', label: 'admin.domain.analytics', icon: 'chart' },
  { key: 'common', label: 'admin.domain.common', icon: 'settings' }, // 固定最后
];

interface TabItem {
  key: Tab;
  label: string;
  icon: string;
  desc: string;
}

interface TabGroup {
  key: string;
  label: string;
  icon: string;
  desc: string;
  domain: AdminDomain;
  items: TabItem[];
}

/**
 * 后台功能分组：分组的 domain 决定它归到哪个主题大类。
 * personal = 个人网站，hub = 娱乐中心，common = 通用配置（全站生效）。
 */
const TAB_GROUPS: TabGroup[] = [
  /* ---------- 个人网站 ---------- */
  {
    key: 'content',
    domain: 'personal',
    label: 'admin.group.content',
    icon: 'book',
    desc: 'admin.group.content',
    items: [
      { key: 'posts', label: 'admin.tab.posts', icon: 'book', desc: 'admin.tab.posts' },
      { key: 'projects', label: 'admin.tab.projects', icon: 'layers', desc: 'admin.tab.projects' },
      { key: 'notes', label: 'admin.tab.notes', icon: 'camera', desc: 'admin.tab.notes' },
      { key: 'album', label: 'admin.tab.album', icon: 'image', desc: 'admin.tab.album' },
      { key: 'plans', label: 'admin.tab.plans', icon: 'compass', desc: 'admin.tab.plans' },
      { key: 'calendar', label: 'admin.tab.calendar', icon: 'calendar', desc: 'admin.tab.calendar' },
      { key: 'banners', label: 'admin.tab.banners', icon: 'image', desc: 'admin.tab.banners' },
    ],
  },
  {
    key: 'interact',
    domain: 'personal',
    label: 'admin.group.interaction',
    icon: 'message',
    desc: 'admin.group.interaction',
    items: [
      { key: 'comments', label: 'admin.tab.comments', icon: 'message', desc: 'admin.tab.comments' },
      { key: 'messages', label: 'admin.tab.messages', icon: 'mail', desc: 'admin.tab.messages' },
      { key: 'friendlinks', label: 'admin.tab.friendlinks', icon: 'external', desc: 'admin.tab.friendlinks' },
      { key: 'contacts', label: 'admin.tab.contacts', icon: 'send', desc: 'admin.tab.contacts' },
    ],
  },
  {
    key: 'site',
    domain: 'personal',
    label: 'admin.group.site',
    icon: 'settings',
    desc: 'admin.group.site',
    items: [
      { key: 'nav', label: 'admin.tab.nav', icon: 'link', desc: 'admin.tab.nav' },
      { key: 'navbar', label: 'admin.tab.navbar', icon: 'menu', desc: 'admin.tab.navbar' },
      { key: 'profile', label: 'admin.tab.profile', icon: 'user', desc: 'admin.tab.profile' },
      { key: 'album-layout', label: 'admin.tab.albumLayout', icon: 'image', desc: 'admin.tab.albumLayout' },
      { key: 'music', label: 'admin.tab.music', icon: 'music', desc: 'admin.tab.music' },
      { key: 'fx-templates', label: 'admin.tab.fxTemplates', icon: 'grid', desc: 'admin.tab.fxTemplates' },
      { key: 'companion', label: 'admin.tab.companion', icon: 'heart', desc: 'admin.tab.companion' },
    ],
  },
  /* ---------- 娱乐中心 ---------- */
  {
    key: 'hub',
    domain: 'hub',
    label: 'admin.group.hub',
    icon: 'sparkle',
    desc: 'admin.group.hub',
    items: [
      { key: 'hub-config', label: 'admin.tab.hubConfig', icon: 'sparkle', desc: 'admin.tab.hubConfig' },
      { key: 'sources', label: 'admin.tab.sources', icon: 'link', desc: 'admin.tab.sources' },
      { key: 'source-doc', label: 'admin.tab.sourceDoc', icon: 'book', desc: 'admin.tab.sourceDoc' },
      { key: 'source-config', label: 'admin.tab.sourceConfig', icon: 'grid', desc: 'admin.tab.sourceConfig' },
    ],
  },
  /* ---------- 视图中心（数据统计，固定倒数第二） ---------- */
  {
    key: 'analytics',
    domain: 'analytics',
    label: 'admin.group.analytics',
    icon: 'chart',
    desc: 'admin.group.analytics',
    items: [
      { key: 'visitor', label: 'admin.tab.visitor', icon: 'chart', desc: 'admin.tab.visitor' },
    ],
  },
  /* ---------- 通用配置（固定最后） ---------- */
  {
    key: 'common-visual',
    domain: 'common',
    label: 'admin.group.commonVisual',
    icon: 'sparkle',
    desc: 'admin.group.commonVisual',
    items: [
      { key: 'click-fx', label: 'admin.tab.clickFx', icon: 'sparkle', desc: 'admin.tab.clickFx' },
      { key: 'background', label: 'admin.tab.background', icon: 'layers', desc: 'admin.tab.background' },
    ],
  },
  {
    key: 'common-site',
    domain: 'common',
    label: 'admin.group.commonSite',
    icon: 'settings',
    desc: 'admin.group.commonSite',
    items: [
      { key: 'themes', label: 'admin.tab.themes', icon: 'sparkle', desc: 'admin.tab.themes' },
      { key: 'language', label: 'admin.tab.language', icon: 'globe', desc: 'admin.tab.language' },
      { key: 'font', label: 'admin.tab.font', icon: 'type', desc: 'admin.tab.font' },
      { key: 'pages', label: 'admin.tab.pages', icon: 'globe', desc: 'admin.tab.pages' },
    ],
  },
];

/** 扁平化的 tab 清单，便于查找当前项 */
const TABS: TabItem[] = TAB_GROUPS.flatMap((g) => g.items);

/** 展开分组（受控，点击组头折叠/展开） */
/** 默认全部折叠；只有用户点开分组或点导航项时才展开对应分组 */
const expandedGroups = ref<Record<string, boolean>>({
  content: false,
  interact: false,
  site: false,
  hub: false,
  analytics: false,
  'common-visual': false,
  'common-site': false,
  'pages-personal': false,
  'pages-hub': false,
});

/** 左栏是否收起（整体折叠，让内容区占满宽度） */
const sidebarCollapsed = ref(false);

/** 移动端是否展开左侧导航抽屉 */
const mobileNavOpen = ref(false);

const COLLAPSE_KEY = 'admin_sidebar_collapsed';

/** 当前选中的主题大类（由当前路由所属功能推断，无需单独持久化） */
const activeDomain = ref<AdminDomain>('personal');

/** 某大类下的功能分组（用于侧栏按大类过滤） */
const domainGroups = computed(() => TAB_GROUPS.filter((g) => g.domain === activeDomain.value));

/** 某 tab 归属的主题大类 */
function domainOfTab(key: Tab): AdminDomain {
  return TAB_GROUPS.find((g) => g.items.some((i) => i.key === key))?.domain ?? 'personal';
}

export const checking = ref(true);
export const loggedIn = ref(false);
const password = ref('');
const showPassword = ref(false);
const loginError = ref('');
const loginBusy = ref(false);

function isTabKey(v: unknown): v is Tab {
  return typeof v === 'string' && TABS.some((t) => t.key === v);
}

/** 从嵌套路由（name: admin-xxx）或路径中解析当前功能键 */
function readSection(): Tab {
  const route = router.currentRoute.value;
  const name = String(route.name ?? '');
  const fromName = name.startsWith('admin-') ? name.slice(6) : '';
  const fromPath = String(route.path ?? '').split('/')[2] ?? '';
  const key = isTabKey(fromName) ? fromName : fromPath;
  return isTabKey(key) ? key : 'posts';
}

/** 当前功能由路由决定：/admin/posts、/admin/settings ... */
const tab = computed<Tab>({
  get: () => readSection(),
  set: (key) => {
    if (key !== readSection()) void router.push(`/admin/${key}`);
  },
});

const currentGroup = computed(
  () => TAB_GROUPS.find((g) => g.items.some((i) => i.key === tab.value)) ?? TAB_GROUPS[0],
);
const currentTabMeta = computed(() => TABS.find((t) => t.key === tab.value) ?? TABS[0]);

/** 路由变化时同步大类高亮（深链接 /admin/sources 自动落到娱乐中心） */
watch(tab, (key) => {
  activeDomain.value = domainOfTab(key);
});

/** 切换主题大类：同步高亮并跳到该大类第一个功能 */
function switchDomain(domain: AdminDomain) {
  activeDomain.value = domain;
  const group = domainGroups.value.find((g) => g.items.length);
  const first = group?.items[0];
  if (first && first.key !== tab.value) selectTab(first.key);
}

/** 日曆日程数量（後台概覽卡用） */
const calendarEvents = ref<{ id: string }[]>([]);
void adminGetCalendar().then((d) => { calendarEvents.value = d.events; }).catch(() => {});

/** 顶部概览：显示在后台「常用入口」里配置的模块，点击直达对应路由 */
const OVERVIEW_COUNTS: Record<string, () => number> = {
  posts: () => posts.value.length,
  projects: () => projects.value.length,
  notes: () => notes.value.length,
  messages: () => messages.value.length + contacts.value.filter((c) => !c.read).length,
  comments: () => comments.value.length,
  friendlinks: () => friendLinks.value.length,
  contacts: () => contacts.value.length,
  plans: () => planItems.value.length,
  banners: () => banners.value.length,
  album: () => albumCategories.value.length,
  calendar: () => calendarEvents.value.length,
};

const overviewCards = computed(() => {
  const { adminQuickLinks } = useSettings();
  return adminQuickLinks.value
    .map((key) => ADMIN_QUICK_LINKS.find((item) => item.key === key))
    .filter((item): item is (typeof ADMIN_QUICK_LINKS)[number] => !!item)
    .map((item) => ({
      key: item.key as Tab,
      label: item.label,
      value: (OVERVIEW_COUNTS[item.key] || (() => 0))(),
      icon: item.icon,
      tone: item.tone,
    }));
});

function selectTab(key: Tab) {
  tab.value = key; // setter 会 push 到 /admin/:section，浏览器前进后退可用
  ensureGroupExpanded(key);
  mobileNavOpen.value = false;
}

function toggleGroup(key: string) {
  expandedGroups.value[key] = !expandedGroups.value[key];
}

/** 当前 tab 所在分组，若被折叠则自动展开（保证选中项始终可见） */
function ensureGroupExpanded(key: Tab) {
  const g = TAB_GROUPS.find((grp) => grp.items.some((i) => i.key === key));
  if (g && !expandedGroups.value[g.key]) expandedGroups.value[g.key] = true;
}

/* ---------------- 会话 ---------------- */

async function doLogin() {
  loginError.value = '';
  if (!password.value.trim()) {
    loginError.value = '请输入密码';
    return;
  }
  loginBusy.value = true;
  try {
    const { token } = await adminLogin(password.value);
    setAdminToken(token);
    loggedIn.value = true;
    password.value = '';
    showPassword.value = false;
    await loadAll();
    await loadProfile();
  } catch (e: any) {
    loginError.value = e?.response?.data?.error ?? '登录失败，请确认后端服务已启动';
  } finally {
    loginBusy.value = false;
  }
}

function logout() {
  adminLogout().catch(() => {
    /* 后端不可达也照常本地登出 */
  });
  setAdminToken('');
  loggedIn.value = false;
  showToast('已退出登录');
}

/* ---------------- 修改密码弹层 ---------------- */
const pwdOpen = ref(false);
const pwdBusy = ref(false);
const pwdForm = ref({ old: '', next: '', confirm: '' });
const pwdErr = ref('');

function openPwd() {
  pwdForm.value = { old: '', next: '', confirm: '' };
  pwdErr.value = '';
  pwdOpen.value = true;
}

function closePwd() {
  pwdOpen.value = false;
  pwdErr.value = '';
}

async function submitPwd() {
  const errors: string[] = [];
  if (!pwdForm.value.old) errors.push('请输入旧密码');
  if (!pwdForm.value.next) errors.push('请输入新密码');
  if (!pwdForm.value.confirm) errors.push('请再次输入新密码');
  if (pwdForm.value.next && pwdForm.value.next.length < 6) errors.push('新密码至少 6 位');
  if (pwdForm.value.next && pwdForm.value.next.length > 64) errors.push('新密码最多 64 位');
  if (pwdForm.value.next && pwdForm.value.confirm && pwdForm.value.next !== pwdForm.value.confirm) {
    errors.push('两次输入的新密码不一致');
  }
  if (pwdForm.value.old && pwdForm.value.next && pwdForm.value.old === pwdForm.value.next) {
    errors.push('新密码不能与旧密码相同');
  }
  if (errors.length) {
    pwdErr.value = errors[0];
    return;
  }
  pwdBusy.value = true;
  pwdErr.value = '';
  try {
    await adminChangePassword({
      oldPassword: pwdForm.value.old,
      newPassword: pwdForm.value.next,
    });
    // 改密后后端已撤销全部会话（含当前），本地同步登出并跳转登录态
    setAdminToken('');
    loggedIn.value = false;
    showToast('密码已修改，请用新密码重新登录');
    closePwd();
  } catch (e: unknown) {
    const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
    pwdErr.value = msg || '修改失败，请稍后再试';
  } finally {
    pwdBusy.value = false;
  }
}

/** 生命周期只建立一次，避免 Layout 重复挂载导致 watch 叠加 */
let lifecycleInited = false;

// 会话失效订阅放在模块级单例：api 层收到 401 会清 token 并通知这里，
// 立刻回到登录界面，避免停留在「假登录」状态反复弹「请刷新页面」。
// 不随 Layout 挂载/卸载反复注册。
onAdminUnauthorized(() => {
  loggedIn.value = false;
  loginError.value = '登录已过期，请重新登录';
  showToast('登录已过期，请重新登录');
});

export function initAdminLifecycle(): void {
  if (lifecycleInited) return;
  lifecycleInited = true;
  const stops: WatchStopHandle[] = [];

  onMounted(async () => {
    // 恢复上次的导航收起状态
    sidebarCollapsed.value = localStorage.getItem(COLLAPSE_KEY) === '1';

    // 旧链接 /admin?tab=xxx 自动迁移到 /admin/xxx，避免收藏夹失效
    const legacyTab = router.currentRoute.value.query.tab;
    if (isTabKey(legacyTab)) {
      void router.replace(`/admin/${legacyTab}`);
    } else if (!readSection()) {
      void router.replace('/admin/posts');
    }
    // 分组默认全部折叠，不因当前路由自动展开

    const tokenAtMount = localStorage.getItem('admin_token') ?? '';
    try {
      if (tokenAtMount) {
        await adminMe();
        loggedIn.value = true;
        await loadAll();
        await loadProfile();
      }
    } catch (e) {
      // 401 由 api 层响应拦截器统一处理（清 token + 通知回到登录界面 + 提示），
      // 这里不再重复弹提示。
      if (!is401(e)) {
        // 网络错误（如后端未启动）：保留 token，恢复后刷新即可
        showToast('无法连接后端，请确认服务已启动');
      }
    } finally {
      checking.value = false;
    }
  });

  // 分组展开完全由用户点击控制；路由变化不再自动展开

  /** 左栏收起状态持久化 */
  stops.push(
    watch(sidebarCollapsed, (v) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0');
      } catch {
        /* 忽略隐私模式下的写入失败 */
      }
    }),
  );

  /** 移动端抽屉打开时锁定页面滚动，关闭后恢复 */
  stops.push(
    watch(mobileNavOpen, (open) => {
      document.body.style.overflow = open ? 'hidden' : '';
    }),
  );

  onUnmounted(() => {
    stops.forEach((stop) => stop());
    // 离开后台页时确保不残留滚动锁
    document.body.style.overflow = '';
    lifecycleInited = false;
  });
}

export function useAdminCore() {
  return {
    checking,
    loggedIn,
    password,
    showPassword,
    loginError,
    loginBusy,
    doLogin,
    logout,
    is401,
    errMsg,
    pwdOpen,
    pwdBusy,
    pwdForm,
    pwdErr,
    openPwd,
    closePwd,
    submitPwd,
    TAB_GROUPS,
    TABS,
    DOMAINS,
    domainGroups,
    activeDomain,
    switchDomain,
    tab,
    currentGroup,
    currentTabMeta,
    expandedGroups,
    sidebarCollapsed,
    mobileNavOpen,
    selectTab,
    toggleGroup,
    ensureGroupExpanded,
    isTabKey,
    readSection,
    overviewCards,
    initAdminLifecycle,
  };
}
