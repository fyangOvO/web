<script lang="ts">
import { defineComponent, ref } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import {
  adminGetCalendar,
  adminCreateCalendarEvent,
  adminUpdateCalendarEvent,
  adminDeleteCalendarEvent,
  adminCreateCountdown,
  adminUpdateCountdown,
  adminDeleteCountdown,
  type CalendarEvent,
  type CalendarCountdown,
  type CalendarTone,
} from '../../api';
import { showToast } from '../../composables/admin/adminToast';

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

const emptyEvent = () => ({
  id: '', date: new Date().toISOString().slice(0, 10), time: '', title: '', note: '',
  reminder: 0, tone: 'accent' as CalendarTone, done: false,
});
const emptyCountdown = () => ({
  id: '', title: '', date: new Date().toISOString().slice(0, 10), tone: 'accent' as CalendarTone, visible: true,
});

export default defineComponent({
  name: 'AdminCalendarPage',
  components: { AppIcon },
  setup() {
    const events = ref<CalendarEvent[]>([]);
    const countdowns = ref<CalendarCountdown[]>([]);
    const loading = ref(false);
    const eventForm = ref(emptyEvent());
    const countdownForm = ref(emptyCountdown());
    const eventOpen = ref(false);
    const countdownOpen = ref(false);
    const err = ref('');

    async function load() {
      loading.value = true;
      try {
        const data = await adminGetCalendar();
        events.value = data.events;
        countdowns.value = data.countdowns;
      } catch (e: any) {
        err.value = e?.response?.data?.error || '加载失败';
      } finally {
        loading.value = false;
      }
    }

    function openEvent(item?: CalendarEvent) {
      eventForm.value = item ? { ...item } : emptyEvent();
      eventOpen.value = true;
      err.value = '';
    }

    async function saveEvent() {
      if (!eventForm.value.title.trim()) { err.value = '请填写日程标题'; return; }
      try {
        const { id, ...payload } = eventForm.value;
        if (id) {
          await adminUpdateCalendarEvent(id, payload);
          showToast('日程已更新');
        } else {
          await adminCreateCalendarEvent(payload);
          showToast('日程已新增');
        }
        eventOpen.value = false;
        await load();
      } catch (e: any) {
        err.value = e?.response?.data?.error || '保存失败';
      }
    }

    async function removeEvent(id: string) {
      if (!window.confirm('确定删除这条日程？')) return;
      await adminDeleteCalendarEvent(id);
      showToast('日程已删除');
      await load();
    }

    function openCountdown(item?: CalendarCountdown) {
      countdownForm.value = item ? { ...item } : emptyCountdown();
      countdownOpen.value = true;
      err.value = '';
    }

    async function saveCountdown() {
      if (!countdownForm.value.title.trim()) { err.value = '请填写倒数日名称'; return; }
      try {
        const { id, ...payload } = countdownForm.value;
        if (id) {
          await adminUpdateCountdown(id, payload);
          showToast('倒数日已更新');
        } else {
          await adminCreateCountdown(payload);
          showToast('倒数日已新增');
        }
        countdownOpen.value = false;
        await load();
      } catch (e: any) {
        err.value = e?.response?.data?.error || '保存失败';
      }
    }

    async function removeCountdown(id: string) {
      if (!window.confirm('确定删除这个倒数日？')) return;
      await adminDeleteCountdown(id);
      showToast('倒数日已删除');
      await load();
    }

    void load();
    return {
      events, countdowns, loading, err,
      eventForm, countdownForm, eventOpen, countdownOpen,
      TONES, REMINDERS,
      load, openEvent, saveEvent, removeEvent,
      openCountdown, saveCountdown, removeCountdown,
      AppIcon,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="mb-1 font-semibold">日曆管理</h2>
        <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          管理前台 /calendar 頁面的日程與自訂倒數日。黃曆詳情由本地農曆庫即時運算，不需爬取第三方網站。
        </p>
      </div>
      <button type="button" class="btn-primary text-sm" @click="load">
        <AppIcon name="refresh-cw" class="size-4" />
        刷新
      </button>
    </div>

    <p v-if="err && !eventOpen && !countdownOpen" class="mb-3 text-xs text-rose-500">{{ err }}</p>

    <div class="glass mb-5 rounded-2xl p-5">
      <div class="mb-3 flex items-center justify-between">
        <h3 class="text-sm font-semibold">日程（{{ events.length }}）</h3>
        <button type="button" class="ui-text-accent text-xs font-medium hover:underline" @click="openEvent()">
          <AppIcon name="plus" class="mr-1 inline size-3.5" />新增日程
        </button>
      </div>
      <div v-if="loading" class="skeleton h-24 rounded-xl" />
      <div v-else-if="!events.length" class="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
        暂无日程，点「新增日程」创建。
      </div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[640px] text-left text-xs">
          <thead class="text-slate-400">
            <tr class="border-b border-slate-200 dark:border-slate-700">
              <th class="py-2 pr-3 font-medium">日期</th>
              <th class="py-2 pr-3 font-medium">时间</th>
              <th class="py-2 pr-3 font-medium">标题 / 备注</th>
              <th class="py-2 pr-3 font-medium">提醒</th>
              <th class="py-2 pr-3 font-medium">状态</th>
              <th class="py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in events" :key="e.id" class="border-b border-slate-100 dark:border-slate-800">
              <td class="py-2.5 pr-3 tabular-nums">{{ e.date }}</td>
              <td class="py-2.5 pr-3 tabular-nums">{{ e.time || '全天' }}</td>
              <td class="py-2.5 pr-3">
                <span :class="`cal-tone-${e.tone}`" class="font-semibold" :style="{ color: 'var(--cal-tone)' }">{{ e.title }}</span>
                <span v-if="e.note" class="mt-0.5 block truncate text-slate-400">{{ e.note }}</span>
              </td>
              <td class="py-2.5 pr-3">{{ e.reminder ? `${e.reminder} 分钟` : '—' }}</td>
              <td class="py-2.5 pr-3">
                <span :class="e.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">{{ e.done ? '已完成' : '待办' }}</span>
              </td>
              <td class="py-2.5 text-right">
                <button type="button" class="ui-hover-accent p-1" aria-label="编辑" @click="openEvent(e)">
                  <AppIcon name="edit" class="size-3.5" />
                </button>
                <button type="button" class="p-1 text-slate-400 hover:text-rose-500" aria-label="删除" @click="removeEvent(e.id)">
                  <AppIcon name="trash" class="size-3.5" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="glass rounded-2xl p-5">
      <div class="mb-3 flex items-center justify-between">
        <h3 class="text-sm font-semibold">自訂倒數日（{{ countdowns.length }}）</h3>
        <button type="button" class="ui-text-accent text-xs font-medium hover:underline" @click="openCountdown()">
          <AppIcon name="plus" class="mr-1 inline size-3.5" />新增倒数日
        </button>
      </div>
      <div v-if="!countdowns.length" class="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
        暂无自订倒数日。
      </div>
      <div v-else class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="c in countdowns"
          :key="c.id"
          :class="`cal-tone-${c.tone} cal-event`"
          class="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold">{{ c.title }}</p>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">{{ c.date }} · {{ c.visible ? '显示' : '隐藏' }}</p>
          </div>
          <div class="shrink-0">
            <button type="button" class="ui-hover-accent p-1" aria-label="编辑" @click="openCountdown(c)">
              <AppIcon name="edit" class="size-3.5" />
            </button>
            <button type="button" class="p-1 text-slate-400 hover:text-rose-500" aria-label="删除" @click="removeCountdown(c.id)">
              <AppIcon name="trash" class="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 日程弹窗 -->
    <Teleport to="body">
      <div v-if="eventOpen" class="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" @click.self="eventOpen = false">
        <form class="glass w-full max-w-md rounded-3xl p-6" @submit.prevent="saveEvent">
          <h3 class="mb-4 text-lg font-bold">{{ eventForm.id ? '编辑日程' : '新增日程' }}</h3>
          <div class="space-y-3">
            <label class="block">
              <span class="mb-1 block text-xs font-medium">标题</span>
              <input v-model="eventForm.title" type="text" maxlength="60" class="ui-field" />
            </label>
            <div class="grid grid-cols-2 gap-3">
              <label class="block">
                <span class="mb-1 block text-xs font-medium">日期</span>
                <input v-model="eventForm.date" type="date" class="ui-field" />
              </label>
              <label class="block">
                <span class="mb-1 block text-xs font-medium">时间</span>
                <input v-model="eventForm.time" type="time" class="ui-field" />
              </label>
            </div>
            <label class="block">
              <span class="mb-1 block text-xs font-medium">备注</span>
              <textarea v-model="eventForm.note" rows="2" maxlength="300" class="ui-field resize-none" />
            </label>
            <div class="grid grid-cols-2 gap-3">
              <label class="block">
                <span class="mb-1 block text-xs font-medium">提醒</span>
                <select v-model.number="eventForm.reminder" class="ui-field">
                  <option v-for="r in REMINDERS" :key="r.value" :value="r.value">{{ r.label }}</option>
                </select>
              </label>
              <label class="block">
                <span class="mb-1 block text-xs font-medium">标记颜色</span>
                <select v-model="eventForm.tone" class="ui-field">
                  <option v-for="t in TONES" :key="t.value" :value="t.value">{{ t.label }}</option>
                </select>
              </label>
            </div>
            <label class="flex items-center gap-2 text-xs">
              <input v-model="eventForm.done" type="checkbox" class="ui-accent-control" />
              已完成
            </label>
            <p v-if="err" class="text-xs text-rose-500">{{ err }}</p>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn-ghost text-sm" @click="eventOpen = false">取消</button>
            <button type="submit" class="btn-primary text-sm">保存</button>
          </div>
        </form>
      </div>
    </Teleport>

    <!-- 倒数日弹窗 -->
    <Teleport to="body">
      <div v-if="countdownOpen" class="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" @click.self="countdownOpen = false">
        <form class="glass w-full max-w-sm rounded-3xl p-6" @submit.prevent="saveCountdown">
          <h3 class="mb-4 text-lg font-bold">{{ countdownForm.id ? '编辑倒数日' : '新增倒数日' }}</h3>
          <div class="space-y-3">
            <label class="block">
              <span class="mb-1 block text-xs font-medium">名称</span>
              <input v-model="countdownForm.title" type="text" maxlength="40" class="ui-field" />
            </label>
            <label class="block">
              <span class="mb-1 block text-xs font-medium">日期</span>
              <input v-model="countdownForm.date" type="date" class="ui-field" />
            </label>
            <label class="block">
              <span class="mb-1 block text-xs font-medium">颜色</span>
              <select v-model="countdownForm.tone" class="ui-field">
                <option v-for="t in TONES" :key="t.value" :value="t.value">{{ t.label }}</option>
              </select>
            </label>
            <label class="flex items-center gap-2 text-xs">
              <input v-model="countdownForm.visible" type="checkbox" class="ui-accent-control" />
              前台显示
            </label>
            <p v-if="err" class="text-xs text-rose-500">{{ err }}</p>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn-ghost text-sm" @click="countdownOpen = false">取消</button>
            <button type="submit" class="btn-primary text-sm">保存</button>
          </div>
        </form>
      </div>
    </Teleport>
  </section>
</template>
