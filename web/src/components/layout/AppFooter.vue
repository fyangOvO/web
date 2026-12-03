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
const { videoHidden } = useSettings();

onMounted(async () => {
  try {
    profile.value = await getProfile();
  } catch {
    /* 页脚链接失败时回退到内置的真实地址 */
  }
});

const nav = computed(() => {
  const items = [
    { to: "/about", label: $t('nav.about') },
    { to: "/projects", label: $t('nav.projects') },
    { to: "/blog", label: $t('nav.blog') },
    { to: "/guestbook", label: $t('nav.guestbook') },
    { to: "/contact", label: $t('contact.title') },
    { to: "/fx", label: "炫酷首页" },
    { to: "/video", label: "视频研究所" },
    { to: "/novel", label: "小说阅读室" },
    { to: "/novel/shelf", label: "我的书架" },
  ];
  return videoHidden.value ? items.filter((item) => item.to !== '/video') : items;
});

</script>

<template>
  <footer class="mt-24 border-t border-slate-200 dark:border-slate-800">
    <div class="shell grid gap-10 py-14 md:grid-cols-3">
      <div>
        <div class="flex items-center gap-2.5">
          <span
            class="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 text-xs font-bold text-white"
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
            <AppIcon name="mail" class="size-4 text-cyan-500" />
            {{ profile?.email || CONTACT_EMAIL }}
          </p>
          <p class="flex items-center gap-2">
            <AppIcon name="map-pin" class="size-4 text-cyan-500" />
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
              class="grid size-9 place-items-center rounded-full border border-slate-200 text-slate-500 transition-colors hover:border-cyan-400 hover:text-cyan-500 dark:border-slate-700 dark:text-slate-400"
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
        <p>© {{ year }} 柳絮 · 保留所有权利</p>
        <div class="flex items-center gap-4">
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
