<script lang="ts">
import { computed, defineComponent, onMounted, ref } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import {
  adminDeleteGenericSource, adminListGenericSources, adminSaveGenericSource, adminTestGenericSource,
  type GenericSourceCategory, type GenericSourceConfig, type GenericSourceTestResult,
} from '../../api';

type Kind = 'gallery' | 'manga' | 'video' | 'shortdrama' | 'live';

/** 空白分类行 */
function blankCategory(): GenericSourceCategory {
  return { key: '', label: '', path: '' };
}

/** 空白表单：默认值与统一规则对齐（分页选择器、详情标题等取公约数） */
function blankForm(): GenericSourceConfig {
  return {
    id: undefined,
    kind: 'gallery',
    name: '',
    origin: '',
    enabled: true,
    siteHosts: [],
    imageHosts: [],
    categories: [blankCategory()],
    listUrl: '{origin}/{category}page/{page}/',
    list: { item: '', title: 'h2', link: 'a@href', cover: 'img@data-original', meta: '', pagination: 'a[rel=next]' },
    detail: { title: 'h1', image: 'img' },
    manga: { chapterItem: '', chapterLink: 'a@href', readImage: '' },
    playback: { url: 'video source@src' },
  };
}

/** 逗号分隔文本 → 清洗后的域名数组 */
function parseHosts(text: string): string[] {
  return text.split(/[,，\s]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
}

export default defineComponent({
  components: { AppIcon, ToggleSwitch },
  name: 'SourceConfigPage',
  setup() {
    const savedConfigs = ref<GenericSourceConfig[]>([]);
    const form = ref<GenericSourceConfig>(blankForm());
    const editingId = ref<string | null>(null);
    const error = ref('');
    const message = ref('');
    const saving = ref(false);
    const testing = ref(false);
    const testResult = ref<GenericSourceTestResult | null>(null);
    const testCategory = ref('');
    const legadoInput = ref('');
    const legadoMessage = ref('');

    const siteHostsText = ref('');
    const imageHostsText = ref('');

    const isValidOrigin = computed(() => /^https:\/\/[\w-]+(\.[\w-]+)+(?:\:\d{1,5})?(\/)?$/.test(form.value.origin.trim()));
    const canSave = computed(() => Boolean(form.value.name.trim() && form.value.origin.trim() && !saving.value));

    async function loadConfigs() {
      try { savedConfigs.value = await adminListGenericSources(); }
      catch { error.value = '通用源列表加载失败，请确认后台登录状态'; }
    }

    function selectKind(kind: Kind) {
      form.value.kind = kind;
    }

    function legadoCss(raw: unknown, fallback: string): string {
      const parts = String(raw || fallback).split('##')[0].split('@').map((s) => s.trim()).filter(Boolean);
      let attr = '';
      if (parts.length > 1 && /^(href|src|title|content|text|alt|data-[\w-]+)$/.test(parts[parts.length - 1])) attr = parts.pop()!;
      const chain = parts.map((part) => {
        const clean = part.replace(/\.\d+$/, '');
        if (clean.startsWith('class.')) return `.${clean.slice(6).replace(/\./g, '.')}`;
        if (clean.startsWith('id.')) return `#${clean.slice(3)}`;
        if (clean.startsWith('tag.')) return clean.slice(4);
        return clean;
      }).join(' ');
      return attr ? `${chain}@${attr}` : chain;
    }

    function importLegadoExample() {
      legadoMessage.value = '';
      try {
        const parsed = JSON.parse(legadoInput.value.trim());
        const source = Array.isArray(parsed) ? parsed[0] : parsed;
        if (!source || typeof source !== 'object') throw new Error('JSON 根节点不是书源对象');
        const sourceName = String(source.sourceName || '');
        if (/X15/i.test(sourceName) || /X15_parseItems|X15L_switch/.test(String(source.jsLib || '') + String(source.loginUrl || ''))) {
          const host = String(source.sourceUrl || 'https://x15niryray6be.com:58015').replace(/\/$/, '');
          const domains = [...new Set((String(source.jsLib || '').match(/x15[a-z0-9]+\.com/g) || []))];
          form.value = { ...blankForm(), kind: 'video', compatibility: 'legado-x15', enabled: source.enabled !== false, name: sourceName.slice(0, 24), origin: host, siteHosts: domains, categories: ['全站最新','國產','無碼','有碼','歐美','動漫','情色','獵奇'].map((label, key) => ({ key: String(key), label, path: `/index.php/vod/type/id/${key}/page/{page}.html` })), listUrl: '{origin}/index.php/vod/type/id/{category}/page/{page}.html', searchUrl: '{origin}/index.php/vod/search/page/{page}/wd/{keyword}.html', list: { item: '.stui-vodlist__box', title: 'h4.text-title a', link: 'a@href', cover: 'img@data-original', meta: '', pagination: '' }, detail: { title: 'title', image: 'meta[property="og:image"]@content' }, playback: { url: 'player_data' } };
          siteHostsText.value = domains.join(', ');
          legadoMessage.value = `识别 X15 源，已转换为专用多线路适配器配置（${domains.length} 个候选镜像）。站点脚本和自定义 WebView 不执行，本站播放器使用解析出的 player_data.url。`;
          return;
        }
        const rawOrigin = String(source.sourceUrl || '').replace(/\/$/, '');
        const sortLines = String(source.sortUrl || '').split(/\r?\n/).map((line) => {
          const i = line.indexOf('::');
          return i > 0 ? { label: line.slice(0, i).trim(), url: line.slice(i + 2).trim().replace(/\\\./g, '.').replace(/\\:/g, ':') } : null;
        }).filter((x): x is { label: string; url: string } => Boolean(x?.label && x.url));
        const origin = (sortLines[0]?.url || rawOrigin).replace(/(https?:\/\/[^/]+).*$/, '$1');
        if (!origin) throw new Error('JSON 缺少 sourceUrl 或有效 sortUrl');
        // 将 Legado 规则当作数据读取；绝不 eval loginUrl / ruleContent / injectJs。
        const articles = String(source.ruleArticles || '');
        if (!articles || /@js:|<js>/i.test(articles)) throw new Error('ruleArticles 不是静态 CSS 选择器，无法自动转换');
        const selector = legadoCss(articles.split(/&&|\|\|/)[0], 'div');
        const searchRule = String(source.searchUrl || '');
        const searchMatch = searchRule.match(/return\s+['"]([^'"]+)['"]\s*\+\s*kw\s*\+\s*['"]([^'"]*)['"]/i);
        const mappedSearch = searchMatch ? `${origin}${searchMatch[1]}{keyword}${searchMatch[2]}` : '';
        form.value = {
          ...blankForm(), kind: 'video', compatibility: sourceName.toLowerCase().includes('8k') ? 'legado-8k' : /acfun/i.test(sourceName) ? 'legado-acfun' : undefined, enabled: source.enabled !== false, name: String(source.sourceName || 'Legado 影视源').slice(0, 24), origin,
          siteHosts: [...new Set([new URL(origin).hostname, ...sortLines.map((x) => { try { return new URL(x.url).hostname; } catch { return ''; } }).filter(Boolean)])],
          listUrl: sortLines.length ? '{category}' : `${origin}/video/type/{category}.html`, searchUrl: mappedSearch,
          categories: sortLines.length ? sortLines.map((x, i) => ({ key: String(i), label: x.label.slice(0, 16), path: x.url.replace(/\{\{page\}\}/g, '{page}') })) : [{ key: '913', label: '动漫', path: '913' }],
          list: { item: selector, title: legadoCss(source.ruleTitle, 'a@title'), link: legadoCss(source.ruleLink, 'a@href'), cover: legadoCss(source.ruleImage, 'img@src'), meta: '', pagination: '' },
          detail: { title: 'h1', image: 'img' },
          playback: { url: 'video source@src' },
        };
        siteHostsText.value = [...new Set([new URL(origin).hostname, ...sortLines.map((x) => { try { return new URL(x.url).hostname; } catch { return ''; } }).filter(Boolean)])].join(', ');
        legadoMessage.value = `${sortLines.length} 个分类，静态列表规则已转换。${source.ruleContent ? '正文 JS 未执行，只导入列表规则。' : ''}${mappedSearch ? '搜索模板已转换。' : ''}`;
      } catch (e) { legadoMessage.value = e instanceof Error ? e.message : '无法读取书源 JSON'; }
    }

    function addCategory() {
      if (form.value.categories.length < 40) form.value.categories.push(blankCategory());
    }

    function removeCategory(index: number) {
      form.value.categories.splice(index, 1);
      if (!form.value.categories.length) form.value.categories.push(blankCategory());
    }

    /** 校验 → 组装 → 提交 三步：前端做轻校验，完整规则由服务端 validateConfig 把关 */
    async function save() {
      error.value = '';
      message.value = '';
      testResult.value = null;
      const name = form.value.name.trim();
      const origin = form.value.origin.trim().replace(/\/+$/, '');
      if (!name) { error.value = '请填写源名称'; return; }
      if (!isValidOrigin.value) { error.value = '站点首页必须以 https:// 开头（如 https://www.example.com）'; return; }
      const categories = form.value.categories.filter((c) => c.key.trim() && c.label.trim());
      if (!categories.length) { error.value = '至少填写一个完整的分类（key + label）'; return; }

      saving.value = true;
      try {
        const config = await adminSaveGenericSource({
          ...form.value,
          id: editingId.value || undefined,
          name: name.slice(0, 24),
          origin,
          siteHosts: parseHosts(siteHostsText.value),
          imageHosts: parseHosts(imageHostsText.value),
          categories: categories.map((c) => ({ key: c.key.trim().slice(0, 24), label: c.label.trim().slice(0, 16), path: (c.path || '').trim().slice(0, 120) })),
        });
        message.value = editingId.value ? `「${config.name}」已更新` : `「${config.name}」已保存${config.kind === 'gallery' ? '，前台图库来源切换器立即可用' : '，已注册进在线漫画来源'}`;
        editingId.value = null;
        resetForm();
        await loadConfigs();
      } catch (e) {
        const detail = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
        error.value = detail || '保存失败，请检查后台登录状态';
      } finally { saving.value = false; }
    }

    /** 用当前表单（含未保存修改）真实抓取一次列表 */
    async function testSource() {
      error.value = '';
      testResult.value = null;
      const name = form.value.name.trim();
      if (!name || !isValidOrigin.value) { error.value = '测试前请先填写源名称与 https:// 开头的站点首页'; return; }
      testing.value = true;
      try {
        const result = await adminTestGenericSource(editingId.value || 'preview', {
          ...form.value,
          name: name.slice(0, 24),
          origin: form.value.origin.trim().replace(/\/+$/, ''),
          siteHosts: parseHosts(siteHostsText.value),
          imageHosts: parseHosts(imageHostsText.value),
        }, testCategory.value || undefined);
        testResult.value = result;
        if (!result.ok) error.value = result.error || '测试抓取失败';
      } catch (e) {
        const detail = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
        error.value = detail || '测试请求失败';
      } finally { testing.value = false; }
    }

    function edit(config: GenericSourceConfig) {
      editingId.value = config.id || null;
      form.value = {
        ...blankForm(),
        ...config,
        list: { ...blankForm().list, ...config.list },
        detail: { ...blankForm().detail, ...config.detail },
        manga: { ...blankForm().manga, ...config.manga },
        playback: { ...blankForm().playback, ...config.playback },
        categories: config.categories.length ? config.categories.map((c) => ({ ...c })) : [blankCategory()],
      };
      siteHostsText.value = (config.siteHosts || []).join(', ');
      imageHostsText.value = (config.imageHosts || []).join(', ');
      error.value = '';
      message.value = '';
      testResult.value = null;
    }

    async function toggleEnabled(config: GenericSourceConfig) {
      try {
        await adminSaveGenericSource({ ...config, enabled: config.enabled === false });
        await loadConfigs();
      } catch { error.value = '切换失败，请检查后台登录状态'; }
    }

    async function remove(config: GenericSourceConfig) {
      if (!config.id || !window.confirm(`确定删除通用源「${config.name}」？前台将立即不再显示该来源。`)) return;
      try {
        await adminDeleteGenericSource(config.id);
        if (editingId.value === config.id) resetForm();
        message.value = `「${config.name}」已删除`;
        await loadConfigs();
      } catch { error.value = '删除失败，请检查后台登录状态'; }
    }

    function resetForm() {
      form.value = blankForm();
      siteHostsText.value = '';
      imageHostsText.value = '';
      editingId.value = null;
      error.value = '';
      testResult.value = null;
    }

    onMounted(loadConfigs);

    return {
      savedConfigs, form, editingId, error, message, saving, testing, testResult, testCategory,
      siteHostsText, imageHostsText, isValidOrigin, canSave,
      selectKind, addCategory, removeCategory, save, testSource, edit, toggleEnabled, remove, resetForm, loadConfigs,
      legadoInput, legadoMessage, importLegadoExample,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-1 font-semibold">通用源配置</h2>
    <p class="mb-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      按与手写适配器<strong>相同的统一规则</strong>新增源：填写站点地址与 CSS 选择器，服务端通用引擎负责抓取。
      字段含义见
      <router-link class="ui-text-accent underline" to="/admin/source-doc">配置说明页</router-link>。
      图集源保存后立即出现在前台「图片收藏馆」来源切换器；漫画源注册进在线漫画阅读 tab。
    </p>

    <p v-if="message" class="mb-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">{{ message }}</p>
    <p v-if="error" class="mb-3 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">{{ error }}</p>

    <!-- 已保存列表 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">已保存通用源（{{ savedConfigs.length }}）</h3>
        <button type="button" class="btn-ghost ui-btn--xs" @click="loadConfigs">刷新列表</button>
      </div>
      <div v-if="!savedConfigs.length" class="mt-3 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
        还没有通用源。在下方按说明页的规则填写并保存，即可新增图集或漫画来源。
      </div>
      <div v-else class="mt-3 max-h-[360px] space-y-2 overflow-y-auto pr-1">
        <div v-for="config in savedConfigs" :key="config.id" class="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/60 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900/60">
          <span class="rounded-md px-1.5 py-0.5 text-[10px] bg-violet-500/10 text-violet-600">{{ ({ gallery: '图集', manga: '漫画', video: '影视', shortdrama: '短剧', live: '直播' } as Record<string, string>)[config.kind] || config.kind }}</span>
          <div class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{{ config.name }}</span>
            <p class="truncate text-[11px] text-slate-400" :title="config.origin">{{ config.origin }} · {{ config.categories.length }} 个分类</p>
          </div>
          <ToggleSwitch :model-value="config.enabled !== false" class="scale-75" @update:model-value="toggleEnabled(config)" />
          <button type="button" class="btn-ghost ui-btn--xs" @click="edit(config)">编辑</button>
          <button type="button" class="btn-ghost ui-btn--xs text-rose-500" @click="remove(config)">删除</button>
        </div>
      </div>
    </div>

    <!-- 配置表单 -->
    <div class="glass rounded-2xl p-5">
      <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">{{ editingId ? '编辑通用源' : '新增通用源' }}</h3>

      <div class="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
        <label class="block text-xs font-medium">Legado 书源 JSON（静态规则导入）</label>
        <textarea v-model="legadoInput" rows="3" class="ui-field mt-2 w-full px-3 py-2 font-mono text-xs" placeholder="粘贴完整书源 JSON；只转换静态字段，不执行 loginUrl / ruleContent / injectJs" />
        <div class="mt-2 flex items-center gap-2"><button type="button" class="btn-ghost ui-btn--xs" @click="importLegadoExample">读取并转换</button><span v-if="legadoMessage" class="text-[11px] text-slate-500">{{ legadoMessage }}</span></div>
      </div>

      <!-- 类型选择 -->
      <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button type="button" class="rounded-2xl border p-3 text-left transition-all" :class="form.kind === 'gallery' ? 'ui-border-accent ui-bg-accent/8' : 'border-slate-200 bg-white/60 dark:border-slate-700 dark:bg-slate-900/60'" @click="selectKind('gallery')">
          <span class="block text-xs font-semibold">图集源</span>
          <span class="mt-0.5 block text-[11px] text-slate-400">列表 + 详情图集，接入图片收藏馆</span>
        </button>
        <button v-for="option in ([['video','影视源','列表 + 详情 + 播放线路'],['shortdrama','短剧源','短剧目录 + 播放线路'],['live','直播源','直播目录 + 播放线路']] as const)" :key="option[0]" type="button" class="rounded-2xl border p-3 text-left transition-all" :class="form.kind === option[0] ? 'ui-border-accent ui-bg-accent/8' : 'border-slate-200 bg-white/60 dark:border-slate-700 dark:bg-slate-900/60'" @click="selectKind(option[0])">
          <span class="block text-xs font-semibold">{{ option[1] }}</span><span class="mt-0.5 block text-[11px] text-slate-400">{{ option[2] }}</span>
        </button>
        <button type="button" class="rounded-2xl border p-3 text-left transition-all" :class="form.kind === 'manga' ? 'ui-border-accent ui-bg-accent/8' : 'border-slate-200 bg-white/60 dark:border-slate-700 dark:bg-slate-900/60'" @click="selectKind('manga')">
          <span class="block text-xs font-semibold">漫画源</span>
          <span class="mt-0.5 block text-[11px] text-slate-400">额外支持章节与正文阅读，接入在线漫画</span>
        </button>
      </div>

      <label v-if="['video','shortdrama','live'].includes(form.kind)" class="mt-4 block"><span class="mb-1.5 block text-xs font-medium">播放地址选择器 <code class="text-[10px] text-slate-400">playback.url</code></span><input v-model="form.playback!.url" type="text" placeholder="video source@src" class="ui-field w-full px-3 py-2 font-mono text-sm" /><span class="mt-1 block text-[11px] text-slate-400">从详情 HTML 读取媒体地址，只接受站点白名单域名；支持 CSS 选择器@属性写法。</span></label>

      <!-- 基本信息 -->
      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">源名称</span>
          <input v-model="form.name" type="text" maxlength="24" placeholder="例如：示例图库" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">站点首页（https://）</span>
          <input v-model="form.origin" type="url" placeholder="https://www.example.com" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">站点白名单（可选，逗号分隔）</span>
          <input v-model="siteHostsText" type="text" placeholder="备用域名，如 mirror.example.com" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">图片白名单（可选，逗号分隔）</span>
          <input v-model="imageHostsText" type="text" placeholder="图片 CDN，如 img.example.com" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
      </div>
      <p v-if="form.origin && !isValidOrigin" class="mt-1.5 text-[11px] text-rose-500">站点首页必须是 https:// 开头的合法地址</p>

      <!-- 分类 -->
      <div class="mt-4">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-600 dark:text-slate-300">分类（key / 显示名 / 路径）</span>
          <button type="button" class="btn-ghost ui-btn--xs" @click="addCategory"><AppIcon class="size-3" name="check" /> 加一个分类</button>
        </div>
        <p class="mt-1 text-[11px] text-slate-400">路径填进列表地址的 <code class="rounded bg-slate-500/10 px-1 py-0.5">{category}</code> 变量，可为空；第一个分类是测试默认分类。</p>
        <div class="mt-2 space-y-2">
          <div v-for="(cat, index) in form.categories" :key="index" class="flex gap-2">
            <input v-model="cat.key" type="text" placeholder="key，如 latest" class="ui-field w-1/4 min-w-0 px-2 py-1.5 text-xs" />
            <input v-model="cat.label" type="text" placeholder="显示名，如 最新" class="ui-field w-1/4 min-w-0 px-2 py-1.5 text-xs" />
            <input v-model="cat.path" type="text" placeholder="路径，如 category/mm/" class="ui-field min-w-0 flex-1 px-2 py-1.5 font-mono text-xs" />
            <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-900/20" title="删除分类" @click="removeCategory(index)">
              <AppIcon name="trash" class="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      <!-- 列表地址 -->
      <label class="mt-4 block">
        <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">列表页地址模板</span>
        <input v-model="form.listUrl" type="text" maxlength="300" class="ui-field w-full px-3 py-2 font-mono text-sm" />
        <span class="mt-1.5 block text-[11px] text-slate-400">支持变量 <code class="rounded bg-slate-500/10 px-1 py-0.5">{origin}</code> <code class="rounded bg-slate-500/10 px-1 py-0.5">{category}</code> <code class="rounded bg-slate-500/10 px-1 py-0.5">{page}</code></span>
      </label>

      <!-- 列表选择器 -->
      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block"><span class="mb-1.5 block text-xs font-medium">卡片容器 <code class="text-[10px] text-slate-400">list.item</code></span><input v-model="form.list!.item" type="text" placeholder=".item" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        <label class="block"><span class="mb-1.5 block text-xs font-medium">标题 <code class="text-[10px] text-slate-400">list.title</code></span><input v-model="form.list!.title" type="text" placeholder="h2" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        <label class="block"><span class="mb-1.5 block text-xs font-medium">详情链接 <code class="text-[10px] text-slate-400">list.link</code></span><input v-model="form.list!.link" type="text" placeholder="a.item-link@href" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        <label class="block"><span class="mb-1.5 block text-xs font-medium">封面 <code class="text-[10px] text-slate-400">list.cover</code></span><input v-model="form.list!.cover" type="text" placeholder="img@data-original" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        <label class="block"><span class="mb-1.5 block text-xs font-medium">备注 <code class="text-[10px] text-slate-400">list.meta</code>（可选）</span><input v-model="form.list!.meta" type="text" placeholder=".item-num" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        <label class="block"><span class="mb-1.5 block text-xs font-medium">下一页 <code class="text-[10px] text-slate-400">list.pagination</code></span><input v-model="form.list!.pagination" type="text" placeholder="a[rel=next]" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
      </div>

      <!-- 详情选择器 -->
      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block"><span class="mb-1.5 block text-xs font-medium">详情标题 <code class="text-[10px] text-slate-400">detail.title</code></span><input v-model="form.detail!.title" type="text" placeholder="h1" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">详情图片 <code class="text-[10px] text-slate-400">detail.image</code></span>
          <input v-model="form.detail!.image" type="text" :placeholder="form.kind === 'gallery' ? 'img[data-original]' : 'meta[property=og:image]@content'" class="ui-field w-full px-3 py-2 font-mono text-sm" />
          <span class="mt-1 block text-[11px] text-slate-400">{{ form.kind === 'gallery' ? '图集：图片集合选择器，自动读取 data-original / data-src / src' : '漫画：作品封面或 og:image' }}</span>
        </label>
      </div>

      <!-- 漫画扩展 -->
      <div v-if="form.kind === 'manga'" class="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
        <span class="text-xs font-medium text-slate-600 dark:text-slate-300">漫画扩展选择器</span>
        <div class="mt-3 grid gap-4 sm:grid-cols-2">
          <label class="block"><span class="mb-1.5 block text-xs font-medium">章节行 <code class="text-[10px] text-slate-400">manga.chapterItem</code></span><input v-model="form.manga!.chapterItem" type="text" placeholder=".chapter-item" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
          <label class="block"><span class="mb-1.5 block text-xs font-medium">章节链接 <code class="text-[10px] text-slate-400">manga.chapterLink</code></span><input v-model="form.manga!.chapterLink" type="text" placeholder="a@href" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
          <label class="block sm:col-span-2"><span class="mb-1.5 block text-xs font-medium">正文图片 <code class="text-[10px] text-slate-400">manga.readImage</code></span><input v-model="form.manga!.readImage" type="text" placeholder=".readimg img" class="ui-field w-full px-3 py-2 font-mono text-sm" /></label>
        </div>
      </div>

      <!-- 测试区 -->
      <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-medium text-slate-600 dark:text-slate-300">抓取测试</span>
          <select v-model="testCategory" class="ui-field px-2 py-1.5 text-xs">
            <option value="">默认（第一个分类）</option>
            <option v-for="cat in form.categories.filter((c) => c.key.trim())" :key="cat.key" :value="cat.key">{{ cat.label || cat.key }}</option>
          </select>
          <button type="button" class="btn-primary ui-btn--xs" :disabled="testing" @click="testSource">{{ testing ? '抓取中…' : '测试抓取' }}</button>
        </div>
        <p v-if="testResult?.ok" class="mt-2 text-[11px] text-emerald-600">
          可用 · {{ testResult.count }} 条 · {{ testResult.elapsedMs }} ms · {{ testResult.hasMore ? '有下一页' : '无下一页' }}
        </p>
        <div v-if="testResult?.ok && testResult.sample?.length" class="mt-2 grid gap-2 sm:grid-cols-2">
          <div v-for="item in testResult.sample" :key="item.id" class="flex gap-2 rounded-lg border border-slate-200 bg-white/70 p-2 dark:border-slate-700 dark:bg-slate-900/60">
            <img v-if="item.cover" :src="item.cover" class="h-14 w-11 shrink-0 rounded object-cover" loading="lazy" alt="" />
            <div class="min-w-0">
              <p class="truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">{{ item.title }}</p>
              <p class="truncate text-[10px] text-slate-400">{{ item.category }}{{ item.meta ? ` · ${item.meta}` : '' }}</p>
            </div>
          </div>
        </div>
      </div>

      <div class="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <button type="button" class="btn-ghost ui-btn--sm" @click="resetForm"><AppIcon name="refresh-cw" class="size-3.5" /> 清空</button>
        <button type="button" class="btn-primary ui-btn--sm" :disabled="!canSave" @click="save">
          <AppIcon name="check" class="size-3.5" />
          {{ saving ? '保存中…' : (editingId ? '更新通用源' : '保存通用源') }}
        </button>
      </div>
    </div>
  </section>
</template>
