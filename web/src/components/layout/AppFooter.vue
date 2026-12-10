<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import AppIcon from '../ui/AppIcon.vue';
import { useI18n } from '../../composables/useI18n';
import { getProfile } from '../../api';
import type { Profile } from '../../types';
import { CONTACT_EMAIL, resolveSocials } from '../../composables/useSocialLinks';
import { useSettings } from '../../composables/useSettings';

const { $t } = useI18n();
const year = new Date().getFullYear();
const profile = ref<Profile | null>(null);
const socials = computed(() => resolveSocials(profile.value?.socials));
const { adminPageLinks } = useSettings();

onMounted(async () => {
  try {
    profile.value = await getProfile();
  } catch {
    /* 页脚链接失败时回退到内置的真实地址 */
  }
});

// 前台页脚只认「启用」开关：enabled=false 的入口从页脚移除。
const disabledPaths = computed(
  () => new Set(adminPageLinks.value.filter((link) => !link.enabled).map((link) => link.path)),
);

const nav = computed(() => {
  // 个人站页脚只放本站内容；娱乐中心入口由顶部导航/主题切换承担，不在这里重复堆链接
  const items = [
    { to: "/about", label: $t('nav.about') },
    { to: "/projects", label: $t('nav.projects') },
    { to: "/blog", label: $t('nav.blog') },
    { to: "/guestbook", label: $t('nav.guestbook') },
    { to: "/contact", label: $t('contact.title') },
    { to: "/fx", label: "炫酷首页" },
  ];
  return items.filter((item) => !disabledPaths.value.has(item.to));
});

</script>

<template>
  <footer class="safe-bottom mt-16 border-t border-slate-200 dark:border-slate-800 md:mt-24">
    <div class="shell grid gap-8 py-10 md:grid-cols-3 md:gap-10 md:py-14">
      <div>
        <div class="flex items-center gap-2.5">
          <span
            class="grid size-8 place-items-center rounded-lg ui-icon-accent text-xs font-bold"
          >
            陽
          </span>
          <span class="font-semibold">柳絮.sun</span>
        </div>
        <p
          class="mt-4 text-sm leading-relaxed text-slate-500 dark:text-slate-400"
        >
          用代码构建更美好的互联网，记录技术思考与成长轨迹。这个站点是我的作品集、技术笔记与生活记录，欢迎交流。
        </p>
      </div>

      <div>
        <h4 class="text-sm font-semibold">{{ $t('nav.nav') }}</h4>
        <ul
          class="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-slate-500 dark:text-slate-400"
        >
          <li v-for="item in nav" :key="item.to">
            <RouterLink :to="item.to" class="link-underline">{{
              item.label
            }}</RouterLink>
          </li>
        </ul>
      </div>

      <div>
        <h4 class="text-sm font-semibold">{{ $t('contact.title') }}</h4>
        <div class="mt-4 space-y-2 text-sm text-slate-500 dark:text-slate-400">
          <p class="flex items-center gap-2">
            <AppIcon name="mail" class="size-4 ui-text-accent" />
            {{ profile?.email || CONTACT_EMAIL }}
          </p>
          <p class="flex items-center gap-2">
            <AppIcon name="map-pin" class="size-4 ui-text-accent" />
            江苏 · 南京
          </p>
          <div class="flex items-center gap-3 pt-2">
            <a
              v-for="s in socials"
              :key="s.name"
              :href="s.url"
              target="_blank"
              rel="noopener"
              :aria-label="s.name"
              class="grid size-9 place-items-center rounded-full border border-slate-200 text-slate-500 transition-colors ui-border-accent-hover ui-hover-accent dark:border-slate-700 dark:text-slate-400"
            >
              <AppIcon :name="s.icon" class="size-4" />
            </a>
          </div>
        </div>
      </div>
    </div>

    <div class="border-t border-slate-200 dark:border-slate-800">
      <div
        class="shell flex flex-col items-center justify-between gap-3 py-6 text-xs text-slate-500 dark:text-slate-500 sm:flex-row"
      >
        <p class="text-center sm:text-left">© {{ year }} 柳絮 · 保留所有权利</p>
        <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 sm:justify-start">
          <RouterLink to="/privacy" class="link-underline">隐私政策</RouterLink>
          <span class="flex items-center gap-1.5">
            <AppIcon name="shield" class="size-3.5" />
            苏ICP备XXXXXXXX号-1（占位）
          </span>
        </div>
        <p>Powered by Vue 3 · Node.js · Tailwind CSS</p>
      </div>
    </div>
  </footer>
</template>
