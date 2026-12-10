import { defineAsyncComponent, type Component } from 'vue';

/**
 * 背景模板唯一数据源。
 * 全站背景选择器与 /fx 备用首页共用这里的定义，新增背景只改这一处。
 */
export interface BackgroundTemplate {
  key: string;
  /** /fx 卡片标题 */
  label: string;
  /** /fx 卡片英文副标题 */
  sub: string;
  /** 后台选择器的简短名称 */
  short: string;
  /** 后台选择器的说明 */
  desc: string;
  icon: string;
  component: Component;
  /** 卡片 CSS 微缩预览的类名后缀 */
  previewClass: string;
  /** 是否进入 /fx 的特效矩阵（纯 CSS 预览只覆盖代表性效果） */
  showcase: boolean;
}

export const BACKGROUND_TEMPLATES: BackgroundTemplate[] = [
  {
    key: 'aurora',
    label: '极光流光',
    sub: 'Aurora',
    short: '極光',
    desc: '流動的極光光帶',
    icon: 'sparkle',
    component: defineAsyncComponent(() => import('../components/backgrounds/AuroraBackground.vue')),
    previewClass: 'aurora',
    showcase: true,
  },
  {
    key: 'blackhole',
    label: '黑洞吸积',
    sub: 'Black Hole',
    short: '黑洞',
    desc: '旋轉吸積盤與事件視界',
    icon: 'circle',
    component: defineAsyncComponent(() => import('../components/backgrounds/BlackHoleBackground.vue')),
    previewClass: 'blackhole',
    showcase: true,
  },
  {
    key: 'bubbles',
    label: '漂浮气泡',
    sub: 'Bubbles',
    short: '氣泡',
    desc: '緩緩上升的透明氣泡',
    icon: 'circle',
    component: defineAsyncComponent(() => import('../components/backgrounds/BubblesBackground.vue')),
    previewClass: 'bubbles',
    showcase: false,
  },
  {
    key: 'cosmic-portal',
    label: '宇宙传送门',
    sub: 'Cosmic Portal',
    short: '宇宙門',
    desc: '深空漩渦傳送門',
    icon: 'globe',
    component: defineAsyncComponent(() => import('../components/backgrounds/CosmicPortalBackground.vue')),
    previewClass: 'cosmic-portal',
    showcase: false,
  },
  {
    key: 'falling-stars',
    label: '流星雨',
    sub: 'Falling Stars',
    short: '流星',
    desc: '劃過夜空的流星',
    icon: 'zap',
    component: defineAsyncComponent(() => import('../components/backgrounds/FallingStarsBackground.vue')),
    previewClass: 'falling-stars',
    showcase: true,
  },
  {
    key: 'flickering-grid',
    label: '闪烁网格',
    sub: 'Flicker Grid',
    short: '閃爍網格',
    desc: '呼吸閃爍的點陣網格',
    icon: 'grid',
    component: defineAsyncComponent(() => import('../components/backgrounds/FlickeringGridBackground.vue')),
    previewClass: 'flickering-grid',
    showcase: true,
  },
  {
    key: 'interactive-grid',
    label: '交互网格',
    sub: 'Interactive Grid',
    short: '互動網格',
    desc: '跟隨鼠標亮起的網格',
    icon: 'grid',
    component: defineAsyncComponent(() => import('../components/backgrounds/InteractiveGridBackground.vue')),
    previewClass: 'interactive-grid',
    showcase: false,
  },
  {
    key: 'lamp',
    label: '聚光灯',
    sub: 'Lamp',
    short: '燈光',
    desc: '柔和的聚光燈暈',
    icon: 'lightbulb',
    component: defineAsyncComponent(() => import('../components/backgrounds/LampBackground.vue')),
    previewClass: 'lamp',
    showcase: false,
  },
  {
    key: 'neural',
    label: '神经网络',
    sub: 'Neural',
    short: '神經網絡',
    desc: '節點連線的神經網絡',
    icon: 'server',
    component: defineAsyncComponent(() => import('../components/backgrounds/NeuralBackground.vue')),
    previewClass: 'neural',
    showcase: true,
  },
  {
    key: 'pattern',
    label: '几何图案',
    sub: 'Pattern',
    short: '圖案',
    desc: '蜂巢與圓點幾何圖案',
    icon: 'layers',
    component: defineAsyncComponent(() => import('../components/backgrounds/PatternBackground.vue')),
    previewClass: 'pattern',
    showcase: false,
  },
  {
    key: 'ribbon',
    label: '流体丝带',
    sub: 'Ribbon',
    short: '絲帶',
    desc: '飄動的漸變絲帶',
    icon: 'spark',
    component: defineAsyncComponent(() => import('../components/backgrounds/RibbonBackground.vue')),
    previewClass: 'ribbon',
    showcase: true,
  },
  {
    key: 'silk',
    label: '丝绸波动',
    sub: 'Silk',
    short: '絲綢',
    desc: '流動的絲綢波紋',
    icon: 'layers',
    component: defineAsyncComponent(() => import('../components/backgrounds/SilkBackground.vue')),
    previewClass: 'silk',
    showcase: false,
  },
  {
    key: 'snowfall',
    label: '六角落雪',
    sub: 'Snowfall',
    short: '雪花',
    desc: '飄落的六角雪花',
    icon: 'star',
    component: defineAsyncComponent(() => import('../components/backgrounds/SnowfallBackground.vue')),
    previewClass: 'snowfall',
    showcase: true,
  },
  {
    key: 'tetris',
    label: '方块坠落',
    sub: 'Tetris',
    short: '方塊',
    desc: '下落的俄羅斯方塊',
    icon: 'box',
    component: defineAsyncComponent(() => import('../components/backgrounds/TetrisBackground.vue')),
    previewClass: 'tetris',
    showcase: false,
  },
  {
    key: 'video-text',
    label: '文字影像',
    sub: 'Video Text',
    short: '視頻文字',
    desc: '故障風文字與掃描線',
    icon: 'type',
    component: defineAsyncComponent(() => import('../components/backgrounds/VideoTextBackground.vue')),
    previewClass: 'video-text',
    showcase: false,
  },
  {
    key: 'thunderstorm',
    label: '雷暴闪电',
    sub: 'Thunderstorm',
    short: '雷暴',
    desc: '雨幕與隨機閃電',
    icon: 'zap',
    component: defineAsyncComponent(() => import('../components/backgrounds/ThunderstormBackground.vue')),
    previewClass: 'thunderstorm',
    showcase: true,
  },
  {
    key: 'wavy',
    label: '波浪律动',
    sub: 'Wavy',
    short: '波浪',
    desc: '層疊的波浪曲線',
    icon: 'globe',
    component: defineAsyncComponent(() => import('../components/backgrounds/WavyBackground.vue')),
    previewClass: 'wavy',
    showcase: false,
  },
  {
    key: 'soap-bubbles',
    label: '虹彩肥皂泡',
    sub: 'Soap Bubbles',
    short: '肥皂泡',
    desc: '虹彩膜與陣風上升的氣泡',
    icon: 'circle',
    component: defineAsyncComponent(() => import('../components/backgrounds/SoapBubblesBackground.vue')),
    previewClass: 'soap-bubbles',
    showcase: true,
  },
  {
    key: 'dandelion-field',
    label: '蒲公英田野',
    sub: 'Dandelion Field',
    short: '蒲公英',
    desc: '絨球隨風散種並落地發芽',
    icon: 'spark',
    component: defineAsyncComponent(() => import('../components/backgrounds/DandelionFieldBackground.vue')),
    previewClass: 'dandelion-field',
    showcase: true,
  },
  {
    key: 'lava-bubble',
    label: '熔岩氣泡',
    sub: 'Lava Bubble',
    short: '熔岩',
    desc: '鼓起、龜裂、爆裂與回填',
    icon: 'zap',
    component: defineAsyncComponent(() => import('../components/backgrounds/LavaBubbleBackground.vue')),
    previewClass: 'lava-bubble',
    showcase: true,
  },
  {
    key: 'ink-bloom',
    label: '墨染擴散',
    sub: 'Ink Bloom',
    short: '墨染',
    desc: '濃墨暈染與絮狀細絲',
    icon: 'layers',
    component: defineAsyncComponent(() => import('../components/backgrounds/InkBloomBackground.vue')),
    previewClass: 'ink-bloom',
    showcase: true,
  },
  {
    key: 'aurora-veil',
    label: '極光帷幕',
    sub: 'Aurora Veil',
    short: '極光帷幕',
    desc: '逐行 edge profile 的極光光帶',
    icon: 'sparkle',
    component: defineAsyncComponent(() => import('../components/backgrounds/AuroraVeilBackground.vue')),
    previewClass: 'aurora-veil',
    showcase: true,
  },
];

