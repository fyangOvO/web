/**
 * 美术风格看板娘 — 图片型造型定义表。
 *
 * 与 useCompanionSkin.ts 的内置 SVG 造型并列：每个 key 对应一个角色，
 * 角色可以只有一张立绘，也可以是一「组」动作图（待机 + 互动动作）。
 * 后台选择器与前台 SiteCompanion 共用同一份定义，避免 key 和图片路径散落。
 *
 * 动作组按前台 mood 切换：待机循环、开心/挥手/思考/睡眠各播对应动图。
 * 所有图片走 /api/uploads/companions/ 静态路由（与相册上传同一套）。
 */

/** 与 SiteCompanion.vue 的 PetMood 一致，动作组按此 key 切换 */
export type CompanionActionMood = 'idle' | 'happy' | 'think' | 'wave' | 'sleep';

export interface CompanionStyle {
  key: string;
  label: string;
  desc: string;
  /** 默认图（后台预览、无动作组时的展示图） */
  image: string;
  /** 逐帧动图：前台不再叠加 CSS 位移动画，避免与 GIF 打架 */
  animated?: boolean;
  /** 动作组：按看板娘状态切换播放；缺省则用 image */
  actions?: Partial<Record<CompanionActionMood, string>>;
  /** 折叠态静态立绘（缺省回退到 image） */
  still?: string;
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
  // 星导师：一张角色四段素材组成一组动作，而不是四个独立角色
  {
    key: 'style-mage',
    label: '星导师',
    desc: '16-bit 星导师 · 待机循环 / 开心星光 / 挥手行走 / 思考睡眠立绘',
    image: 'mage-16bit-idle.gif',
    animated: true,
    still: 'mage-16bit-still.png',
    actions: {
      idle: 'mage-16bit-idle.gif',
      happy: 'mage-16bit-star.gif',
      wave: 'mage-16bit-walk.gif',
      think: 'mage-16bit-still.png',
      sleep: 'mage-16bit-still.png',
    },
  },
  // 赛博剑士：光剑动作组（key 不能与上面的 style-cyber 静态赛博朋克重复）
  // 默认只有一段光剑动图，后台「动作组配置」可改成跑步/攻击等任意动作与气泡文字
  {
    key: 'style-cyber-blade',
    label: '赛博剑士',
    desc: '青白机甲 · 光剑动作组（待机/互动动图可在后台配置）',
    image: 'cyber-blade.gif',
    animated: true,
    actions: {
      idle: 'cyber-blade.gif',
      happy: 'cyber-blade.gif',
      wave: 'cyber-blade.gif',
      think: 'cyber-blade.gif',
      sleep: 'cyber-blade.gif',
    },
  },
];

/**
 * 旧 key 兼容：之前误把星导师的每个动作拆成独立角色，
 * 已保存过那些 key 的配置统一收敛到动作组角色。
 */
const LEGACY_STYLE_ALIASES: Record<string, string> = {
  'style-mage-still': 'style-mage',
  'style-mage-idle': 'style-mage',
  'style-mage-star': 'style-mage',
  'style-mage-walk': 'style-mage',
};

function normalizeKey(key: string | undefined): string {
  if (!key) return '';
  return LEGACY_STYLE_ALIASES[key] || key;
}

export function getCompanionStyle(key: string | undefined): CompanionStyle | undefined {
  const k = normalizeKey(key);
  return COMPANION_STYLES.find((s) => s.key === k);
}

/** 图片 URL：mood 命中动作组则播对应动图，否则用默认图 */
export function resolveCompanionStyleUrl(
  key: string | undefined,
  mood?: CompanionActionMood,
): string {
  const style = getCompanionStyle(key);
  if (!style) return '';
  const file = (mood && style.actions?.[mood]) || style.image;
  return `/api/uploads/companions/${file}`;
}

/** 折叠态用静态立绘，避免小胶囊里播整段动图 */
export function resolveCompanionStillUrl(key: string | undefined): string {
  const style = getCompanionStyle(key);
  if (!style) return '';
  return `/api/uploads/companions/${style.still || style.image}`;
}

export function isCompanionStyle(key: string | undefined): boolean {
  return !!getCompanionStyle(key);
}

export function getCompanionActionMoods(key: string | undefined): CompanionActionMood[] {
  const style = getCompanionStyle(key);
  return style?.actions ? (Object.keys(style.actions) as CompanionActionMood[]) : [];
}

/** 一个可配置动作：后台可改名称/动图/气泡文字/启停 */
export interface CompanionAction {
  key: string;
  label: string;
  /** 完整 URL（/api/uploads/... 或 data URL） */
  image: string;
  /** 触发该动作时前台气泡文字，空则用内置语气池 */
  bubble: string;
  enabled: boolean;
  /** 是否为待机动作（常驻循环，不出现在点击列表） */
  isIdle?: boolean;
}

export type CompanionActionConfigs = Record<string, CompanionAction[]>;

export const COMPANION_ACTION_LABELS: Record<CompanionActionMood, string> = {
  idle: '待机',
  happy: '开心',
  wave: '挥手',
  think: '思考',
  sleep: '睡眠',
};

/**
 * 取某角色实际生效的动作列表：后台保存过的配置优先，否则用造型表默认动作。
 * 后台配置与前台渲染共用此函数，避免两处解析规则分叉。
 */
export function resolveCompanionActions(
  skinKey: string | undefined,
  saved?: CompanionActionConfigs | null,
): CompanionAction[] {
  const custom = saved?.[skinKey || ''];
  if (Array.isArray(custom) && custom.length) return custom.map((a) => ({ ...a }));
  const style = getCompanionStyle(skinKey);
  if (!style?.actions) return [];
  return (Object.entries(style.actions) as [CompanionActionMood, string][]).map(([mood, image]) => ({
    key: mood,
    label: COMPANION_ACTION_LABELS[mood] || mood,
    image: `/api/uploads/companions/${image}`,
    bubble: '',
    enabled: true,
    isIdle: mood === 'idle',
  }));
}

/** 角色是否带动作组（后台决定是否显示动作配置区） */
export function hasCompanionActions(skinKey: string | undefined): boolean {
  return !!getCompanionStyle(skinKey)?.actions;
}

export const COMPANION_STYLE_KEYS = COMPANION_STYLES.map((s) => s.key);
