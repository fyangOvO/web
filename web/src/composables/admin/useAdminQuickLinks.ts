/**
 * 后台顶部「常用」概览卡登记表。
 * key 与后端白名单保持一致；只收录有明确数量统计的模块。
 */
export interface AdminQuickLink {
  key: string;
  label: string;
  icon: string;
  tone: 'cyan' | 'violet' | 'amber' | 'emerald' | 'rose' | 'blue';
}

export const ADMIN_QUICK_LINKS: AdminQuickLink[] = [
  { key: 'posts', label: '文章', icon: 'book', tone: 'cyan' },
  { key: 'projects', label: '项目', icon: 'layers', tone: 'violet' },
  { key: 'notes', label: '图文', icon: 'camera', tone: 'amber' },
  { key: 'messages', label: '留言', icon: 'message', tone: 'emerald' },
  { key: 'comments', label: '评论', icon: 'message', tone: 'blue' },
  { key: 'friendlinks', label: '友链', icon: 'link', tone: 'cyan' },
  { key: 'contacts', label: '联系消息', icon: 'send', tone: 'violet' },
  { key: 'plans', label: '计划', icon: 'calendar', tone: 'amber' },
  { key: 'banners', label: '轮播图', icon: 'image', tone: 'rose' },
  { key: 'album', label: '相册', icon: 'image', tone: 'emerald' },
  { key: 'calendar', label: '日程', icon: 'calendar', tone: 'rose' },
];

export const DEFAULT_ADMIN_QUICK_LINKS = ['posts', 'projects', 'notes', 'messages'];

export function resolveAdminQuickLinks(raw?: string[] | null): string[] {
  const valid = new Set(ADMIN_QUICK_LINKS.map((x) => x.key));
  const saved = Array.isArray(raw) ? raw : DEFAULT_ADMIN_QUICK_LINKS;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of saved) {
    if (typeof key !== 'string' || !valid.has(key) || seen.has(key)) continue;
    if (result.length >= 8) break;
    seen.add(key);
    result.push(key);
  }
  return result;
}
