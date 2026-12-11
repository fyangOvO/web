/**
 * 娛樂外鏈導航（純跳轉）。
 *
 * 這裡只放「官網連結」，不解析、不代理、不緩存任何內容：
 * 本站只負責把使用者送到來源站，播放與內容皆由來源站提供。
 *
 * 收錄原則：
 *  - 只收有公開首頁的站點
 *  - 需要 webView 劫持播放地址的站點照收，但只給首頁，不做任何解析
 *  - 一律只給站點首頁／入口，不列舉站內具體分類路徑；
 *    使用者到來源站後自行瀏覽，本站不介入內容篩選
 */
export interface AdultSite {
  name: string;
  url: string;
  desc: string;
  category: AdultCategory;
}

export type AdultCategory = '影音' | '寫真' | '小說 / 漫畫' | '直播' | '導航 / 發布頁';

export const ADULT_CATEGORIES: AdultCategory[] = ['影音', '寫真', '小說 / 漫畫', '直播', '導航 / 發布頁'];

export const ADULT_SITES: AdultSite[] = [
  // ── 影音 ──
  { name: '18J', url: 'https://18rb.life/label/sort', desc: '國產 / 日韓 / 歐美 / 動漫，多線路鏡像', category: '影音' },
  { name: '18J 鏡像', url: 'https://18sc.life/label/sort', desc: '18J 備用域名，內容同主站', category: '影音' },
  { name: '小黃', url: 'https://992.992kp340.work:8443/index.html', desc: '亞洲 / 日韓 / 動漫 / 经典影視', category: '影音' },
  { name: '嚕嚕嚕', url: 'http://lu3fcm.aksdsrle.com/api/videosort/9?orderby=&page=1&uuid=1&device=0', desc: '網紅主播 / 影視解說 / 電影專區', category: '影音' },
  { name: '吾色', url: 'https://www.l1m9r.top/', desc: '主播 / 歐美專區', category: '影音' },
  { name: '清清草原', url: 'https://64.32.31.100/', desc: '國產 / 動漫 / 日韓 / 歐美，自訂播放器手勢', category: '影音' },
  { name: '草莓', url: 'https://api.cmapiaba.xyz/', desc: '國產 / 動漫 / 3D 動畫 / 劇情專區', category: '影音' },
  { name: '向日葵', url: 'https://api.xrkapiaba.xyz', desc: '國產劇情 / 網紅主播 / 綜合專區', category: '影音' },
  { name: 'MD 視頻', url: 'https://618061.xyz/', desc: '國產 / 動漫，多備用域名', category: '影音' },
  { name: 'Boboporn', url: 'https://boboporn.com/', desc: '國產 / 傳媒 / 時尚 / 性感，多源切換', category: '影音' },
  { name: '葫蘆視頻', url: 'https://77gmk8o.com', desc: '分類由站內接口動態生成', category: '影音' },
  { name: 'YourPorn', url: 'https://x13wbc2zweq43.com:58011/', desc: '國產 / 歐美 / 動漫，多線路', category: '影音' },
  { name: '玩物社區', url: 'https://wanwuu.pages.dev/', desc: '單頁入口型站點', category: '影音' },
  { name: '紅桃', url: 'https://www.htng415.vip:9527/', desc: '單頁入口，多備用域名', category: '影音' },
  { name: '第一福利網', url: 'https://xn---fuliseecom-gt1t08px00hf5nbl2b.xn--fulisee-3v1q.com/?vinwd', desc: '綜合資源聚合', category: '影音' },
  { name: '6996', url: 'https://6996dizhi.com/', desc: '發布頁型入口', category: '影音' },
  { name: '綠果短劇', url: 'https://www.lvguodj.com', desc: '短劇平台', category: '影音' },
  { name: '日鮑社', url: 'https://879.xxrbs.biz/', desc: '國產 / 歐美 / 日韓 / 中文字幕 / 動漫', category: '影音' },
  { name: '姐姐視頻', url: 'https://wap.jiejiesp19.xyz/', desc: '多分類視頻站', category: '影音' },
  { name: '姐姐（備用）', url: 'https://wap.jiejiesp27.xyz/', desc: '姐姐視頻備用域名，內容同主站', category: '影音' },
  { name: '一牛', url: 'https://cdnaaapi.yiniuyingshi6.com:2053', desc: '多分類視頻站', category: '影音' },
  { name: '不錯', url: 'https://slapibf.com/api.php/provide/vod/?ac=list', desc: '蘋果 CMS 接口站', category: '影音' },
  { name: '桃子', url: 'https://l5--25w3xh.wumatantoupai1.com/show/2/', desc: '綜合視頻站', category: '影音' },
  { name: '無限', url: 'https://wxts.wuxiants834.com/', desc: '綜合視頻站', category: '影音' },
  { name: '91短劇', url: 'https://cn1.91short.com/', desc: '短劇 / 視頻分區', category: '影音' },

  // ── 寫真 ──
  { name: '學姐', url: 'https://xuejieba2026.com/', desc: '套圖寫真', category: '寫真' },
  { name: '攝影圖庫', url: 'http://www.sytuk.com', desc: '攝影 / 私房 / 網紅套圖，另有 20+ 鏡像', category: '寫真' },
  { name: '紳士會所', url: 'https://www.63721685.xyz/', desc: '多分類套圖，瀑布流瀏覽', category: '寫真' },
  { name: '萌圖', url: 'https://www.446m.com/', desc: '萌系寫真套圖', category: '寫真' },
  { name: '美人圖', url: 'https://meirentu.club', desc: '秀人網 / 模範學院 / 魅妍社等 24 個寫真機構', category: '寫真' },
  { name: '推圖網', url: 'https://m.tuiimg.com/tag/', desc: 'ROSI / 秀人 / 尤蜜薈 / 尤果等平台分區', category: '寫真' },
  { name: '美女寫真', url: 'https://www.san449.com/meinv', desc: '寫真圖集列表', category: '寫真' },
  { name: '美圖', url: 'https://qikzj.com', desc: '高清視覺套圖', category: '寫真' },
  { name: '素圖', url: 'https://desk.tooopen.com/beauty_3.html', desc: '桌布級美女圖庫', category: '寫真' },
  { name: '素素', url: 'https://desk.tooopen.com/artphoto_3.html', desc: '藝術寫真圖集，與素圖同站', category: '寫真' },
  { name: '美圖秀', url: 'https://tupian-2025094.xxnet06.com/newweb', desc: '清涼寫真 / COSPLAY 等 20 分類', category: '寫真' },
  { name: '展示', url: 'https://hksexdoll.com', desc: '實體娃娃展示與圖集', category: '寫真' },

  // ── 小說 / 漫畫 ──
  { name: '小說庫', url: 'https://dwkm.xyz/category/school.html', desc: '都市 / 家庭 / 明星 / 武俠分類', category: '小說 / 漫畫' },
  { name: '小說庫 2', url: 'https://yinghuar.yingxx102.cc/label/index.html', desc: '都市 / 職場 / 幻想 / 明星分類', category: '小說 / 漫畫' },
  { name: '漫畫', url: 'http://www.mxshm.top', desc: '漫畫入口站', category: '小說 / 漫畫' },

  // ── 直播 ──
  { name: '聚合直播', url: 'http://api.hclyz.com:81', desc: '100+ 直播平台聚合接口（FLV）', category: '直播' },
  { name: 'VirtualTaboo', url: 'https://zh.virtualtaboo.live/', desc: '國外直播平台中文站', category: '直播' },
  { name: 'RoyalCams', url: 'https://cn.royalcams.com', desc: '國外直播平台中文站', category: '直播' },

  // ── 導航 / 發布頁 ──
  { name: '源倉庫', url: 'https://yckceo.vip/', desc: '書源 / 訂閱源倉庫', category: '導航 / 發布頁' },
  { name: 'XH 發布頁', url: 'https://qyyuapi.com', desc: '地址發布頁，含遠程腳本', category: '導航 / 發布頁' },
  { name: '波奇醬的禮物', url: 'https://bocchi2b.top/web/', desc: '資源導航入口', category: '導航 / 發布頁' },
  { name: '網頁入口 1', url: 'https://www.33ccpp.com/', desc: '綜合入口', category: '導航 / 發布頁' },
  { name: '網頁入口 2', url: 'https://xrhf.taimei-t140.vip/', desc: '綜合入口', category: '導航 / 發布頁' },
  { name: '網頁入口 3', url: 'https://www.xn--vctr31ecwaz4k.com/', desc: '綜合入口', category: '導航 / 發布頁' },
  { name: '網頁入口 4', url: 'https://www.xhsiy38.cc:2024/', desc: '影音入口', category: '導航 / 發布頁' },
  { name: '網頁入口 5', url: 'https://2.hlg6440d.cc/', desc: '影音入口', category: '導航 / 發布頁' },
  { name: '網頁入口 6', url: 'https://www.q6md.com/', desc: '綜合入口', category: '導航 / 發布頁' },
  { name: '網頁入口 7', url: 'https://baf7baf7.shewo11.cc', desc: '綜合入口', category: '導航 / 發布頁' },
  { name: '網頁入口 8', url: 'https://nsvod.me', desc: '影視入口', category: '導航 / 發布頁' },
  { name: '網頁入口 9', url: 'https://www.mt314iu.vip:9527/', desc: '影音入口', category: '導航 / 發布頁' },
];
