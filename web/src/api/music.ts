/**
 * 音乐 API 层（音源：iTunes Search API，经后端 /api/music 代理）
 * - search/detail：JSON，映射 iTunes 字段为前端 MusicSong
 * - stream：返回 URL 字串交由 <audio> 直接使用（后端用 trackId 反查 previewUrl）
 * - 音源只提供 30 秒试听片段，UI 用 isPreview/source 标识
 */
import { api } from './index';
import type { MusicSong } from '../types';

interface ITunesTrack {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
  primaryGenreName?: string;
  releaseDate?: string;
}

/** artworkUrl100 尾段是 100x100bb，换成 600x600bb 拿高清封面（两侧尺寸同步换，兼容其他尺寸） */
function hiResArtwork(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/600x600bb.$1');
}

/** iTunes 原始项 -> MusicSong */
function mapITunesSong(raw: ITunesTrack): MusicSong {
  return {
    id: String(raw.trackId ?? ''),
    name: String(raw.trackName ?? '未知歌曲'),
    artist: String(raw.artistName ?? '未知艺术家'),
    album: raw.collectionName,
    cover: hiResArtwork(raw.artworkUrl100),
    duration: typeof raw.trackTimeMillis === 'number' ? Math.floor(raw.trackTimeMillis / 1000) : undefined,
    source: 'itunes',
    isPreview: !!raw.previewUrl,
  };
}

export async function searchMusic(keyword: string, limit = 20): Promise<MusicSong[]> {
  if (!keyword.trim()) return [];
  const { data } = await api.get('/music/search', {
    params: { s: keyword, limit },
  });
  const songs = (data?.results || []) as ITunesTrack[];
  return songs.map(mapITunesSong);
}

/**
 * 批量查询可播放性。
 * 返回 { [songId]: boolean }；查询失败时返回空对象（前端不标注即可，不阻塞）。
 */
export async function checkPlayable(ids: string[]): Promise<Record<string, boolean>> {
  const list = ids.filter(Boolean).slice(0, 50);
  if (!list.length) return {};
  try {
    const { data } = await api.get('/music/playable', {
      params: { ids: list.join(',') },
    });
    return (data?.playable || {}) as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** 歌曲受限信息（403 时后端返回的结构） */
export interface MusicRestrictedInfo {
  restricted: boolean;
  detail?: string;
  hint?: string;
}

/**
 * 探测某首歌是否受限（用于播放前预检，避免 <audio> 拿到 JSON 报错）。
 * 用 Range 请求只取 1 字节，代价极小。
 */
export async function probeSong(id: string): Promise<MusicRestrictedInfo> {
  if (!id) return { restricted: false };
  try {
    const res = await fetch(getMusicStreamUrl(id), {
      headers: { Range: 'bytes=0-0' },
    });
    if (res.status === 403) {
      const j = await res.json().catch(() => ({}));
      return {
        restricted: true,
        detail: j?.detail || '此歌曲没有可试听的音频片段',
        hint: j?.hint || '请换一首歌试试',
      };
    }
    return { restricted: false };
  } catch {
    return { restricted: false };
  }
}

/** 歌词原始数据：原文 + 翻译（有则用） */
export interface MusicLyricRaw {
  lrc: string;
  tlyric: string;
}

/**
 * 取歌词。
 * 说明：iTunes Search API 不提供逐行歌词，后端返回空串；
 * 前端据此在歌词窗显示「试听片段暂无逐行歌词」提示，不伪造字幕。
 */
export async function getMusicLyric(id: string): Promise<MusicLyricRaw> {
  if (!id) return { lrc: '', tlyric: '' };
  try {
    const { data } = await api.get('/music/lyric', { params: { id } });
    return {
      lrc: String(data?.lrc?.lyric || ''),
      tlyric: String(data?.tlyric?.lyric || ''),
    };
  } catch {
    return { lrc: '', tlyric: '' };
  }
}

export async function getMusicDetail(id: string): Promise<MusicSong | null> {
  if (!id) return null;
  const { data } = await api.get('/music/detail', { params: { id } });
  const songs = (data?.results || []) as ITunesTrack[];
  if (!songs.length) return null;
  return mapITunesSong(songs[0]);
}

/** 取得音频流 URL（交由 <audio> src 使用，不主动请求） */
export function getMusicStreamUrl(id: string): string {
  return `/api/music/stream?id=${encodeURIComponent(id)}`;
}
