/**
 * 美术风格看板娘 — 图片型造型定义表。
 *
 * 与 useCompanionSkin.ts 的内置 SVG 造型并列：这里每个 key 对应一张
 * 透明背景角色立绘（/api/uploads/companions/*.png），后台选择器与前台
 * SiteCompanion 共用同一份定义，避免 key 和图片路径散落。
 *
 * 试点 12 种，覆盖像素 / 水墨 / 赛博 / 卡通 / 3D / 手工 / 漫画 / 叙事各大类。
 */

export interface CompanionStyle {
  key: string;
  label: string;
  desc: string;
  /** 相对 static 路径，完整 URL 由 resolveCompanionStyleUrl 生成 */
  image: string;
}

export const COMPANION_STYLES: CompanionStyle[] = [
  { key: 'style-pixel8', label: '8-bit 像素', desc: '限色像素 · 方块轮廓 · 像素骑士', image: 'pixel-8bit.png' },
  { key: 'style-pixel16', label: '16-bit 像素', desc: '丰富色阶 · 森林精灵游侠', image: 'pixel-16bit.png' },
  { key: 'style-hd2d', label: 'HD-2D', desc: '像素精灵 + 现代光影 · 巫女', image: 'hd2d.png' },
  { key: 'style-ink', label: '中国水墨', desc: '墨色浓淡 · 留白 · 侠客', image: 'ink-wash.png' },
  { key: 'style-cyber', label: '赛博朋克', desc: '霓虹义体 · 黑客少女', image: 'cyberpunk.png' },
  { key: 'style-rubber', label: '橡皮管卡通', desc: '1930s 软管四肢 · 爵士猫', image: 'rubber-hose.png' },
  { key: 'style-chibi', label: 'Q版 3D', desc: '超变形比例 · 小法师', image: 'chibi-3d.png' },
  { key: 'style-lowpoly', label: '低多边形', desc: '切面几何 · 山行机器人', image: 'low-poly.png' },
  { key: 'style-clay', label: '黏土', desc: '手工捏塑质感 · 黏土机器人', image: 'clay.png' },
  { key: 'style-comic', label: '漫画墨线', desc: '粗黑墨线 · 网点 · 侦探', image: 'comic-ink.png' },
  { key: 'style-wuxia', label: '武侠江湖', desc: '汉服长剑 · 女侠', image: 'wuxia.png' },
  { key: 'style-storybook', label: '儿童绘本', desc: '柔和水粉 · 旅行小狐狸', image: 'storybook.png' },
];

/** 图片 URL：走后端 /api/uploads 静态路由（与相册上传同一套） */
export function resolveCompanionStyleUrl(key: string | undefined): string {
  const style = COMPANION_STYLES.find((s) => s.key === key);
  return style ? `/api/uploads/companions/${style.image}` : '';
}

export function isCompanionStyle(key: string | undefined): boolean {
  return COMPANION_STYLES.some((s) => s.key === key);
}

export function getCompanionStyle(key: string | undefined): CompanionStyle | undefined {
  return COMPANION_STYLES.find((s) => s.key === key);
}

export const COMPANION_STYLE_KEYS = COMPANION_STYLES.map((s) => s.key);
