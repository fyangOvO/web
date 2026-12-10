'use strict';

/**
 * 历史上的今天：公开只读数据源代理。
 * 上游 api.qqsuu.cn/api/dm-lishi 接受 date=MMDD（四位，无分隔）。
 * 只把映射后的安全字段交给前端；按 MMDD 落盘缓存，避免频繁请求上游。
 */
const path = require('path');
const fs = require('fs');

const UPSTREAM = 'https://api.qqsuu.cn/api/dm-lishi';
const CACHE_FILE = path.join(__dirname, '..', 'data', 'calendar-history.json');
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 历史事件基本不变，缓存 7 天

let cache = null;
try {
  cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  if (!cache || typeof cache !== 'object' || Array.isArray(cache)) cache = {};
} catch {
  cache = {};
}

function normalizeMMDD(input) {
  const raw = String(input || '').replace(/[^0-9]/g, '');
  if (raw.length === 4) {
    const m = Number(raw.slice(0, 2));
    const d = Number(raw.slice(2));
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return String(m).padStart(2, '0') + String(d).padStart(2, '0');
    }
  }
  const match = String(input || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[2]}${match[3]}`;
  return '';
}

function cleanTitle(raw) {
  return String(raw || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function mapEvent(item) {
  const lsdate = String(item?.lsdate || '');
  const parts = lsdate.split('-');
  const year = parts[0] && /^\d{1,4}$/.test(parts[0]) ? parts[0] : '';
  const title = cleanTitle(item?.title);
  if (!title || !year) return null;
  return { year, title };
}

function persist() {
  try {
    const tmp = CACHE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
    fs.renameSync(tmp, CACHE_FILE);
  } catch (e) {
    console.warn('[history] 缓存写入失败', e.message);
  }
}

async function request(mmdd) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${UPSTREAM}?date=${mmdd}`, {
      signal: controller.signal,
      headers: { 'user-agent': 'personal-site-calendar/1.0', accept: 'application/json' },
    });
    if (!res.ok) throw new Error('upstream ' + res.status);
    const json = await res.json();
    if (json?.code !== 200 || !Array.isArray(json?.data?.list)) throw new Error('bad payload');
    return json.data.list.map(mapEvent).filter(Boolean);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 取指定月日的历史事件。
 * 返回 { date: 'MMDD', events: [{ year, title }], source: 'cache'|'network'|'stale' }
 * 上游失败时：有旧缓存就返回旧缓存，否则返回空列表（前端显示空态）。
 */
async function getHistory(input) {
  const mmdd = normalizeMMDD(input);
  if (!mmdd) return null;
  const hit = cache[mmdd];
  if (hit && Date.now() - (hit.at || 0) < CACHE_TTL) {
    return { date: mmdd, events: hit.events || [], source: 'cache' };
  }
  try {
    const events = await request(mmdd);
    cache[mmdd] = { at: Date.now(), events };
    persist();
    return { date: mmdd, events, source: 'network' };
  } catch (e) {
    if (hit) return { date: mmdd, events: hit.events || [], source: 'stale' };
    return { date: mmdd, events: [], source: 'stale' };
  }
}

module.exports = { getHistory, normalizeMMDD };
