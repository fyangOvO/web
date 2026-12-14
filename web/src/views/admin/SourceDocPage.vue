<script lang="ts">
import { defineComponent } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';

/** 四类源的统一契约对照 */
const CONTRACT_ROWS = [
  { item: 'categories()', shape: '[{ key, label }]', desc: '分类清单，图集/漫画源必导出' },
  { item: 'list({ category, page })', shape: '{ items, page, hasMore, nextUrl? }', desc: '列表三件套：items + page + hasMore' },
  { item: 'list().items[]', shape: '{ id, title, url, cover, category, meta }', desc: '六字段卡片，漫画源额外映射 author/description 等' },
  { item: 'detail(url | id)', shape: '图集 { id, title, url, images, meta } / 漫画 { id, title, cover, author, description }', desc: '详情按类型分形' },
  { item: 'chapters(id) / read(comicId, chapterId)', shape: '{ items } / { title, images }', desc: '仅漫画源' },
  { item: 'isImageHost(host) / fetchImage(url)', shape: 'boolean / { buffer, contentType }', desc: '图片走本站代理，浏览器不直连图床' },
];

/** 安全层公约数：所有手写适配器与通用引擎共同遵守 */
const SAFETY_ROWS = [
  { item: '强制 HTTPS', desc: 'siteUrl 拒绝 http:// 与白名单外域名' },
  { item: 'host 白名单', desc: '站点地址只允许 ALLOWED_HOSTS；图片只允许 IMAGE_HOSTS' },
  { item: '凭据校验', desc: 'URL 带 username/password 一律拒绝' },
  { item: 'UA 常量', desc: '统一桌面 Chrome UA，带源站 Referer' },
  { item: '超时 15 秒', desc: 'AbortSignal.timeout，防止慢站拖垮接口' },
  { item: '内存缓存 60 秒', desc: '同 URL 短时间去重，上限 250 条 LRU' },
  { item: '响应上限 8 MB', desc: '超限直接报错，不解析' },
];

/** 类型分组与差异 */
const TYPE_ROWS = [
  {
    kind: '图集源', files: 'fulitu / misskon / imagegallery / morePhoto', methods: 'categories + list + detail',
    extra: 'ALLOWED / EXCLUDED 题材黑白名单，内容边界写进文件头注释', unified: '统一度最高，通用引擎完全覆盖',
  },
  {
    kind: '漫画源', files: 'copyManga / bilimanga / baozimh / manhuaku', methods: 'categories + list + detail + chapters + read + fetchImage',
    extra: '由 mangaOnline.js 注册表统一契约，图片一律走 /api/manga-online/{key}/image 代理', unified: '契约统一，通用引擎已接入注册表',
  },
  {
    kind: '影视 / 短剧源', files: 'huangguo / cgdj / mangadrama / shortdrama', methods: 'list + detail + playback（多线路探测）',
    extra: 'normalizeBase / testLine / fastestLine 线路测速，播放解析各站私有', unified: '无法通用化，仍需手写适配器',
  },
  {
    kind: '小说源', files: 'legado.js（通用引擎）', methods: 'searchOne / runSearch / loadBook / loadChapter',
    extra: '书源 JSON 规则引擎，本身即是小说类的通用引擎', unified: '后台「来源管理」页配置，无需通用配置页',
  },
];

/** 通用配置页每个字段对应引擎行为 */
const FIELD_ROWS = [
  { field: '类型 kind', desc: 'gallery = 图集（列表 + 详情图集）；manga = 漫画（额外章节与正文阅读）' },
  { field: '源名称 name', desc: '展示在图库来源切换器与漫画 tab，建议 12 字以内' },
  { field: '站点首页 origin', desc: '强制 https://；其域名自动进入站点白名单' },
  { field: '站点白名单 siteHosts', desc: '站点可能跳转的备用域名（逗号分隔）；不在名单内的链接直接丢弃' },
  { field: '图片白名单 imageHosts', desc: '封面与正文图片的 CDN 域名（逗号分隔）；图集详情只显示白名单内的图' },
  { field: '分类 categories', desc: 'key + label + path；path 拼进列表地址的 {category} 变量，可为空' },
  { field: '列表地址 listUrl', desc: '模板变量 {origin} {category} {page}；页码自动限制在 1–500' },
  { field: '卡片选择器 list.item', desc: '每张卡片的公共父容器 CSS 选择器' },
  { field: '标题/链接/封面/备注', desc: '在卡片容器内继续查找；写法见下方选择器语法' },
  { field: '下一页 list.pagination', desc: '默认 a[rel="next"]；取不到即 hasMore=false，翻页停止' },
  { field: '详情标题 detail.title', desc: '默认 h1，兜底 <title>' },
  { field: '详情图片 detail.image', desc: '图集：图片集合选择器（自动读 data-original / data-src / src）；漫画：og:image 或封面选择器' },
  { field: '章节选择器 manga.chapterItem', desc: '仅漫画：章节行容器；链接用 manga.chapterLink' },
  { field: '正文图片 manga.readImage', desc: '仅漫画：正文页图片选择器，结果走本站图片代理' },
];

const SELECTOR_ROWS = [
  { expr: '.item', result: '取元素文本（trim 后）' },
  { expr: 'a.item-link@href', result: '取 href 属性，自动补全为绝对地址' },
  { expr: 'img@data-original', result: '取自定义属性，封面类自动做图片白名单过滤' },
  { expr: 'h2', result: '在当前卡片范围内找第一个匹配，不写选择器则取容器自身文本' },
];

