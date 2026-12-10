<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getProjects } from '../api';
import type { Project } from '../types';
import ProjectCard from '../components/ProjectCard.vue';
import GeneratedCover from '../components/GeneratedCover.vue';
import AppIcon from '../components/ui/AppIcon.vue';
import { useI18n } from '../composables/useI18n';

const { $t } = useI18n();

const projects = ref<Project[]>([]);
const detail = ref<Project | null>(null);
const activeTag = ref($t('common.all'));
const loading = ref(true);
const error = ref('');

const tags = computed(() => {
  const set = new Set<string>();
  projects.value.forEach((p) => p.tags.forEach((t) => set.add(t)));
  return [$t('common.all'), ...set];
});

const filtered = computed(() =>
  activeTag.value === $t('common.all')
    ? projects.value
    : projects.value.filter((p) => p.tags.includes(activeTag.value))
);

onMounted(async () => {
  try {
    projects.value = await getProjects();
  } catch {
    error.value = $t('error.network');
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="shell pb-10 pt-28 md:pt-36">
    <div class="mb-10 text-center">
      <span class="text-sm font-semibold uppercase tracking-[0.2em] ui-text-accent">
        Projects
      </span>
      <h1 class="mt-2 text-3xl font-bold tracking-tight md:text-5xl">{{ $t('projects.title') }}</h1>
      <p class="mx-auto mt-4 max-w-xl text-slate-600 dark:text-slate-400">
        {{ $t('projects.subtitle') }}
      </p>
    </div>

    <!-- 标签筛选 -->
    <div v-reveal class="mb-10 flex flex-wrap justify-center gap-2.5">
      <button
        v-for="tag in tags"
        :key="tag"
        type="button"
        class="rounded-full px-4 py-2 text-sm font-medium transition-all"
        :class="
          activeTag === tag
            ? 'ui-active-gradient'
            : 'glass text-slate-600 ui-hover-accent dark:text-slate-300'
        "
        @click="activeTag = tag"
      >
        {{ tag }}
      </button>
    </div>

    <p v-reveal class="mb-6 text-sm text-slate-500 dark:text-slate-400">
      {{ $t('common.of') }} {{ filtered.length }} {{ $t('common.items') }}
    </p>

    <div v-if="loading" class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      <div v-for="i in 6" :key="i" class="skeleton h-72 rounded-2xl" />
    </div>

    <div v-else class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      <ProjectCard v-for="p in filtered" :key="p.id" :project="p" @detail="detail = $event" />
    </div>

    <p v-if="error" class="mt-10 flex items-center justify-center gap-2 text-sm text-red-500">
      <AppIcon name="alert-circle" class="size-4" />
      {{ error }}
    </p>

    <!-- 项目图文详情 -->
    <Teleport to="body">
      <Transition name="modal-pop">
        <div
          v-if="detail"
          class="modal-backdrop fixed inset-0 z-50 overflow-y-auto p-3 sm:p-6"
          @click.self="detail = null"
        >
          <div class="modal-surface mx-auto my-2 w-full max-w-5xl overflow-hidden rounded-[28px] sm:my-6">
            <div class="relative h-56 overflow-hidden sm:h-72">
              <GeneratedCover
                :seed="detail.id"
                :title="detail.title"
                :image="detail.cover"
                variant="wide"
                :icon="detail.icon"
                :show-title="false"
              />
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
              <button
                type="button"
                class="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/55"
                :aria-label="$t('common.close')"
                @click="detail = null"
              >
                <AppIcon name="close" class="size-5" />
              </button>
              <div class="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                <p class="text-xs font-semibold uppercase tracking-widest text-white/70">
                  PROJECT · {{ detail.tags[0] }}
                </p>
                <h2 class="mt-1 text-xl font-bold text-white sm:text-2xl">{{ detail.title }}</h2>
              </div>
            </div>

            <div class="grid gap-7 px-5 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div class="min-w-0">
                <p class="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{{ detail.desc }}</p>

                <div v-if="detail.details?.length" class="mt-6">
                  <h3 class="flex items-center gap-2 text-sm font-semibold ui-text-accent">
                    <AppIcon name="spark" class="size-4" />
                    {{ $t('projects.highlights') }}
                  </h3>
                  <ul class="mt-3 space-y-2.5">
                    <li
                      v-for="(item, i) in detail.details"
                      :key="i"
                      class="flex gap-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300"
                    >
                      <span
                        class="ui-bg-accent-soft ui-text-accent mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold"
                      >
                        {{ i + 1 }}
                      </span>
                      <span>{{ item }}</span>
                    </li>
                  </ul>
                </div>

                <div v-if="detail.gallery?.length" class="mt-7">
                  <h3 class="flex items-center gap-2 text-sm font-semibold ui-text-accent">
                    <AppIcon name="image" class="size-4" />
                    {{ $t('projects.gallery') }}
                  </h3>
                  <div class="mt-3 grid gap-3 sm:grid-cols-2">
                    <img
                      v-for="(img, i) in detail.gallery"
                      :key="img"
                      :src="img"
                      :alt="`${detail.title} ${i + 1}`"
                      class="aspect-video w-full rounded-xl object-cover"
                      loading="lazy"
                    />
                  </div>
                </div>
              </div>

              <aside class="h-fit rounded-2xl ui-bg-accent-gradient p-5">
                <h3 class="text-xs font-semibold uppercase tracking-widest ui-text-accent">
                  {{ $t('projects.techStack') }}
                </h3>
                <div class="mt-3 flex flex-wrap gap-2">
                  <span
                    v-for="t in detail.tech"
                    :key="t"
                    class="rounded-lg bg-white/70 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-900/70 dark:text-slate-200"
                  >
                    {{ t }}
                  </span>
                </div>
                <div class="mt-5 flex flex-wrap gap-4 border-t border-white/40 pt-4 dark:border-slate-700/60">
                  <a
                    :href="detail.demo"
                    target="_blank"
                    rel="noopener"
                    class="inline-flex items-center gap-1.5 text-sm font-medium ui-text-accent"
                    @click="detail.demo === '#' && $event.preventDefault()"
                  >
                    <AppIcon name="external" class="size-4" />
                    {{ $t('projects.demo') }}
                  </a>
                  <a
                    :href="detail.repo"
                    target="_blank"
                    rel="noopener"
                    class="inline-flex items-center gap-1.5 text-sm font-medium ui-text-accent"
                  >
                    <AppIcon name="github" class="size-4" />
                    {{ $t('projects.source') }}
                  </a>
                </div>
              </aside>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
