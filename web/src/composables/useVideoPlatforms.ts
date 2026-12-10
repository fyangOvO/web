/**
 * 视频站多平台模式注册表。
 * 参考 MyDouyin 的「模式切换」思路，但只接官方公开能力：
 * - native：本站已有真实数据源（PeerTube）
 * - embed：官方 iframe 播放器（B站 / YouTube）
 * - external：平台无公开嵌入，提供官方搜索直达，弹幕评论仍存本站
 * - catalog：只有公开元数据（TVMaze），不含片源
 */
export type VideoPlatformKey =
  | 'peertube'
  | 'maoyan'
  | 'tvmaze'
  | 'one'
  | 'bilibili'
  | 'youtube'
  | 'direct'
  | 'webparse'
  | 'douyin'
  | 'hongguo'
  | 'tiktok'
  | 'renren'
  | 'acfun'
  | 'cctv'
  | 'tvbox';

export type VideoPlatformMode = 'native' | 'embed' | 'external' | 'catalog';

/** 左侧导航分组：发现 / 播放 / 站外 */
export type VideoPlatformGroup = 'discover' | 'play' | 'outside';

export interface VideoPlatform {
  key: VideoPlatformKey;
  label: string;
  short: string;
  icon: string;
  tone: string;
  mode: VideoPlatformMode;
  group: VideoPlatformGroup;
  /** 左侧导航里的一句话描述 */
  tagline: string;
  home: string;
  hint: string;
  placeholder: string;
  /** 官方搜索地址；返回 null 表示平台没有公开网页搜索 */
  searchUrl: (keyword: string) => string | null;
}

