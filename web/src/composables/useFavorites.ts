import { computed, ref, watch } from 'vue';

/**
 * 统一收藏中心：把各板块分散的本地收藏聚合成一处，供「我的收藏」页统一查看。
 *
 * 设计原则（尽量不侵入各板块）：
 * - 已自带收藏的板块（小说/漫画/短剧/橙果/黄果）直接读取它们原有的 localStorage，
 *   不在原页面加任何写入逻辑，删除时回写原 key，保持各页数据一致。
 * - 原本没有收藏的板块（视频/影视剧/动漫/直播）用一个新 key 保存，标记为 custom 源。
 * - 全程纯本地存储，不上传、不依赖账号，与既有书架行为一致。
 */
export type FavoriteKind = 'novel' | 'manga' | 'video' | 'anime' | 'drama' | 'live';

export interface FavoriteItem {
  /** 板块内唯一 id；配合 kind 组成全局键 */
  id: string;
  kind: FavoriteKind;
  title: string;
  subtitle: string;
  cover: string;
  /** 站内跳转路径（ router.push 的字符串形式） */
  path: string;
  addedAt: number;
  /** 收藏来源：原有板块 key，或统一收藏 custom。删除时据此回写 */
  source: 'novel' | 'manga' | 'shortdrama' | 'orange' | 'huangguo' | 'custom';
  /** 详情页还原所需的额外参数（JSON 序列化），如动漫的来源/分类，用于收藏页直达弹窗详情 */
  detail?: string;
}

const CUSTOM_KEY = 'hub:favorites:v1';

interface RawCustom {
  id: string;
  kind: FavoriteKind;
  title: string;
  subtitle?: string;
  cover?: string;
  path: string;
  addedAt?: number;
  /** 详情页还原参数（JSON 序列化） */
  detail?: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

const custom = ref<RawCustom[]>(readJson<RawCustom[]>(CUSTOM_KEY, []));
watch(custom, (v) => {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(v)); } catch { /* 隐私模式忽略 */ }
}, { deep: true });

export const FAVORITE_KIND_LABEL: Record<FavoriteKind, string> = {
  novel: '小说',
  manga: '漫画',
  video: '视频',
  anime: '动漫',
  drama: '短剧',
  live: '直播',
};

/** 聚合所有来源的收藏（响应式：custom 变化时自动重算；其它来源在打开页面时读取当下快照） */
function collect(): FavoriteItem[] {
  const out: FavoriteItem[] = [];

  // 小说书架 novel:shelf:v1
  for (const b of readJson<Array<Record<string, unknown>>>( 'novel:shelf:v1', [])) {
    const sourceId = b.sourceId as string | undefined;
    const bookUrl = b.bookUrl as string | undefined;
    const path = sourceId && bookUrl
      ? `/novel/source/book?sourceId=${encodeURIComponent(sourceId)}&bookUrl=${encodeURIComponent(bookUrl)}&chapter=${encodeURIComponent((b.chapterId as string) || 'c001')}`
      : `/novel/read/${encodeURIComponent(String(b.id))}/${encodeURIComponent((b.chapterId as string) || 'c001')}`;
    out.push({
      id: String(b.id), kind: 'novel',
      title: String(b.title || '未命名'), subtitle: String(b.author || ''),
      cover: '', path, addedAt: Number(b.addedAt) || 0, source: 'novel',
    });
  }

  // 漫画收藏 manga:shelf:v1（详情弹窗支持 ?m=id 深链直达）
  for (const m of readJson<Array<Record<string, unknown>>>( 'manga:shelf:v1', [])) {
    const mid = String(m.id || '');
    out.push({
      id: mid, kind: 'manga',
      title: String(m.title || '未命名'), subtitle: String(m.author || ''),
      cover: '', path: `/manga?m=${encodeURIComponent(mid)}`, addedAt: Number(m.addedAt) || 0, source: 'manga',
    });
  }

  // 短剧剧场想看清单 shortdrama:shelf（仅存 id，标题回退显示 id）
  for (const id of readJson<string[]>('shortdrama:shelf', [])) {
    out.push({
      id, kind: 'drama', title: `短剧 ${id}`, subtitle: '短剧剧场',
      cover: '', path: '/shortdrama', addedAt: 0, source: 'shortdrama',
    });
  }

  // 橙果短剧 shortdrama:orange-shelf
  for (const d of readJson<Array<Record<string, unknown>>>('shortdrama:orange-shelf', [])) {
    out.push({
      id: String(d.slug), kind: 'drama',
      title: String(d.title || '未命名'), subtitle: String(d.channel || '橙果短剧'),
      cover: String(d.cover || ''), path: String(d.detailRoute || '/orange-drama'),
      addedAt: 0, source: 'orange',
    });
  }

  // 黄果剧场 huangguo:favorites
  for (const h of readJson<Array<Record<string, unknown>>>('huangguo:favorites', [])) {
    out.push({
      id: String(h.slug), kind: 'drama',
      title: String(h.title || '未命名'), subtitle: String(h.channel || '黄果剧场'),
      cover: String(h.cover || ''), path: String(h.detailRoute || '/huangguo-drama'),
      addedAt: 0, source: 'huangguo',
    });
  }

  // 统一收藏（视频/动漫/直播等新接入的板块）
  for (const c of custom.value) {
    out.push({
      id: c.id, kind: c.kind, title: c.title, subtitle: c.subtitle || '',
      cover: c.cover || '', path: c.path, addedAt: c.addedAt || 0, source: 'custom',
      detail: c.detail,
    });
  }

  return out;
}

