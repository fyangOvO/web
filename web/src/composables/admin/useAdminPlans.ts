import { computed, ref } from 'vue';
import {
  adminCreatePlan,
  adminDeletePlan,
  adminImportBuiltinPlans,
  adminParsePlanFile,
  adminPatchPlan,
  adminUpdatePlan,
} from '../../api';
import {
  CATEGORY_EMOJI,
  CATEGORY_ORDER,
  plans as builtinPlans,
  type Plan,
  type PlanCategory,
  type PlanSection,
  type PlanSectionKind,
} from '../../data/plans';
import { confirmNow } from '../useConfirm';
import { showToast } from './adminToast';
import { errMsg, planItems, planLoading, planSeeded, refresh } from './useAdminData';

/* 模块级单例：表单草稿在切换页面后保留 */
const planImporting = ref(false);
const planParsing = ref(false);
const planSaving = ref(false);
const planUploadName = ref('');
const planParsedPreview = ref<Partial<Plan> | null>(null);
const planFileInput = ref<HTMLInputElement | null>(null);
const planFormOpen = ref(false);
const planEditingId = ref('');
const planForm = ref<Partial<Plan>>({});
const planErr = ref('');

const PLAN_GRADIENTS = [
  'from-cyan-600 via-sky-700 to-blue-800',
  'from-violet-600 via-indigo-700 to-blue-900',
  'from-rose-500 via-fuchsia-600 to-purple-800',
  'from-emerald-500 via-teal-600 to-cyan-700',
  'from-amber-500 via-orange-600 to-red-700',
  'from-slate-600 via-slate-700 to-slate-900',
];

/** 每个分类的默认封面渐变，切分类时自动跟随 */
const PLAN_CAT_GRADIENT: Record<PlanCategory, string> = {
  travel: 'from-cyan-600 via-sky-700 to-blue-800',
  tech: 'from-violet-600 via-indigo-700 to-blue-900',
  game: 'from-rose-500 via-fuchsia-600 to-purple-800',
  health: 'from-emerald-500 via-teal-600 to-cyan-700',
  life: 'from-amber-500 via-orange-600 to-red-700',
};

const PLAN_SECTION_LABELS: Record<PlanSectionKind, string> = {
  timeline: '时间线',
  cards: '卡片',
  budget: '预算',
  list: '清单',
  table: '表格',
  text: '文本',
};

const PLAN_CAT_LABELS: Record<PlanCategory, string> = {
  travel: '旅行',
  tech: '数码',
  game: '游戏',
  health: '健康',
  life: '生活',
};

/** 计划正文条目总数（列表卡片上展示） */
function planEntryCount(p: Plan): number {
  return p.sections.reduce((n, s) => {
    if (s.kind === 'timeline') return n + (s.nodes?.length ?? 0);
    if (s.kind === 'cards') return n + (s.cards?.length ?? 0);
    if (s.kind === 'budget') return n + (s.budget?.length ?? 0);
    if (s.kind === 'table') return n + (s.table?.rows.length ?? 0);
    if (s.kind === 'list') return n + (s.list ?? []).reduce((k, g) => k + g.items.length, 0);
    return n + (s.text ? 1 : 0);
  }, 0);
}

const planCatOptions = CATEGORY_ORDER;

