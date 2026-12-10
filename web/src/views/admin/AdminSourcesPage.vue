<script lang="ts">
import { computed, defineComponent, onMounted, ref } from 'vue';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import { useSettings } from '../../composables/useSettings';
import { adminDeleteLegadoSource, adminFetchSourceJson, adminImportLegadoSources, adminListLegadoSources, adminTestLegadoSource, adminTestSourceLink, adminToggleLegadoSource, type CustomSource } from '../../api';
import type { LegadoSearchSource } from '../../api/novel';

type Scope = 'manga' | 'novel' | 'video' | 'shortdrama';

/** 粘贴书源 JSON 后识别出的结果 */
interface ParsedBookSource {
  kind: 'book' | 'subscription';
  name: string;
  rawUrl: string;
  siteUrl: string;
  searchTemplate: string;
  method: 'GET' | 'POST';
  body: string;
  charset: string;
  /** 搜索地址来源：书源自带 URL 字符串 / 内置正版模板 / 常见格式推断 */
  templateSource: 'rule' | 'builtin' | 'guess';
  typeLabel: string;
  ignored: string[];
  raw: Record<string, unknown>;
}

const SOURCE_ICONS = ['external', 'book', 'film', 'search', 'globe', 'link', 'compass', 'zap', 'sparkle', 'play'];

/**
 * 只从书源里读取「搜索地址字符串」并转成跳转模板；
 * 选择器、正则、内嵌 JS、正文抓取规则一律不读取、不执行。
 */
const RULE_KEYS = [
  'ruleBookInfo', 'ruleToc', 'ruleContent',
  'bookUrlPattern', 'jsLib', 'header', 'loginUrl', 'cookie',
];

/** 已知正版平台的搜索模板 */
const KNOWN_SEARCH: { domain: string; template: string }[] = [
  { domain: 'weread.qq.com', template: 'https://weread.qq.com/web/search/books?keyword={keyword}' },
  { domain: 'qidian.com', template: 'https://www.qidian.com/search?kw={keyword}' },
  { domain: 'douban.com', template: 'https://search.douban.com/book/subject_search?search_text={keyword}' },
];

/** 书源里常见的搜索地址字段，只取其中的 URL 字符串 */
function searchUrlCandidates(obj: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value)) for (const v of value) if (typeof v === 'string') out.push(v);
  };
  push(obj.searchUrl);
  const ruleSearch = obj.ruleSearch;
  if (ruleSearch && typeof ruleSearch === 'object') {
    push((ruleSearch as Record<string, unknown>).url);
  } else if (typeof ruleSearch === 'string') {
    // 复合写法里第一段通常是 URL，后面是选择器
    out.push(ruleSearch.split(/&&|@@|\|\|/)[0] ?? ruleSearch);
  }
  return out;
}

/**
 * 从书源 JSON 推导可直接使用的搜索地址模板。
 * 纯字符串处理：不发请求、不执行选择器/JS/正则。
 */
