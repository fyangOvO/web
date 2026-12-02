/**
 * iTunes Search API 代理
 * - 音源：Apple 官方公开 Search API，返回 30 秒试听片段（previewUrl）
 * - 选择原因：网易云公开 API 在无代理环境不可达；iTunes 提供合法、稳定的真实音频
 * - 对外路由形状保持不变（/api/music/search|playable|lyric|detail|stream），前端只改字段映射
 *
 * 路由前缀：/api/music
 */
const express = require('express');
const { ProxyAgent, fetch: undiciFetch } = require('undici');
const { URL } = require('node:url');

const router = express.Router();

/** 上游域名（可通过环境变量覆盖，便于测试/自建镜像） */
const UPSTREAM_BASE = (process.env.MUSIC_API_BASE || 'https://itunes.apple.com').replace(/\/+$/, '');
/** 默认地区：US 曲库最大、中文歌也能搜到（CN 区反而多数搜不到） */
const COUNTRY = (process.env.MUSIC_COUNTRY || 'US').toUpperCase();

/**
 * 代理地址（可选）
 * - 设置了 MUSIC_PROXY 时走代理；未设置时直连
 * - 设为 "none"/"off" 可强制直连
 * - 另外兼容标准环境变量 HTTPS_PROXY（若未显式设置 MUSIC_PROXY）
 */
const RAW_PROXY = (process.env.MUSIC_PROXY || process.env.HTTPS_PROXY || '').trim();
const PROXY_DISABLED = /^(none|off|false|0)$/i.test(process.env.MUSIC_PROXY || '');
const PROXY_URL = PROXY_DISABLED ? '' : RAW_PROXY;

let dispatcher;
if (PROXY_URL) {
  try {
    dispatcher = new ProxyAgent(PROXY_URL);
  } catch (e) {
    console.warn(`[music] 代理创建失败，已回退直连：${String(e && e.message || e)}`);
    dispatcher = undefined;
  }
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function upstreamHeaders(range) {
  const h = { 'User-Agent': UA, Accept: '*/*' };
  if (range) h.Range = range;
  return h;
}

/** 上游请求超时（毫秒） */
const UPSTREAM_TIMEOUT = Number(process.env.MUSIC_TIMEOUT || 12000);

/**
 * 带超时的 fetch：网络错误自动重试一次。
 * 关键：拿到响应头后清掉计时器，避免 abort 掐断正在读取的 body 流
 *（大文件音频流尤其容易踩到，表现为 200 + 空 body）。
 */
async function fetchWithTimeout(url, options = {}, retries = 1) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT);
    try {
      const r = await undiciFetch(url, { ...options, signal: ctrl.signal });
      clearTimeout(timer);
      return r;
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (attempt === retries) break;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw lastErr;
}

/** 取 JSON（代理优先，失败回退直连） */
async function fetchJson(url) {
  const attempt = async (d) => {
    const r = await fetchWithTimeout(url, { headers: upstreamHeaders(), dispatcher: d });
    return await r.json();
  };
  try {
    return await attempt(dispatcher);
  } catch (e) {
    if (dispatcher) {
      console.warn(`[music] 代理请求失败，回退直连：${String(e && e.message || e)}`);
      return await attempt(undefined);
    }
    throw e;
  }
}

/** 统一错误响应：给前端可操作的提示 */
function upstreamError(res, e) {
  if (res.headersSent) return;
  res.status(502).json({
    error: '上游请求失败',
    detail: String(e && e.message || e),
    hint: dispatcher
      ? `代理与直连均失败，请检查网络或调整 MUSIC_PROXY（当前：${PROXY_URL}）`
      : `请检查服务器能否访问 itunes.apple.com（可设置 MUSIC_PROXY 走代理）`,
  });
}

/* ---------- 搜索 ---------- */
router.get('/search', async (req, res) => {
  const s = String(req.query.s || '').trim();
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
  if (!s) return res.status(400).json({ error: '缺少参数 s' });
  const url = `${UPSTREAM_BASE}/search?term=${encodeURIComponent(s)}&entity=song&limit=${limit}&country=${COUNTRY}`;
  try {
    const json = await fetchJson(url);
    // 透传 iTunes 原始结果，前端 api/music.ts 负责字段映射
    return res.json({ resultCount: json.resultCount ?? 0, results: json.results || [] });
  } catch (e) {
    return upstreamError(res, e);
  }
});

/* ---------- 批量查询可播放性 ---------- */
router.get('/playable', async (req, res) => {
  const ids = String(req.query.ids || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 50);
  if (!ids.length) return res.status(400).json({ error: '缺少参数 ids' });

  // iTunes lookup 支持逗号分隔的多个 trackId
  const url = `${UPSTREAM_BASE}/lookup?id=${ids.join(',')}&country=${COUNTRY}`;
  try {
    const json = await fetchJson(url);
    const playable = {};
    ids.forEach((id) => { playable[id] = false; });
    (json.results || []).forEach((item) => {
      if (item && item.trackId != null) {
        playable[String(item.trackId)] = !!item.previewUrl;
      }
    });
    return res.json({ playable });
  } catch (e) {
    // 查询失败时不阻塞前端：返回空映射，前端不标注即可
    return res.json({ playable: {}, error: String(e && e.message || e) });
  }
});