/** 标签：输入框 ↔ 数组互转（用、或逗号分隔） */
const planTagsText = computed({
  get: () => (planForm.value.tags ?? []).join('、'),
  set: (v: string) => {
    planForm.value.tags = v
      .split(/[、,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
  },
});

/** 路线：输入框 ↔ 数组互转（用 → 分隔） */
const planRouteText = computed({
  get: () => (planForm.value.route ?? []).join(' → '),
  set: (v: string) => {
    planForm.value.route = v
      .split(/[→,，]|\s*->\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
  },
});

function defaultPlanForm(): Partial<Plan> {
  return {
    title: '',
    subtitle: '',
    category: 'life',
    emoji: '📌',
    gradient: PLAN_CAT_GRADIENT.life,
    tags: [],
    summary: '',
    meta: [],
    sections: [],
    tips: [],
    route: [],
    visible: true,
    sort: planItems.value.length,
  };
}

/** Section 结构摘要，用于编辑弹窗里的只读预览 */
function sectionSummary(s: PlanSection): string {
  switch (s.kind) {
    case 'timeline':
      return `${s.nodes?.length ?? 0} 个节点`;
    case 'cards':
      return `${s.cards?.length ?? 0} 张卡片`;
    case 'budget':
      return `${s.budget?.length ?? 0} 项预算`;
    case 'list':
      return `${(s.list ?? []).reduce((n, g) => n + g.items.length, 0)} 条`;
    case 'table':
      return `${s.table?.rows.length ?? 0} 行 × ${s.table?.headers.length ?? 0} 列`;
    case 'text':
      return `${(s.text ?? '').length} 字`;
    default:
      return '';
  }
}

function planSectionIcon(s: PlanSection): string {
  const map: Record<PlanSectionKind, string> = {
    timeline: 'calendar',
    cards: 'sparkle',
    budget: 'chart',
    list: 'check',
    table: 'grid',
    text: 'type',
  };
  return map[s.kind] ?? 'type';
}

function openPlanForm(p?: Plan) {
  planErr.value = '';
  planUploadName.value = '';
  if (p) {
    planEditingId.value = p.id;
    planForm.value = JSON.parse(JSON.stringify(p)) as Partial<Plan>;
  } else {
    planEditingId.value = '';
    planForm.value = defaultPlanForm();
  }
  planFormOpen.value = true;
}

function movePlanSection(i: number, dir: -1 | 1) {
  const list = planForm.value.sections;
  if (!list) return;
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  planForm.value.sections = next;
}

function removePlanSection(i: number) {
  planForm.value.sections = (planForm.value.sections ?? []).filter((_, idx) => idx !== i);
}

async function savePlan() {
  planErr.value = '';
  const f = planForm.value;
  if (!f.title || !String(f.title).trim()) {
    planErr.value = '标题不能为空';
    return;
  }
  planSaving.value = true;
  try {
    const payload: Partial<Plan> = {
      ...f,
      title: String(f.title).trim(),
      sections: f.sections ?? [],
      tips: f.tips ?? [],
      meta: (f.meta ?? []).filter((m) => m.label || m.value),
    };
    if (planEditingId.value) {
      await adminUpdatePlan(planEditingId.value, payload);
      showToast('已保存');
    } else {
      await adminCreatePlan(payload);
      showToast('已创建');
    }
    planFormOpen.value = false;
    await refresh('plans');
  } catch (e) {
    planErr.value = errMsg(e, '保存失败');
  } finally {
    planSaving.value = false;
  }
}

async function removePlan(p: Plan) {
  if (!(await confirmNow({ title: '删除计划', message: `确定删除「${p.title}」？该操作不可撤销。`, danger: true })))
    return;
  try {
    await adminDeletePlan(p.id);
    showToast('已删除');
    await refresh('plans');
  } catch {
    showToast('删除失败');
  }
}

async function togglePlanVisible(p: Plan) {
  try {
    const updated = await adminPatchPlan(p.id, { visible: !p.visible });
    const i = planItems.value.findIndex((x) => x.id === p.id);
    if (i >= 0) planItems.value[i] = updated;
    showToast(updated.visible ? '已显示' : '已隐藏');
  } catch {
    showToast('操作失败');
  }
}

/** 上移 / 下移：与相邻计划交换 sort */
async function movePlan(p: Plan, dir: -1 | 1) {
  const sorted = [...planItems.value];
  const i = sorted.findIndex((x) => x.id === p.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sorted.length) return;
  try {
    await Promise.all([
      adminPatchPlan(sorted[i]!.id, { sort: j }),
      adminPatchPlan(sorted[j]!.id, { sort: i }),
    ]);
    await refresh('plans');
  } catch {
    showToast('排序失败');
  }
}

/** 选择 md / html → 后端解析 → 预填编辑弹窗 */
async function handlePlanUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  planParsing.value = true;
  try {
    const { plan } = await adminParsePlanFile(file);
    planForm.value = { ...defaultPlanForm(), ...plan, visible: true };
    planEditingId.value = '';
    planUploadName.value = file.name;
    planParsedPreview.value = { ...planForm.value };
    planErr.value = '';
    planFormOpen.value = false;
    showToast(`已解析「${file.name}」，請在頁面預覽並確認`);
  } catch (err) {
    showToast(errMsg(err, '解析失败'));
  } finally {
    planParsing.value = false;
  }
}

/** 把前端内置的 7 个计划一次性导入数据库 */
async function importBuiltinPlans() {
  if (
    !(await confirmNow({
      title: '导入内置计划',
      message: `将把内置的 ${builtinPlans.length} 个计划写入数据库，之后即可在后台管理。已存在的同名 id 会被跳过。`,
    }))
  )
    return;
  planImporting.value = true;
  try {
    const r = await adminImportBuiltinPlans(builtinPlans);
    showToast(`导入完成：新增 ${r.added} 个，跳过 ${r.skipped} 个`);
    await refresh('plans');
  } catch (e) {
    showToast(errMsg(e, '导入失败'));
  } finally {
    planImporting.value = false;
  }
}

/** 下载一份能被完整解析的 Markdown 模板 */
function downloadPlanTemplate() {
  const tpl = `# 计划标题（写在这里）

一句话副标题，说明这个计划是做什么的。

## 关键信息

| 项目 | 内容 |
| --- | --- |
| 时间 | 10.1 – 10.6 |
| 预算 | ¥3,000 |
| 人数 | 2 人 |

## 亮点速览

- 🎯 **亮点一**：这里写具体描述
- 🌊 **亮点二**：这里写具体描述
- 🍜 **亮点三**：这里写具体描述

## 详细步骤

### 第一步 · 标题

这一步的说明文字。

- 09:00 具体要做的事情
- 12:00 具体要做的事情

### 第二步 · 标题

这一步的说明文字。

- 具体要做的事情

## 预算明细

- 交通 ¥800
- 住宿 ¥1,200
- 餐饮 ¥600

## 注意事项

- 这里写提醒
- 这里写提醒

<!--
写法说明（保存前可删除本段）：
  # 一级标题        → 计划标题
  ## 二级标题       → 页面上的一个区块
  ### 三级标题      → 时间线上的一个节点（如每一天 / 每道菜）
  | 表格 |          → 渲染成表格
  - 列表            → 渲染成清单 / 卡片
  预算小节含金额     → 自动渲染成预算进度条
  「注意事项」小节   → 自动归到页面底部的要点提醒
-->
`;
  const blob = new Blob([tpl], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '计划模板.md';
  a.click();
  URL.revokeObjectURL(url);
}

export function useAdminPlans() {
  return {
    planItems,
    planSeeded,
    planLoading,
    planImporting,
    planParsing,
    planSaving,
    planUploadName,
    planParsedPreview,
    planFileInput,
    planFormOpen,
    planEditingId,
    planForm,
    planErr,
    planTagsText,
    planRouteText,
    PLAN_GRADIENTS,
    PLAN_CAT_LABELS,
    PLAN_SECTION_LABELS,
    planCatOptions,
    CATEGORY_EMOJI,
    builtinPlans,
    planEntryCount,
    sectionSummary,
    planSectionIcon,
    defaultPlanForm,
    openPlanForm,
    movePlanSection,
    removePlanSection,
    savePlan,
    removePlan,
    togglePlanVisible,
    movePlan,
    handlePlanUpload,
    openParsedPlan() { planFormOpen.value = true; },
    dismissParsedPlan() { planParsedPreview.value = null; planUploadName.value = ''; },
    importBuiltinPlans,
    downloadPlanTemplate,
  };
}
