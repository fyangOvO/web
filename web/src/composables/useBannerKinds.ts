/** 輪播分類標籤：前台渲染與後台下拉共用同一份定義，避免兩邊不同步。 */
export const BANNER_KIND_OPTIONS = [
  { value: 'blog', label: '博客' },
  { value: 'essay', label: '随笔' },
  { value: 'note', label: '图文' },
  { value: 'project', label: '项目' },
  { value: 'custom', label: '推荐' },
  { value: 'novel', label: '小说' },
  { value: 'manga', label: '漫画' },
  { value: 'video', label: '视频' },
  { value: 'music', label: '音乐' },
  { value: 'album', label: '相册' },
  { value: 'photo', label: '摄影' },
  { value: 'tech', label: '技术' },
  { value: 'code', label: '代码' },
  { value: 'life', label: '生活' },
  { value: 'travel', label: '旅行' },
  { value: 'food', label: '美食' },
  { value: 'read', label: '阅读' },
  { value: 'about', label: '关于' },
  { value: 'link', label: '友链' },
] as const;

const LABELS: Record<string, string> = Object.fromEntries(
  BANNER_KIND_OPTIONS.map((item) => [item.value, item.label]),
);

/** 取得分類標籤文字；未知分類一律顯示「推薦」。 */
export function bannerKindLabel(kind: string): string {
  return LABELS[kind] || '推荐';
}