export function useFavorites() {
  const all = ref<FavoriteItem[]>(collect());
  const version = ref(0);

  /** 重新读取所有来源（进入页面 / 删除后调用，保证与各板块一致） */
  function refresh() {
    all.value = collect();
    version.value++;
  }
  refresh();

  const grouped = computed(() => {
    const map = new Map<FavoriteKind, FavoriteItem[]>();
    for (const item of all.value) {
      const list = map.get(item.kind) || [];
      list.push(item);
      map.set(item.kind, list);
    }
    return Array.from(map.entries()).map(([kind, items]) => ({
      kind, label: FAVORITE_KIND_LABEL[kind], items,
    }));
  });

  const count = computed(() => all.value.length);
  const has = (kind: FavoriteKind, id: string) =>
    custom.value.some((c) => c.kind === kind && c.id === id);

  /** 新增/取消统一收藏（用于视频/动漫/直播等板块）
   *  detail 传入可序列化的详情还原参数，收藏页据此直达弹窗详情。 */
  function toggle(kind: FavoriteKind, item: { id: string; title: string; subtitle?: string; cover?: string; path: string; detail?: unknown }): boolean {
    const idx = custom.value.findIndex((c) => c.kind === kind && c.id === item.id);
    if (idx >= 0) {
      custom.value.splice(idx, 1);
      refresh();
      return false;
    }
    let detail: string | undefined;
    if (item.detail !== undefined) {
      try { detail = JSON.stringify(item.detail); } catch { detail = undefined; }
    }
    custom.value.unshift({
      id: item.id, kind, title: item.title, subtitle: item.subtitle || '',
      cover: item.cover || '', path: item.path, addedAt: Date.now(), detail,
    });
    refresh();
    return true;
  }

  /** 从收藏中心删除：新来源直接从 custom 移除；原板块来源回写对应 localStorage */
  function remove(item: FavoriteItem) {
    const key = item.source === 'custom' ? CUSTOM_KEY : item.source === 'novel' ? 'novel:shelf:v1'
      : item.source === 'manga' ? 'manga:shelf:v1' : item.source === 'shortdrama' ? 'shortdrama:shelf'
      : item.source === 'orange' ? 'shortdrama:orange-shelf' : 'huangguo:favorites';
    if (item.source === 'custom') {
      custom.value = custom.value.filter((c) => !(c.kind === item.kind && c.id === item.id));
      return;
    }
    const raw = readJson<unknown[]>(key, []);
    const next = raw.filter((entry: unknown) => {
      if (item.source === 'shortdrama') return entry !== item.id;
      if (typeof entry !== 'object' || entry === null) return true;
      const obj = entry as Record<string, unknown>;
      const field = item.source === 'novel' || item.source === 'manga' ? 'id' : 'slug';
      return String(obj[field]) !== item.id;
    });
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* 忽略 */ }
    refresh();
  }

  return { all, grouped, count, version, refresh, has, toggle, remove };
}
