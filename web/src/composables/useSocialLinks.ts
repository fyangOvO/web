/**
 * 前台社交链接统一解析。
 *
 * 站点初始数据里带的是 yourname / example.com 占位链接，直接上线会点空。
 * 这里做两件事：
 * 1. 过滤掉占位项，按链接/名称推断正确的图标；
 * 2. 若数据里还没有真实 GitHub / 邮箱，补上站主的真实地址。
 *
 * 后台资料页改成真实地址后，这里不会重复追加，也不需要再改代码。
 */
import type { Profile } from '../types';

export const GITHUB_URL = 'https://github.com/fyangOvO';
export const CONTACT_EMAIL = '1126546831@qq.com';

export interface SocialLink {
  name: string;
  url: string;
  icon: string;
}

function isPlaceholder(url: string): boolean {
  return !url || url === '#' || /yourname|example\.com/i.test(url);
}

/** 根据名称/URL 选图标，避免所有链接都渲染成 GitHub 图标 */
export function socialIcon(name: string, url: string): string {
  const n = name.toLowerCase();
  const u = url.toLowerCase();
  if (u.startsWith('mailto:') || /邮件|邮箱|email|mail/.test(n)) return 'mail';
  if (u.includes('github.com') || /github/.test(n)) return 'github';
  if (u.includes('gitee.com') || /gitee/.test(n)) return 'code';
  if (u.includes('juejin')) return 'book';
  if (u.includes('zhihu')) return 'message';
  if (u.includes('bilibili')) return 'camera';
  return 'link';
}

/**
 * 把后台 profile.socials 解析成可直接渲染的链接列表。
 * 占位项会被丢弃，并自动补上 GitHub 主页与邮箱。
 */
export function resolveSocials(socials: Profile['socials'] | undefined): SocialLink[] {
  const list: SocialLink[] = (socials ?? [])
    .filter((s) => !isPlaceholder(s.url))
    .map((s) => ({ name: s.name, url: s.url, icon: socialIcon(s.name, s.url) }));

  if (!list.some((s) => /github\.com/i.test(s.url))) {
    list.unshift({ name: 'GitHub', url: GITHUB_URL, icon: 'github' });
  }
  if (!list.some((s) => s.url.startsWith('mailto:'))) {
    list.push({ name: 'Email', url: `mailto:${CONTACT_EMAIL}`, icon: 'mail' });
  }
  return list;
}
