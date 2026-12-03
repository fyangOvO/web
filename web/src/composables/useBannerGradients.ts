/**
 * 輪播漸層背景下拉選項。
 * class 必須以字面量出現在原始碼中，Tailwind v4 才會掃描並打包對應樣式。
 * 與 server/data/db.json 既有漸層值（from-600/via-700/to-800 等）保持一致。
 */

export const GRADIENT_FROM_OPTIONS = [
  { value: 'from-[var(--accent-1)]', label: '主题主色' },
  { value: 'from-cyan-500', label: '青色 500' }, { value: 'from-cyan-600', label: '青色 600' }, { value: 'from-cyan-700', label: '青色 700' },
  { value: 'from-sky-500', label: '天蓝 500' }, { value: 'from-sky-600', label: '天蓝 600' }, { value: 'from-sky-700', label: '天蓝 700' },
  { value: 'from-blue-500', label: '蓝色 500' }, { value: 'from-blue-600', label: '蓝色 600' }, { value: 'from-blue-700', label: '蓝色 700' },
  { value: 'from-indigo-500', label: '靛蓝 500' }, { value: 'from-indigo-600', label: '靛蓝 600' }, { value: 'from-indigo-700', label: '靛蓝 700' },
  { value: 'from-violet-500', label: '紫罗兰 500' }, { value: 'from-violet-600', label: '紫罗兰 600' }, { value: 'from-violet-700', label: '紫罗兰 700' },
  { value: 'from-purple-500', label: '紫色 500' }, { value: 'from-purple-600', label: '紫色 600' }, { value: 'from-purple-700', label: '紫色 700' },
  { value: 'from-fuchsia-500', label: '洋红 500' }, { value: 'from-fuchsia-600', label: '洋红 600' }, { value: 'from-fuchsia-700', label: '洋红 700' },
  { value: 'from-pink-500', label: '粉色 500' }, { value: 'from-pink-600', label: '粉色 600' }, { value: 'from-pink-700', label: '粉色 700' },
  { value: 'from-rose-500', label: '玫红 500' }, { value: 'from-rose-600', label: '玫红 600' }, { value: 'from-rose-700', label: '玫红 700' },
  { value: 'from-amber-500', label: '琥珀 500' }, { value: 'from-amber-600', label: '琥珀 600' }, { value: 'from-amber-700', label: '琥珀 700' },
  { value: 'from-orange-500', label: '橙色 500' }, { value: 'from-orange-600', label: '橙色 600' }, { value: 'from-orange-700', label: '橙色 700' },
  { value: 'from-red-500', label: '红色 500' }, { value: 'from-red-600', label: '红色 600' }, { value: 'from-red-700', label: '红色 700' },
  { value: 'from-emerald-500', label: '翠绿 500' }, { value: 'from-emerald-600', label: '翠绿 600' }, { value: 'from-emerald-700', label: '翠绿 700' },
  { value: 'from-teal-500', label: '青绿 500' }, { value: 'from-teal-600', label: '青绿 600' }, { value: 'from-teal-700', label: '青绿 700' },
];

export const GRADIENT_VIA_OPTIONS = [
  { value: 'via-[var(--accent-2)]', label: '主题辅色' },
  { value: 'via-cyan-600', label: '青色 600' }, { value: 'via-cyan-700', label: '青色 700' }, { value: 'via-cyan-800', label: '青色 800' },
  { value: 'via-sky-600', label: '天蓝 600' }, { value: 'via-sky-700', label: '天蓝 700' }, { value: 'via-sky-800', label: '天蓝 800' },
  { value: 'via-blue-600', label: '蓝色 600' }, { value: 'via-blue-700', label: '蓝色 700' }, { value: 'via-blue-800', label: '蓝色 800' },
  { value: 'via-indigo-600', label: '靛蓝 600' }, { value: 'via-indigo-700', label: '靛蓝 700' }, { value: 'via-indigo-800', label: '靛蓝 800' },
  { value: 'via-violet-600', label: '紫罗兰 600' }, { value: 'via-violet-700', label: '紫罗兰 700' }, { value: 'via-violet-800', label: '紫罗兰 800' },
  { value: 'via-purple-600', label: '紫色 600' }, { value: 'via-purple-700', label: '紫色 700' }, { value: 'via-purple-800', label: '紫色 800' },
  { value: 'via-fuchsia-600', label: '洋红 600' }, { value: 'via-fuchsia-700', label: '洋红 700' }, { value: 'via-fuchsia-800', label: '洋红 800' },
  { value: 'via-pink-600', label: '粉色 600' }, { value: 'via-pink-700', label: '粉色 700' }, { value: 'via-pink-800', label: '粉色 800' },
  { value: 'via-rose-600', label: '玫红 600' }, { value: 'via-rose-700', label: '玫红 700' }, { value: 'via-rose-800', label: '玫红 800' },
  { value: 'via-amber-600', label: '琥珀 600' }, { value: 'via-amber-700', label: '琥珀 700' }, { value: 'via-amber-800', label: '琥珀 800' },
  { value: 'via-orange-600', label: '橙色 600' }, { value: 'via-orange-700', label: '橙色 700' }, { value: 'via-orange-800', label: '橙色 800' },
  { value: 'via-red-600', label: '红色 600' }, { value: 'via-red-700', label: '红色 700' }, { value: 'via-red-800', label: '红色 800' },
  { value: 'via-emerald-600', label: '翠绿 600' }, { value: 'via-emerald-700', label: '翠绿 700' }, { value: 'via-emerald-800', label: '翠绿 800' },
  { value: 'via-teal-600', label: '青绿 600' }, { value: 'via-teal-700', label: '青绿 700' }, { value: 'via-teal-800', label: '青绿 800' },
];