/* ---------- 歌词 ---------- */
router.get('/lyric', (_req, res) => {
  // iTunes Search API 不提供逐行歌词，返回空结构；前端据此显示友好提示
  return res.json({ lrc: { lyric: '' }, tlyric: { lyric: '' }, source: 'itunes' });
});

/* ---------- 歌曲详情 ---------- */
router.get('/detail', async (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!id) return res.status(400).json({ error: '缺少参数 id' });
  const url = `${UPSTREAM_BASE}/lookup?id=${encodeURIComponent(id)}&country=${COUNTRY}`;
  try {
    const json = await fetchJson(url);
    return res.json({ resultCount: json.resultCount ?? 0, results: json.results || [] });
  } catch (e) {
    return upstreamError(res, e);
  }
});

/* ---------- 音频流代理（支援 Range） ---------- */

/**
 * 取 previewUrl 的音频流并 pipe 到 res，支持 Range seek 与 301/302 跟随。
 * 超时只作用于建连/响应头，拿到流后不再 abort，避免掐断长音频 body。
 */
async function pipeUpstream(targetUrl, req, res, redirectCount = 0, useDispatcher = dispatcher) {
  if (redirectCount > 5) {
    return res.status(502).json({ error: '重定向次数过多' });
  }
  try {
    let r;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT);
      try {
        r = await undiciFetch(targetUrl, {
          method: 'GET',
          headers: upstreamHeaders(req.headers.range),
          dispatcher: useDispatcher,
          redirect: 'manual', // 手动跟随以保留 Range
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      if (useDispatcher) {
        console.warn(`[music] 音频代理失败，回退直连：${String(e && e.message || e)}`);
        return pipeUpstream(targetUrl, req, res, redirectCount, undefined);
      }
      throw e;
    }

    if (
      (r.status === 301 || r.status === 302 || r.status === 307 || r.status === 308) &&
      r.headers.get('location')
    ) {
      try { await r.body.cancel(); } catch (_) { /* ignore */ }
      const next = new URL(r.headers.get('location'), targetUrl).href;
      return pipeUpstream(next, req, res, redirectCount + 1, useDispatcher);
    }

    if (!r.ok && r.status !== 206) {
      try { await r.body.cancel(); } catch (_) { /* ignore */ }
      return res.status(502).json({
        error: '上游音频返回异常',
        detail: `upstream status ${r.status}`,
      });
    }

    const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];
    const headers = { 'Cache-Control': 'public, max-age=3600' };
    passHeaders.forEach((k) => {
      const v = r.headers.get(k);
      if (v) headers[k] = v;
    });
    if (!headers['accept-ranges']) headers['accept-ranges'] = 'bytes';

    res.writeHead(r.status || 200, headers);

    if (!r.body) return res.end();
    const reader = r.body.getReader();
    let finished = false;
    // 客户端断开时释放上游连接，但不要在这里 res.end()：
    // Node 在响应未写入任何数据时就会触发 close，过早 end() 会导致「200 + 空 body」。
    const abortUpstream = () => {
      if (finished) return;
      try { void reader.cancel(); } catch (_) { /* ignore */ }
    };
    res.on('close', abortUpstream);

    const pump = async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (res.writableEnded || res.destroyed) break;
          if (!res.write(value)) {
            await new Promise((resolve) => {
              const onDone = () => {
                res.off('drain', onDone);
                res.off('close', onDone);
                resolve();
              };
              res.once('drain', onDone);
              res.once('close', onDone);
            });
          }
        }
        if (!res.writableEnded) res.end();
      } catch (e) {
        if (!res.destroyed) {
          console.warn(`[music] 音频流转发中断：${String(e && e.message || e)}`);
        }
        try { if (!res.writableEnded) res.end(); } catch (_) { /* ignore */ }
      } finally {
        finished = true;
        res.off('close', abortUpstream);
      }
    };
    void pump();
  } catch (e) {
    if (!res.headersSent) upstreamError(res, e);
  }
}

router.get('/stream', async (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!id) return res.status(400).json({ error: '缺少参数 id' });

  // 用 trackId 反查 previewUrl（前端只传 id，不把 URL 当参数，避免 SSRF）
  const metaUrl = `${UPSTREAM_BASE}/lookup?id=${encodeURIComponent(id)}&country=${COUNTRY}`;
  try {
    const metaJson = await fetchJson(metaUrl);
    const songInfo = (metaJson.results && metaJson.results[0]) || {};
    const audioUrl = songInfo.previewUrl;

    if (!audioUrl) {
      return res.status(403).json({
        error: '无法播放',
        reason: 'restricted',
        detail: '此歌曲没有可试听的音频片段（iTunes 试听源未提供）',
        hint: '请换一首歌试试',
      });
    }
    return pipeUpstream(audioUrl, req, res);
  } catch (e) {
    if (!res.headersSent) upstreamError(res, e);
  }
});

module.exports = router;
