/**
 * 视频站多平台模式注册表。
 * 参考 MyDouyin 的「模式切换」思路，但只接官方公开能力：
 * - native：本站已有真实数据源（PeerTube）
 * - embed：官方 iframe 播放器（B站 / YouTube）
 * - external：平台无公开嵌入，提供官方搜索直达，弹幕评论仍存本站
 */
export type VideoPlatformKey =
  | 'peertube'
  | 'bilibili'
  | 'youtube'
  | 'douyin'
  | 'hongguo'
  | 'tiktok'
  | 'renren'
  | 'tvbox'
  | 'direct';

export type VideoPlatformMode = 'native' | 'embed' | 'external';

export interface VideoPlatform {
  key: VideoPlatformKey;
  label: string;
  short: string;
  icon: string;
  tone: string;
  mode: VideoPlatformMode;
  home: string;
  hint: string;
  placeholder: string;
  /** 官方搜索地址；返回 null 表示平台没有公开网页搜索 */
  searchUrl: (keyword: string) => string | null;
}

export const VIDEO_PLATFORMS: VideoPlatform[] = [
  {
    key: 'peertube',
    label: '开放视频',
    short: 'Tube',
    icon: 'globe',
    tone: 'from-cyan-500 to-blue-600',
    mode: 'native',
    home: 'https://sepiasearch.org',
    hint: 'PeerTube 开放网络，站内搜索、排行、播放一体',
    placeholder: 'travel、music、cat…',
    searchUrl: () => null,
  },
  {
    key: 'bilibili',
    label: '哔哩哔哩',
    short: 'Bili',
    icon: 'play',
    tone: 'from-sky-400 to-cyan-500',
    mode: 'embed',
    home: 'https://www.bilibili.com',
    hint: '粘贴 BV 号或视频链接，用官方播放器在本站播放',
    placeholder: 'BV1xx411c7mD 或 bilibili.com/video/BV…',
    searchUrl: (q) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(q)}`,
  },
  {
    key: 'youtube',
    label: 'YouTube',
    short: 'YT',
    icon: 'play',
    tone: 'from-rose-500 to-red-600',
    mode: 'embed',
    home: 'https://www.youtube.com',
    hint: '粘贴视频链接或 11 位 ID，用官方无广告域嵌入播放',
    placeholder: 'youtu.be/xxxxx 或 11 位视频 ID',
    searchUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  {
    key: 'douyin',
    label: '抖音',
    short: 'Dy',
    icon: 'zap',
    tone: 'from-slate-700 to-slate-900',
    mode: 'external',
    home: 'https://www.douyin.com',
    hint: '平台不提供公开嵌入，可粘贴分享链接生成弹幕评论房间',
    placeholder: '粘贴抖音分享链接',
    searchUrl: (q) => `https://www.douyin.com/search/${encodeURIComponent(q)}`,
  },
  {
    key: 'hongguo',
    label: '红果短剧',
    short: 'HG',
    icon: 'spark',
    tone: 'from-orange-500 to-rose-500',
    mode: 'external',
    home: 'https://www.hongguo.com',
    hint: '短剧平台无公开嵌入，提供官方入口与弹幕评论房间',
    placeholder: '粘贴短剧分享链接或剧名',
    searchUrl: (q) => `https://www.hongguo.com/search?keyword=${encodeURIComponent(q)}`,
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    short: 'TT',
    icon: 'music',
    tone: 'from-fuchsia-500 to-cyan-400',
    mode: 'external',
    home: 'https://www.tiktok.com',
    hint: '平台不提供公开嵌入，可粘贴分享链接生成弹幕评论房间',
    placeholder: '粘贴 TikTok 分享链接',
    searchUrl: (q) => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    key: 'renren',
    label: '人人视频',
    short: 'RR',
    icon: 'layers',
    tone: 'from-amber-500 to-orange-600',
    mode: 'external',
    home: 'https://www.rrsp.com',
    hint: '平台不提供公开嵌入，提供官方入口与弹幕评论房间',
    placeholder: '粘贴人人视频链接或剧名',
    searchUrl: (q) => `https://www.rrsp.com/search?keyword=${encodeURIComponent(q)}`,
  },
  {
    key: 'tvbox',
    label: 'TVBox 影视',
    short: 'TV',
    icon: 'box',
    tone: 'from-violet-500 to-purple-700',
    mode: 'external',
    home: 'https://github.com',
    hint: '影视订阅属于本地配置，请自行添加合法来源',
    placeholder: '输入片名生成评论房间',
    searchUrl: () => null,
  },
  {
    key: 'direct',
    label: '片源直连',
    short: 'MP4',
    icon: 'play',
    tone: 'from-emerald-500 to-teal-600',
    mode: 'native',
    home: '',
    hint: '粘贴 MP4 / WebM / HLS(m3u8) 地址，直接在本站播放并发弹幕',
    placeholder: 'https://example.com/video.mp4',
    searchUrl: () => null,
  },
];