function deriveSearchTemplate(
  obj: Record<string, unknown>, siteUrl: string,
): { template: string; source: ParsedBookSource['templateSource']; method: 'GET' | 'POST'; body: string; charset: string } {
  for (const candidate of searchUrlCandidates(obj)) {
    let url = candidate.trim().replace(/^url\s*:/i, '').trim();
    let method: 'GET' | 'POST' = 'GET';
    let body = '';
    let charset = 'utf-8';
    const optionsStart = url.indexOf(',{');
    if (optionsStart >= 0) {
      const configText = url.slice(optionsStart + 1);
      url = url.slice(0, optionsStart).trim();
      try {
        const options = JSON.parse(configText) as Record<string, unknown>;
        method = String(options.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
        body = typeof options.body === 'string' ? options.body : '';
        charset = typeof options.charset === 'string' ? options.charset.toLowerCase() : 'utf-8';
      } catch { /* report the usable URL portion as GET; the raw JSON remains unchanged in the source file */ }
    }
    if (!url || /^(javascript|data|vbscript):/i.test(url)) continue;
    // 复合规则里可能夹带选择器，只接受 URL 形态的片段
    if (!/^(https?:\/\/|\/\/|\/|[\w.-]+\.(?:php|html?|aspx?|jsp)(?:[?/]|$)|[\w-]+\?)/i.test(url)) continue;

    // 各家占位符统一成站点现有的 {keyword}
    url = url.replace(/\{\{\s*(?:key|keyword|searchKey|query)\s*\}\}/gi, '{keyword}')
      .replace(/\{\{\s*page\s*\}\}/gi, '1');
    if (url.startsWith('//')) url = `https:${url}`;
    else if (url.startsWith('/')) url = siteUrl + url;
    else if (!/^https?:\/\//i.test(url)) url = `${siteUrl}/${url.replace(/^\.?\//, '')}`;

    if (/^https?:\/\//i.test(url) && url.length <= 500) return { template: url, source: 'rule', method, body, charset };
  }

  const hit = KNOWN_SEARCH.find((p) => siteUrl.includes(p.domain));
  if (hit) return { template: hit.template, source: 'builtin', method: 'GET', body: '', charset: 'utf-8' };

  // 兜底：按常见搜索路径推断，至少保证填入后是一个可点击的搜索入口
  return { template: `${siteUrl}/search?keyword={keyword}`, source: 'guess', method: 'GET', body: '', charset: 'utf-8' };
}

function sourceTypeLabel(value: unknown): string {
  if (typeof value === 'number') {
    if (value === 0) return '文字';
    if (value === 1) return '有声';
    if (value === 2) return '图片';
    return String(value);
  }
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 12);
  return '未标注';
}

function siteOrigin(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return `${url.protocol}//${url.host}`;
  } catch {
    return '';
  }
}

/** 四个分区的展示信息（视频已拆为影视与短剧） */
const SCOPES: { key: Scope; label: string; icon: string; desc: string }[] = [
  { key: 'manga', label: '漫画源', icon: 'film', desc: '漫画作品详情弹窗里的「正版阅读入口」' },
  { key: 'novel', label: '小说源', icon: 'book', desc: '小说阅读室顶部「正版找书」区' },
  { key: 'video', label: '影视源', icon: 'play', desc: '视频研究所各频道里的「多来源搜索」' },
  { key: 'shortdrama', label: '短剧源', icon: 'zap', desc: '短剧页「多来源搜索」与作品详情的正版入口' },
];

/** 各分区的正版平台示例（官方搜索页模板，可一键填入后再改） */
const PRESETS: Record<Scope, { name: string; url: string; icon: string }[]> = {
  manga: [
    { name: '哔哩哔哩漫画', url: 'https://manga.bilibili.com/search?keyword={keyword}', icon: 'film' },
    { name: '腾讯动漫', url: 'https://ac.qq.com/search?keyword={keyword}', icon: 'film' },
  ],
  novel: [
    { name: '微信读书', url: 'https://weread.qq.com/web/search/books?keyword={keyword}', icon: 'book' },
    { name: '起点中文网', url: 'https://www.qidian.com/search?kw={keyword}', icon: 'book' },
    { name: '豆瓣读书', url: 'https://search.douban.com/book/subject_search?search_text={keyword}', icon: 'book' },
  ],
  video: [
    { name: '哔哩哔哩', url: 'https://search.bilibili.com/all?keyword={keyword}', icon: 'play' },
    { name: '腾讯视频', url: 'https://v.qq.com/x/search/?q={keyword}', icon: 'play' },
  ],
  shortdrama: [
    { name: '红果短剧', url: 'https://www.hongguo.com/search?keyword={keyword}', icon: 'zap' },
    { name: '抖音短剧', url: 'https://www.douyin.com/search/{keyword}', icon: 'zap' },
    { name: '快手短剧', url: 'https://www.kuaishou.com/search/video?searchKey={keyword}', icon: 'zap' },
  ],
};

export default defineComponent({
  components: { AppIcon, ToggleSwitch },
  name: 'AdminSourcesPage',
  setup() {
    const settings = useSettings();
    const activeScope = ref<Scope>('manga');
    const presetsOpen = ref(false);
    /** 长列表折叠：标题行点一下收起/展开，列表本身固定高度内部滚动 */
    const legadoListOpen = ref(true);
    const currentListOpen = ref(true);

    const form = ref<CustomSource>(blank('manga'));
    const editingId = ref<string | null>(null);
    const error = ref('');
    const saving = ref(false);
    const message = ref('');

    // 粘贴书源 JSON 识别：仅元数据，不发起网络请求、不执行规则
    const jsonInput = ref('');
    const parseError = ref('');
    const parsedSources = ref<ParsedBookSource[]>([]);
    const savedLegadoSources = ref<LegadoSearchSource[]>([]);
    const sourceTestQuery = ref('西游记');
    const sourceTestResults = ref<Record<string, { ok: boolean; elapsedMs: number; count: number; error?: string }>>({});
    const sourceTestBusy = ref<string | null>(null);
    const selectedSourceIds = ref<string[]>([]);
    const bulkTesting = ref(false);
    const bulkTestProgress = ref('');
    const bulkDeleting = ref(false);
    const customTestQuery = ref('測試');
    const customTestResults = ref<Record<string, { ok: boolean; elapsedMs: number; error?: string }>>({});
    const customTesting = ref(false);

    async function refreshLegadoSources() {
      try { savedLegadoSources.value = await adminListLegadoSources(); }
      catch { /* keep current page usable while signed out */ }
    }

    async function saveAllParsedSources() {
      const rows = parsedSources.value.map((item) => item.raw);
      if (!rows.length) return;
      try {
        const result = await adminImportLegadoSources(rows);
        await refreshLegadoSources();
        const feedCount = rows.filter((row) => Boolean(row.sourceName || row.sourceUrl)).length;
        const bookCount = rows.length - feedCount;
        message.value = `已保存 ${bookCount} 个小说源和 ${feedCount} 个 RSS 订阅源配置（來源庫共 ${result.total} 個）；來源 JS 不會執行`;
      } catch (e) {
        const detail = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
        error.value = detail || '保存前台书源失败，请确认后台登录状态';
      }
    }

    async function saveParsedSource(item: ParsedBookSource) {
      try {
        const result = await adminImportLegadoSources([item.raw]);
        await refreshLegadoSources();
        message.value = item.kind === 'subscription'
          ? `已保存訂閱源配置：${item.name}（来源库共 ${result.total} 个；订阅前台解析功能尚未接入）`
          : `已加入前台小说多源搜索：${item.name}（当前共 ${result.total} 个）`;
      } catch (e) {
        const detail = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
        error.value = detail || `保存「${item.name}」失败`;
      }
    }

    async function testLegadoSource(source: LegadoSearchSource) {
      if (source.kind === 'subscription') {
        sourceTestResults.value = { ...sourceTestResults.value, [source.id]: { ok: false, elapsedMs: 0, count: 0, error: '這是 RSS 訂閱源，小說搜索測試不適用；規則已保留' } };
        return;
      }
      sourceTestBusy.value = source.id;
      try {
        const row = await adminTestLegadoSource(source.id, sourceTestQuery.value.trim() || '西游记');
        sourceTestResults.value = { ...sourceTestResults.value, [source.id]: row };
      } catch {
        sourceTestResults.value = { ...sourceTestResults.value, [source.id]: { ok: false, elapsedMs: 0, count: 0, error: '测试请求失败' } };
      } finally { sourceTestBusy.value = null; }
    }

    async function flipLegadoSource(source: LegadoSearchSource) {
      await adminToggleLegadoSource(source.id, !source.enabled);
      await refreshLegadoSources();
    }

    async function deleteLegadoSource(source: LegadoSearchSource) {
      await adminDeleteLegadoSource(source.id);
      selectedSourceIds.value = selectedSourceIds.value.filter((id) => id !== source.id);
      await refreshLegadoSources();
    }

    function toggleAllSources() {
      selectedSourceIds.value = selectedSourceIds.value.length === savedLegadoSources.value.length
        ? [] : savedLegadoSources.value.map((source) => source.id);
    }

    function selectTestedSources(available: boolean) {
      selectedSourceIds.value = savedLegadoSources.value
        .filter((source) => available
          ? source.canSearch && sourceTestResults.value[source.id]?.ok === true
          : !source.canSearch || sourceTestResults.value[source.id]?.ok === false)
        .map((source) => source.id);
    }

    function invertSourceSelection() {
      const selected = new Set(selectedSourceIds.value);
      selectedSourceIds.value = savedLegadoSources.value.filter((source) => !selected.has(source.id)).map((source) => source.id);
    }

    async function testCustomSource(source: CustomSource) {
      const url = source.url.replace(/\{keyword\}/gi, encodeURIComponent(customTestQuery.value.trim() || '測試'));
      try { customTestResults.value = { ...customTestResults.value, [source.id]: await adminTestSourceLink(url) }; }
      catch { customTestResults.value = { ...customTestResults.value, [source.id]: { ok: false, elapsedMs: 0, error: '测试请求失败' } }; }
    }

    async function testAllCustomSources() {
      if (customTesting.value || !currentList.value.length) return;
      customTesting.value = true;
      for (const source of currentList.value) await testCustomSource(source);
      customTesting.value = false;
      const ok = currentList.value.filter((source) => customTestResults.value[source.id]?.ok).length;
      message.value = `一键测试完成：${ok}/${currentList.value.length} 个来源可连接`;
    }

    async function bulkTestSources() {
      if (!savedLegadoSources.value.length || bulkTesting.value) return;
      bulkTesting.value = true;
      const queue = savedLegadoSources.value.filter((source) => source.kind !== 'subscription' && source.canSearch);
      const total = queue.length;
      bulkTestProgress.value = `0/${total}`;
      let done = 0;
      if (!total) { bulkTesting.value = false; bulkTestProgress.value = '沒有可測試的搜索源'; return; }
      const workers = Array.from({ length: Math.min(4, total) }, async () => {
        while (queue.length) {
          const source = queue.shift()!;
          try {
            const result = await adminTestLegadoSource(source.id, sourceTestQuery.value.trim() || '西游记');
            sourceTestResults.value = { ...sourceTestResults.value, [source.id]: result };
          } catch {
            sourceTestResults.value = { ...sourceTestResults.value, [source.id]: { ok: false, elapsedMs: 0, count: 0, error: '测试请求失败' } };
          }
          done += 1; bulkTestProgress.value = `${done}/${total}`;
        }
      });
      await Promise.all(workers);
      const outcomes = savedLegadoSources.value.filter((source) => source.kind !== 'subscription' && source.canSearch)
        .map((source) => sourceTestResults.value[source.id]).filter(Boolean);
      const ok = outcomes.filter((result) => result.ok).length;
      bulkTesting.value = false;
      const skipped = savedLegadoSources.value.filter((source) => source.kind !== 'subscription' && !source.canSearch).length;
      message.value = `搜索源檢查完成：${ok}/${outcomes.length} 個可用；另有 ${skipped} 個僅瀏覽或需要專用適配，已略過測試，原因見來源說明。`;
    }

    async function bulkDeleteSources() {
      const ids = [...selectedSourceIds.value];
      if (!ids.length || bulkDeleting.value) return;
      if (!window.confirm(`确定批量删除选中的 ${ids.length} 个书源？删除后前台搜索将不再使用它们。`)) return;
      bulkDeleting.value = true;
      const outcomes = await Promise.allSettled(ids.map((id) => adminDeleteLegadoSource(id)));
      const deleted = outcomes.filter((item) => item.status === 'fulfilled').length;
      const failed = outcomes.length - deleted;
      selectedSourceIds.value = [];
      await refreshLegadoSources();
      bulkDeleting.value = false;
      message.value = failed ? `已删除 ${deleted} 个，${failed} 个删除失败` : `已批量删除 ${deleted} 个书源`;
    }
    const sourceJsonUrl = ref('');
    const fetchingSourceJson = ref(false);

    async function loadSourceJsonUrl() {
      const url = sourceJsonUrl.value.trim();
      if (!url) { parseError.value = '请粘贴公开 JSON 文件链接'; return; }
      fetchingSourceJson.value = true;
      parseError.value = '';
      try {
        const result = await adminFetchSourceJson(url);
        jsonInput.value = result.text;
        parseSourceJson();
        if (parsedSources.value.length) message.value = `已从链接下载并识别 ${parsedSources.value.length} 个来源配置（${Math.ceil(result.bytes / 1024)} KB）；可加入前台，解析能力按兼容范围提供`;
      } catch (error) {
        const detail = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
        parseError.value = detail || '下载链接失败，请确认是公开的 YCKCEO / Gitee / GitHub Raw JSON 地址';
      } finally { fetchingSourceJson.value = false; }
    }

    function parseSourceJson() {
      parseError.value = '';
      parsedSources.value = [];
      const raw = jsonInput.value.trim();
      if (!raw) { parseError.value = '请先粘贴书源 JSON'; return; }
      if (new TextEncoder().encode(raw).byteLength > 25_000_000) { parseError.value = 'JSON 超过 25 MB 导入上限'; return; }

      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        parseError.value = 'JSON 格式无效，请检查后重试';
        return;
      }

      const items = Array.isArray(data) ? data : [data];
      const results: ParsedBookSource[] = [];
      for (const item of items.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const kind = obj.sourceName || obj.sourceUrl ? 'subscription' : 'book';
        const name = String(kind === 'subscription' ? obj.sourceName || '' : obj.bookSourceName || '').trim();
        const rawUrl = String(kind === 'subscription' ? obj.sourceUrl || '' : obj.bookSourceUrl || '').trim();
        if (!name) continue;
        const siteUrl = siteOrigin(rawUrl);
        const derived = kind === 'book' && siteUrl
          ? deriveSearchTemplate(obj, siteUrl)
          : { template: '', source: 'rule' as const, method: 'GET' as const, body: '', charset: 'utf-8' };
        results.push({
          kind,
          name,
          rawUrl,
          siteUrl,
          searchTemplate: derived.template,
          method: derived.method,
          body: derived.body,
          charset: derived.charset,
          templateSource: derived.source,
          typeLabel: sourceTypeLabel(obj.bookSourceType),
          ignored: RULE_KEYS.filter((key) => key in obj),
          raw: obj,
        });
      }

      if (!results.length) {
        parseError.value = '没有识别到 Legado 小说书源或订阅源。小说源需有 bookSourceName，订阅源需有 sourceName。';
        return;
      }
      parsedSources.value = results;
      const books = results.filter((item) => item.kind === 'book').length;
      const feeds = results.length - books;
      message.value = `识别到 ${books} 个小说书源、${feeds} 个订阅源；原始字段已保留，订阅规则与小说搜索规则分开识别`;
    }

    function useParsedSource(item: ParsedBookSource) {
      activeScope.value = 'novel';
      form.value = {
        ...blank('novel'),
        name: item.name.slice(0, 24),
        url: item.searchTemplate,
        method: item.method,
        body: item.body,
        charset: item.charset,
        icon: 'book',
      };
      editingId.value = null;
      error.value = '';
      const label = item.templateSource === 'rule' ? '书源自带地址'
        : item.templateSource === 'builtin' ? '正版平台模板' : '常见格式推断';
      message.value = `已填入「${item.name}」的搜索地址（${label}），可直接保存`;
    }

    function clearParsedJson() {
      jsonInput.value = '';
      parseError.value = '';
      parsedSources.value = [];
    }

    /**
     * 漫画 / 视频分区的「JSON → 跳转链接」识别：
     * 只读取 JSON 里的名称与网址字段，生成带 {keyword} 的搜索跳转模板，
     * 存进 customSources（前台点击跳转正版平台）。不写抓取引擎、不发请求、不执行规则。
     */
    interface GenericLink { name: string; template: string; source: string }
    const genericJsonInput = ref('');
    const genericError = ref('');
    const genericLinks = ref<GenericLink[]>([]);
    const selectedGenericLinks = ref<number[]>([]);
    const genericTestQuery = ref('測試');
    const genericTestResults = ref<Record<string, { ok: boolean; label: string }>>({});
    const genericTesting = ref(false);

    function parseGenericJson() {
      genericError.value = '';
      genericLinks.value = [];
      const raw = genericJsonInput.value.trim();
      if (!raw) { genericError.value = '请先粘贴 JSON'; return; }
      let data: unknown;
      try { data = JSON.parse(raw); }
      catch { genericError.value = 'JSON 格式无效，请检查后重试'; return; }
      const items = Array.isArray(data) ? data : [data];
      const out: GenericLink[] = [];
      for (const item of items.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const name = String(obj.name || obj.sourceName || obj.bookSourceName || obj.title || '').trim();
        const rawUrl = String(obj.url || obj.sourceUrl || obj.bookSourceUrl || '').trim();
        if (!name || !rawUrl) continue;
        const siteUrl = siteOrigin(rawUrl);
        if (!siteUrl) continue;
        // 短剧订阅源可能把线路地址放在 jsLib 中；仅提取静态网址，不执行来源 JS。
        const routeUrls = typeof obj.jsLib === 'string'
          ? [...new Set((obj.jsLib.match(/https?:\\?\/\\?\/[a-z0-9.-]+(?::\d+)?(?:\\?\/[^\s'"<>\\]*)?/gi) || [])
            .map((url) => url.replace(/\\\//g, '/'))
            .filter((url) => Boolean(siteOrigin(url))))].slice(0, 20)
          : [];
        if (activeScope.value === 'shortdrama' && routeUrls.length) {
          routeUrls.forEach((url, index) => out.push({ name: `${name} · 线路 ${index + 1}`.slice(0, 24), template: url, source: 'route' }));
          continue;
        }
        const derived = deriveSearchTemplate(obj, siteUrl);
        const template = activeScope.value === 'shortdrama' ? siteUrl : derived.template || `${siteUrl}/search?keyword={keyword}`;
        out.push({ name: name.slice(0, 24), template, source: derived.source });
      }
      if (!out.length) {
        genericError.value = '没有识别到有效链接。JSON 需包含 name/sourceName 和 url/sourceUrl；短剧线路也可从 jsLib 提取静态网址。';
        return;
      }
      genericLinks.value = out;
      selectedGenericLinks.value = out.map((_, index) => index);
      message.value = `识别到 ${out.length} 个跳转链接，点「填入表单」后可保存为${currentMeta.value.label}`;
    }

    function useGenericLink(link: GenericLink) {
      form.value = {
        ...blank(activeScope.value),
        name: link.name,
        url: link.template,
        icon: activeScope.value === 'novel' ? 'book' : activeScope.value === 'video' ? 'play' : activeScope.value === 'shortdrama' ? 'zap' : 'film',
      };
      editingId.value = null;
      error.value = '';
      message.value = `已填入「${link.name}」的搜索地址，确认后可保存为跳转源`;
    }

    function clearGenericJson() {
      genericJsonInput.value = '';
      genericError.value = '';
      genericLinks.value = [];
      selectedGenericLinks.value = [];
    }

    async function testGenericLink(link: GenericLink) {
      const url = link.template.replace(/\{keyword\}/gi, encodeURIComponent(genericTestQuery.value.trim() || '測試'));
      try {
        const result = await adminTestSourceLink(url);
        genericTestResults.value = { ...genericTestResults.value, [link.template]: { ok: result.ok, label: result.ok ? `可連線 · HTTP ${result.status} · ${result.elapsedMs} ms` : `失敗：${result.error || `HTTP ${result.status}`}` } };
      } catch { genericTestResults.value = { ...genericTestResults.value, [link.template]: { ok: false, label: '測試請求失敗' } }; }
    }

    async function testAllGenericLinks() {
      if (genericTesting.value) return;
      genericTesting.value = true;
      for (const link of genericLinks.value) await testGenericLink(link);
      genericTesting.value = false;
    }

    async function saveSelectedGenericLinks() {
      const selected = selectedGenericLinks.value.map((index) => genericLinks.value[index]).filter(Boolean);
      if (!selected.length) return;
      const additions: CustomSource[] = selected.map((link) => ({ ...blank(activeScope.value), id: `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: link.name, url: link.template }));
      try {
        await settings.updateSettings({ customSources: [...settings.customSources.value, ...additions] });
        message.value = `已加入 ${additions.length} 個${currentMeta.value.label}`;
        selectedGenericLinks.value = [];
      } catch { genericError.value = '批量保存失败，请检查后台登录状态'; }
    }

    function blank(scope: Scope): CustomSource {
      return {
        id: '',
        name: '',
        url: '',
        method: 'GET',
        body: '',
        charset: 'utf-8',
        scopes: [scope],
        icon: scope === 'novel' ? 'book' : scope === 'video' ? 'play' : scope === 'shortdrama' ? 'zap' : 'film',
        enabled: true,
      };
    }

    /** 当前分区的源列表 */
    function sourcesOf(scope: Scope): CustomSource[] {
      return settings.customSources.value.filter((s) => s.scopes.includes(scope));
    }
    const currentList = computed(() => sourcesOf(activeScope.value));
    const currentMeta = computed(() => SCOPES.find((s) => s.key === activeScope.value)!);

    /**
     * 分区切换卡片显示的来源总数：反映用户在该分区实际看到的登记来源。
     * 小说源有两处独立存储——跳转链接库（customSources 的 novel 分区）与
     * 小说多源搜索库（legadoSources → savedLegadoSources）；只算前者会让卡片在
     * 多源搜索库已有数十个来源时仍显示 0，因此两处都要计入。
     * 漫画 / 影视 / 短剧没有独立的书源库，仍按各自的 customSources 计数。
     */
    const scopeCounts = computed<Record<Scope, number>>(() => ({
      manga: sourcesOf('manga').length,
      novel: sourcesOf('novel').length + savedLegadoSources.value.length,
      video: sourcesOf('video').length,
      shortdrama: sourcesOf('shortdrama').length,
    }));

    const isValidUrl = computed(() => /^https?:\/\//i.test(form.value.url.trim()));
    const hasKeyword = computed(() => /\{keyword\}/i.test(form.value.url));

    function selectScope(scope: Scope) {
      activeScope.value = scope;
      resetForm();
      message.value = '';
    }

    function applyPreset(preset: (typeof PRESETS)[Scope][number]) {
      form.value = {
        ...blank(activeScope.value),
        name: preset.name,
        url: preset.url,
        icon: preset.icon,
      };
      editingId.value = null;
      error.value = '';
      message.value = `已填入「${preset.name}」示例，可直接保存或按需修改`;
    }

    function edit(source: CustomSource) {
      // 从其它分区点编辑时，先切到该源所属分区
      if (!source.scopes.includes(activeScope.value)) activeScope.value = source.scopes[0];
      form.value = { ...source, scopes: source.scopes.slice() };
      editingId.value = source.id;
      error.value = '';
      message.value = '';
    }

    function resetForm() {
      form.value = blank(activeScope.value);
      editingId.value = null;
      error.value = '';
    }

    async function save() {
      error.value = '';
      message.value = '';
      const name = form.value.name.trim();
      const url = form.value.url.trim();
      if (!name) { error.value = '请填写平台名称'; return; }
      if (!isValidUrl.value) { error.value = '搜索地址必须以 http:// 或 https:// 开头'; return; }

      const id = editingId.value || `src-${Date.now().toString(36)}`;
      const existing = editingId.value
        ? settings.customSources.value.find((s) => s.id === editingId.value)
        : null;
      const item: CustomSource = {
        id,
        name: name.slice(0, 24),
        url: url.slice(0, 500),
        method: form.value.method || 'GET',
        body: (form.value.body || '').slice(0, 4000),
        charset: form.value.charset || 'utf-8',
        scopes: [activeScope.value],
        icon: form.value.icon,
        // 编辑时保留原启用状态，新增默认启用；列表里可随时开关
        enabled: existing ? existing.enabled : true,
      };
      const next = editingId.value
        ? settings.customSources.value.map((s) => (s.id === editingId.value ? item : s))
        : [...settings.customSources.value, item];

      saving.value = true;
      try {
        await settings.updateSettings({ customSources: next });
        message.value = editingId.value ? '来源已更新' : '来源已添加';
        resetForm();
      } catch {
        error.value = '保存失败，请检查后台登录状态';
      } finally {
        saving.value = false;
      }
    }

    function remove(source: CustomSource) {
      error.value = '';
      const next = settings.customSources.value.filter((s) => s.id !== source.id);
      void settings.updateSettings({ customSources: next }).then(() => {
        if (editingId.value === source.id) resetForm();
        message.value = '来源已删除';
      }).catch(() => { error.value = '删除失败，请检查后台登录状态'; });
    }

    function toggleEnabled(source: CustomSource) {
      const next = settings.customSources.value.map((s) =>
        s.id === source.id ? { ...s, enabled: !s.enabled } : s,
      );
      void settings.updateSettings({ customSources: next }).catch(() => {
        error.value = '切换失败，请检查后台登录状态';
      });
    }

    onMounted(refreshLegadoSources);

    return {
      settings, SCOPES, PRESETS, SOURCE_ICONS, activeScope, presetsOpen, currentList, currentMeta,
      legadoListOpen, currentListOpen,
      sourcesOf, scopeCounts, form, editingId, error, saving, message,
      isValidUrl, hasKeyword, selectScope, applyPreset, edit, resetForm,
      save, remove, toggleEnabled,
      jsonInput, parseError, parsedSources,
      sourceJsonUrl, fetchingSourceJson, loadSourceJsonUrl,
      savedLegadoSources, sourceTestQuery, sourceTestResults, sourceTestBusy, refreshLegadoSources,
      selectedSourceIds, bulkTesting, bulkTestProgress, bulkDeleting, toggleAllSources, selectTestedSources, invertSourceSelection, bulkTestSources, bulkDeleteSources,
      customTestQuery, customTestResults, customTesting, testCustomSource, testAllCustomSources,
      saveAllParsedSources, saveParsedSource, testLegadoSource, flipLegadoSource, deleteLegadoSource,
      parseSourceJson, useParsedSource, clearParsedJson,
      genericJsonInput, genericError, genericLinks, selectedGenericLinks, genericTestQuery, genericTestResults, genericTesting, parseGenericJson, useGenericLink, clearGenericJson, testGenericLink, testAllGenericLinks, saveSelectedGenericLinks,
    };
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-1 font-semibold">来源管理</h2>
    <p class="mb-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      在此登记你自己找到的正版平台搜索地址。站点<strong>只保存链接</strong>，前台点击时把关键词替换进
      <code class="rounded bg-slate-500/10 px-1 py-0.5">{keyword}</code> 后跳转，<strong>不抓取任何内容</strong>。漫画、小说、影视、短剧四个分区各自独立管理，互不影响。
    </p>

    <!-- 四个分区置顶切换：置于页面顶部，标题与说明之后、所有列表之前 -->
    <div class="sticky top-2 z-20 mb-5 grid grid-cols-2 gap-2 rounded-2xl bg-white/90 p-1 backdrop-blur dark:bg-slate-950/90 sm:grid-cols-4 sm:gap-3">
      <button
        v-for="scope in SCOPES" :key="scope.key" type="button"
        class="flex items-center gap-2 rounded-2xl border p-2.5 text-left transition-all sm:gap-3 sm:p-4"
        :class="activeScope === scope.key
          ? 'ui-border-accent ui-bg-accent/8 shadow-sm'
          : 'border-slate-200 bg-white/60 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:bg-slate-900/60'"
        @click="selectScope(scope.key)"
      >
        <span class="grid size-8 shrink-0 place-items-center rounded-xl ui-bg-accent-soft ui-text-accent sm:size-10">
          <AppIcon :name="scope.icon" class="size-4 sm:size-5" />
        </span>
        <span class="min-w-0">
          <span class="block text-sm font-semibold text-slate-800 dark:text-slate-100">{{ scope.label }}</span>
          <span class="block text-[11px] text-slate-400" :title="scope.key === 'novel' ? '含跳转链接库与小说多源搜索库' : undefined">{{ scopeCounts[scope.key] }} 个来源</span>
        </span>
      </button>
    </div>

    <p v-if="message" class="mb-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">{{ message }}</p>
    <p v-if="error" class="mb-3 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">{{ error }}</p>

    <!-- 小说多源搜索库：已保存的书源 -->
    <div v-if="activeScope === 'novel'" class="glass mb-5 rounded-2xl p-5">
        <button type="button" class="flex w-full flex-wrap items-center justify-between gap-3 text-left" :aria-expanded="legadoListOpen" @click="legadoListOpen = !legadoListOpen">
          <span class="min-w-0"><span class="block text-sm font-semibold">小说多源搜索库</span><span class="mt-1 block text-[11px] text-slate-400">保存在服务器，由 /novel 并行检索；仅支持已实现的 GET/POST + CSS/正则规则，JS 来源会显示不兼容原因。</span></span>
          <span class="flex shrink-0 items-center gap-1.5 text-xs text-slate-400">
            {{ savedLegadoSources.length }} 个
            <AppIcon name="chevron-down" class="size-4 transition-transform" :class="legadoListOpen ? '' : '-rotate-90'" />
          </span>
        </button>
        <div v-show="legadoListOpen">
        <div class="mt-3 flex flex-wrap gap-2"><input v-model="sourceTestQuery" class="ui-field min-w-0 flex-1 px-3 py-2 text-xs" placeholder="测试关键词" /><button type="button" class="btn-primary ui-btn--xs" :disabled="bulkTesting || !savedLegadoSources.length" @click="bulkTestSources">{{ bulkTesting ? `测试中 ${bulkTestProgress}` : '一键测试全部' }}</button><button type="button" class="btn-ghost ui-btn--xs" :disabled="bulkDeleting || !selectedSourceIds.length" @click="bulkDeleteSources">{{ bulkDeleting ? '删除中…' : `批量删除（${selectedSourceIds.length}）` }}</button><button type="button" class="btn-ghost ui-btn--xs" @click="selectTestedSources(false)">选取不可用</button><button type="button" class="btn-ghost ui-btn--xs" @click="selectTestedSources(true)">选取可用</button><button type="button" class="btn-ghost ui-btn--xs" @click="invertSourceSelection">反选</button><button type="button" class="btn-ghost ui-btn--xs" @click="toggleAllSources">{{ selectedSourceIds.length === savedLegadoSources.length && savedLegadoSources.length ? '取消全选' : '全选' }}</button><button type="button" class="btn-ghost ui-btn--xs" @click="refreshLegadoSources">刷新列表</button></div>
        <div v-if="savedLegadoSources.length" class="mt-3 max-h-[440px] space-y-2 overflow-y-auto pr-1">
          <div v-for="source in savedLegadoSources" :key="source.id" class="rounded-xl border border-slate-200 bg-white/60 p-3 dark:border-slate-700 dark:bg-slate-900/40">
            <div class="flex flex-wrap items-center gap-2"><input v-model="selectedSourceIds" type="checkbox" :value="source.id" :aria-label="`选择${source.name}`" /><strong class="min-w-0 flex-1 truncate text-xs">{{ source.kind === 'subscription' ? 'RSS · ' : '' }}{{ source.name }}</strong><span class="text-[10px] text-slate-400">{{ source.kind === 'subscription' ? '訂閱源' : source.method }} · {{ source.url }}</span><button type="button" class="btn-ghost ui-btn--xs" :disabled="bulkTesting || (!source.canSearch && source.kind !== 'subscription')" @click="testLegadoSource(source)">{{ source.kind === 'subscription' ? '檢查格式' : source.canSearch ? sourceTestBusy === source.id ? '测试中…' : '测试源' : source.status === 'browse-only' ? '僅瀏覽' : '需適配' }}</button><button type="button" class="btn-ghost ui-btn--xs" @click="flipLegadoSource(source)">{{ source.enabled ? '停用' : '启用' }}</button><button type="button" class="btn-ghost ui-btn--xs text-rose-500" @click="deleteLegadoSource(source)">删除</button></div>
            <p v-if="source.reason" class="mt-2 text-[11px]" :class="source.status === 'browse-only' ? 'text-slate-500' : source.canSearch ? 'text-emerald-600' : 'text-amber-600'">{{ source.status === 'browse-only' ? '僅瀏覽來源：' : source.canSearch ? '已識別適配：' : '需專用適配：' }}{{ source.reason }}</p>
            <p v-if="sourceTestResults[source.id]" class="mt-2 text-[11px]" :class="sourceTestResults[source.id].ok ? 'text-emerald-600' : 'text-rose-500'">{{ sourceTestResults[source.id].ok ? `可用 · ${sourceTestResults[source.id].count} 条结果 · ${sourceTestResults[source.id].elapsedMs} ms` : `不可用：${sourceTestResults[source.id].error}` }}</p>
          </div>
        </div>
      <p v-else class="mt-3 text-xs text-slate-400">尚无已保存的前台搜索源。导入 JSON 后，在下方结果卡片点击「加入多源搜索」。</p>
        </div>
    </div>

    <!-- 当前分区列表 -->
    <div class="glass mb-5 rounded-2xl p-5">
      <button type="button" class="flex w-full items-center justify-between text-left" :aria-expanded="currentListOpen" @click="currentListOpen = !currentListOpen">
        <span class="min-w-0">
          <span class="block text-sm font-semibold text-slate-800 dark:text-slate-100">{{ currentMeta.label }} · 已登记来源</span>
          <span class="mt-1 block text-[11px] text-slate-400">{{ currentMeta.desc }}</span>
        </span>
        <span class="flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">
          {{ currentList.length }} 个
          <AppIcon name="chevron-down" class="size-3.5 transition-transform" :class="currentListOpen ? '' : '-rotate-90'" />
        </span>
      </button>

      <div v-show="currentListOpen">
      <div v-if="currentList.length" class="mt-3 flex flex-wrap items-center gap-2">
        <input v-model="customTestQuery" class="ui-field min-w-32 flex-1 px-3 py-2 text-xs" placeholder="測試關鍵詞" />
        <button type="button" class="btn-primary ui-btn--xs" :disabled="customTesting" @click="testAllCustomSources">{{ customTesting ? '測試中…' : '一鍵測試全部' }}</button>
      </div>
      <div v-if="!currentList.length" class="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-400 dark:border-slate-700">
        还没有{{ currentMeta.label }}。用下面的示例快速添加，或手动填写你自己的正版平台搜索地址。
      </div>

      <div v-else class="mt-4 max-h-[440px] space-y-2 overflow-y-auto pr-1">
        <div
          v-for="s in currentList" :key="s.id"
          class="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/60 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900/60"
        >
          <span class="grid size-8 shrink-0 place-items-center rounded-lg ui-bg-accent-soft ui-text-accent">
            <AppIcon :name="s.icon || 'external'" class="size-4" />
          </span>
          <div class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{{ s.name }}</span>
            <p class="truncate text-[11px] text-slate-400" :title="s.url">{{ s.url }}</p>
          </div>
          <ToggleSwitch :model-value="s.enabled" class="scale-75" :title="s.enabled ? '已启用' : '已停用'" @update:model-value="toggleEnabled(s)" />
          <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700" title="编辑" @click="edit(s)">
            <AppIcon name="edit" class="size-3.5" />
          </button>
          <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20" title="删除" @click="remove(s)">
            <AppIcon name="trash" class="size-3.5" />
          </button>
          <button type="button" class="btn-ghost ui-btn--xs" :disabled="customTesting" @click="testCustomSource(s)">測試</button>
          <span v-if="customTestResults[s.id]" class="basis-full text-[10px]" :class="customTestResults[s.id].ok ? 'text-emerald-600' : 'text-rose-500'">{{ customTestResults[s.id].ok ? `可連線 · ${customTestResults[s.id].elapsedMs} ms` : `不可用：${customTestResults[s.id].error}` }}</span>
        </div>
      </div>
      </div>
    </div>

    <!-- 当前分区新增/编辑表单 -->
    <div class="glass rounded-2xl p-5">
      <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
        {{ editingId ? `编辑${currentMeta.label}` : `新增${currentMeta.label}` }}
      </h3>

      <!-- 书源 JSON 识别：提取名称/类型 + 搜索地址字符串，自动生成可直接保存的跳转模板 -->
      <details v-if="activeScope === 'novel'" class="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
        <summary class="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-300">
          粘贴书源 JSON 识别（自动生成搜索地址，无需手动补）
        </summary>
        <p class="mt-3 text-[11px] leading-relaxed text-slate-400">
          读取 <code class="rounded bg-slate-500/10 px-1 py-0.5">bookSourceName</code>
          <code class="rounded bg-slate-500/10 px-1 py-0.5">bookSourceUrl</code>
          <code class="rounded bg-slate-500/10 px-1 py-0.5">bookSourceType</code>
          和搜索地址字符串，自动转成带 <code class="rounded bg-slate-500/10 px-1 py-0.5">{keyword}</code> 的模板。
          保留书源原始配置；当前兼容的搜索、目录及正文规则可直接使用，来源任意 JavaScript 不会执行。
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <input v-model="sourceJsonUrl" type="url" placeholder="粘贴公开书源 JSON 链接，例如 YCKCEO / Gitee Raw URL" class="ui-field min-w-0 flex-1 px-3 py-2 text-xs" @keyup.enter="loadSourceJsonUrl" />
          <button type="button" class="btn-ghost ui-btn--xs" :disabled="fetchingSourceJson" @click="loadSourceJsonUrl">{{ fetchingSourceJson ? '下载中…' : '从链接读取' }}</button>
        </div>
        <p class="mt-1 text-[10px] text-slate-400">支持公开 HTTPS 的 YCKCEO 书源仓库、Gitee / GitHub Raw 文件；单个 JSON 最多 25 MB、20 秒超时，仅下载配置，不执行书源脚本。</p>
        <textarea
          v-model="jsonInput" rows="4" spellcheck="false"
          placeholder='粘贴 Legado / 阅读书源 JSON，例如：{"bookSourceName":"示例书城","bookSourceUrl":"https://example.com","ruleSearch":{"url":"/search?q={{key}}"}}'
          class="ui-field mt-3 w-full px-3 py-2 font-mono text-xs"
        ></textarea>
        <div class="mt-2 flex flex-wrap gap-2">
          <button type="button" class="btn-primary ui-btn--xs" @click="parseSourceJson">
            <AppIcon name="search" class="size-3.5" />
            识别并生成
          </button>
          <button type="button" class="btn-ghost ui-btn--xs" @click="clearParsedJson">清空</button>
        </div>
        <p v-if="parseError" class="mt-2 text-[11px] text-rose-500">{{ parseError }}</p>

        <div v-if="parsedSources.length" class="mt-3 space-y-2">
          <div class="flex items-center justify-between rounded-lg bg-emerald-500/5 px-3 py-2">
            <span class="text-[11px] text-slate-500">将这些来源加入 /novel 的多源搜索</span>
            <button type="button" class="ui-btn--xs rounded-lg bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-600" @click="saveAllParsedSources">全部加入前台（{{ parsedSources.length }}）</button>
          </div>
          <div
            v-for="(item, index) in parsedSources" :key="index"
            class="rounded-lg border border-slate-200 bg-white/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/60"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-800 dark:text-slate-100">{{ item.name }}</span>
              <div class="flex gap-1"><button v-if="item.kind === 'book'" type="button" class="ui-btn--xs rounded-lg ui-bg-accent-soft ui-text-accent px-2 py-1 text-[11px]" @click="useParsedSource(item)">填入手动捷径</button><button type="button" class="ui-btn--xs rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-600" @click="saveParsedSource(item)">{{ item.kind === 'book' ? '加入小说搜索源库' : '保存订阅源配置' }}</button></div>
            </div>
            <p class="mt-1 text-[11px] text-slate-400">
              {{ item.kind === 'book' ? '站点' : '订阅地址' }}：{{ item.rawUrl }} · 类型：{{ item.kind === 'book' ? item.typeLabel : 'Legado RSS/订阅' }}
            </p>
            <p class="mt-1 break-all text-[11px] ui-text-accent">
              {{ item.kind === 'book' ? `搜索地址：${item.searchTemplate}` : `订阅规则：${Object.keys(item.raw).filter((key) => key.startsWith('rule')).join('、') || '标准 RSS'}` }}
            </p>
            <p class="mt-0.5 text-[11px] text-slate-400">
              <template v-if="item.kind === 'book'">来源：{{ item.templateSource === 'rule' ? '书源自带的搜索地址'
                : item.templateSource === 'builtin' ? '内置正版平台模板' : '按常见格式推断，可按需修改' }}
              </template><template v-else>订阅规则原样保存；JS 规则不会执行，待订阅阅读器实现后按能力报告解析</template>
            </p>
            <p v-if="item.ignored.length" class="mt-1 text-[11px] text-amber-500">
              未读取字段：{{ item.ignored.join('、') }}
            </p>
          </div>
        </div>
      </details>

      <!-- 漫画 / 视频分区：JSON → 正版跳转链接（仅元数据，不接抓取引擎） -->
      <details class="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
        <summary class="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-300">
          粘贴 JSON 生成{{ currentMeta.label }}跳转链接（仅名称 / 网址）
        </summary>
        <p class="mt-3 text-[11px] leading-relaxed text-slate-400">
          读取 JSON 里的名称与网址字段，自动生成带 <code class="rounded bg-slate-500/10 px-1 py-0.5">{keyword}</code> 的正版平台搜索链接。
          只保存跳转入口，<strong>不抓取、不解析、不执行任何规则</strong>，本站也不会向该地址发起请求。
        </p>
        <textarea
          v-model="genericJsonInput" rows="4" spellcheck="false"
          placeholder='粘贴 JSON，例如：{"name":"哔哩哔哩漫画","url":"https://manga.bilibili.com/search?keyword={keyword}"}，也兼容 bookSourceName / bookSourceUrl'
          class="ui-field mt-3 w-full px-3 py-2 font-mono text-xs"
        ></textarea>
        <div class="mt-2 flex flex-wrap gap-2">
          <button type="button" class="btn-primary ui-btn--xs" @click="parseGenericJson">
            <AppIcon name="search" class="size-3.5" />
            识别链接
          </button>
          <button type="button" class="btn-ghost ui-btn--xs" @click="clearGenericJson">清空</button>
        </div>
        <p v-if="genericError" class="mt-2 text-[11px] text-rose-500">{{ genericError }}</p>

        <div v-if="genericLinks.length" class="mt-3 space-y-2">
          <div class="flex flex-wrap items-center gap-2 rounded-lg bg-slate-500/5 p-2">
            <input v-model="genericTestQuery" class="ui-field min-w-28 flex-1 px-2 py-1.5 text-xs" placeholder="測試關鍵詞" />
            <button type="button" class="btn-primary ui-btn--xs" :disabled="genericTesting" @click="testAllGenericLinks">{{ genericTesting ? '測試中…' : '一鍵測試全部' }}</button>
            <button type="button" class="btn-ghost ui-btn--xs" @click="selectedGenericLinks = genericLinks.map((_, i) => i)">全選</button>
            <button type="button" class="btn-ghost ui-btn--xs" @click="saveSelectedGenericLinks">多選加入（{{ selectedGenericLinks.length }}）</button>
          </div>
          <div
            v-for="(link, index) in genericLinks" :key="index"
            class="rounded-lg border border-slate-200 bg-white/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/60"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <input v-model="selectedGenericLinks" type="checkbox" :value="index" :aria-label="`選擇${link.name}`" />
              <span class="min-w-0 flex-1 text-xs font-semibold text-slate-800 dark:text-slate-100">{{ link.name }}</span>
              <button type="button" class="ui-btn--xs rounded-lg ui-bg-accent-soft ui-text-accent px-2 py-1 text-[11px]" @click="useGenericLink(link)">一鍵填入</button>
              <button type="button" class="btn-ghost ui-btn--xs" :disabled="genericTesting" @click="testGenericLink(link)">測試</button>
            </div>
            <p class="mt-1 break-all text-[11px] ui-text-accent">{{ link.template }}</p>
            <p v-if="genericTestResults[link.template]" class="mt-1 text-[10px]" :class="genericTestResults[link.template].ok ? 'text-emerald-600' : 'text-rose-500'">{{ genericTestResults[link.template].label }}</p>
            <p class="mt-0.5 text-[11px] text-slate-400">
              来源：{{ link.source === 'rule' ? 'JSON 自带地址' : link.source === 'builtin' ? '内置正版模板' : '按常见格式推断' }}
            </p>
          </div>
        </div>
      </details>

      <details :open="presetsOpen" class="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40" @toggle="presetsOpen = ($event.currentTarget as HTMLDetailsElement).open">
        <summary class="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400">快速填入常见正版平台示例（{{ PRESETS[activeScope].length }}）</summary>
        <div class="mt-3 max-h-36 overflow-y-auto overscroll-contain pr-1">
        <div class="flex flex-wrap gap-2">
          <button
            v-for="p in PRESETS[activeScope]" :key="p.name" type="button"
            class="ui-btn--xs rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 transition-colors hover:ui-border-accent hover:ui-text-accent dark:border-slate-700 dark:text-slate-300"
            @click="applyPreset(p)"
          >{{ p.name }}</button>
        </div>
        </div>
      </details>

      <div class="mt-5 grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">平台名称</span>
          <input v-model="form.name" type="text" maxlength="24" placeholder="例如：微信读书" class="ui-field w-full px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">图标</span>
          <select v-model="form.icon" class="ui-field w-full px-3 py-2 text-sm">
            <option v-for="ico in SOURCE_ICONS" :key="ico" :value="ico">{{ ico }}</option>
          </select>
        </label>
      </div>

      <label class="mt-4 block">
        <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">搜索地址模板</span>
        <input v-model="form.url" type="url" maxlength="500" placeholder="https://example.com/search?q={keyword}" class="ui-field w-full px-3 py-2 text-sm" />
        <span class="mt-1.5 block text-[11px] leading-relaxed text-slate-400">
          把关键词出现的位置写成 <code class="rounded bg-slate-500/10 px-1 py-0.5">{keyword}</code>；若只填平台首页地址，则直接打开首页。
        </span>
      </label>
      <div v-if="activeScope === 'novel'" class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">请求方式</span>
          <select v-model="form.method" class="ui-field w-full px-3 py-2 text-sm">
            <option value="GET">GET（打开搜索页）</option>
            <option value="POST">POST（提交搜索表单）</option>
          </select>
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">表单编码</span>
          <select v-model="form.charset" class="ui-field w-full px-3 py-2 text-sm">
            <option value="utf-8">UTF-8</option><option value="gbk">GBK</option><option value="gb18030">GB18030</option><option value="big5">Big5</option>
          </select>
        </label>
        <label v-if="form.method === 'POST'" class="block sm:col-span-2">
          <span class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">POST 表单内容模板</span>
          <input v-model="form.body" type="text" maxlength="4000" placeholder="key={{keyword}}&page={{page}}" class="ui-field w-full px-3 py-2 font-mono text-sm" />
          <span class="mt-1 block text-[11px] text-slate-400" v-text="'支持 {{key}}、{{keyword}}、{{page}}。前台会在新标签页提交到来源网站，来源结果由对方网站显示。'"></span>
        </label>
      </div>
      <p v-if="form.url && !isValidUrl" class="mt-1.5 text-[11px] text-rose-500">地址必须以 http:// 或 https:// 开头</p>
      <p v-else-if="form.url && !hasKeyword" class="mt-1.5 text-[11px] text-amber-500">未检测到 {keyword}，点击后将直接打开该地址</p>

      <div class="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <button type="button" class="btn-ghost ui-btn--sm" @click="resetForm">
          <AppIcon name="refresh-cw" class="size-3.5" />
          清空
        </button>
        <button type="button" class="btn-primary ui-btn--sm" :disabled="saving" @click="save">
          <AppIcon name="check" class="size-3.5" />
          {{ saving ? '保存中…' : (editingId ? '更新来源' : '添加来源') }}
        </button>
      </div>
    </div>
  </section>
</template>