export const GRADIENT_TO_OPTIONS = [
  { value: 'to-[var(--accent-2)]', label: '主题辅色' },
  { value: 'to-[var(--accent-1)]', label: '主题主色' },
  { value: 'to-cyan-700', label: '青色 700' }, { value: 'to-cyan-800', label: '青色 800' }, { value: 'to-cyan-900', label: '青色 900' },
  { value: 'to-sky-700', label: '天蓝 700' }, { value: 'to-sky-800', label: '天蓝 800' }, { value: 'to-sky-900', label: '天蓝 900' },
  { value: 'to-blue-700', label: '蓝色 700' }, { value: 'to-blue-800', label: '蓝色 800' }, { value: 'to-blue-900', label: '蓝色 900' },
  { value: 'to-indigo-700', label: '靛蓝 700' }, { value: 'to-indigo-800', label: '靛蓝 800' }, { value: 'to-indigo-900', label: '靛蓝 900' },
  { value: 'to-violet-700', label: '紫罗兰 700' }, { value: 'to-violet-800', label: '紫罗兰 800' }, { value: 'to-violet-900', label: '紫罗兰 900' },
  { value: 'to-purple-700', label: '紫色 700' }, { value: 'to-purple-800', label: '紫色 800' }, { value: 'to-purple-900', label: '紫色 900' },
  { value: 'to-fuchsia-700', label: '洋红 700' }, { value: 'to-fuchsia-800', label: '洋红 800' }, { value: 'to-fuchsia-900', label: '洋红 900' },
  { value: 'to-pink-700', label: '粉色 700' }, { value: 'to-pink-800', label: '粉色 800' }, { value: 'to-pink-900', label: '粉色 900' },
  { value: 'to-rose-700', label: '玫红 700' }, { value: 'to-rose-800', label: '玫红 800' }, { value: 'to-rose-900', label: '玫红 900' },
  { value: 'to-amber-700', label: '琥珀 700' }, { value: 'to-amber-800', label: '琥珀 800' }, { value: 'to-amber-900', label: '琥珀 900' },
  { value: 'to-orange-700', label: '橙色 700' }, { value: 'to-orange-800', label: '橙色 800' }, { value: 'to-orange-900', label: '橙色 900' },
  { value: 'to-red-700', label: '红色 700' }, { value: 'to-red-800', label: '红色 800' }, { value: 'to-red-900', label: '红色 900' },
  { value: 'to-emerald-700', label: '翠绿 700' }, { value: 'to-emerald-800', label: '翠绿 800' }, { value: 'to-emerald-900', label: '翠绿 900' },
  { value: 'to-teal-700', label: '青绿 700' }, { value: 'to-teal-800', label: '青绿 800' }, { value: 'to-teal-900', label: '青绿 900' },
];

export interface GradientParts {
  from: string;
  via: string;
  to: string;
  /** 非 Tailwind class 的旧值（例如 linear-gradient(...)），原样保留 */
  custom: string;
}

/** 把 `from-x via-y to-z` 拆成三段；不符合格式的值放進 custom。 */
export function parseBannerGradient(value: string): GradientParts {
  const raw = String(value || '').trim();
  const tokens = raw.split(/\s+/).filter(Boolean);
  const find = (prefix: string) => tokens.find((t) => t.startsWith(`${prefix}-`)) || '';
  const from = find('from');
  const via = find('via');
  const to = find('to');
  if (!from && !via && !to) return { from: '', via: '', to: '', custom: raw };
  return { from, via, to, custom: '' };
}

/** 把三段下拉值組回 Tailwind class 字串。 */
export function composeBannerGradient(p: GradientParts): string {
  if (p.custom && !p.from && !p.via && !p.to) return p.custom;
  return `${p.from || 'from-cyan-700'} ${p.via || 'via-sky-800'} ${p.to || 'to-blue-900'}`;
}
