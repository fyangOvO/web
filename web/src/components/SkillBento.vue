<script setup lang="ts">
import type { Skill } from '../types';
import AppIcon from './ui/AppIcon.vue';
import SpotlightCard from './ui/SpotlightCard.vue';

defineProps<{ skills: Skill[] }>();
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    <SpotlightCard
      v-for="(s, i) in skills"
      :key="s.id"
      class="glass p-6"
      :class="i === 0 ? 'sm:col-span-2 lg:col-span-2' : ''"
    >
      <div class="flex h-full flex-col gap-4">
        <div
          class="grid size-11 place-items-center rounded-xl bg-gradient-to-br ui-bg-accent-gradient ui-text-accent"
        >
          <AppIcon :name="s.icon" class="size-5" />
        </div>
        <div>
          <h3 class="text-base font-semibold">{{ s.category }}</h3>
          <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {{ s.desc }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <span
            v-for="item in s.items"
            :key="item"
            class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors ui-border-accent-hover ui-hover-accent dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 "
          >
            {{ item }}
          </span>
        </div>
      </div>
    </SpotlightCard>
  </div>
</template>
