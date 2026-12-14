<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import {
  adminGetVisitorStats,
  adminResetVisitorStats,
  type VisitorDay,
  type VisitorStatsData,
} from '../../api';

type Metric = 'views' | 'clicks' | 'watches' | 'visitors';

const METRICS: { key: Metric; label: string; color: string; icon: string }[] = [
  { key: 'views', label: '浏览量 (PV)', color: '#6366f1', icon: 'globe' },
  { key: 'clicks', label: '点击次数', color: '#f59e0b', icon: 'zap' },
  { key: 'watches', label: '观看次数', color: '#10b981', icon: 'film' },
  { key: 'visitors', label: '独立访客', color: '#ec4899', icon: 'user' },
];
const RANGES = [7, 14, 30, 90];

const range = ref(30);
const metric = ref<Metric>('views');
const stats = ref<VisitorStatsData | null>(null);
const loading = ref(false);
const error = ref('');
const showFullIp = ref(false);
const geoRefreshing = ref(false);

const series = computed<VisitorDay[]>(() => stats.value?.series ?? []);
const totals = computed(() => stats.value?.totals ?? { views: 0, clicks: 0, watches: 0, visitors: 0 });

async function load(silent = false) {
  if (!silent) loading.value = true;
  error.value = '';
  try {
    stats.value = await adminGetVisitorStats({
      days: range.value,
      full: showFullIp.value,
      limit: 100,
    });
  } catch (e: any) {
    error.value = e?.response?.data?.error || '加载失败，请确认后端服务已启动';
  } finally {
    loading.value = false;
  }
}

function setRange(d: number) { range.value = d; void load(); }
function toggleFullIp() { showFullIp.value = !showFullIp.value; void load(); }

/** 归属地异步查询期间，可手动静默刷新看看是否已返回 */
async function refreshGeo() {
  geoRefreshing.value = true;
  await load(true);
  geoRefreshing.value = false;
}

async function resetStats() {
  if (!window.confirm('确定清空全部访客统计数据？此操作不可恢复。')) return;
  try {
    await adminResetVisitorStats();
    await load();
  } catch (e: any) {
    error.value = e?.response?.data?.error || '清空失败';
  }
}

/* ---------- SVG 图表计算 ---------- */
const CHART_W = 720;
const CHART_H = 240;
const PAD = { l: 40, r: 12, t: 16, b: 28 };
const plotW = CHART_W - PAD.l - PAD.r;
const plotH = CHART_H - PAD.t - PAD.b;

