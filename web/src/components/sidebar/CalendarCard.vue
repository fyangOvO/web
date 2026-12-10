<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
// lunar-javascript 体积较大：组件挂载后再动态加载，避免阻塞页面首帧
import type { Solar } from 'lunar-javascript';
import AppIcon from '../ui/AppIcon.vue';
import { useI18n } from '../../composables/useI18n';
import { getCalendarEvents } from '../../api';

const { $t, $tFmt } = useI18n();
const router = useRouter();
const eventDates = ref<Set<string>>(new Set());
const SolarCtor = ref<typeof Solar | null>(null);
let disposed = false;

onMounted(() => {
  void (async () => {
    try {
      // CJS 模块：优先取 default.Solar，同时兜底兼容 ESM 命名导出
      const mod = await import('lunar-javascript');
      const ctor = (mod as { default?: { Solar: typeof Solar } }).default?.Solar
        ?? (mod as unknown as { Solar: typeof Solar }).Solar;
      if (!disposed && ctor) SolarCtor.value = ctor;
    } catch (e) {
      console.warn('[calendar] 农历数据加载失败，降级为仅公历', e);
    }
  })();
  void getCalendarEvents()
    .then((list) => { if (!disposed) eventDates.value = new Set(list.map((e) => e.date)); })
    .catch(() => {});
});
onUnmounted(() => { disposed = true; });

const HOLIDAY_TARGET = '2026-09-25'; // 倒计时目标：中秋节

const now = new Date();
const viewY = ref(now.getFullYear());
const viewM = ref(now.getMonth()); // 0-based
const WEEKDAYS = computed(() => [
  $t('calendar.weekMon'), $t('calendar.weekTue'), $t('calendar.weekWed'),
  $t('calendar.weekThu'), $t('calendar.weekFri'), $t('calendar.weekSat'), $t('calendar.weekSun'),
]);

function pad(n: number) {
  return String(n).padStart(2, '0');
}
function iso(y: number, m: number, d: number) {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}
const todayISO = iso(now.getFullYear(), now.getMonth(), now.getDate());

interface Cell {
  d: number;
  iso: string;
  sub: string;
  holiday: boolean;
  blank: boolean;
}

/** 格子下方小字：节日（优先）> 农历日期（初一显示月份）；异常时安全回退 */
function cellInfo(y: number, m: number, d: number): { sub: string; holiday: boolean } {
  const S = SolarCtor.value; // computed 内的响应式读取：加载完成后 grid 自动重算
  if (!S) return { sub: '', holiday: false };
  try {
    const s = S.fromYmd(y, m + 1, d);
    const l = s.getLunar();
    const fest = l.getFestivals()[0] || s.getFestivals()[0];
    if (fest) return { sub: fest.slice(0, 2), holiday: true };
    if (l.getDay() === 1) {
      // getMonth() < 0 表示闰月，getMonthInChinese() 已含「闰」字，不可再手工拼前缀
      return { sub: `${l.getMonthInChinese()}月`, holiday: false };
    }
    return { sub: l.getDayInChinese(), holiday: false };
  } catch {
    return { sub: '', holiday: false };
  }
}

const grid = computed<Cell[]>(() => {
  const y = viewY.value;
  const m = viewM.value;
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // 周一为一周起始
  const dim = new Date(y, m + 1, 0).getDate();
  const arr: Cell[] = [];
  for (let i = 0; i < first; i++) arr.push({ d: 0, iso: '', sub: '', holiday: false, blank: true });
  for (let d = 1; d <= dim; d++) {
    const info = cellInfo(y, m, d);
    arr.push({ d, iso: iso(y, m, d), sub: info.sub, holiday: info.holiday, blank: false });
  }
  return arr;
});

const monthLabel = computed(() => $tFmt('calendar.monthLabel', { y: viewY.value, m: viewM.value + 1 }));

function openDay(date: string) {
  void router.push({ path: '/calendar', query: { date } });
}

