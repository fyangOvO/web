/**
 * 公版小说封面补全：用项目已有的合法书目 API（Open Library / Google Books / Gutendex，
 * 由后端 /api/novels/search 聚合）取官方元数据里的封面「外链」，直接交给 <img> 展示。
 *
 * 合规边界：
 * - 只调用项目既有的合法书目接口，不抓取任何盗版站 / 漫画站；
 * - 只拿到封面 URL 字符串，不下载、不落盘、不写入 db.json 或任何数据文件；
 * - 上游不可用 / 无封面时静默降级，由 GeneratedCover 显示程序化封面。
 */
import { onMounted, reactive, watch } from 'vue';
import { searchExternalBooks, type ExternalBook } from '../api/novel';

interface CoverTarget {
  id: string;
  title: string;
  cover?: string;
}

/** 会话级内存缓存：id -> 封面 URL（空串表示已查过但没有可用封面），不持久化 */
const coverCache = new Map<string, string>();
const inflight = new Set<string>();

/** 合法书目接口查询顺序：命中封面即停止，避免无谓的上游请求 */
const PROVIDERS = ['openlibrary', 'googlebooks'];
const CONCURRENCY = 3;

/**
 * 从合法书目结果里挑一个可用的 HTTPS 封面外链。
 * 优先标题互相包含的结果（更可能是同一本书），否则退回第一个带封面的结果。
 */
function pickCover(books: ExternalBook[], title: string): string {
  const normalized = title.trim().toLowerCase();
  const withCover = books.filter((b) => b.cover && /^https:\/\//i.test(b.cover));
  if (!withCover.length) return '';
  const matched = withCover.find((b) => {
    const candidate = b.title.trim().toLowerCase();
    return Boolean(candidate) && (candidate.includes(normalized) || normalized.includes(candidate));
  });
  return (matched || withCover[0]).cover;
}

/**
 * 为书目列表补全封面 URL。封面以响应式 map 返回，键为书目 id。
 * 整个过程在后台进行，不阻塞列表渲染；失败静默，由程序化封面兜底。
 */
export function useNovelCovers(getTargets: () => CoverTarget[]) {
  const covers = reactive<Record<string, string>>({});
  const queue: CoverTarget[] = [];
  let running = 0;

  async function resolveCover(target: CoverTarget): Promise<void> {
    for (const provider of PROVIDERS) {
      try {
        const result = await searchExternalBooks({
          q: target.title.slice(0, 60),
          limit: 5,
          provider,
        });
        const cover = pickCover(result.books || [], target.title);
        if (cover) {
          coverCache.set(target.id, cover);
          covers[target.id] = cover;
          return;
        }
      } catch {
        // 合法书目接口暂时不可用：换下一个来源，最终静默降级到程序化封面
      }
    }
    coverCache.set(target.id, '');
  }

  function pump(): void {
    while (running < CONCURRENCY && queue.length) {
      const target = queue.shift();
      if (!target) break;
      running += 1;
      inflight.add(target.id);
      void resolveCover(target).finally(() => {
        inflight.delete(target.id);
        running -= 1;
        pump();
      });
    }
  }

  function enqueue(): void {
    for (const target of getTargets()) {
      if (!target.id || !target.title || target.cover) continue;
      const cached = coverCache.get(target.id);
      if (cached !== undefined) {
        if (cached) covers[target.id] = cached;
        continue;
      }
      if (inflight.has(target.id) || queue.some((item) => item.id === target.id)) continue;
      queue.push({ id: target.id, title: target.title });
    }
    pump();
  }

  onMounted(enqueue);
  watch(getTargets, enqueue);

  return { covers };
}