const EXAMPLE_CONFIG = `{
  "kind": "gallery",
  "name": "示例图库",
  "origin": "https://www.example.com",
  "imageHosts": ["img.example.com"],
  "categories": [
    { "key": "latest", "label": "最新", "path": "" },
    { "key": "beauty", "label": "美女", "path": "category/mm/" }
  ],
  "listUrl": "{origin}/{category}page/{page}/",
  "list": {
    "item": ".item",
    "title": "h2",
    "link": "a.item-link@href",
    "cover": "img@data-original",
    "meta": ".item-num",
    "pagination": "a[rel=next]"
  },
  "detail": { "title": "h1", "image": "img[data-original]" }
}`;

export default defineComponent({
  components: { AppIcon },
  name: 'SourceDocPage',
  setup() {
    return { CONTRACT_ROWS, SAFETY_ROWS, TYPE_ROWS, FIELD_ROWS, SELECTOR_ROWS, EXAMPLE_CONFIG };
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-1 font-semibold">源规则配置说明</h2>
    <p class="mb-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      server/src 下所有来源适配器遵循同一套规则体系。本页说明这套统一规则，以及
      <router-link class="ui-text-accent underline" to="/admin/source-config">通用配置页</router-link>
      每个字段的含义——按相同类型的规则填写，即可新增一个与手写适配器同等能力的源。
    </p>

    <!-- 统一契约 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon class="size-4 ui-text-accent" name="check" />统一适配器契约</h3>
      <p class="mt-1 text-[11px] text-slate-400">模块只需实现同一组方法，路由与前端按统一字段调用。</p>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead><tr class="border-b border-slate-200 text-slate-500 dark:border-slate-700"><th class="py-2 pr-3 font-medium">方法</th><th class="py-2 pr-3 font-medium">返回结构</th><th class="py-2 font-medium">说明</th></tr></thead>
          <tbody>
            <tr v-for="row in CONTRACT_ROWS" :key="row.item" class="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <td class="py-2 pr-3 font-mono text-[11px] ui-text-accent">{{ row.item }}</td>
              <td class="py-2 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">{{ row.shape }}</td>
              <td class="py-2 text-slate-500">{{ row.desc }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 安全层 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon class="size-4 ui-text-accent" name="shield" />安全层公约数</h3>
      <p class="mt-1 text-[11px] text-slate-400">手写适配器与通用引擎共用同一模式：siteUrl / imageUrl / fetchHtml 三层校验。</p>
      <ul class="mt-3 grid gap-2 sm:grid-cols-2">
        <li v-for="row in SAFETY_ROWS" :key="row.item" class="rounded-xl border border-slate-200 bg-white/60 p-3 dark:border-slate-700 dark:bg-slate-900/40">
          <span class="block text-xs font-medium text-slate-800 dark:text-slate-100">{{ row.item }}</span>
          <span class="mt-0.5 block text-[11px] text-slate-500">{{ row.desc }}</span>
        </li>
      </ul>
    </div>

    <!-- 类型分组 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon class="size-4 ui-text-accent" name="grid" />类型分组与通用化程度</h3>
      <div class="mt-3 space-y-2">
        <div v-for="row in TYPE_ROWS" :key="row.kind" class="rounded-xl border border-slate-200 bg-white/60 p-3 dark:border-slate-700 dark:bg-slate-900/40">
          <div class="flex flex-wrap items-center gap-2">
            <strong class="text-xs text-slate-800 dark:text-slate-100">{{ row.kind }}</strong>
            <code class="rounded bg-slate-500/10 px-1.5 py-0.5 text-[10px] text-slate-500">{{ row.files }}</code>
            <span class="ml-auto rounded-full px-2 py-0.5 text-[10px]" :class="row.unified.includes('完全覆盖') || row.unified.includes('已接入') ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'">{{ row.unified }}</span>
          </div>
          <p class="mt-1.5 text-[11px] text-slate-500">方法：<code class="font-mono">{{ row.methods }}</code> · {{ row.extra }}</p>
        </div>
      </div>
    </div>

    <!-- 通用配置字段 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon class="size-4 ui-text-accent" name="settings" />通用配置页字段说明</h3>
      <p class="mt-1 text-[11px] text-slate-400">字段保存到 db.json 的 genericSources；图集源自动出现在「图片收藏馆」来源切换器，漫画源自动注册进在线漫画 tab。</p>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead><tr class="border-b border-slate-200 text-slate-500 dark:border-slate-700"><th class="py-2 pr-3 font-medium">字段</th><th class="py-2 font-medium">说明</th></tr></thead>
          <tbody>
            <tr v-for="row in FIELD_ROWS" :key="row.field" class="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <td class="py-2 pr-3 font-mono text-[11px] ui-text-accent">{{ row.field }}</td>
              <td class="py-2 text-slate-500">{{ row.desc }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 选择器语法 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon class="size-4 ui-text-accent" name="zap" />选择器表达式语法</h3>
      <p class="mt-1 text-[11px] text-slate-400">通用引擎使用 CSS 选择器，可选 @属性 后缀；与手写适配器里的 cheerio 用法对应。</p>
      <ul class="mt-3 space-y-1.5">
        <li v-for="row in SELECTOR_ROWS" :key="row.expr" class="flex flex-wrap items-baseline gap-2 text-[11px]">
          <code class="rounded bg-slate-500/10 px-1.5 py-0.5 font-mono ui-text-accent">{{ row.expr }}</code>
          <span class="text-slate-500">→ {{ row.result }}</span>
        </li>
      </ul>
    </div>

    <!-- 示例配置 -->
    <div class="glass rounded-2xl p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><AppIcon class="size-4 ui-text-accent" name="book" />示例配置</h3>
      <p class="mt-1 text-[11px] text-slate-400">以 fulitu.js 为参照的最小可用图集配置，可直接粘贴进通用配置页微调。</p>
      <pre class="mt-3 max-h-80 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">{{ EXAMPLE_CONFIG }}</pre>
    </div>
  </section>
</template>