function shiftMonth(delta: number) {
  let m = viewM.value + delta;
  let y = viewY.value;
  if (m < 0) {
    m = 11;
    y--;
  }
  if (m > 11) {
    m = 0;
    y++;
  }
  viewM.value = m;
  viewY.value = y;
}

const countdown = computed(() => {
  const t = new Date(`${HOLIDAY_TARGET}T00:00:00`).getTime();
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((t - n) / 86400000);
});
</script>

<template>
  <section class="glass rounded-3xl p-6">
    <div class="flex items-center justify-between">
      <button type="button" class="ui-hover-accent flex items-center gap-2 text-sm font-bold" @click="openDay(todayISO)">
        <span class="ui-icon-accent grid size-7 place-items-center rounded-lg">
          <AppIcon name="calendar" class="size-3.5" />
        </span>
        {{ $t('calendar.title') }}
        <AppIcon name="arrow-right" class="size-3 opacity-50" />
      </button>
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="ui-hover-accent grid size-7 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
          :aria-label="$t('calendar.prevMonth')"
          @click="shiftMonth(-1)"
        >
          <AppIcon name="arrow-right" class="size-3.5 rotate-180" />
        </button>
        <span class="min-w-16 text-center text-xs font-medium text-slate-500 dark:text-slate-400">{{ monthLabel }}</span>
        <button
          type="button"
          class="ui-hover-accent grid size-7 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
          :aria-label="$t('calendar.nextMonth')"
          @click="shiftMonth(1)"
        >
          <AppIcon name="arrow-right" class="size-3.5" />
        </button>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-7 gap-1 text-center">
      <span v-for="w in WEEKDAYS" :key="w" class="py-1 text-[11px] font-medium text-slate-400">
        {{ w }}
      </span>
      <template v-for="c in grid" :key="c.iso || `b${grid.indexOf(c)}`">
        <span v-if="c.blank" class="aspect-square text-[11px] leading-none" />
        <button
          v-else
          type="button"
          class="relative grid aspect-square place-items-center rounded-lg text-[13px] transition-all hover:-translate-y-0.5"
          :class="[
            c.iso === todayISO
              ? 'ui-active-gradient font-bold'
              : c.holiday
                ? 'ui-bg-accent-soft ui-text-accent-2 font-semibold'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
          ]"
          @click="openDay(c.iso)"
        >
          {{ c.d }}
          <span
            v-if="c.iso !== todayISO"
            class="absolute bottom-0.5 left-1/2 max-w-full -translate-x-1/2 truncate text-[9px] font-medium leading-none"
            :class="c.holiday ? 'ui-text-accent-2' : 'text-slate-400 dark:text-slate-500'"
          >
            {{ c.sub }}
          </span>
          <span
            v-if="eventDates.has(c.iso)"
            class="cal-event-dot absolute right-1 top-1 size-1.5 rounded-full"
          />
        </button>
      </template>
    </div>

    <div class="ui-bg-accent-gradient mt-4 flex items-center justify-between rounded-2xl px-4 py-3">
      <span class="text-xs text-slate-500 dark:text-slate-400">{{ $t('calendar.until') }}</span>
      <span class="ui-text-accent-2 text-sm font-bold">
        <template v-if="countdown > 0">{{ countdown }} {{ $t('calendar.days') }}</template>
        <template v-else-if="countdown === 0">{{ $t('calendar.today') }}</template>
        <template v-else>{{ $t('calendar.passed') }}</template>
      </span>
    </div>

    <button
      type="button"
      class="ui-text-accent ui-hover-accent mt-4 flex w-full items-center justify-center gap-1 rounded-xl border border-slate-200/70 py-2 text-xs font-medium transition-colors dark:border-slate-700"
      @click="openDay(todayISO)"
    >
      查看完整日曆與黃曆詳情
      <AppIcon name="arrow-right" class="size-3" />
    </button>
  </section>
</template>