export const BACKGROUND_KEYS = BACKGROUND_TEMPLATES.map((t) => t.key);

/** 后台全站背景选择器用（包含 none） */
export const SITE_BACKGROUND_OPTIONS = [
  { key: 'none', label: '無背景', short: '無背景', desc: '純淨底色，無動態效果', icon: 'x' },
  ...BACKGROUND_TEMPLATES.map(({ key, short, desc, icon }) => ({ key, label: short, short, desc, icon })),
];

export interface FxBackgroundsConfig {
  /** 按展示顺序排列的模板 key；空数组视为使用全部模板 */
  enabled: string[];
  /** 自动轮播间隔（毫秒），3000~60000 */
  interval: number;
}

export const DEFAULT_FX_INTERVAL = 9000;
export const DEFAULT_FX_BACKGROUNDS: FxBackgroundsConfig = {
  enabled: [...BACKGROUND_KEYS],
  interval: DEFAULT_FX_INTERVAL,
};

/** 后端返回值可能来自旧版本或被手工改过，这里统一收口 */
export function resolveFxConfig(raw?: Partial<FxBackgroundsConfig> | null): FxBackgroundsConfig {
  const enabled = Array.isArray(raw?.enabled)
    ? [...new Set(raw.enabled.filter((k): k is string => typeof k === 'string' && BACKGROUND_KEYS.includes(k)))]
    : [];
  const interval =
    typeof raw?.interval === 'number' && isFinite(raw.interval) && raw.interval >= 3000 && raw.interval <= 60000
      ? raw.interval
      : DEFAULT_FX_INTERVAL;
  return { enabled: enabled.length ? enabled : [...BACKGROUND_KEYS], interval };
}

export function getBackgroundTemplate(key: string): BackgroundTemplate | undefined {
  return BACKGROUND_TEMPLATES.find((t) => t.key === key);
}
