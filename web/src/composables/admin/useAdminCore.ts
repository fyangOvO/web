import { computed, onMounted, onUnmounted, ref, watch, type WatchStopHandle } from 'vue';
import { adminLogin, adminMe, adminLogout, adminChangePassword, setAdminToken } from '../../api';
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
  | 'pages'
  | 'album-layout'
  | 'language'
  | 'font'
  | 'click-fx'
  | 'music'
  | 'background'
  | 'fx-templates'
  | 'companion';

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
  items: TabItem[];
}

/** 后台功能分组：分组直接决定左侧导航的结构 */
const TAB_GROUPS: TabGroup[] = [
  {
    key: 'content',
    label: 'admin.group.content',
    icon: 'book',
    desc: 'admin.group.content',
    items: [
      { key: 'posts', label: 'admin.tab.posts', icon: 'book', desc: 'admin.tab.posts' },
      { key: 'projects', label: 'admin.tab.projects', icon: 'layers', desc: 'admin.tab.projects' },
      { key: 'notes', label: 'admin.tab.notes', icon: 'camera', desc: 'admin.tab.notes' },
      { key: 'album', label: 'admin.tab.album', icon: 'image', desc: 'admin.tab.album' },
      { key: 'plans', label: 'admin.tab.plans', icon: 'compass', desc: 'admin.tab.plans' },
      { key: 'banners', label: 'admin.tab.banners', icon: 'image', desc: 'admin.tab.banners' },
    ],
  },
  {
    key: 'interact',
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
    label: 'admin.group.site',
    icon: 'settings',
    desc: 'admin.group.site',
    items: [
      { key: 'nav', label: 'admin.tab.nav', icon: 'link', desc: 'admin.tab.nav' },
      { key: 'navbar', label: 'admin.tab.navbar', icon: 'menu', desc: 'admin.tab.navbar' },
      { key: 'pages', label: 'admin.tab.pages', icon: 'globe', desc: 'admin.tab.pages' },
      { key: 'profile', label: 'admin.tab.profile', icon: 'user', desc: 'admin.tab.profile' },
      { key: 'album-layout', label: 'admin.tab.albumLayout', icon: 'image', desc: 'admin.tab.albumLayout' },
      { key: 'language', label: 'admin.tab.language', icon: 'globe', desc: 'admin.tab.language' },
      { key: 'font', label: 'admin.tab.font', icon: 'type', desc: 'admin.tab.font' },
    ],
  },
  {
    key: 'visual',
    label: 'admin.group.visual',
    icon: 'sparkle',
    desc: 'admin.group.visual',
    items: [
      { key: 'click-fx', label: 'admin.tab.clickFx', icon: 'sparkle', desc: 'admin.tab.clickFx' },
      { key: 'music', label: 'admin.tab.music', icon: 'music', desc: 'admin.tab.music' },
      { key: 'background', label: 'admin.tab.background', icon: 'layers', desc: 'admin.tab.background' },
      { key: 'fx-templates', label: 'admin.tab.fxTemplates', icon: 'grid', desc: 'admin.tab.fxTemplates' },
      { key: 'companion', label: 'admin.tab.companion', icon: 'heart', desc: 'admin.tab.companion' },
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
  visual: false,
  'frontend-pages': false,
});

/** 左栏是否收起（整体折叠，让内容区占满宽度） */
const sidebarCollapsed = ref(false);

/** 移动端是否展开左侧导航抽屉 */
const mobileNavOpen = ref(false);

const COLLAPSE_KEY = 'admin_sidebar_collapsed';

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
      if (is401(e)) {
        // 会话过期：只提示不清除，避免旧检查晚到时误删新登录写入的 token
        showToast('登录已过期，请重新登录');
      } else {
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
