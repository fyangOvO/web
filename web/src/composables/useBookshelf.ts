import { computed, ref, watch } from 'vue';
import type { NovelBook } from '../api/novel';

/** 书架与阅读进度：纯本地存储，不上传、不依赖账号。 */
export interface ShelfItem {
  id: string;
  title: string;
  author: string;
  category: string;
  chapterId: string;
  chapterTitle: string;
  progress: number; // 0~100
  addedAt: number;
  readAt: number;
  sourceId?: string;
  bookUrl?: string;
  bookmarks?: { chapterId: string; title: string; createdAt: number }[];
}

const KEY = 'novel:shelf:v1';
const SETTINGS_KEY = 'novel:reader:v1';

function load(): ShelfItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.slice(0, 100) : [];
  } catch {
    return [];
  }
}

const shelf = ref<ShelfItem[]>(load());
const readerSettings = ref({
  fontSize: 18,
  lineHeight: 1.9,
  width: 760,
  theme: 'paper' as 'paper' | 'sepia' | 'dark' | 'green',
});

try {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (raw) Object.assign(readerSettings.value, JSON.parse(raw));
} catch { /* 忽略损坏的本地设置 */ }

watch(shelf, (v) => {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 隐私模式忽略 */ }
}, { deep: true });

watch(readerSettings, (v) => {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(v)); } catch { /* 隐私模式忽略 */ }
}, { deep: true });

export function useBookshelf() {
  const count = computed(() => shelf.value.length);
  const has = (id: string) => shelf.value.some((x) => x.id === id);
  const get = (id: string) => shelf.value.find((x) => x.id === id);

  function toggle(book: NovelBook | ShelfItem) {
    if (has(book.id)) {
      shelf.value = shelf.value.filter((x) => x.id !== book.id);
      return false;
    }
    shelf.value.unshift({
      id: book.id,
      title: book.title,
      author: book.author,
      category: book.category,
      chapterId: 'c001',
      chapterTitle: '',
      progress: 0,
      addedAt: Date.now(),
      readAt: Date.now(),
      sourceId: 'sourceId' in book ? book.sourceId : undefined,
      bookUrl: 'bookUrl' in book ? book.bookUrl : undefined,
      bookmarks: [],
    });
    return true;
  }

  function progress(id: string, chapterId: string, chapterTitle: string, total: number) {
    const item = shelf.value.find((x) => x.id === id);
    if (!item) return;
    item.chapterId = chapterId;
    item.chapterTitle = chapterTitle;
    item.progress = Math.round(Math.max(0, parseInt(chapterId.slice(1), 10) || 0) / Math.max(1, total) * 100);
    item.readAt = Date.now();
  }

  function toggleBookmark(id: string, chapterId: string, title: string) {
    const item = shelf.value.find((x) => x.id === id);
    if (!item) return false;
    item.bookmarks = item.bookmarks || [];
    const index = item.bookmarks.findIndex((x) => x.chapterId === chapterId);
    if (index >= 0) { item.bookmarks.splice(index, 1); return false; }
    item.bookmarks.unshift({ chapterId, title, createdAt: Date.now() });
    item.bookmarks = item.bookmarks.slice(0, 100);
    return true;
  }

  return { shelf, count, has, get, toggle, progress, toggleBookmark, readerSettings };
}
