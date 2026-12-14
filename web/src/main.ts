import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { useTheme } from './composables/useTheme';
import { useI18n } from './composables/useI18n';
import { installFetchLoading } from './composables/useGlobalLoading';
import { reveal } from './directives/reveal';
import { installVisitorTracking } from './composables/useVisitorTracking';
import './style.css';

// 挂载前先应用主题，避免首屏闪烁
useTheme().initTheme();

// 把仍用原生 fetch 调 /api 的请求也纳入全局 loading（axios 实例走拦截器）
installFetchLoading();

const app = createApp(App);
// $t 以 $ 开头，不能通过 Options API 的 setup() return 暴露（会被 Vue 当保留前缀跳过），
// 全局注册后所有模板（含后台 Options API 组件）都可直接用 $t(...)。
app.config.globalProperties.$t = useI18n().$t;
app.use(router).directive('reveal', reveal).mount('#app');

// 全站访客行为采集（路由浏览 / 内容观看 / 点击），不侵入任何业务页面
installVisitorTracking(router);
