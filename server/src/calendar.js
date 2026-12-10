/**
 * 日曆資料來源：lunar-javascript（本地運算，不依賴第三方網站爬取）。
 * 提供單日詳情（農曆／干支／節氣／宜忌／星宿等）與未來節日倒數。
 */
const { Solar, Lunar } = require('lunar-javascript');

function pad(n) { return String(n).padStart(2, '0'); }

/** 校驗並正規化 YYYY-MM-DD；無效時回 null */
function normalizeDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const s = Solar.fromYmd(y, m, d);
  if (s.getYear() !== y || s.getMonth() !== m || s.getDay() !== d) return null;
  return value;
}

/** 格里曆轉伊斯蘭民用曆（用 Node 內建 ICU，避免手寫公式出錯） */
const hijriFormatter = new Intl.DateTimeFormat('en-US-u-ca-islamic-civil', {
  year: 'numeric', month: 'numeric', day: 'numeric',
});
function toHijri(y, m, d) {
  const parts = hijriFormatter.formatToParts(new Date(y, m - 1, d));
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('year')}年${pad(Number(get('month')))}月${pad(Number(get('day')))}日`;
}

function safe(fn, fallback = '') {
  try { const v = fn(); return v === undefined || v === null ? fallback : String(v); }
  catch { return fallback; }
}

/** 取得指定日期的完整詳情 */
function dayDetail(date) {
  const normalized = normalizeDate(date);
  if (!normalized) return null;
  const [y, m, d] = normalized.split('-').map(Number);
  const solar = Solar.fromYmd(y, m, d);
  const lunar = solar.getLunar();
  const festivals = [
    ...solar.getFestivals(),
    ...lunar.getFestivals(),
    ...lunar.getOtherFestivals(),
  ].filter(Boolean);

  return {
    date: normalized,
    week: safe(() => solar.getWeekInChinese()),
    lunarDate: safe(() => `${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`),
    lunarYear: safe(() => lunar.getYearInChinese()),
    zodiac: safe(() => lunar.getYearShengXiao()),
    starSign: safe(() => solar.getXingZuo()),
    ganZhi: safe(() => `${lunar.getYearInGanZhi()} ${lunar.getMonthInGanZhi()} ${lunar.getDayInGanZhi()}`),
    pengZu: safe(() => `${lunar.getPengZuGan()} ${lunar.getPengZuZhi()}`.trim()),
    taiShen: safe(() => lunar.getPositionXiDesc ? lunar.getPositionXiDesc() : lunar.getPositionXi()),
    yearElement: safe(() => lunar.getYearNaYin()),
    monthElement: safe(() => lunar.getMonthNaYin()),
    dayElement: safe(() => lunar.getDayNaYin()),
    season: safe(() => lunar.getSeason()),
    jieQi: safe(() => lunar.getJieQi() || lunar.getPrevJieQi().getName()),
    nextJieQi: safe(() => {
      const next = lunar.getNextJieQi ? lunar.getNextJieQi() : null;
      if (!next) return '';
      return `${next.getName()} ${next.getSolar().toYmd()}`;
    }),
    star: safe(() => lunar.getXiu()),
    chongSha: safe(() => `${lunar.getDayChongDesc()} ${lunar.getDaySha()}`.trim()),
    yi: safe(() => lunar.getDayYi().join(' ')),
    ji: safe(() => lunar.getDayJi().join(' ')),
    tianShen: safe(() => `${lunar.getDayTianShen()} ${lunar.getDayTianShenType()}`.trim()),
    liuYao: safe(() => lunar.getLiuYao()),
    julian: safe(() => solar.getJulianDay()),
    buddhistYear: `${y + 544}年`,
    islamicDate: toHijri(y, m, d),
    festivals,
  };
}

/** 從 from 起往後 days 天，收集 solar + lunar 節日（含節氣） */
function upcomingFestivals(from, days = 120) {
  const base = normalizeDate(from);
  if (!base) return [];
  const [y, m, d] = base.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const out = [];
  const seen = new Set();
  for (let i = 0; i < days; i++) {
    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const solar = Solar.fromYmd(cur.getFullYear(), cur.getMonth() + 1, cur.getDate());
    const lunar = solar.getLunar();
    const names = [
      ...solar.getFestivals(),
      ...lunar.getFestivals(),
      ...lunar.getOtherFestivals(),
    ];
    const jieQi = lunar.getJieQi();
    if (jieQi) names.push(jieQi);
    for (const name of names) {
      if (!name) continue;
      const key = `${name}|${solar.toYmd()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, date: solar.toYmd(), days: i });
    }
  }
  return out.sort((a, b) => a.days - b.days).slice(0, 40);
}

/** 月曆格子（周一為首列），供前台直接渲染 */
function monthGrid(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return [];
  const firstWeekday = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= days; d++) {
    const solar = Solar.fromYmd(y, m, d);
    const lunar = solar.getLunar();
    const festivals = [...solar.getFestivals(), ...lunar.getFestivals(), ...lunar.getOtherFestivals()];
    const jieQi = lunar.getJieQi();
    const label = festivals[0] || jieQi
      || (lunar.getDay() === 1 ? `${lunar.getMonthInChinese()}月` : lunar.getDayInChinese());
    const week = solar.getWeek();
    cells.push({
      date: `${y}-${pad(m)}-${pad(d)}`,
      day: d,
      label,
      festival: festivals.length > 0 || !!jieQi,
      weekend: week === 0 || week === 6,
    });
  }
  return cells;
}

module.exports = { normalizeDate, dayDetail, upcomingFestivals, monthGrid };
