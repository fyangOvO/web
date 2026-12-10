<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import { useAdminPlans } from '../../composables/admin/useAdminPlans';

/** 后台独立页面：plans，计划编辑弹层归位到本页。 */
export default defineComponent({
  components: { AppIcon, },
  name: 'AdminPlansPage',
  setup() {
    return { ...useAdminPlans(), AppIcon };
  },
});
</script>

<template>
  <section class="admin-page">
        <!-- 说明 + 操作 -->
        <div class="glass mb-5 rounded-2xl p-5">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0">
              <h3 class="flex items-center gap-2 text-sm font-semibold">
                <AppIcon name="compass" class="size-4 ui-text-accent" />
                计划管理
              </h3>
              <p class="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                上传 Markdown / HTML 计划文档，后端会自动解析成与前台一致的页面结构（标题、区块、表格、时间线、预算、要点提醒）。
                解析结果会先填进编辑弹窗，确认或微调后再保存。
              </p>
            </div>
            <div class="flex flex-wrap gap-2">
              <input
                ref="planFileInput"
                type="file"
                accept=".md,.markdown,.html,.htm,.txt"
                class="hidden"
                @change="handlePlanUpload"
              />
              <button
                type="button"
                class="btn-primary ui-btn--sm"
                :disabled="planParsing"
                @click="planFileInput?.click()"
              >
                <AppIcon name="upload" class="size-4" />
                {{ planParsing ? '解析中…' : '上传 md / html 生成' }}
              </button>
              <button type="button" class="btn-ghost ui-btn--sm" @click="openPlanForm()">
                <AppIcon name="plus" class="size-4" />
                手动新增
              </button>
              <button type="button" class="btn-ghost ui-btn--sm" @click="downloadPlanTemplate">
                <AppIcon name="book" class="size-4" />
                下载模板
              </button>
              <button
                v-if="!planSeeded || !planItems.length"
                type="button"
                class="btn-ghost ui-btn--sm"
                :disabled="planImporting"
                @click="importBuiltinPlans"
              >
                <AppIcon name="layers" class="size-4" />
                {{ planImporting ? '导入中…' : `导入内置 ${builtinPlans.length} 个计划` }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="planParsedPreview" class="glass mb-5 overflow-hidden rounded-2xl border border-sky-300/50">
          <div class="flex flex-wrap items-start justify-between gap-4 p-5">
            <div class="min-w-0 flex-1">
              <div class="mb-2 flex items-center gap-2 text-xs font-medium ui-text-accent">
                <AppIcon name="check" class="size-4" />
                已解析：{{ planUploadName }}
              </div>
              <h3 class="text-lg font-bold">{{ planParsedPreview.title || '未命名計劃' }}</h3>
              <p v-if="planParsedPreview.subtitle" class="mt-1 text-sm text-slate-500">{{ planParsedPreview.subtitle }}</p>
              <p v-if="planParsedPreview.summary" class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{{ planParsedPreview.summary }}</p>
              <div class="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                <span class="rounded-full bg-slate-100 px-2.5 py-1 dark:bg-slate-800">{{ (planParsedPreview.sections ?? []).length }} 個區塊</span>
                <span class="rounded-full bg-slate-100 px-2.5 py-1 dark:bg-slate-800">{{ planEntryCount(planParsedPreview as any) }} 條內容</span>
                <span v-if="(planParsedPreview.tips ?? []).length" class="rounded-full bg-amber-100 px-2.5 py-1 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">{{ planParsedPreview.tips?.length }} 組提醒</span>
              </div>
              <div v-if="(planParsedPreview.sections ?? []).length" class="mt-4 grid gap-2 sm:grid-cols-2">
                <div v-for="(s, i) in planParsedPreview.sections" :key="i" class="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200/70 px-3 py-2 text-sm dark:border-slate-700">
                  <AppIcon :name="planSectionIcon(s)" class="size-4 shrink-0 ui-text-accent" />
                  <span class="truncate font-medium">{{ s.title || '未命名區塊' }}</span>
                  <span class="ml-auto shrink-0 text-xs text-slate-400">{{ PLAN_SECTION_LABELS[s.kind] }} · {{ sectionSummary(s) }}</span>
                </div>
              </div>
            </div>
            <div class="flex shrink-0 gap-2">
              <button type="button" class="btn-primary ui-btn--sm" @click="openParsedPlan">編輯並保存</button>
              <button type="button" class="btn-ghost ui-btn--sm" @click="dismissParsedPlan">捨棄</button>
            </div>
          </div>
        </div>

        <!-- 未初始化提示 -->
        <div
          v-if="!planSeeded"
          class="mb-5 rounded-2xl border border-amber-300/60 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
        >
          计划库尚未初始化，前台当前展示的是内置数据（只读）。点上方「导入内置计划」把它们写入数据库，之后即可在这里自由增删改。
        </div>

        <!-- 列表 -->
        <div v-if="planLoading" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div v-for="i in 3" :key="i" class="glass h-56 animate-pulse rounded-2xl" />
        </div>

        <div v-else-if="!planItems.length" class="glass rounded-3xl p-10 text-center">
          <AppIcon name="compass" class="mx-auto size-10 text-slate-300" />
          <p class="mt-3 text-sm text-slate-500 dark:text-slate-400">
            还没有计划，上传一份 md / html 试试
          </p>
        </div>

        <div v-else class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div
            v-for="(p, i) in planItems"
            :key="p.id"
            class="glass flex flex-col overflow-hidden rounded-2xl"
          >
            <!-- 封面 -->
            <div class="relative h-28 bg-gradient-to-br" :class="p.gradient">
              <span
                class="pointer-events-none absolute -right-2 -top-4 select-none text-[5rem] leading-none opacity-25"
                aria-hidden="true"
              >
                {{ p.emoji }}
              </span>
              <div class="absolute left-3 top-3 flex flex-wrap gap-1.5">
                <span class="rounded-full bg-black/35 px-2 py-0.5 text-[11px] text-white backdrop-blur-sm">
                  {{ CATEGORY_EMOJI[p.category] }} {{ PLAN_CAT_LABELS[p.category] }}
                </span>
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] text-white"
                  :class="p.visible ? 'bg-emerald-500/90' : 'bg-slate-500/80'"
                >
                  {{ p.visible ? '显示' : '隐藏' }}
                </span>
              </div>
            </div>

            <!-- 信息 -->
            <div class="flex flex-1 flex-col p-4">
              <h4 class="font-semibold leading-snug">{{ p.title }}</h4>
              <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {{ p.subtitle || p.summary }}
              </p>
              <p class="mt-2 text-[11px] text-slate-400">
                {{ p.sections.length }} 个区块 · {{ planEntryCount(p) }} 条内容
              </p>
              <p class="mt-0.5 truncate text-[11px] text-slate-400">id: {{ p.id }}</p>

              <!-- 操作 -->
              <div class="mt-3 flex items-center gap-1 border-t border-slate-200 pt-3 dark:border-slate-700">
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 ui-hover-accent dark:hover:bg-slate-800"
                  title="编辑"
                  @click="openPlanForm(p)"
                >
                  <AppIcon name="edit" class="size-4" />
                </button>
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 ui-hover-accent dark:hover:bg-slate-800"
                  :title="p.visible ? '隐藏' : '显示'"
                  @click="togglePlanVisible(p)"
                >
                  <AppIcon :name="p.visible ? 'eye' : 'eye-off'" class="size-4" />
                </button>
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 ui-hover-accent disabled:opacity-30 dark:hover:bg-slate-800"
                  title="上移"
                  :disabled="i === 0"
                  @click="movePlan(p, -1)"
                >
                  <AppIcon name="chevron-up" class="size-4" />
                </button>
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 ui-hover-accent disabled:opacity-30 dark:hover:bg-slate-800"
                  title="下移"
                  :disabled="i === planItems.length - 1"
                  @click="movePlan(p, 1)"
                >
                  <AppIcon name="chevron-down" class="size-4" />
                </button>
                <span class="flex-1" />
                <RouterLink
                  :to="`/plans/${p.id}`"
                  target="_blank"
                  class="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 ui-hover-accent dark:hover:bg-slate-800"
                  title="前台预览"
                >
                  <AppIcon name="external" class="size-4" />
                </RouterLink>
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                  title="删除"
                  @click="removePlan(p)"
                >
                  <AppIcon name="trash" class="size-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 计划编辑弹窗（从 AdminLayout 归位） -->
        <Transition name="fade">
          <div
            v-if="planFormOpen"
            class="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
            @click.self="planFormOpen = false"
          >
            <div class="modal-surface max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl p-6 shadow-2xl">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h4 class="flex items-center gap-2 text-base font-bold">
                    <AppIcon
                      :name="planEditingId ? 'pen' : 'plus'"
                      class="size-4 ui-text-accent"
                    />
                    {{ planEditingId ? '编辑计划' : '新增计划' }}
                  </h4>
                  <p v-if="planUploadName" class="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                    已从「{{ planUploadName }}」解析生成，确认或微调后保存
                  </p>
                </div>
                <button
                  type="button"
                  class="grid size-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                  @click="planFormOpen = false"
                >
                  <AppIcon name="x" class="size-5" />
                </button>
              </div>

              <form class="mt-5" @submit.prevent="savePlan">
                <div
                  v-if="planErr"
                  class="mb-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-500/10 dark:text-red-400"
                >
                  {{ planErr }}
                </div>

                <!-- 基本信息 -->
                <div class="space-y-4">
                  <div>
                    <label class="mb-1 block text-xs text-slate-500">标题</label>
                    <input
                      v-model="planForm.title"
                      type="text"
                      maxlength="80"
                      placeholder="计划标题"
                      class="ui-field"
                    />
                  </div>

                  <div>
                    <label class="mb-1 block text-xs text-slate-500">副标题</label>
                    <input
                      v-model="planForm.subtitle"
                      type="text"
                      maxlength="140"
                      placeholder="一句话说明这个计划"
                      class="ui-field"
                    />
                  </div>

                  <div>
                    <label class="mb-1 block text-xs text-slate-500">摘要</label>
                    <textarea
                      v-model="planForm.summary"
                      rows="2"
                      maxlength="500"
                      placeholder="列表卡片上展示的简介"
                      class="ui-field"
                    />
                  </div>

                  <div class="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label class="mb-1 block text-xs text-slate-500">分类</label>
                      <select
                        v-model="planForm.category"
                        class="ui-field"
                      >
                        <option v-for="c in planCatOptions" :key="c" :value="c">
                          {{ CATEGORY_EMOJI[c] }} {{ PLAN_CAT_LABELS[c] }}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label class="mb-1 block text-xs text-slate-500">图标 emoji</label>
                      <input
                        v-model="planForm.emoji"
                        type="text"
                        maxlength="4"
                        placeholder="📌"
                        class="ui-field"
                      />
                    </div>
                    <div>
                      <label class="mb-1 block text-xs text-slate-500">排序</label>
                      <input
                        v-model.number="planForm.sort"
                        type="number"
                        min="0"
                        max="999"
                        class="ui-field"
                      />
                    </div>
                  </div>

                  <div>
                    <label class="mb-1 block text-xs text-slate-500">封面渐变</label>
                    <div class="flex flex-wrap gap-2">
                      <button
                        v-for="g in PLAN_GRADIENTS"
                        :key="g"
                        type="button"
                        class="h-8 w-14 rounded-lg bg-gradient-to-br ring-offset-2 transition"
                        :class="[g, planForm.gradient === g ? 'ring-2 ui-ring-accent' : 'opacity-70 hover:opacity-100']"
                        @click="planForm.gradient = g"
                      />
                    </div>
                  </div>

                  <div class="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label class="mb-1 block text-xs text-slate-500">标签（用、或逗号分隔）</label>
                      <input
                        v-model="planTagsText"
                        type="text"
                        placeholder="音乐节、看海、古城"
                        class="ui-field"
                      />
                    </div>
                    <div>
                      <label class="mb-1 block text-xs text-slate-500">路线（用 → 分隔，可留空）</label>
                      <input
                        v-model="planRouteText"
                        type="text"
                        placeholder="南京 → 聊城 → 青岛"
                        class="ui-field"
                      />
                    </div>
                  </div>

                  <!-- 关键数字 -->
                  <div>
                    <div class="mb-1.5 flex items-center justify-between">
                      <label class="block text-xs text-slate-500">封面关键数字（最多 6 个）</label>
                      <button
                        type="button"
                        class="text-xs ui-text-accent hover:underline "
                        @click="planForm.meta = [...(planForm.meta ?? []), { label: '', value: '' }].slice(0, 6)"
                      >
                        + 添加
                      </button>
                    </div>
                    <div v-if="!(planForm.meta ?? []).length" class="text-xs text-slate-400">暂无</div>
                    <div v-else class="space-y-2">
                      <div
                        v-for="(m, i) in planForm.meta"
                        :key="i"
                        class="flex items-center gap-2"
                      >
                        <input
                          v-model="m.label"
                          type="text"
                          maxlength="20"
                          placeholder="名称，如 日期"
                          class="w-32 rounded-lg border border-slate-300 bg-slate-50/80 px-3 py-1.5 text-xs outline-none ui-focus-accent dark:border-slate-600 dark:bg-slate-800"
                        />
                        <input
                          v-model="m.value"
                          type="text"
                          maxlength="40"
                          placeholder="数值，如 10.1 – 10.6"
                          class="flex-1 rounded-lg border border-slate-300 bg-slate-50/80 px-3 py-1.5 text-xs outline-none ui-focus-accent dark:border-slate-600 dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          class="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
                          @click="planForm.meta = (planForm.meta ?? []).filter((_, idx) => idx !== i)"
                        >
                          <AppIcon name="x" class="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 内容区块预览 -->
                <div class="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700">
                  <div class="mb-3 flex items-center justify-between">
                    <h5 class="flex items-center gap-2 text-sm font-bold">
                      <AppIcon name="layers" class="size-4 ui-text-accent" />
                      内容区块
                      <span class="text-xs font-normal text-slate-400">
                        共 {{ (planForm.sections ?? []).length }} 个
                      </span>
                    </h5>
                  </div>

                  <p
                    v-if="!(planForm.sections ?? []).length"
                    class="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-400 dark:bg-slate-800/60"
                  >
                    还没有内容。上传 md / html 文件会自动生成区块，也可以先保存基础信息后再补充。
                  </p>

                  <div v-else class="space-y-2">
                    <div
                      v-for="(s, i) in planForm.sections"
                      :key="i"
                      class="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/50"
                    >
                      <AppIcon :name="planSectionIcon(s)" class="size-4 shrink-0 ui-text-accent" />
                      <span
                        class="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-700 dark:text-slate-300"
                      >
                        {{ PLAN_SECTION_LABELS[s.kind] }}
                      </span>
                      <input
                        v-model="s.title"
                        type="text"
                        maxlength="80"
                        class="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm outline-none hover:border-slate-300 ui-focus-accent focus:bg-white dark:hover:border-slate-600 dark:focus:bg-slate-900"
                      />
                      <span class="shrink-0 text-[11px] text-slate-400">{{ sectionSummary(s) }}</span>
                      <button
                        type="button"
                        class="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white ui-hover-accent disabled:opacity-30 dark:hover:bg-slate-700"
                        :disabled="i === 0"
                        title="上移"
                        @click="movePlanSection(i, -1)"
                      >
                        <AppIcon name="chevron-up" class="size-3.5" />
                      </button>
                      <button
                        type="button"
                        class="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white ui-hover-accent disabled:opacity-30 dark:hover:bg-slate-700"
                        :disabled="i === (planForm.sections ?? []).length - 1"
                        title="下移"
                        @click="movePlanSection(i, 1)"
                      >
                        <AppIcon name="chevron-down" class="size-3.5" />
                      </button>
                      <button
                        type="button"
                        class="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
                        title="删除该区块"
                        @click="removePlanSection(i)"
                      >
                        <AppIcon name="trash" class="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <p v-if="(planForm.tips ?? []).length" class="mt-3 text-[11px] text-slate-400">
                    另有 {{ (planForm.tips ?? []).length }} 组「要点提醒」，会显示在详情页底部
                  </p>
                </div>

                <!-- 底部操作 -->
                <div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-700">
                  <label class="flex items-center gap-2 text-xs text-slate-500">
                    <input v-model="planForm.visible" type="checkbox" class="size-4 ui-accent-control" />
                    在前台显示
                  </label>
                  <div class="flex gap-3">
                    <button type="button" class="btn-ghost ui-btn--sm" @click="planFormOpen = false">
                      <AppIcon name="close" class="size-3.5" />
                      取消
                    </button>
                    <button type="submit" class="btn-primary ui-btn--sm" :disabled="planSaving">
                      <AppIcon name="check" class="size-3.5" />
                      {{ planSaving ? '保存中…' : '保存' }}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </Transition>
  </section>
</template>