export const VIDEO_PLATFORMS: VideoPlatform[] = [
  /* ---------- 发现：站内有真实内容 ---------- */
  {
    key: 'peertube',
    label: '开放视频',
    short: 'Tube',
    icon: 'globe',
    tone: 'from-cyan-500 to-blue-600',
    mode: 'native',
    group: 'discover',
    tagline: 'PeerTube 开放网络',
    home: 'https://sepiasearch.org',
    hint: 'PeerTube 开放网络，站内搜索、排行、播放一体',
    placeholder: 'travel、music、cat…',
    searchUrl: () => null,
  },
  {
    key: 'maoyan',
    label: '院线电影',
    short: 'Cinema',
    icon: 'film',
    tone: 'from-rose-500 to-orange-600',
    mode: 'catalog',
    group: 'discover',
    tagline: '热映 · 待映 · 预告',
    home: 'https://www.maoyan.com',
    hint: '正在热映与即将上映的院线片：评分、想看、导演主演、剧情简介、剧照与官方预告片',
    placeholder: '搜片名、演员…',
    searchUrl: (q) => `https://www.maoyan.com/query?kw=${encodeURIComponent(q)}`,
  },
  {
    key: 'tvmaze',
    label: '影视剧集',
    short: 'TV',
    icon: 'spark',
    tone: 'from-indigo-500 to-violet-600',
    mode: 'catalog',
    group: 'discover',
    tagline: '本周播出 · 剧集资料',
    home: 'https://www.tvmaze.com',
    hint: '本周播出与剧集资料：海报、评分、季集、演员；观看请走官方渠道',
    placeholder: '搜索剧名：Dark、The Bear…',
    searchUrl: (q) => (q ? `https://www.tvmaze.com/search?q=${encodeURIComponent(q)}` : null),
  },
  {
    key: 'one',
    label: '一个影视',
    short: 'ONE',
    icon: 'book',
    tone: 'from-stone-600 to-amber-700',
    mode: 'catalog',
    group: 'discover',
    tagline: '影评图文 · 电影资料',
    home: 'https://wufazhuce.com/',
    hint: '「ONE · 一个」影视频道：影评正文、导演主演与剧照资料',
    placeholder: '浏览影评图文',
    searchUrl: () => null,
  },

  /* ---------- 播放：官方播放器与直连片源 ---------- */
  {
    key: 'bilibili',
    label: '哔哩哔哩',
    short: 'Bili',
    icon: 'play',
    tone: 'from-sky-400 to-cyan-500',
    mode: 'embed',
    group: 'play',
    tagline: 'BV 号官方嵌入',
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
    group: 'play',
    tagline: '官方无广告嵌入',
    home: 'https://www.youtube.com',
    hint: '粘贴视频链接或 11 位 ID，用官方无广告域嵌入播放',
    placeholder: 'youtu.be/xxxxx 或 11 位视频 ID',
    searchUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  {
    key: 'direct',
    label: '片源直连',
    short: 'MP4',
    icon: 'layers',
    tone: 'from-emerald-500 to-teal-600',
    mode: 'native',
    group: 'play',
    tagline: 'MP4 / HLS 直链',
    home: '',
    hint: '粘贴 MP4 / WebM / HLS(m3u8) 地址，直接在本站播放并发弹幕',
    placeholder: 'https://example.com/video.mp4',
    searchUrl: () => null,
  },
  {
    key: 'webparse',
    label: '网页解析',
    short: 'Parse',
    icon: 'search',
    tone: 'from-blue-500 to-indigo-600',
    mode: 'native',
    group: 'play',
    tagline: '贴播放页网址',
    home: '',
    hint: '粘贴影视站的播放页或剧集目录页网址，服务端识别站点架构并提取播放地址（支持苹果CMS/飞飞/海洋/iframe 嵌套）',
    placeholder: 'https://example.com/vodplay/123-1-1.html',
    searchUrl: () => null,
  },

  /* ---------- 站外：只做官方入口 + 本站弹幕评论房间 ---------- */
  {
    key: 'douyin',
    label: '抖音',
    short: 'Dy',
    icon: 'zap',
    tone: 'from-slate-700 to-slate-900',
    mode: 'external',
    group: 'outside',
    tagline: '官方入口 + 弹幕房间',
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
    group: 'outside',
    tagline: '短剧官方入口',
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
    group: 'outside',
    tagline: '官方入口 + 弹幕房间',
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
    group: 'outside',
    tagline: '官方入口 + 弹幕房间',
    home: 'https://www.rrsp.com',
    hint: '平台不提供公开嵌入，提供官方入口与弹幕评论房间',
    placeholder: '粘贴人人视频链接或剧名',
    searchUrl: (q) => `https://www.rrsp.com/search?keyword=${encodeURIComponent(q)}`,
  },
  {
    key: 'acfun',
    label: 'ACFun',
    short: 'AC',
    icon: 'play',
    tone: 'from-rose-400 to-pink-600',
    mode: 'external',
    group: 'outside',
    tagline: '鬼畜 · 舞蹈 · 音乐 · 动画',
    home: 'https://www.acfun.cn',
    hint: 'AcFun 官方入口：分区浏览与站内搜索，本站生成弹幕评论房间，不抓取视频流',
    placeholder: '粘贴 AcFun 视频链接或输入关键词',
    searchUrl: (q) => (q ? `https://www.acfun.cn/search?keyword=${encodeURIComponent(q)}` : 'https://www.acfun.cn/v/list134/index.htm'),
  },
  {
    key: 'cctv',
    label: '央视直播',
    short: 'CCTV',
    icon: 'globe',
    tone: 'from-red-500 to-rose-700',
    mode: 'external',
    group: 'outside',
    tagline: '央视频道直播表',
    home: 'https://tv.cctv.com/live/m/',
    hint: '央视网直播频道表：进入官方直播页观看，本站只提供入口与评论房间',
    placeholder: '输入节目名或粘贴央视网链接',
    searchUrl: (q) => (q ? `https://tv.cctv.com/search/?query=${encodeURIComponent(q)}` : 'https://tv.cctv.com/live/m/'),
  },
  {
    key: 'tvbox',
    label: 'TVBox 影视',
    short: 'TVB',
    icon: 'box',
    tone: 'from-violet-500 to-purple-700',
    mode: 'external',
    group: 'outside',
    tagline: '本地订阅自备',
    home: 'https://github.com',
    hint: '影视订阅属于本地配置，请自行添加合法来源',
    placeholder: '输入片名生成评论房间',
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

  // 网页解析：只接受 http(s) 页面地址，真正的媒體地址由服務端解析
  if (key === 'webparse') {
    if (!isDirectVideoUrl(input)) return null;
    let host = '';
    try { host = new URL(input).hostname; } catch { /* 上面已校验过 */ }
    return {
      videoId: `webparse:${hashKey(input)}`,
      title: host || '网页解析',
      embedUrl: null,
      sourceUrl: input,
      author: host || '网页解析',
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