export const DEFAULT_PLATFORM: VideoPlatformKey = 'peertube';

export function getPlatform(key: string): VideoPlatform {
  return VIDEO_PLATFORMS.find((p) => p.key === key) ?? VIDEO_PLATFORMS[0];
}

/** 简单字符串散列，给没有官方 ID 的外部视频生成本站弹幕/评论的稳定 key */
function hashKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface ParsedExternalVideo {
  /** 本站弹幕/评论使用的稳定 ID */
  videoId: string;
  title: string;
  /** 官方 iframe 地址；external 模式为 null */
  embedUrl: string | null;
  sourceUrl: string;
  author: string;
}

/** 片源直连只接受 http(s) 直链，杜绝 javascript:/data: 等注入型地址。 */
export function isDirectVideoUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
  } catch {
    return false;
  }
}

/**
 * 解析用户粘贴的链接/ID，只构造白名单域名的官方嵌入地址。
 * 不返回任意 URL 作为 iframe src，避免开放重定向与注入。
 */
export function parseExternalVideo(key: VideoPlatformKey, raw: string): ParsedExternalVideo | null {
  const input = raw.trim();
  if (!input) return null;
  const platform = getPlatform(key);

  if (key === 'bilibili') {
    // BV 号（大小写敏感的 12 位）或 av 号
    const bv = input.match(/BV[0-9A-Za-z]{10}/);
    if (bv) {
      const id = bv[0];
      return {
        videoId: `bili:${id}`,
        title: `哔哩哔哩 · ${id}`,
        embedUrl: `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(id)}&high_quality=1&danmaku=0`,
        sourceUrl: `https://www.bilibili.com/video/${id}`,
        author: '哔哩哔哩',
      };
    }
    const av = input.match(/\/av(\d+)/i) ?? (/^av\d+$/i.test(input) ? input.match(/(\d+)/) : null);
    if (av) {
      const id = av[1];
      return {
        videoId: `bili:av${id}`,
        title: `哔哩哔哩 · av${id}`,
        embedUrl: `https://player.bilibili.com/player.html?aid=${id}&high_quality=1&danmaku=0`,
        sourceUrl: `https://www.bilibili.com/video/av${id}`,
        author: '哔哩哔哩',
      };
    }
    return null;
  }

  if (key === 'youtube') {
    const id =
      input.match(/(?:youtube\.com\/watch\?(?:[^&]*&)?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/)?.[1] ??
      (/^[A-Za-z0-9_-]{11}$/.test(input) ? input : null);
    if (id) {
      return {
        videoId: `yt:${id}`,
        title: `YouTube · ${id}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        sourceUrl: `https://www.youtube.com/watch?v=${id}`,
        author: 'YouTube',
      };
    }
    return null;
  }

  // 片源直连：只接受 http(s) 直链，本站不代理、不解析第三方页面
  if (key === 'direct') {
    if (!isDirectVideoUrl(input)) return null;
    let name = '';
    try { name = decodeURIComponent(new URL(input).pathname.split('/').pop() || ''); } catch { /* 忽略编码异常 */ }
    return {
      videoId: `direct:${hashKey(input)}`,
      title: (name || '自定义片源').slice(0, 60),
      embedUrl: null,
      sourceUrl: input,
      author: '自定义片源',
    };
  }

  // external 模式：链接原样保留给「前往观看」，ID 用散列稳定化
  const sourceUrl = /^https?:\/\//i.test(input) ? input : platform.home;
  const seed = platform.mode === 'external' && /^https?:\/\//i.test(input) ? input : `${platform.key}:${input}`;
  const keyId = hashKey(seed);
  return {
    videoId: `${platform.key}:${keyId}`,
    title: input.length > 60 ? `${platform.label} · ${input.slice(0, 60)}…` : `${platform.label} · ${input}`,
    embedUrl: null,
    sourceUrl,
    author: platform.label,
  };
}

/** 播放页二次校验：只接受本注册表生成的官方域名 */
export function isAllowedEmbedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      ((u.hostname === 'player.bilibili.com' && u.pathname === '/player.html') ||
        (u.hostname === 'www.youtube-nocookie.com' && /^\/embed\/[A-Za-z0-9_-]{11}$/.test(u.pathname)))
    );
  } catch {
    return false;
  }
}
