import { computed, type Ref } from 'vue';
import { useSettings } from './useSettings';

export type SourceScope = 'manga' | 'novel' | 'video' | 'shortdrama';

/**
 * 把来源模板里的 {keyword} 换成实际关键词。
 * 只做字符串替换与 encodeURIComponent，不发起任何请求；
 * 没有占位符时原样返回（当作平台首页链接）。
 */
export function resolveSourceUrl(template: string, keyword: string): string {
  const safe = encodeURIComponent(String(keyword || '').trim().slice(0, 80));
  return String(template || '').replace(/\{keyword\}/gi, safe);
}

/**
 * 按页面范围取已启用的自定义来源，并生成对应关键词的跳转链接。
 * 在组件里调用：useCustomSources('manga') → { sources }
 */
export function useCustomSources(scope: SourceScope, keyword: Ref<string> | (() => string)) {
  const { customSources } = useSettings();
  const kw = () => (typeof keyword === 'function' ? keyword() : keyword.value);

  const sources = computed(() =>
    customSources.value
      .filter((s) => s.enabled && s.scopes.includes(scope))
      .map((s) => ({
        id: s.id,
        name: s.name,
        icon: s.icon || 'external',
        url: resolveSourceUrl(s.url, kw()),
        method: s.method || 'GET',
        body: s.body || '',
        charset: s.charset || 'utf-8',
      })),
  );

  return { sources };
}
