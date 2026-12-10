<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from '../components/ui/AppIcon.vue';
import {
  getCalendarMonth,
  getCalendarOverview,
  createCalendarEvent,
  toggleCalendarEvent,
  deleteCalendarEvent,
  getCalendarHistory,
  type CalendarCell,
  type CalendarOverview,
  type CalendarHistory,
  type CalendarTone,
} from '../api';

const route = useRoute();
const router = useRouter();

const today = new Date().toISOString().slice(0, 10);
const selected = ref(typeof route.query.date === 'string' ? route.query.date : today);
const viewYear = ref(Number(selected.value.slice(0, 4)) || new Date().getFullYear());
const viewMonth = ref(Number(selected.value.slice(5, 7)) || new Date().getMonth() + 1);

const grid = ref<CalendarCell[]>([]);
const overview = ref<CalendarOverview | null>(null);
const loading = ref(false);
const gridLoading = ref(false);
const monthLabel = computed(() => `${viewYear.value} 年 ${viewMonth.value} 月`);

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const TONES: { value: CalendarTone; label: string }[] = [
  { value: 'accent', label: '主题色' },
  { value: 'rose', label: '玫红' },
  { value: 'amber', label: '琥珀' },
  { value: 'emerald', label: '翠绿' },
  { value: 'violet', label: '紫罗兰' },
];
const REMINDERS = [
  { value: 0, label: '不提醒' },
  { value: 5, label: '提前 5 分钟' },
  { value: 15, label: '提前 15 分钟' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
  { value: 1440, label: '提前 1 天' },
];

const detail = computed(() => overview.value?.detail || null);
const selectedEvents = computed(() =>
  (overview.value?.events || []).filter((e) => e.date === selected.value));
const countdowns = computed(() => overview.value?.countdowns || []);
const festivals = computed(() => (overview.value?.festivals || []).slice(0, 16));

/* ---------------- 历史上的今天 ---------------- */
const history = ref<CalendarHistory | null>(null);
const historyLoading = ref(false);
const historyExpanded = ref(false);
const historyEvents = computed(() =>
  historyExpanded.value ? (history.value?.events || []) : (history.value?.events || []).slice(0, 5));

async function loadHistory() {
  historyLoading.value = true;
  try {
    history.value = await getCalendarHistory(selected.value);
    historyExpanded.value = false;
  } catch {
    history.value = null;
  } finally {
    historyLoading.value = false;
  }
}

const detailRows = computed(() => {
  const d = detail.value;
  if (!d) return [];
  return [
    { label: '农历', value: `${d.lunarDate} · ${d.lunarYear}年` },
    { label: '生肖', value: d.zodiac },
    { label: '星座', value: d.starSign },
    { label: '干支', value: d.ganZhi },
    { label: '年五行', value: d.yearElement },
    { label: '月五行', value: d.monthElement },
    { label: '日五行', value: d.dayElement },
    { label: '季节', value: d.season },
    { label: '节气', value: d.nextJieQi ? `${d.jieQi} · 下一个 ${d.nextJieQi}` : d.jieQi },
    { label: '星宿', value: d.star },
    { label: '十二神', value: d.tianShen },
    { label: '六曜', value: d.liuYao },
    { label: '冲煞', value: d.chongSha },
    { label: '彭祖百忌', value: d.pengZu },
    { label: '胎神占方', value: d.taiShen },
    { label: '儒略日', value: d.julian },
    { label: '佛历', value: d.buddhistYear },
    { label: '伊斯兰历', value: d.islamicDate },
  ];
});

async function loadMonth() {
  gridLoading.value = true;
  try {
    grid.value = await getCalendarMonth(viewYear.value, viewMonth.value);
  } finally {
    gridLoading.value = false;
  }
}

async function loadOverview() {
  loading.value = true;
  try {
    overview.value = await getCalendarOverview(selected.value);
  } finally {
    loading.value = false;
  }
}

function toDate(date: string) {
  selected.value = date;
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  if (y !== viewYear.value || m !== viewMonth.value) {
    viewYear.value = y;
    viewMonth.value = m;
  }
}

function shiftMonth(delta: number) {
  let m = viewMonth.value + delta;
  let y = viewYear.value;
  if (m < 1) { m = 12; y--; }
  if (m > 12) { m = 1; y++; }
  viewMonth.value = m;
  viewYear.value = y;
}

watch([viewYear, viewMonth], loadMonth);
watch(selected, () => {
  void loadOverview();
  void loadHistory();
  void router.replace({ query: { date: selected.value } });
});
onMounted(() => {
  void loadMonth();
  void loadOverview();
  void loadHistory();
  scheduleReminders();
});

/* ---------------- 新建日程 ---------------- */
const formOpen = ref(false);
const formBusy = ref(false);
const formError = ref('');
const form = ref({
  title: '',
  time: '',
  note: '',
  reminder: 0,
  tone: 'accent' as CalendarTone,
});

function openForm() {
  form.value = {
    title: '', time: '', note: '', reminder: 0,
    tone: 'accent' as CalendarTone,
  };
  formError.value = '';
  formOpen.value = true;
}

async function submitForm() {
  if (!form.value.title.trim()) {
    formError.value = '请填写日程标题';
    return;
  }
  formBusy.value = true;
  try {
    await createCalendarEvent({ ...form.value, date: selected.value });
    formOpen.value = false;
    await loadOverview();
    scheduleReminders();
  } catch (e: any) {
    formError.value = e?.response?.data?.error || '保存失败，请稍后重试';
  } finally {
    formBusy.value = false;
  }
}

async function toggleDone(id: string, done: boolean) {
  await toggleCalendarEvent(id, done);
  await loadOverview();
}

async function removeEvent(id: string) {
  await deleteCalendarEvent(id);
  await loadOverview();
}

/* ---------------- 浏览器提醒 ---------------- */
const notifyEnabled = ref(false);
const timers: number[] = [];

function enableNotify() {
  if (!('Notification' in window)) return;
  void Notification.requestPermission().then((p) => {
    notifyEnabled.value = p === 'granted';
    if (notifyEnabled.value) scheduleReminders();
  });
}

function scheduleReminders() {
  for (const t of timers) window.clearTimeout(t);
  timers.length = 0;
  if (!notifyEnabled.value || !('Notification' in window)) return;
  const now = Date.now();
  for (const e of overview.value?.events || []) {
    if (e.done || !e.time || !e.reminder) continue;
    const at = new Date(`${e.date}T${e.time}:00`).getTime() - e.reminder * 60_000;
    const delay = at - now;
    if (delay < 0 || delay > 2_147_483_647) continue;
    const id = window.setTimeout(() => {
      new Notification('日程提醒', { body: `${e.title}${e.note ? ` · ${e.note}` : ''}` });
    }, delay);
    timers.push(id);
  }
}

watch(overview, scheduleReminders);
onUnmounted(() => { for (const t of timers) window.clearTimeout(t); });

function daysTo(date: string) {
  const a = new Date(`${today}T00:00:00`).getTime();
  const b = new Date(`${date}T00:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}
</script>

<template>
  <main class="shell min-h-screen pb-24 pt-28 md:pt-36">
    <header class="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="ui-text-accent text-sm font-semibold tracking-[0.2em]">CALENDAR</p>
        <h1 class="mt-2 text-3xl font-bold tracking-tight md:text-4xl">日曆 · 黃曆詳情</h1>
        <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
          點選日期查看農曆、節氣、宜忌與十二神；標記日程並開啟提醒。
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn-ghost text-sm" @click="toDate(today)">回到今天</button>
        <button type="button" class="btn-primary text-sm" @click="openForm">
          <AppIcon name="plus" class="size-4" />
          新建日程
        </button>
      </div>
    </header>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
      <!-- 月曆 -->
      <section class="glass rounded-3xl p-5 md:p-7">
        <div class="mb-5 flex items-center justify-between gap-3">
          <button type="button" class="ui-hover-accent grid size-9 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-500/10" aria-label="上个月" @click="shiftMonth(-1)">
            <AppIcon name="chevron-left" class="size-4" />
          </button>
          <div class="text-center">
            <h2 class="text-xl font-bold">{{ monthLabel }}</h2>
            <p class="mt-0.5 text-xs text-slate-400">{{ selected }} · {{ detail?.week ? `星期${detail.week}` : '' }}</p>
          </div>
          <button type="button" class="ui-hover-accent grid size-9 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-500/10" aria-label="下个月" @click="shiftMonth(1)">
            <AppIcon name="chevron-right" class="size-4" />
          </button>
        </div>

        <div class="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-slate-400">
          <span v-for="w in WEEKDAYS" :key="w" class="py-1">{{ w }}</span>
        </div>

        <div v-if="gridLoading" class="mt-2 grid grid-cols-7 gap-1.5">
          <div v-for="i in 35" :key="i" class="skeleton aspect-square rounded-xl" />
        </div>
        <div v-else class="mt-2 grid grid-cols-7 gap-1.5">
          <template v-for="(cell, i) in grid" :key="cell?.date || `blank-${i}`">
            <span v-if="!cell" class="aspect-square" />
            <button
              v-else
              type="button"
              class="group relative flex aspect-square flex-col items-center justify-center rounded-xl border border-transparent transition-all"
              :class="[
                cell.date === selected
                  ? 'ui-active-gradient font-bold'
                  : cell.date === today
                    ? 'ui-border-accent ui-bg-accent-soft font-semibold'
                    : cell.festival
                      ? 'ui-text-accent-2 ui-bg-accent2-soft'
                      : cell.weekend
                        ? 'text-slate-500 dark:text-slate-400'
                        : 'text-slate-700 dark:text-slate-200',
                cell.date !== selected ? 'hover:-translate-y-0.5 hover:bg-slate-500/8' : '',
              ]"
              @click="toDate(cell.date)"
            >
              <span class="text-base leading-none">{{ cell.day }}</span>
              <span class="mt-1 max-w-full truncate px-1 text-[10px] leading-none opacity-70">{{ cell.label }}</span>
              <span
                v-if="selectedEvents.some((e) => e.date === cell.date)"
                class="cal-event-dot absolute right-1.5 top-1.5 size-1.5 rounded-full"
              />
            </button>
          </template>
        </div>

        <div class="ui-bg-accent-gradient mt-5 flex items-center justify-between rounded-2xl px-4 py-3">
          <span class="text-xs text-slate-500 dark:text-slate-400">所選日期</span>
          <span class="ui-text-accent text-sm font-bold">{{ selected }} · {{ detail?.lunarDate }}</span>
        </div>

        <!-- 历史上的今天 -->
        <section class="mt-6">
          <div class="mb-3 flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 text-base font-bold">
              <span class="ui-icon-accent grid size-8 place-items-center rounded-lg">
                <AppIcon name="book" class="size-4" />
              </span>
              歷史上的今天
            </h2>
            <span class="text-[11px] text-slate-400">{{ selected.slice(5).replace('-', ' 月') }} 日</span>
          </div>

          <div v-if="historyLoading && !history" class="space-y-2">
            <div v-for="i in 4" :key="i" class="skeleton h-12 rounded-xl" />
          </div>
          <div v-else-if="history?.events.length" class="space-y-2">
            <div
              v-for="(e, i) in historyEvents"
              :key="`${e.year}-${i}`"
              class="ui-border-accent-hover flex gap-3 rounded-xl border border-slate-200/70 bg-white/40 px-3 py-2.5 transition-colors dark:border-slate-700/70 dark:bg-slate-900/30"
            >
              <span class="ui-text-accent w-14 shrink-0 text-xs font-bold tabular-nums">{{ e.year }}</span>
              <span class="min-w-0 flex-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ e.title }}</span>
            </div>
            <button
              v-if="history.events.length > 5"
              type="button"
              class="ui-text-accent ui-hover-accent w-full py-1 text-xs font-medium"
              @click="historyExpanded = !historyExpanded"
            >
              {{ historyExpanded ? '收起' : `展開全部 ${history.events.length} 條` }}
            </button>
          </div>
          <div v-else class="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
            這一天暫無歷史事件資料
          </div>
          <p class="mt-2 text-[10px] text-slate-400">資料來源：公開歷史事件接口 · 按日期快取 7 天</p>
        </section>
      </section>

      <!-- 右側：詳情 + 倒數 + 日程 -->
      <div class="space-y-6">
        <section class="glass rounded-3xl p-5 md:p-6">
          <div class="mb-4 flex items-center gap-2">
            <span class="ui-icon-accent grid size-8 place-items-center rounded-lg">
              <AppIcon name="calendar" class="size-4" />
            </span>
            <h2 class="text-base font-bold">當日詳情</h2>
            <span v-if="detail?.festivals.length" class="ui-text-accent-2 ml-auto text-xs">
              {{ detail.festivals.join(' · ') }}
            </span>
          </div>

          <div v-if="loading && !detail" class="space-y-2">
            <div v-for="i in 8" :key="i" class="skeleton h-4 w-full rounded" />
          </div>
          <template v-else-if="detail">
            <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div v-for="row in detailRows" :key="row.label" class="min-w-0 border-b border-slate-200/60 py-1.5 dark:border-slate-700/60">
                <span class="block text-[11px] text-slate-400">{{ row.label }}</span>
                <span class="block truncate font-medium" :title="row.value">{{ row.value || '—' }}</span>
              </div>
            </div>
            <div class="mt-4 grid gap-2 sm:grid-cols-2">
              <div class="rounded-xl bg-emerald-500/10 p-3">
                <p class="mb-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">宜</p>
                <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ detail.yi || '—' }}</p>
              </div>
              <div class="rounded-xl bg-rose-500/10 p-3">
                <p class="mb-1 text-xs font-bold text-rose-700 dark:text-rose-400">忌</p>
                <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ detail.ji || '—' }}</p>
              </div>
            </div>
          </template>
        </section>

        <section class="glass rounded-3xl p-5 md:p-6">
          <h2 class="mb-3 flex items-center gap-2 text-base font-bold">
            <span class="ui-icon-accent grid size-8 place-items-center rounded-lg">
              <AppIcon name="sparkle" class="size-4" />
            </span>
            節日倒數
          </h2>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="f in festivals"
              :key="`${f.name}-${f.date}`"
              type="button"
              class="ui-bg-accent-soft ui-text-accent rounded-lg px-3 py-2 text-left text-xs transition-transform hover:-translate-y-0.5"
              @click="toDate(f.date)"
            >
              <span class="block font-semibold">{{ f.name }}</span>
              <span class="block text-[10px] opacity-70">{{ f.date }} · {{ f.days === 0 ? '今天' : `还有${f.days}天` }}</span>
            </button>
            <button
              v-for="c in countdowns"
              :key="c.id"
              type="button"
              :class="`cal-tone-${c.tone} cal-event ui-bg-accent-soft`"
              class="rounded-lg px-3 py-2 text-left text-xs transition-transform hover:-translate-y-0.5"
              @click="toDate(c.date)"
            >
              <span class="block font-semibold">{{ c.title }}</span>
              <span class="block text-[10px] opacity-70">{{ c.date }} · {{ daysTo(c.date) > 0 ? `还有${daysTo(c.date)}天` : daysTo(c.date) === 0 ? '今天' : '已过' }}</span>
            </button>
          </div>
        </section>

        <section class="glass rounded-3xl p-5 md:p-6">
          <div class="mb-3 flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 text-base font-bold">
              <span class="ui-icon-accent grid size-8 place-items-center rounded-lg">
                <AppIcon name="tag" class="size-4" />
              </span>
              當日日程
            </h2>
            <button
              type="button"
              class="ui-text-accent text-xs font-medium hover:underline"
              :title="notifyEnabled ? '已开启浏览器提醒' : '开启浏览器提醒'"
              @click="!notifyEnabled && enableNotify()"
            >
              <AppIcon name="sparkle" class="mr-1 inline size-3.5" />
              {{ notifyEnabled ? '提醒已开启' : '开启提醒' }}
            </button>
          </div>

          <div v-if="!selectedEvents.length" class="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
            這一天還沒有日程，點右上角「新建日程」新增。
          </div>
          <div v-else class="space-y-2">
            <div
              v-for="e in selectedEvents"
              :key="e.id"
              :class="`cal-tone-${e.tone} cal-event`"
              class="flex items-start gap-3 rounded-xl px-3 py-2.5"
            >
              <button
                type="button"
                class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors"
                :class="e.done ? 'ui-active-gradient border-transparent' : 'ui-border-accent'"
                :aria-label="e.done ? '标为未完成' : '标为已完成'"
                @click="toggleDone(e.id, !e.done)"
              >
                <AppIcon v-if="e.done" name="check" class="size-3 text-white" />
              </button>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-semibold" :class="e.done ? 'text-slate-400 line-through' : ''">{{ e.title }}</p>
                <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {{ e.time || '全天' }}
                  <span v-if="e.reminder"> · 提前 {{ e.reminder }} 分钟提醒</span>
                </p>
                <p v-if="e.note" class="mt-0.5 truncate text-[11px] text-slate-400">{{ e.note }}</p>
              </div>
              <button type="button" class="text-slate-400 transition-colors hover:text-rose-500" aria-label="删除日程" @click="removeEvent(e.id)">
                <AppIcon name="trash" class="size-3.5" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- 新建日程弹窗 -->
    <Teleport to="body">
      <Transition name="modal-fade">
        <div v-if="formOpen" class="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" @click.self="formOpen = false">
          <form class="glass w-full max-w-md rounded-3xl p-6" @submit.prevent="submitForm">
            <div class="mb-4 flex items-center justify-between">
              <h3 class="text-lg font-bold">新建日程 · {{ selected }}</h3>
              <button type="button" class="text-slate-400 hover:text-slate-600" aria-label="关闭" @click="formOpen = false">
                <AppIcon name="close" class="size-4" />
              </button>
            </div>
            <div class="space-y-3">
              <label class="block">
                <span class="mb-1 block text-xs font-medium">标题</span>
                <input v-model="form.title" type="text" maxlength="60" placeholder="例如：团队周会" class="ui-field" />
              </label>
              <div class="grid grid-cols-2 gap-3">
                <label class="block">
                  <span class="mb-1 block text-xs font-medium">时间（可选）</span>
                  <input v-model="form.time" type="time" class="ui-field" />
                </label>
                <label class="block">
                  <span class="mb-1 block text-xs font-medium">提醒</span>
                  <select v-model.number="form.reminder" class="ui-field">
                    <option v-for="r in REMINDERS" :key="r.value" :value="r.value">{{ r.label }}</option>
                  </select>
                </label>
              </div>
              <label class="block">
                <span class="mb-1 block text-xs font-medium">备注</span>
                <textarea v-model="form.note" rows="3" maxlength="300" class="ui-field resize-none" placeholder="补充说明" />
              </label>
              <div>
                <span class="mb-1.5 block text-xs font-medium">标记颜色</span>
                <div class="flex flex-wrap gap-2">
                  <button
                    v-for="t in TONES"
                    :key="t.value"
                    type="button"
                    :class="`cal-tone-${t.value} ${form.tone === t.value ? 'ring-2 ui-ring-accent ring-offset-2' : ''}`"
                    class="h-8 w-8 rounded-full"
                    :style="{ backgroundColor: 'var(--cal-tone)' }"
                    :aria-label="t.label"
                    @click="form.tone = t.value"
                  />
                </div>
              </div>
              <p v-if="formError" class="text-xs text-rose-500">{{ formError }}</p>
              <p class="text-[11px] leading-relaxed text-slate-400">
                提醒需先點右側「開啟提醒」並允許瀏覽器通知；頁面保持開啟時才會準時彈出。
              </p>
            </div>
            <div class="mt-5 flex justify-end gap-2">
              <button type="button" class="btn-ghost text-sm" @click="formOpen = false">取消</button>
              <button type="submit" class="btn-primary text-sm" :disabled="formBusy">{{ formBusy ? '保存中…' : '保存日程' }}</button>
            </div>
          </form>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
EOF
