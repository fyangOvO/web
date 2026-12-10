import { api } from './index';

/** 通用影視解析結果：只含地址元數據，不含視頻流本身 */
export interface ResolvedMedia {
  /** 可播放的媒體地址；解析失敗時為空字串 */
  url: string;
  /** m3u8 / mpd / mp4 / flv / unknown */
  type: string;
  title: string;
  /** 服務端辨識到的站點架構，方便排錯時顯示 */
  stack: string;
  /** 多集時的分集清單；單集為空陣列 */
  episodes: { label: string; pageUrl: string }[];
  /** 電影類的多線路清單（1080P / 4K / 原聲版…）；有 episodes 時為空陣列 */
  sources: { label: string; pageUrl: string }[];
  /** 目錄頁順手解出來的是第幾集（或第幾條線路）；沒有時為 0 */
  startIndex: number;
  /** 解析失敗時的說明 */
  note: string;
}

/**
 * 把播放頁 / 劇集目錄頁交給服務端辨識並提取媒體地址。
 * 只接受公網 HTTP(S) 地址，服務端會逐跳校驗（見 server/src/videoResolver.js）。
 */
export function parseVideoPage(url: string) {
  return api.get<ResolvedMedia>('/video-resolver/parse', { params: { url } }).then((r) => r.data);
}