const maxValue = computed(() => Math.max(1, ...series.value.map((d) => d[metric.value])));
const axisTicks = computed(() => {
  const max = maxValue.value;
  const tick = Math.max(1, Math.ceil(max / 4));
  const out: number[] = [];
  for (let v = 0; v <= max; v += tick) out.push(v);
  if (out[out.length - 1] !== max) out.push(max);
  return out.slice(0, 6);
});
function xOf(i: number): number {
  const n = series.value.length;
  if (n <= 1) return PAD.l + plotW / 2;
  return PAD.l + (i * plotW) / (n - 1);
}
function yOf(v: number, max = maxValue.value): number {
  return PAD.t + plotH - (v / max) * plotH;
}
const linePoints = computed(() => series.value.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d[metric.value]).toFixed(1)}`).join(' '));
const areaPath = computed(() => {
  if (!series.value.length) return '';
  const first = `${xOf(0).toFixed(1)},${(PAD.t + plotH).toFixed(1)}`;
  const last = `${xOf(series.value.length - 1).toFixed(1)},${(PAD.t + plotH).toFixed(1)}`;
  return `M ${first} L ${linePoints.value.replace(/ /g, ' L ')} L ${last} Z`;
});
const barWidth = computed(() => {
  const n = series.value.length || 1;
  return Math.max(2, Math.min(28, (plotW / n) * 0.62));
});

/* ---------- 时段分布（24 小时） ---------- */
const hourly = computed(() => stats.value?.hourly ?? []);
const hourMax = computed(() => Math.max(1, ...hourly.value.map((h) => h[metric.value as 'views' | 'clicks' | 'watches'])));
const hourBarW = computed(() => (plotW / 24) * 0.7);

/* ---------- 分类占比 ---------- */
const breakdown = computed(() => stats.value?.breakdown ?? { browser: [], os: [], device: [], source: [] });

function shortDay(day: string): string {
  const p = day.split('-');
  return p.length === 3 ? `${p[1]}/${p[2]}` : day;
}
function formatTime(t: number): string {
  if (!t) return '—';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
const activeMetric = computed(() => METRICS.find((m) => m.key === metric.value) || METRICS[0]);
const actionLabel = (a: string) => (a === 'view' ? '浏览' : a === 'click' ? '点击' : '观看');
const actionColor = (a: string) =>
  a === 'view' ? 'bg-indigo-500/15 text-indigo-400' : a === 'click' ? 'bg-amber-500/15 text-amber-400' : 'bg-emerald-500/15 text-emerald-400';

onMounted(() => load());
</script>

<template>
  <section class="admin-page">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="flex items-center gap-2 font-semibold">
          <AppIcon name="chart" class="size-5" />
          访客统计
        </h2>
        <p class="mt-1 text-xs text-slate-400">
          自动采集全站浏览、点击、观看；记录 IP 归属地、设备浏览器与来源。IP 默认脱敏显示。
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button v-if="stats?.geoPending" type="button" class="glass rounded-xl px-3 py-1.5 text-xs" :disabled="geoRefreshing" @click="refreshGeo">
          <AppIcon name="globe" class="mr-1 inline size-3.5" />归属地查询中 · 刷新
        </button>
        <button type="button" class="glass rounded-xl px-3 py-1.5 text-xs" @click="toggleFullIp">
          <AppIcon name="shield" class="mr-1 inline size-3.5" />{{ showFullIp ? '隐藏完整IP' : '显示完整IP' }}
        </button>
        <button type="button" class="glass rounded-xl px-3 py-1.5 text-xs" :disabled="loading" @click="load()">
          <AppIcon name="settings" class="mr-1 inline size-3.5" />刷新
        </button>
        <button type="button" class="rounded-xl bg-red-500/10 px-3 py-1.5 text-xs text-red-500" @click="resetStats">
          <AppIcon name="close" class="mr-1 inline size-3.5" />清空
        </button>
      </div>
    </div>

    <p v-if="error" class="mb-4 rounded-xl bg-red-500/10 px-4 py-2 text-sm text-red-500">{{ error }}</p>

    <!-- 指标概览卡 -->
    <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div v-for="m in METRICS" :key="m.key" class="glass rounded-2xl p-4">
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs">{{ m.label }}</span>
          <AppIcon :name="m.icon" class="size-4" />
        </div>
        <div class="mt-2 text-2xl font-semibold tabular-nums">{{ totals[m.key].toLocaleString() }}</div>
        <div class="mt-1 text-[10px] text-slate-400">近 {{ range }} 天累计</div>
      </div>
    </div>

    <!-- 每日趋势图表 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="m in METRICS"
            :key="m.key"
            type="button"
            class="rounded-lg px-2.5 py-1 text-xs transition-colors"
            :class="metric === m.key ? 'ui-bg-accent-soft ui-text-accent font-medium' : 'text-slate-400 hover:text-slate-200'"
            @click="metric = m.key"
          >{{ m.label }}</button>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            v-for="d in RANGES"
            :key="d"
            type="button"
            class="rounded-lg px-2.5 py-1 text-xs transition-colors"
            :class="range === d ? 'ui-bg-accent-soft ui-text-accent font-medium' : 'text-slate-400 hover:text-slate-200'"
            @click="setRange(d)"
          >{{ d }}天</button>
        </div>
      </div>

      <div v-if="loading" class="grid h-60 place-items-center text-sm text-slate-400">加载中…</div>
      <template v-else-if="series.length">
        <div class="mb-6">
          <div class="mb-2 text-xs text-slate-400">{{ activeMetric.label }} · 每日趋势（折线图）</div>
          <svg :viewBox="`0 0 ${CHART_W} ${CHART_H}`" class="w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="访客趋势折线图">
            <g>
              <line v-for="v in axisTicks" :key="'h' + v" :x1="PAD.l" :x2="CHART_W - PAD.r" :y1="yOf(v)" :y2="yOf(v)" stroke="currentColor" stroke-opacity="0.12" stroke-width="1" />
              <text v-for="v in axisTicks" :key="'ht' + v" :x="PAD.l - 8" :y="yOf(v) + 4" text-anchor="end" class="fill-slate-400" font-size="10">{{ v }}</text>
            </g>
            <path :d="areaPath" :fill="activeMetric.color" fill-opacity="0.12" />
            <polyline :points="linePoints" fill="none" :stroke="activeMetric.color" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
            <circle v-for="(d, i) in series" :key="'p' + d.day" :cx="xOf(i)" :cy="yOf(d[metric])" r="3" :fill="activeMetric.color">
              <title>{{ d.day }}：{{ d[metric] }}</title>
            </circle>
            <text v-for="(d, i) in series" :key="'x' + d.day" :x="xOf(i)" :y="CHART_H - 8" text-anchor="middle" class="fill-slate-400" font-size="9">{{ shortDay(d.day) }}</text>
          </svg>
        </div>
        <div>
          <div class="mb-2 text-xs text-slate-400">{{ activeMetric.label }} · 每日对比（柱状图）</div>
          <svg :viewBox="`0 0 ${CHART_W} ${CHART_H}`" class="w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="访客对比柱状图">
            <line v-for="v in axisTicks" :key="'bh' + v" :x1="PAD.l" :x2="CHART_W - PAD.r" :y1="yOf(v)" :y2="yOf(v)" stroke="currentColor" stroke-opacity="0.12" stroke-width="1" />
            <rect
              v-for="(d, i) in series" :key="'b' + d.day"
              :x="xOf(i) - barWidth / 2" :y="yOf(d[metric])"
              :width="barWidth" :height="Math.max(0, PAD.t + plotH - yOf(d[metric]))"
              :fill="activeMetric.color" fill-opacity="0.75" rx="2"
            >
              <title>{{ d.day }}：{{ d[metric] }}</title>
            </rect>
            <text v-for="(d, i) in series" :key="'bx' + d.day" :x="xOf(i)" :y="CHART_H - 8" text-anchor="middle" class="fill-slate-400" font-size="9">{{ shortDay(d.day) }}</text>
          </svg>
        </div>
      </template>
      <div v-else class="grid h-60 place-items-center text-sm text-slate-400">暂无数据，访客访问站点后将自动采集</div>
    </div>

    <!-- 时段分布 + 分类占比 -->
    <div class="mb-5 grid gap-5 lg:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <div class="mb-3 flex items-center justify-between">
          <h3 class="text-sm font-semibold">访问时段分布（24 小时）</h3>
          <span class="text-[10px] text-slate-400">{{ activeMetric.label }}</span>
        </div>
        <svg viewBox="0 0 720 200" class="w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="访问时段分布柱状图">
          <line v-for="v in [0, 0.5, 1]" :key="'gl' + v" :x1="30" :x2="710" :y1="170 - v * 140" :y2="170 - v * 140" stroke="currentColor" stroke-opacity="0.1" />
          <rect
            v-for="h in hourly" :key="'g' + h.hour"
            :x="30 + h.hour * 28 + (28 - hourBarW) / 2"
            :y="170 - (h[metric as 'views' | 'clicks' | 'watches'] / hourMax) * 140"
            :width="hourBarW"
            :height="(h[metric as 'views' | 'clicks' | 'watches'] / hourMax) * 140"
            :fill="activeMetric.color" fill-opacity="0.7" rx="1.5"
          >
            <title>{{ h.hour }}:00 – {{ h.hour }}:59：{{ h[metric as 'views' | 'clicks' | 'watches'] }}</title>
          </rect>
          <text v-for="n in [0, 4, 8, 12, 16, 20]" :key="'gt' + n" :x="30 + n * 28 + 10" :y="188" text-anchor="middle" class="fill-slate-400" font-size="9">{{ n }}时</text>
        </svg>
      </div>

      <div class="glass rounded-2xl p-5">
        <h3 class="mb-3 text-sm font-semibold">访客构成</h3>
        <div class="space-y-3">
          <div v-for="grp in [
            { title: '设备类型', key: 'device', items: breakdown.device },
            { title: '浏览器', key: 'browser', items: breakdown.browser },
            { title: '来源', key: 'source', items: breakdown.source },
          ]" :key="grp.key">
            <div class="mb-1.5 text-[11px] text-slate-400">{{ grp.title }}</div>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="item in grp.items.slice(0, 8)" :key="item.name"
                class="rounded-lg bg-slate-500/10 px-2 py-1 text-[11px]"
              >{{ item.name }} <span class="tabular-nums text-slate-400">×{{ item.count }}</span></span>
              <span v-if="!grp.items.length" class="text-[11px] text-slate-500">暂无数据</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- IP 排行 + 最近行为 -->
    <div class="grid gap-5 lg:grid-cols-2">
      <div class="glass rounded-2xl p-5">
        <h3 class="mb-3 text-sm font-semibold">
          访客 IP 排行
          <span class="text-xs font-normal text-slate-400">（{{ showFullIp ? '完整' : '脱敏' }} IP · 含归属地/设备）</span>
        </h3>
        <div v-if="!stats?.topIps?.length" class="py-8 text-center text-xs text-slate-400">暂无数据</div>
        <div v-else class="space-y-2">
          <div
            v-for="(row, i) in stats.topIps.slice(0, 20)"
            :key="row.ip + i"
            class="rounded-xl bg-slate-500/5 px-3 py-2 text-xs"
          >
            <div class="flex items-center gap-2">
              <span class="w-5 shrink-0 text-center font-mono text-slate-400">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate font-mono">{{ row.ip }}</span>
              <span v-if="row.location" class="max-w-[45%] truncate text-slate-400" :title="row.location">{{ row.location }}</span>
              <span class="shrink-0 tabular-nums text-slate-400">{{ formatTime(row.last) }}</span>
            </div>
            <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 pl-7 text-[10px] text-slate-400">
              <span>{{ row.browser }} · {{ row.os }} · {{ row.device }}</span>
              <span v-if="row.sourceType !== '直接访问'">{{ row.sourceType }}: {{ row.sourceName }}</span>
              <span class="tabular-nums">浏览 {{ row.views }} / 点击 {{ row.clicks }} / 观看 {{ row.watches }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="glass rounded-2xl p-5">
        <h3 class="mb-3 text-sm font-semibold">最近行为</h3>
        <div v-if="!stats?.logs?.length" class="py-8 text-center text-xs text-slate-400">暂无数据</div>
        <div v-else class="max-h-96 space-y-1 overflow-y-auto">
          <div
            v-for="(log, i) in stats.logs"
            :key="log.t + '-' + i"
            class="rounded-lg px-2 py-1.5 text-xs hover:bg-slate-500/5"
          >
            <div class="flex items-center gap-2">
              <span class="shrink-0 tabular-nums text-slate-400">{{ formatTime(log.t) }}</span>
              <span class="shrink-0 rounded px-1.5 py-0.5 text-[10px]" :class="actionColor(log.action)">{{ actionLabel(log.action) }}</span>
              <span v-if="log.location" class="max-w-[30%] truncate text-slate-400" :title="log.location">{{ log.location }}</span>
              <span class="min-w-0 flex-1 truncate font-mono text-slate-400">{{ log.ip }}</span>
            </div>
            <div class="mt-0.5 flex flex-wrap gap-x-2 pl-1 text-[10px] text-slate-400">
              <span>{{ log.browser }} · {{ log.device }}</span>
              <span v-if="log.sourceType !== '直接访问'">{{ log.sourceType }}: {{ log.sourceName }}</span>
              <span class="max-w-full truncate" :title="log.path">{{ log.path }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <p v-if="stats?.updatedAt" class="mt-4 text-[10px] text-slate-500">
      最后写入：{{ formatTime(stats.updatedAt) }} · 归属地由免费 IP 服务异步查询并缓存，内网 IP 不查询
    </p>
  </section>
</template>
