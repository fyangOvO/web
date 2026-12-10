import { computed, ref, watch } from 'vue';
import type { MangaItem } from '../api/manga';

/** 漫画收藏架：纯本地存储，不上传、不依赖账号。 */
export interface MangaShelfItem {
  id: string;
  title: string;
  author: string;
  category: string;
  addedAt: number;
}

const KEY = 'manga:shelf:v1';

function load(): MangaShelfItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.slice(0, 100) : [];
  } catch {
    return [];
  }
}

const shelf = ref<MangaShelfItem[]>(load());

watch(shelf, (v) => {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 隐私模式忽略 */ }
}, { deep: true });

export function useMangaShelf() {
  const count = computed(() => shelf.value.length);
  const has = (id: string) => shelf.value.some((x) => x.id === id);

  function toggle(item: MangaItem | MangaShelfItem) {
    if (has(item.id)) {
      shelf.value = shelf.value.filter((x) => x.id !== item.id);
      return false;
    }
    shelf.value.unshift({
      id: item.id,
      title: item.title,
      author: item.author,
      category: item.category,
      addedAt: Date.now(),
    });
    return true;
  }

  function remove(id: string) {
    shelf.value = shelf.value.filter((x) => x.id !== id);
  }

  return { shelf, count, has, toggle, remove };
}
