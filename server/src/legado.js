'use strict';

// Limited Legado-compatible public search parser. Source JavaScript is never run.
const dns = require('node:dns').promises;
const net = require('node:net');
const crypto = require('node:crypto');
const cheerio = require('cheerio');
const iconv = require('iconv-lite');
const { getQuickJS } = require('quickjs-emscripten');

const MAX_BODY = 2 * 1024 * 1024;
const TIMEOUT_MS = 9000;
const BLOCKED_HOSTS = new Set(['localhost', 'metadata.google.internal']);
let quickJsModulePromise;
const WASHAl_ANON_SESSIONS = new Map();

function requestConfig(raw) {
  const value = String(raw || '').trim();
  const index = value.indexOf(',{');
  if (index < 0) return { url: value, method: 'GET', charset: 'auto', headers: {}, body: '' };
  let options;
  try { options = JSON.parse(value.slice(index + 1)); }
  catch { throw new Error('searchUrl 的请求配置 JSON 格式错误'); }
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('searchUrl 请求配置必须是 JSON 对象');
  let headers = options.headers || {};
  if (typeof headers === 'string') { try { headers = JSON.parse(headers); } catch { throw new Error('headers JSON 格式错误'); } }
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new Error('headers 必须是对象');
  const method = String(options.method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) throw new Error(`暂不支持 ${method} 请求`);
  return { url: value.slice(0, index).trim(), method, charset: String(options.charset || 'auto').toLowerCase(), headers, body: options.body || '' };
}

function sourceRequestHostAllowed(source, hostname) {
  const base = sourceBaseUrl(source);
  if (base && hostname.toLowerCase() === base.hostname.toLowerCase()) return true;
  return Boolean(tomatoSauceAdapter(source) && hostname.toLowerCase() === 'fanqienovel.com');
}

function sourceBaseUrl(source) {
  try {
    const declared = new URL(String(source.bookSourceUrl || '').trim());
    if (['http:', 'https:'].includes(declared.protocol)) return declared;
  } catch { /* some warehouse records use a label instead of a site URL */ }
  try {
    const configured = new URL(requestConfig(source.searchUrl).url);
    if (['http:', 'https:'].includes(configured.protocol)) return new URL(configured.origin);
  } catch { /* no absolute search URL to infer a site from */ }
  return null;
}

function replaceVars(value, vars, encode = false) {
  return String(value || '').replace(/\{\{\s*([\w.-]+(?:\([^{}]*\))?)\s*\}\}/g, (all, key) => {
    const name = key.toLowerCase();
    const legadoEncode = name.match(/^java\.encodeuri\(key(?:,\s*['"]([^'"]+)['"])?\)$/);
    if (legadoEncode || name === 'encodeuricomponent(key)') {
      const query = String(vars.key ?? vars.keyword ?? '');
      if (legadoEncode?.[1]) {
        const charset = legadoEncode[1].toLowerCase();
        if (!iconv.encodingExists(charset)) throw new Error(`不支持 ${charset} 搜索编码`);
        return [...iconv.encode(query, charset)].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('');
      }
      return name === 'encodeuricomponent(key)' || encode || legadoEncode ? encodeURIComponent(query) : query;
    }
    const val = vars[name] ?? vars[key];
    return val === undefined ? all : (encode ? encodeURIComponent(String(val)) : String(val));
  });
}

function banzhuSearchAdapter(source) {
  let host = '';
  try { host = sourceBaseUrl(source).hostname.toLowerCase(); } catch { return null; }
  const script = String(source.html || '');
  // This source stores its rules in an embedded app script instead of Legado's
  // searchUrl/ruleSearch fields. Match the known endpoint and parser together.
  if (host !== 'www.banzhu22222222.net'
    || !/async\s+function\s+search\s*\(\s*key\s*,\s*page\s*,\s*env\s*\)/i.test(script)
    || !/\/s\.php\?objectType=2&type=articlename&s=/i.test(script)
    || !/\.book-all-list\s+\.bd\s+ul\s+li\.column-2/.test(script)) return null;
  return { method: 'GET', charset: 'gbk', path: '/s.php' };
}

const ZJRT_TOKEN_FIELDS = ['vw', 'abw', 'ru', 'jrt', 'van', 'fw', 'cwl', 'gpr', 'uyoo', 'tz', 'euu', 'tsn', 'eju', 'um', 'fp', 'dvm', 'jpk', 'deblkx', 'ht', 'azy', 'sna', 'wqx', 'fpp', 'rup', 'jwj', 'bgt', 'qp', 'yf', 'cw', 'wq', 'sign'];

function zjrtSearchAdapter(source) {
  let host = '';
  try { host = sourceBaseUrl(source).hostname.toLowerCase(); } catch { return null; }
  const searchUrl = String(source.searchUrl || '');
  const rules = source.ruleSearch || {};
  if (host !== 'm.zjrtqs.com' || !searchUrl.includes('/api/search')
    || !searchUrl.includes('java.ajax') || rules.bookList !== '$.data.search[*]') return null;
  return { method: 'POST', charset: 'utf8' };
}

function tomatoSearchAdapter(source) {
  let host = '';
  try { host = sourceBaseUrl(source).hostname.toLowerCase(); } catch { return null; }
  if (host !== 'novel.snssdk.com' || !String(source.searchUrl || '').includes('/api/novel/channel/homepage/search/search/v1')
    || !String(source.ruleSearch?.bookList || '').includes('$.data.ret_data')) return null;
  return { method: 'GET' };
}

function tomatoSauceAdapter(source) {
  const base = sourceBaseUrl(source);
  const rules = source.ruleSearch || {};
  if (!base || base.hostname.toLowerCase() !== 'fq.skybook1.top'
    || !String(source.searchUrl || '').includes('/search?key=')
    || !String(rules.bookList || '').includes('$.search_tabs')) return null;
  return { method: 'GET' };
}

function minjianSearchAdapter(source) {
  const base = sourceBaseUrl(source);
  const rules = source.ruleSearch || {};
  return Boolean(base && base.hostname.toLowerCase() === 'www.6mj.com'
    && /gb2312/i.test(String(source.searchUrl || ''))
    && /java\.getElements\(['"]\.g['"]\)/.test(String(rules.bookList || '')));
}

/** Legado 的 JSONPath 允许省略开头的 `$`（如 data.list），这里补全成标准写法。 */
function normalizeJsonPath(path) {
  const text = String(path || '').trim();
  if (!text) return '';
  if (text.startsWith('$')) return text;
  return text.startsWith('.') ? `$${text}` : `$.${text}`;
}

function jsonPathValues(root, path) {
  const expression = normalizeJsonPath(path);
  if (!expression) return [];
  let current = [root];
  let rest = expression.slice(1);
  const recursive = rest.match(/^\.\.([\w$-]+)/);
  if (recursive) {
    const key = recursive[1]; const found = [];
    const visit = (value, depth = 0) => {
      if (!value || typeof value !== 'object' || depth > 30) return;
      if (Object.prototype.hasOwnProperty.call(value, key)) found.push(value[key]);
      for (const child of Object.values(value)) visit(child, depth + 1);
    };
    visit(root); current = found; rest = rest.slice(recursive[0].length);
  }
  const tokens = [...rest.matchAll(/\.([\w$-]+)|\.\*|\[(\*|\d+)\]|\[\?\(@\.([\w$-]+)\s*==\s*(?:"([^"]*)"|'([^']*)'|(-?\d+))\)\]/g)];
  for (const match of tokens) {
    const token = match[0];
    if (token === '[*]' || token === '.*') {
      current = current.flatMap((value) => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : []);
    } else if (match[3]) {
      const expected = match[4] ?? match[5] ?? match[6];
      current = current.flatMap((value) => {
        const rows = Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [];
        return rows.filter((row) => String(row?.[match[3]]) === expected);
      });
    } else {
      const key = match[1] || (match[2] ? token.slice(1, -1) : '');
      if (!key) continue;
      current = current.flatMap((value) => value != null && Object.prototype.hasOwnProperty.call(value, key) ? [value[key]] : []);
    }
  }
  return current.flatMap((value) => Array.isArray(value) && rest.endsWith('[*]') ? value : [value]);
}

function parseJsonRuleValue(rule, item, baseUrl, vars = {}) {
  let text = String(rule || '').trim();
  if (!text) return '';
  const put = text.match(/@put:\{([^}]+)\}/i);
  if (put) {
    for (const part of put[1].split(',')) {
      const pair = part.split(':').map((value) => value.trim());
      if (pair.length >= 2) vars[pair[0]] = jsonPathValues(item, pair.slice(1).join(':'))[0] ?? item?.[pair[1]] ?? '';
    }
    text = text.replace(put[0], '');
  }
  const replacements = text.match(/##([\s\S]*)$/);
  if (replacements) text = text.slice(0, replacements.index);
  const hadTemplate = /\{\{\s*[^{}]+?\s*\}\}/.test(text);
  const expression = text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, path) => {
    // 模板里也常写 `{{$.a||$.b}}` 备选，逐个尝试取第一个非空值。
    const candidates = String(path).split('||').map((part) => part.trim()).filter(Boolean);
    let found;
    for (const candidate of candidates) {
      const key = candidate.replace(/^\$\./, '');
      found = Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : jsonPathValues(item, candidate)[0];
      if (found != null && found !== '') break;
    }
    return found == null ? '' : String(found);
  });
  if (hadTemplate && !expression.startsWith('$') && !expression.includes('@get:')) {
    if (/連載\s*0.*完本/.test(expression)) return '連載';
    if (/連載\s*1.*完本/.test(expression)) return '完本';
    return expression;
  }
  const options = expression.split('||').map((field) => field.trim()).filter(Boolean);
  const values = options.map((field) => {
    if (field.includes('&&')) return field.split('&&').map((key) => {
      const path = key.trim();
      const found = jsonPathValues(item, path.startsWith('$') ? path : `$.${path}`)[0] ?? item?.[path];
      return Array.isArray(found) ? found.join('、') : found == null ? '' : String(found);
    }).filter(Boolean).join(' · ');
    if (field.includes('@get:')) {
      return field.replace(/@get:\{([^}]+)\}/g, (_, key) => encodeURIComponent(String(vars[key.trim()] ?? item?.[key.trim()] ?? '')));
    }
    if (field.startsWith('$')) return jsonPathValues(item, field)[0];
    return jsonPathValues(item, `$.${field}`)[0] ?? item?.[field];
  });
  let value = values.find((candidate) => candidate != null && candidate !== '') ?? '';
  if (Array.isArray(value)) value = value.join(', ');
  else if (value && typeof value === 'object') value = JSON.stringify(value);
  value = String(value);
  if (replacements) {
    const rules = replacements[1].split('|');
    // Warehouse rules commonly list literal tags and book-name brackets to strip.
    for (const pattern of rules) {
      if (!pattern) continue;
      try { value = value.replace(new RegExp(pattern, 'g'), ''); } catch { value = value.split(pattern).join(''); }
    }
  }
  if (value && /^(?:https?:)?\/\//i.test(value) === false && /(?:^|\/)api\/novel\/book\/directory\/list\/v1/i.test(expression)) {
    try { value = new URL(value, baseUrl).href; } catch { /* keep source value */ }
  }
  return value;
}

function parseJsonSearchResults(source, raw, baseUrl) {
  let payload;
  try { payload = JSON.parse(raw); } catch { throw new Error('搜索接口返回 JSON 格式錯誤'); }
  if (payload?.code && ![0, 200].includes(Number(payload.code))) throw new Error(String(payload.message || payload.msg || `搜索接口錯誤 ${payload.code}`));
  const listRule = String(source.ruleSearch?.bookList || '').trim();
  if (!listRule.startsWith('$')) throw new Error('JSON 搜索結果缺少可識別的 JSONPath bookList 規則');
  let rows = [];
  for (const path of listRule.split('||').map((part) => part.trim())) {
    rows = jsonPathValues(payload, path).flatMap((value) => Array.isArray(value) ? value : [value]).filter((value) => value && typeof value === 'object');
    if (rows.length) break;
  }
  if (!rows.length) return { results: [], warnings: [] };
  const results = [];
  for (const sourceItem of rows.slice(0, 60)) {
    const item = sourceItem?.book_info && typeof sourceItem.book_info === 'object' ? { ...sourceItem, ...sourceItem.book_info } : sourceItem;
    const vars = {};
    const row = {};
    for (const key of ['name', 'author', 'coverUrl', 'intro', 'kind', 'lastChapter', 'wordCount', 'bookUrl']) {
      try { row[key] = parseJsonRuleValue(source.ruleSearch?.[key], item, baseUrl, vars); }
      catch { row[key] = ''; }
    }
    if (row.coverUrl && !/^https?:\/\//i.test(row.coverUrl)) {
      if (/^\/\//.test(row.coverUrl)) row.coverUrl = `https:${row.coverUrl}`;
      else if (/^[\w-]+\//.test(row.coverUrl)) row.coverUrl = `https://p6-novel.byteimg.com/large/${row.coverUrl}`;
      else { try { row.coverUrl = new URL(row.coverUrl, baseUrl).href; } catch { /* leave unavailable cover empty */ } }
    }
    if (row.bookUrl) { try { row.bookUrl = new URL(row.bookUrl, baseUrl).href; } catch { row.bookUrl = ''; } }
    if (row.name && row.bookUrl) results.push(row);
  }
  return { results, warnings: [] };
}

/** 解析書源的分類入口：支援 JSON 陣列、@js: push(...)、以及「名稱::網址」逐行格式。 */
function exploreCategories(source) {
  const raw = String(source.exploreUrl || '').trim();
  if (!raw) return [];
  const output = [];
  if (raw.startsWith('[')) {
    try {
      const rows = JSON.parse(raw);
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const title = String(row?.title || row?.name || '').trim();
          const url = String(row?.url || '').trim();
          if (title && url) output.push({ title, url });
        }
      }
    } catch { /* fall through to line parser */ }
  } else if (/^@js:/i.test(raw)) {
    const pattern = /push\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/g;
    let match;
    while ((match = pattern.exec(raw))) output.push({ title: match[1].trim(), url: match[2].trim() });
  } else {
    for (const line of raw.split(/\r?\n/)) {
      const index = line.indexOf('::');
      if (index <= 0) continue;
      const title = line.slice(0, index).trim();
      const url = line.slice(index + 2).trim();
      if (title && url) output.push({ title, url });
    }
  }
  const seen = new Set();
  return output.filter((item) => {
    if (!item.title || !item.url || seen.has(item.title)) return false;
    seen.add(item.title);
    return true;
  }).slice(0, 50);
}

/** 只允许「數字 / page / 四則運算 / Math.random」的模板表達式，避免任意代碼執行。 */
function evalTemplateExpr(expr, page) {
  const current = Math.max(1, Number(page) || 1);
  const source = String(expr || '').trim().slice(0, 200);
  if (!source) return '';
  let text = source
    .replace(/parseInt\s*\(\s*Math\.random\s*\(\s*\)\s*\*\s*(\d+)\s*\)/gi,
      (_, n) => String(Math.floor(Math.random() * Number(n))))
    .replace(/Math\.floor\s*\(\s*Math\.random\s*\(\s*\)\s*\*\s*(\d+)\s*\)/gi,
      (_, n) => String(Math.floor(Math.random() * Number(n))))
    .replace(/\bpage\b/gi, String(current))
    .replace(/\s+/g, '');
  if (!text || !/^[0-9+\-*/().]+$/.test(text)) throw new Error('分類地址包含不支援的模板表達式');
  // 字符集已限定為數字與四則運算符，不會出現標識符或屬性訪問。
  const value = Function(`"use strict";return (${text})`)();
  return Number.isFinite(value) ? String(Math.trunc(value)) : '';
}

function resolveExploreUrl(raw, page) {
  const text = String(raw || '').trim();
  return text.replace(/\{\{([^{}]+)\}\}/g, (whole, expr) => {
    try { return evalTemplateExpr(expr, page); } catch { return whole; }
  });
}

/** parseRuleValue 不认 `||` 备选，分类规则里普遍使用，这里按备选逐个尝试取第一个非空值。 */
function firstRuleValue($, scope, rule, baseUrl) {
  const text = String(rule || '').trim();
  if (!text) return '';
  if (!text.includes('||') || text.includes('##')) {
    try { return parseRuleValue($, scope, text, baseUrl); } catch { return ''; }
  }
  for (const part of text.split('||').map((item) => item.trim()).filter(Boolean)) {
    let value = '';
    try { value = parseRuleValue($, scope, part, baseUrl); } catch { value = ''; }
    if (value) return value;
  }
  return '';
}

function pushExploreItem(items, row, baseUrl) {
  if (!row.name || !row.bookUrl) return;
  try { row.bookUrl = new URL(row.bookUrl, baseUrl).href; } catch { return; }
  if (row.coverUrl && !/^https?:\/\//i.test(row.coverUrl)) {
    try { row.coverUrl = new URL(row.coverUrl, baseUrl).href; } catch { row.coverUrl = ''; }
  }
  if (items.some((item) => item.bookUrl === row.bookUrl)) return;
  items.push(row);
}

/** 按來源的分類入口抓一頁書單；HTML 走 CSS，接口走 JSONPath。 */
async function exploreList(source, categoryUrl, page = 1) {
  const rules = source.ruleExplore || {};
  const listRule = String(rules.bookList || '').trim();
  if (!listRule) throw new Error('此來源未配置分類列表規則');
  const target = resolveExploreUrl(categoryUrl, page);
  if (/\{\{/.test(target)) throw new Error('分類地址包含無法解析的模板');
  const fetched = await fetchRulePage(source, target);
  const items = [];
  const raw = fetched.html.trim();
  const jsonMode = listRule.startsWith('$') || /^[\[{]/.test(raw);
  if (jsonMode) {
    let payload;
    try { payload = JSON.parse(raw); } catch { throw new Error('分類接口返回 JSON 格式錯誤'); }
    let rows = [];
    for (const path of listRule.split('||').map((part) => part.trim()).filter(Boolean)) {
      rows = jsonPathValues(payload, path).flatMap((value) => Array.isArray(value) ? value : [value])
        .filter((value) => value && typeof value === 'object');
      if (rows.length) break;
    }
    for (const sourceItem of rows.slice(0, 60)) {
      const item = sourceItem?.book_info && typeof sourceItem.book_info === 'object'
        ? { ...sourceItem, ...sourceItem.book_info } : sourceItem;
      const row = {};
      for (const key of ['name', 'author', 'coverUrl', 'intro', 'kind', 'lastChapter', 'wordCount', 'bookUrl']) {
        try { row[key] = parseJsonRuleValue(rules[key], item, fetched.url); } catch { row[key] = ''; }
      }
      pushExploreItem(items, row, fetched.url);
    }
  } else {
    const $ = cheerio.load(fetched.html);
    let nodes = [];
    for (const selector of listRule.split('||').map((part) => part.trim()).filter(Boolean)) {
      try { nodes = $(selector).toArray(); } catch { nodes = []; }
      if (nodes.length) break;
    }
    for (const node of nodes.slice(0, 60)) {
      const row = {};
      for (const key of ['name', 'author', 'coverUrl', 'intro', 'kind', 'lastChapter', 'wordCount', 'bookUrl']) {
        row[key] = firstRuleValue($, node, rules[key], fetched.url);
      }
      pushExploreItem(items, row, fetched.url);
    }
  }
  // 分類地址沒有 {{page}} 佔位時，翻頁只會拿到同一頁內容，直接視為沒有下一頁。
  const pageable = /\{\{[^{}]*page/i.test(String(categoryUrl));
  return { items, page: Math.max(1, Number(page) || 1), hasMore: pageable && items.length >= 10 };
}

function appendSetCookies(jar, headers) {
  for (const item of getSetCookieHeaders(headers)) {
    const pair = item.split(';', 1)[0];
    const equals = pair.indexOf('=');
    if (equals > 0) jar.set(pair.slice(0, equals).trim(), pair.slice(equals + 1).trim());
  }
}

async function fetchZJRTPage(url, base, headers, jar, body) {
  await assertPublicHost(url.href);
  const requestHeaders = { ...headers };
  if (jar.size) requestHeaders.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  let response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', headers: requestHeaders,
    ...(body === undefined ? {} : { body }), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  appendSetCookies(jar, response.headers);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const next = new URL(response.headers.get('location') || '', url);
    if (next.hostname.toLowerCase() !== base.hostname.toLowerCase()) throw new Error('書源重定向到其他域名，已拒絕');
    await assertPublicHost(next.href);
    const retryHeaders = { ...headers };
    if (jar.size) retryHeaders.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    response = await fetch(next, { method: body === undefined ? 'GET' : 'POST', headers: retryHeaders,
      ...(body === undefined ? {} : { body }), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    appendSetCookies(jar, response.headers);
  }
  if (!response.ok) throw new Error(`來源返回 HTTP ${response.status}`);
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > MAX_BODY) { await reader.cancel(); throw new Error('來源響應超過 2 MB'); }
    chunks.push(Buffer.from(value));
  }
  return iconv.decode(Buffer.concat(chunks), 'utf8');
}

async function fetchZJRTSearch(source, query) {
  const base = new URL(sourceBaseUrl(source));
  const headers = sourceHeaders(source);
  const jar = new Map();
  await fetchZJRTPage(new URL('/', base), base, headers, jar);
  const searchPage = await fetchZJRTPage(new URL(`/user/search.html?q=${encodeURIComponent(query)}`, base), base, headers, jar);
  const values = {};
  for (const name of ZJRT_TOKEN_FIELDS) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = searchPage.match(new RegExp(`var\\s+${escaped}\\s*=\\s*"([^"]*)"`));
    values[name] = match ? match[1] : '';
  }
  if (jar.size && values.bgt.length > 1) values.bgt = values.bgt.slice(0, -1);
  const form = [`q=${encodeURIComponent(query)}`, ...ZJRT_TOKEN_FIELDS.map((name) => `${name}=${encodeURIComponent(values[name])}`)].join('&');
  const result = await fetchZJRTPage(new URL('/api/search', base), base,
    { ...headers, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Origin: base.origin, Referer: new URL('/user/search.html', base).href }, jar, form);
  return { html: result, url: new URL('/api/search', base).href, status: 200, method: 'POST', adapter: 'zjrt-mobile-search' };
}

function isPrivateAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const p = address.split('.').map(Number);
    return p[0] === 0 || p[0] === 10 || p[0] === 127 || (p[0] === 169 && p[1] === 254)
      || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168)
      || p[0] >= 224;
  }
  if (family === 6) return address === '::1' || address === '::' || /^f[cd]/i.test(address) || /^fe[89ab]/i.test(address) || address.toLowerCase().startsWith('::ffff:127.');
  return true;
}

async function assertPublicHost(url) {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('只允许无凭据的 HTTP(S) 书源地址');
  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith('.local')) throw new Error('书源地址不能指向本机或内网');
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error('书源地址解析到本机或内网 IP');
    return;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateAddress(r.address))) throw new Error('书源域名解析到本机或内网地址，已拒绝请求');
}

async function fetchSource(source, query, page = 1) {
  const zjrtAdapter = zjrtSearchAdapter(source);
  if (zjrtAdapter) return fetchZJRTSearch(source, query);
  const tomatoAdapter = tomatoSearchAdapter(source);
  if (tomatoAdapter) {
    const response = await fetchSourceWithConfig(source, query, page);
    return { ...response, adapter: 'tomato-json-search' };
  }
  if (minjianSearchAdapter(source)) {
    const response = await fetchSourceWithConfig(source, query, page);
    return { ...response, adapter: 'minjian-css-search' };
  }
  const adapter = banzhuSearchAdapter(source);
  if (adapter) {
    const base = new URL(sourceBaseUrl(source));
    const encoded = [...iconv.encode(String(query), 'gbk')].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('');
    const target = new URL(`${adapter.path}?objectType=2&type=articlename&s=${encoded}&page=${Math.max(1, Number(page) || 1)}`, base);
    await assertPublicHost(target.href);
    const headers = { ...sourceHeaders(source), Referer: base.href };
    let response = await fetch(target, { method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const next = new URL(response.headers.get('location') || '', target);
      if (next.hostname.toLowerCase() !== base.hostname.toLowerCase()) throw new Error('書源重定向到其他域名，已拒絕');
      await assertPublicHost(next.href);
      response = await fetch(next, { method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    }
    if (!response.ok) throw new Error(`來源返回 HTTP ${response.status}`);
    const reader = response.body.getReader(); const chunks = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > MAX_BODY) { await reader.cancel(); throw new Error('來源響應超過 2 MB'); }
      chunks.push(Buffer.from(value));
    }
    const html = iconv.decode(Buffer.concat(chunks), 'gbk');
    return { html, url: response.url || target.href, status: response.status, method: 'GET', adapter: 'banzhu-embedded-search' };
  }
  const conf = requestConfig(source.searchUrl);
  const base = new URL(sourceBaseUrl(source));
  const target = new URL(replaceVars(conf.url, { key: query, keyword: query, page }, true), base);
  if (target.hostname.toLowerCase() !== base.hostname.toLowerCase()) throw new Error('searchUrl 跨域，暂不允许');
  await assertPublicHost(target.href);
  const headers = sourceHeaders(source);
  for (const [k, v] of Object.entries(conf.headers)) headers[String(k)] = replaceVars(v, { key: query, keyword: query, page });
  let body;
  if (conf.method === 'POST' && conf.body) {
    const expanded = replaceVars(conf.body, { key: query, keyword: query, page });
    body = iconv.encode(expanded, conf.charset === 'gbk' ? 'gbk' : conf.charset === 'gb18030' ? 'gb18030' : conf.charset === 'big5' ? 'big5' : 'utf8');
    if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  let response = await fetch(target, { method: conf.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const next = new URL(response.headers.get('location') || '', target);
    if (!next.hostname || next.hostname.toLowerCase() !== base.hostname.toLowerCase()) throw new Error('书源重定向到其他域名，已拒绝');
    await assertPublicHost(next.href);
    response = await fetch(next, { method: conf.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  }
  if (!response.ok) throw new Error(`来源返回 HTTP ${response.status}`);
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > MAX_BODY) { await reader.cancel(); throw new Error('来源响应超过 2 MB'); }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks);
  const headerCharset = ((response.headers.get('content-type') || '').match(/charset\s*=\s*['"]?([\w-]+)/i) || [])[1];
  const charset = conf.charset === 'auto' ? headerCharset || (/gb2312/i.test(String(source.searchUrl || '')) ? 'gb2312' : 'utf8') : conf.charset;
  const html = iconv.decode(bytes, charset);
  return { html, url: response.url || target.href, status: response.status, method: conf.method };
}

async function fetchSourceWithConfig(source, query, page = 1) {
  const conf = requestConfig(source.searchUrl);
  const base = new URL(sourceBaseUrl(source));
  const target = new URL(replaceVars(conf.url, { key: query, keyword: query, page }, true), base);
  if (target.hostname.toLowerCase() !== base.hostname.toLowerCase()) throw new Error('searchUrl 跨域，暫不允許');
  await assertPublicHost(target.href);
  const headers = sourceHeaders(source);
  for (const [key, value] of Object.entries(conf.headers)) headers[String(key)] = replaceVars(value, { key: query, keyword: query, page });
  const body = conf.method === 'POST' && conf.body
    ? iconv.encode(replaceVars(conf.body, { key: query, keyword: query, page }), conf.charset === 'gbk' ? 'gbk' : conf.charset === 'gb18030' ? 'gb18030' : 'utf8') : undefined;
  if (body && !Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  let response = await fetch(target, { method: conf.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const next = new URL(response.headers.get('location') || '', target);
    if (next.hostname.toLowerCase() !== base.hostname.toLowerCase()) throw new Error('搜索地址重定向到其他主機，已拒絕');
    await assertPublicHost(next.href);
    response = await fetch(next, { method: conf.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  }
  if (!response.ok) throw new Error(`來源返回 HTTP ${response.status}`);
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > MAX_BODY) { await reader.cancel(); throw new Error('來源響應超過 2 MB'); }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks);
  const charset = conf.charset === 'auto' ? ((response.headers.get('content-type') || '').match(/charset\s*=\s*['"]?([\w-]+)/i) || [])[1] || 'utf8' : conf.charset;
  return { html: iconv.decode(bytes, charset), url: response.url || target.href, status: response.status, method: conf.method };
}

function sourceHeaders(source) {
  let headers = source.header || {};
  if (typeof headers === 'string') { try { headers = JSON.parse(headers); } catch { throw new Error('書源 header JSON 格式錯誤'); } }
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new Error('書源 header 必須是 JSON 對象');
  const output = { 'User-Agent': 'Mozilla/5.0 (compatible; PersonalSiteNovelReader/1.0)', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' };
  for (const [key, value] of Object.entries(headers)) output[String(key)] = String(value);
  return output;
}

function isWashaiReaderSource(source) {
  let host = '';
  try { host = sourceBaseUrl(source).hostname.toLowerCase(); } catch { return false; }
  const rule = String(source.ruleContent?.content || '');
  return host === 'book.washai.net' && rule.includes('queryReadPage') && rule.includes('/browser/renew');
}

function getSetCookieHeaders(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const combined = headers.get('set-cookie') || '';
  return combined.split(/,(?=\s*[^;,=]+=[^;,]*)/).map((value) => value.trim()).filter(Boolean);
}

async function renewWashaiAnonymousSession(source) {
  const cached = WASHAl_ANON_SESSIONS.get(source.id);
  if (cached && cached.expiresAt > Date.now()) return cached;
  const base = new URL(sourceBaseUrl(source));
  const renewUrl = new URL('/browser/renew', base);
  await assertPublicHost(renewUrl.href);
  const response = await fetch(renewUrl, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PersonalSiteNovelReader/1.0)',
      'X-Requested-With': 'XMLHttpRequest', Origin: base.origin, Referer: `${base.origin}/` },
  });
  if ([301, 302, 303, 307, 308].includes(response.status)) throw new Error('匿名閱讀 session 被轉址，已停止請求');
  if (!response.ok && response.status !== 204) throw new Error(`匿名閱讀 session 初始化失敗（HTTP ${response.status}）`);
  const cookieParts = getSetCookieHeaders(response.headers).map((value) => value.split(';', 1)[0])
    .filter((value) => /^(novel_presence_device_id|novel_browser_token)=/i.test(value));
  const cookies = cookieParts.join('; ');
  const token = (cookies.match(/(?:^|;\s*)novel_browser_token=([^;]+)/) || [])[1];
  if (!token) throw new Error('來源沒有提供匿名閱讀 token');
  const session = { token, cookies, expiresAt: Date.now() + 60 * 60 * 1000 };
  if (WASHAl_ANON_SESSIONS.size >= 100) WASHAl_ANON_SESSIONS.delete(WASHAl_ANON_SESSIONS.keys().next().value);
  WASHAl_ANON_SESSIONS.set(source.id, session);
  return session;
}

async function fetchWashaiChapter(source, chapterUrl) {
  const base = new URL(sourceBaseUrl(source));
  const chapter = new URL(chapterUrl, base);
  if (chapter.hostname.toLowerCase() !== 'book.washai.net') throw new Error('章節地址不是書海閣來源主機');
  const match = chapter.pathname.match(/^\/book\/(\d+)\/(\d+)\.html$/);
  if (!match) throw new Error('書海閣章節網址缺少書籍或章節編號');
  await assertPublicHost(chapter.href);
  const session = await renewWashaiAnonymousSession(source);
  const apiUrl = new URL('/book/queryReadPage', base);
  apiUrl.searchParams.set('bookId', match[1]);
  apiUrl.searchParams.set('bookIndexId', match[2]);
  apiUrl.searchParams.set('contentFormat', 'html');
  const response = await fetch(apiUrl, {
    method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PersonalSiteNovelReader/1.0)',
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Browser-Token': session.token, 'X-Requested-With': 'XMLHttpRequest',
      Origin: base.origin, Referer: chapter.href, Cookie: session.cookies },
  });
  if ([301, 302, 303, 307, 308].includes(response.status)) throw new Error('正文 API 發生跨流程轉址，已停止請求');
  if (!response.ok) throw new Error(`正文來源返回 HTTP ${response.status}`);
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel(); throw new Error('正文響應超過 2 MB'); }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks);
  let data;
  try { data = JSON.parse(iconv.decode(bytes, 'utf8')); }
  catch { throw new Error('正文 API 返回內容不是有效 JSON'); }
  const payload = data?.data || {};
  if (payload.needBuy || String(payload.bookIndex?.isVip || '') === '1') {
    throw new Error('本章需要登入或訂閱；目前只讀取來源允許匿名閱讀的章節');
  }
  if (!payload.contentHtml) throw new Error(String(data?.msg || '來源沒有返回可匿名閱讀的正文'));
  return String(payload.contentHtml);
}

function cleanChapterHtml(html) {
  const body = cheerio.load(String(html || ''));
  body('script,style,iframe,object,embed,form').remove();
  body('br').replaceWith('\n');
  body('p,div,li').each((_, node) => { body(node).prepend('\n'); });
  return (body('body').text() || String(html || '')).replace(/\r/g, '')
    .replace(/[\t\u00a0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

async function loadMinjianBook(source, bookUrl) {
  const first = await fetchRulePage(source, bookUrl);
  const $ = cheerio.load(first.html);
  const title = $('h1, h2.title, .title').first().text().trim() || $('title').text().trim() || '民間故事';
  const pages = [first];
  const seen = new Set([first.url]);
  for (let page = 0; page < 99; page += 1) {
    const doc = cheerio.load(pages[pages.length - 1].html);
    const href = doc('[title="下一页"]').first().attr('href');
    if (!href) break;
    const next = new URL(href, pages[pages.length - 1].url);
    if (next.hostname.toLowerCase() !== sourceBaseUrl(source).hostname.toLowerCase() || seen.has(next.href)) break;
    seen.add(next.href);
    pages.push(await fetchRulePage(source, next.href));
  }
  const chapters = pages.map((page, index) => ({ id: `p${index + 1}`, index: index + 1,
    title: pages.length > 1 ? `${title}（第 ${index + 1} 頁）` : title, url: page.url }));
  return { book: { id: source.id, sourceId: source.id, title, author: '', category: '', desc: '', cover: '',
    words: '', lastChapter: '', sourceName: source.bookSourceName, bookUrl: first.url, tocUrl: first.url },
    chapters, warnings: [], source: { name: source.bookSourceName, method: 'GET' } };
}

async function loadMinjianChapter(source, chapterUrl) {
  const page = await fetchRulePage(source, chapterUrl);
  const $ = cheerio.load(page.html);
  $('script,style,iframe,form,img,o\\:p,p[align="right"],p[align="left"],h3').remove();
  let content = $('p font[size="3"]').map((_, node) => $(node).html() || '').get().filter(Boolean).join('\n')
    || $('p font[size="4"]').map((_, node) => $(node).html() || '').get().filter(Boolean).join('\n')
    || $('.content').first().html() || '';
  const body = cheerio.load(content);
  body('a[title="下一页"],a[title="上一篇文章"],a[title="下一篇文章"]').remove();
  content = cleanChapterHtml(body.root().html() || content)
    .replace(/相关内容|无相关新闻|转载请注明转载网址|标题\s*[:：]?/g, '')
    .replace(/\n{3,}/g, '\n\n').trim();
  if (!content) throw new Error('民間故事頁面沒有解析到正文內容');
  return { content, url: page.url };
}

async function fetchRulePage(source, rawUrl, redirectCount = 0) {
  const base = new URL(sourceBaseUrl(source));
  const config = requestConfig(rawUrl);
  const target = new URL(config.url, base);
  if (!sourceRequestHostAllowed(source, target.hostname)) throw new Error('詳情/章節地址跨來源主機，已拒絕請求');
  await assertPublicHost(target.href);
  const headers = { ...sourceHeaders(source), ...config.headers };
  const body = config.method === 'POST' && config.body
    ? iconv.encode(config.body, config.charset === 'gbk' ? 'gbk' : config.charset === 'gb18030' ? 'gb18030' : 'utf8') : undefined;
  if (body && !Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const response = await fetch(target, { method: config.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    if (redirectCount >= 3) throw new Error('詳情/章節重定向超過 3 次');
    const next = new URL(response.headers.get('location') || '', target);
    if (next.hostname.toLowerCase() !== target.hostname.toLowerCase()) throw new Error('詳情/章節重定向到其他主機，已拒絕');
    await assertPublicHost(next.href);
    return fetchRulePage(source, `${next.href}${config.method === 'POST' ? `,${JSON.stringify({ method: config.method, charset: config.charset, headers: config.headers, body: config.body })}` : ''}`, redirectCount + 1);
  }
  if (!response.ok) throw new Error(`來源返回 HTTP ${response.status}`);
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > MAX_BODY) { await reader.cancel(); throw new Error('來源響應超過 2 MB'); }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks);
  let charset = 'utf8';
  try { charset = requestConfig(source.searchUrl).charset || 'auto'; } catch { /* details may be usable without searchUrl */ }
  if (charset === 'auto') charset = ((response.headers.get('content-type') || '').match(/charset\s*=\s*['"]?([\w-]+)/i) || [])[1] || 'utf8';
  return { html: iconv.decode(bytes, charset), url: response.url || target.href, status: response.status };
}

function parseBookDetails(source, html, baseUrl) {
  const rules = source.ruleBookInfo || {};
  if (rules.init && /<js>|@js:/i.test(rules.init)) throw new Error('ruleBookInfo.init 依賴 JavaScript，網頁端不會執行');
  const $ = cheerio.load(html);
  const detail = {};
  const warnings = [];
  if (tomatoSauceAdapter(source)) {
    try {
      const payload = JSON.parse(html);
      const data = payload?.data || {};
      const info = data.book_info || data.bookInfo || data;
      for (const [key, value] of Object.entries({ name: info.book_name || info.bookName || info.title,
        author: info.author, coverUrl: info.thumb_url || info.thumb_uri || info.cover,
        intro: info.abstract || info.description, kind: info.category, lastChapter: info.last_chapter_title,
        wordCount: info.word_number || info.word_count })) if (value != null) detail[key] = String(value);
    } catch { /* the source can return an empty shell while its chapter API remains usable */ }
  }
  for (const key of ['name', 'author', 'coverUrl', 'intro', 'kind', 'lastChapter', 'wordCount', 'tocUrl']) {
    const rule = rules[key];
    if (!rule) continue;
    try { detail[key] = parseRuleValue($, $.root(), rule, baseUrl); }
    catch (e) { warnings.push(`${key}: ${e.message}`); }
  }
  if (detail.coverUrl) { try { detail.coverUrl = new URL(detail.coverUrl, baseUrl).href; } catch { detail.coverUrl = ''; } }
  const tocUrl = detail.tocUrl ? new URL(detail.tocUrl, baseUrl).href : baseUrl;
  return { detail, tocUrl, warnings };
}

async function runTocJavaScript(script, html, baseUrl, title = '') {
  if (String(script).length > 50_000) throw new Error('目錄 JavaScript 超過 50 KB 限制');
  if (Buffer.byteLength(html, 'utf8') > MAX_BODY) throw new Error('目錄 HTML 超過 2 MB 限制');
  quickJsModulePromise ||= getQuickJS();
  const QuickJS = await quickJsModulePromise;
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(8 * 1024 * 1024);
  runtime.setMaxStackSize(512 * 1024);
  const deadline = Date.now() + 350;
  runtime.setInterruptHandler(() => Date.now() > deadline);
  const context = runtime.newContext();
  const $ = cheerio.load(html);
  const nodeIds = new WeakMap(); const nodes = new Map();
  let nextNodeId = 1; let bridgeCalls = 0; let bridgeLimitExceeded = false;
  const idFor = (node) => {
    if (!node || typeof node !== 'object') return 0;
    if (!nodeIds.has(node)) { const id = nextNodeId++; nodeIds.set(node, id); nodes.set(id, node); }
    return nodeIds.get(node);
  };
  const hostSelect = context.newFunction('__hostSelect', (scopeHandle, selectorHandle) => {
    if (++bridgeCalls > 12000) { bridgeLimitExceeded = true; return context.newString('[]'); }
    const scopeId = Number(context.dump(scopeHandle)) || 0;
    const selector = String(context.dump(selectorHandle) || '').slice(0, 512);
    if (!selector) return context.newString('[]');
    try {
      const scope = scopeId ? nodes.get(scopeId) : $.root();
      const found = (scopeId ? $(scope).find(selector) : $(selector)).toArray().slice(0, 5000);
      return context.newString(JSON.stringify(found.map((node) => idFor(node))));
    } catch { return context.newString('[]'); }
  });
  const hostElement = context.newFunction('__hostElement', (idHandle, methodHandle, argHandle) => {
    if (++bridgeCalls > 12000) { bridgeLimitExceeded = true; return context.newString('null'); }
    const node = nodes.get(Number(context.dump(idHandle)));
    const method = String(context.dump(methodHandle) || '');
    const arg = argHandle ? String(context.dump(argHandle) || '') : '';
    const element = node ? $(node) : null;
    let value = '';
    if (element) {
      if (method === 'text') value = element.text();
      else if (method === 'attr') value = element.attr(arg) || '';
      else if (method === 'hasClass') value = element.hasClass(arg);
    }
    return context.newString(JSON.stringify(value));
  });
  context.setProp(context.global, '__hostSelect', hostSelect);
  context.setProp(context.global, '__hostElement', hostElement);
  hostSelect.dispose(); hostElement.dispose();
  const bootstrap = `
    globalThis.__result = ${JSON.stringify(html)};
    globalThis.result = globalThis.__result;
    globalThis.baseUrl = ${JSON.stringify(baseUrl)};
    globalThis.title = ${JSON.stringify(title)};
    function __List(ids){ this.ids=ids; }
    __List.prototype.size=function(){return this.ids.length;};
    __List.prototype.get=function(i){return new __Element(this.ids[i]);};
    __List.prototype.first=function(){return this.ids.length?new __Element(this.ids[0]):null;};
    function __Element(id){this.id=id;}
    __Element.prototype.select=function(q){return new __List(JSON.parse(__hostSelect(this.id,q)));};
    __Element.prototype.text=function(){return JSON.parse(__hostElement(this.id,'text',''));};
    __Element.prototype.attr=function(k){return JSON.parse(__hostElement(this.id,'attr',k));};
    __Element.prototype.hasClass=function(k){return JSON.parse(__hostElement(this.id,'hasClass',k));};
    globalThis.org={jsoup:{Jsoup:{parse:function(){return new __Element(0);}}}};
    function __ArrayList(){this.items=[];}
    __ArrayList.prototype.add=function(v){this.items.push(v);return true;};
    __ArrayList.prototype.size=function(){return this.items.length;};
    __ArrayList.prototype.get=function(i){return this.items[i];};
    __ArrayList.prototype.toJSON=function(){return this.items;};
    globalThis.Packages={java:{util:{ArrayList:__ArrayList}}};
    globalThis.__out = eval(${JSON.stringify(String(script))});
    if(globalThis.__out && typeof globalThis.__out.toJSON==='function') globalThis.__out=globalThis.__out.toJSON();
    JSON.stringify(globalThis.__out === undefined ? null : globalThis.__out);
  `;
  try {
    const result = context.evalCode(bootstrap);
    if (result.error) {
      const error = context.dump(result.error); result.error.dispose();
      throw new Error(`目錄 JavaScript 執行失敗：${error?.message || String(error)}`);
    }
    const value = context.dump(result.value); result.value.dispose();
    if (bridgeLimitExceeded) throw new Error('目錄 JavaScript 超過 12,000 次 HTML 解析操作限制');
    if (typeof value !== 'string' || value.length > 1_000_000) throw new Error('目錄 JavaScript 結果無效或超過 1 MB');
    return JSON.parse(value);
  } finally { context.dispose(); runtime.dispose(); }
}

async function parseToc(source, html, baseUrl) {
  const rules = source.ruleToc || {};
  const listRule = String(rules.chapterList || '').trim();
  if (!listRule) throw new Error('未配置 ruleToc.chapterList');
  if (listRule.startsWith('$')) {
    let payload;
    try { payload = JSON.parse(html); } catch { throw new Error('目錄接口返回 JSON 格式錯誤'); }
    const rows = jsonPathValues(payload, listRule);
    const chapters = [];
    for (const value of rows.slice(0, 5000)) {
      const title = parseJsonRuleValue(rules.chapterName || '$.title', value, baseUrl).trim();
      const href = parseJsonRuleValue(rules.chapterUrl || '', value, baseUrl).trim();
      if (!title || !href) continue;
      try {
        const url = new URL(href, baseUrl);
        if (!sourceRequestHostAllowed(source, url.hostname)) continue;
        chapters.push({ id: `c${String(chapters.length + 1).padStart(3, '0')}`, index: chapters.length + 1, title, url: url.href });
      } catch { /* malformed JSON chapter address */ }
    }
    if (!chapters.length) throw new Error('JSON 目錄規則未解析到章節');
    return chapters;
  }
  if (/<js>|@js:/i.test(listRule)) {
    const script = listRule.startsWith('@js:') ? listRule.slice(4).trim()
      : listRule.replace(/^<js>/i, '').replace(/<\/js>$/i, '').trim();
    if (/\bjava\.(?:ajax|webView|connect|getCookie|putCookie|setCookie|startBrowserAwait)\b/i.test(script)) {
      throw new Error('目錄腳本需要網絡、Cookie 或 WebView API；安全沙箱不提供這些能力');
    }
    const output = await runTocJavaScript(script, html, baseUrl);
    const rows = Array.isArray(output) ? output : output == null ? [] : [output];
    const chapters = [];
    for (const row of rows.slice(0, 5000)) {
      let value = row;
      if (typeof row === 'string') { try { value = JSON.parse(row); } catch { value = { text: row, href: row }; } }
      const readValue = (rule, fallback) => {
        const path = String(rule || '').trim().match(/^\$\.([\w$.-]+)$/);
        return path ? String(value?.[path[1]] ?? '') : String(fallback ?? '');
      };
      const title = readValue(rules.chapterName, value?.title ?? value?.text ?? value?.name).trim();
      const href = readValue(rules.chapterUrl, value?.url ?? value?.href ?? value?.link).trim();
      if (!title || !href) continue;
      try {
        const url = new URL(href, baseUrl);
        if (!sourceRequestHostAllowed(source, url.hostname)) continue;
        const chapterIndex = chapters.length + 1;
        chapters.push({ id: `c${String(chapterIndex).padStart(3, '0')}`, index: chapterIndex, title, url: url.href });
      } catch { /* ignore malformed chapter links */ }
    }
    if (!chapters.length) throw new Error('目錄 JavaScript 已執行，但沒有產生有效章節；目前支援 org.jsoup 選取與 ArrayList');
    return chapters;
  }
  if (/webJs/i.test(listRule)) throw new Error('ruleToc.chapterList 使用 WebView JavaScript；沙箱不提供 WebView 能力');
  const $ = cheerio.load(html);
  let selector = listRule.replace(/^@css:/i, '');
  if (selector.startsWith(':') || selector.startsWith('##')) throw new Error('目錄列表使用尚未兼容的正則組合規則');
  const indexMatch = selector.match(/!(\d+)(?::(-?\d+))?$/);
  if (indexMatch) selector = selector.slice(0, indexMatch.index);
  let nodes;
  try { nodes = $(selector).toArray(); } catch (e) { throw new Error(`目錄 CSS 選擇器錯誤：${e.message}`); }
  if (indexMatch) nodes = nodes.slice(Number(indexMatch[1]), indexMatch[2] === undefined ? Number(indexMatch[1]) + 1 : undefined);
  const chapters = [];
  for (const [index, node] of nodes.slice(0, 5000).entries()) {
    try {
      const title = parseRuleValue($, node, rules.chapterName || 'text', baseUrl).trim();
      const href = parseRuleValue($, node, rules.chapterUrl || 'href', baseUrl).trim();
      if (!title || !href) continue;
      const url = new URL(href, baseUrl);
      if (!sourceRequestHostAllowed(source, url.hostname)) continue;
      const chapterIndex = chapters.length + 1;
      chapters.push({ id: `c${String(chapterIndex).padStart(3, '0')}`, index: chapterIndex, title, url: url.href });
    } catch { /* invalid rows do not become reader links */ }
  }
  if (!chapters.length) throw new Error('目錄規則沒有解析到章節；請檢查 chapterList/chapterName/chapterUrl');
  return chapters;
}

async function parseChapterContent(source, html, baseUrl, title = '') {
  const rules = source.ruleContent || {};
  const contentRule = String(rules.content || '').trim();
  if (!contentRule) throw new Error('未配置 ruleContent.content');
  const $ = cheerio.load(html);
  let content;
  if (isWashaiReaderSource(source)) {
    const chapterHtml = await fetchWashaiChapter(source, baseUrl);
    content = cleanChapterHtml(chapterHtml);
  } else if (/<js>|@js:/i.test(contentRule)) {
    if (/webJs/i.test(contentRule)) throw new Error('正文規則使用 WebView JavaScript；沙箱不提供 WebView 能力');
    const inlineJsIndex = contentRule.lastIndexOf('@js:');
    const chainedPrefix = inlineJsIndex > 0 ? contentRule.slice(0, inlineJsIndex).trim() : '';
    const script = chainedPrefix ? contentRule.slice(inlineJsIndex + 4).trim()
      : contentRule.startsWith('@js:') ? contentRule.slice(4).trim()
        : contentRule.replace(/^<js>/i, '').replace(/<\/js>$/i, '').trim();
    if (/\bjava\.(?:ajax|webView|connect|getCookie|putCookie|setCookie|startBrowserAwait)\b/i.test(script)) {
      throw new Error('正文腳本需要網絡、Cookie 或 WebView API；安全沙箱不提供這些能力');
    }
    const scriptInput = chainedPrefix ? parseRuleValue($, $.root(), chainedPrefix, baseUrl) : html;
    const output = await runTocJavaScript(script, scriptInput, baseUrl, title);
    content = typeof output === 'string' ? output : String(output ?? '');
  } else {
    const alternatives = contentRule.split('||').map((rule) => rule.trim()).filter(Boolean);
    for (const rule of alternatives) {
      if (/^(?:@css:)?p@html$/i.test(rule)) {
        content = $('p').toArray().map((node) => $(node).text().trim()).filter(Boolean).join('\n\n');
        if (content.trim()) break;
        continue;
      }
      try { content = parseRuleValue($, $.root(), rule, baseUrl); } catch { content = ''; }
      if (content.trim()) break;
    }
  }
  if (!content.trim()) throw new Error('正文規則未提取到內容');
  return cleanChapterHtml(content);
}

function tomatoPayload(raw, label) {
  let payload;
  try { payload = JSON.parse(raw); } catch { throw new Error(`${label}接口返回的 JSON 格式錯誤`); }
  if (!payload || typeof payload !== 'object') throw new Error(`${label}接口返回內容無效`);
  if (payload.code && ![0, 200].includes(Number(payload.code))) throw new Error(String(payload.message || payload.msg || `${label}接口錯誤 ${payload.code}`));
  return payload;
}

function tomatoItemIds(value) {
  let list = value;
  if (typeof list === 'string') {
    try { const parsed = JSON.parse(list); if (Array.isArray(parsed)) list = parsed; } catch { /* the rule stores IDs as newline text */ }
    if (typeof list === 'string') list = list.split(/[\r\n,]+/);
  }
  if (!Array.isArray(list) && list && typeof list === 'object') list = Object.values(list);
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((entry) => String(entry?.item_id ?? entry?.item_id_str ?? entry?.itemId ?? entry ?? '').trim()).filter(Boolean))].slice(0, 5000);
}

async function loadTomatoBook(source, bookUrl) {
  const initial = await fetchRulePage(source, bookUrl);
  const payload = tomatoPayload(initial.html, '番茄書籍目錄');
  const data = payload.data || {};
  const info = data.book_info || {};
  const ids = tomatoItemIds(data.item_list);
  if (!ids.length) throw new Error('番茄目錄沒有返回章節 ID 清單');
  const base = new URL(sourceBaseUrl(source));
  const chapters = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const url = new URL('/api/novel/book/directory/detail/v1/', base);
    url.searchParams.set('item_ids', `${ids.slice(offset, offset + 100).join(',')},`);
    const page = await fetchRulePage(source, url.href);
    const detail = tomatoPayload(page.html, '番茄目錄章節');
    const rows = Array.isArray(detail.data) ? detail.data : jsonPathValues(detail, '$..item_list[*]');
    for (const row of rows) {
      const id = String(row?.item_id ?? row?.item_id_str ?? '').trim();
      const title = String(row?.title || '').trim();
      if (!id || !title) continue;
      const chapterUrl = new URL('/api/novel/book/reader/full/v1/', base);
      chapterUrl.searchParams.set('group_id', id);
      chapterUrl.searchParams.set('item_id', id);
      chapterUrl.searchParams.set('aid', '1977');
      chapters.push({ id, index: chapters.length + 1, title, url: chapterUrl.href });
    }
  }
  if (!chapters.length) throw new Error('番茄目錄詳情接口沒有返回章節名稱');
  let cover = String(info.thumb_uri || info.thumb_url || '');
  if (cover && !/^https?:\/\//i.test(cover)) cover = `https://p6-novel.byteimg.com/large/${cover.replace(/^\/+/, '')}`;
  return { book: { id: source.id, sourceId: source.id, title: String(info.book_name || ''), author: String(info.author || ''),
    category: String(info.category || ''), desc: String(info.abstract || ''), cover,
    words: String(info.word_number || ''), lastChapter: String(info.last_chapter_title || ''), sourceName: source.bookSourceName,
    bookUrl: initial.url, tocUrl: initial.url }, chapters, warnings: [], source: { name: source.bookSourceName, method: 'GET' } };
}

async function loadTomatoChapter(source, chapterUrl) {
  const page = await fetchRulePage(source, chapterUrl);
  const payload = tomatoPayload(page.html, '番茄正文');
  const flags = [...jsonPathValues(payload, '$..needBuy'), ...jsonPathValues(payload, '$..is_vip'), ...jsonPathValues(payload, '$..isVip')];
  if (flags.some((value) => value === true || value === 1 || value === '1')) throw new Error('本章需要登入或付費，已依來源限制停止讀取');
  const candidates = jsonPathValues(payload, '$..content').flatMap((value) => Array.isArray(value) ? value : [value]);
  const html = candidates.find((value) => typeof value === 'string' && value.trim());
  if (!html) throw new Error(String(payload.message || payload.msg || '來源沒有返回可閱讀正文；可能需要登入或付費'));
  const $ = cheerio.load(html);
  const paragraphs = $('p').toArray().map((node) => $(node).text().trim()).filter(Boolean);
  const content = (paragraphs.length ? paragraphs.join('\n\n') : $('body').text() || $.root().text())
    .replace(/收聽有聲版/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!content) throw new Error('番茄正文接口返回空內容');
  return { content, url: page.url };
}

async function loadBook(source, bookUrl) {
  if (tomatoSearchAdapter(source)) return loadTomatoBook(source, bookUrl);
  if (minjianSearchAdapter(source)) return loadMinjianBook(source, bookUrl);
  const page = await fetchRulePage(source, bookUrl);
  const parsed = parseBookDetails(source, page.html, page.url);
  const tocPage = parsed.tocUrl === page.url ? page : await fetchRulePage(source, parsed.tocUrl);
  const chapters = await parseToc(source, tocPage.html, tocPage.url);
  const support = compatibility(source);
  return {
    book: { id: source.id, sourceId: source.id, title: parsed.detail.name || '未命名書籍', author: parsed.detail.author || '',
      category: parsed.detail.kind || '', desc: parsed.detail.intro || '', cover: parsed.detail.coverUrl || '',
      words: parsed.detail.wordCount || '', lastChapter: parsed.detail.lastChapter || '', sourceName: source.bookSourceName,
      bookUrl: page.url, tocUrl: parsed.tocUrl },
    chapters, warnings: parsed.warnings, source: { name: source.bookSourceName, method: support.method || 'GET' },
  };
}

async function loadChapter(source, chapterUrl) {
  if (tomatoSearchAdapter(source)) return loadTomatoChapter(source, chapterUrl);
  if (minjianSearchAdapter(source)) return loadMinjianChapter(source, chapterUrl);
  const page = await fetchRulePage(source, chapterUrl);
  return { content: await parseChapterContent(source, page.html, page.url), url: page.url };
}

function parseRuleValue($, scope, rule, baseUrl) {
  let text = String(rule || '').trim();
  if (!text) return '';
  let replacements = null;
  const chainedReplace = text.match(/##([\s\S]*?)##([\s\S]*?)###?$/);
  if (chainedReplace && !text.startsWith('##')) {
    replacements = [{ pattern: chainedReplace[1], value: chainedReplace[2] }];
    text = text.slice(0, chainedReplace.index).trim();
  } else if (!text.startsWith('##') && text.includes('##')) {
    // 兼容 Legado 常见的「正则替换为空」写法：selector@mode##pattern##（替换内容可空，结尾未必带 ##）。
    // 旧版只认带尾部 ## 的三段式，导致 p.title@text##^\s*## 这类规则把 ##...## 当成属性名，
    // 抓到的书名/作者全是空字符串。这里按 ## 拆成 (pattern, replacement) 配对。
    const parts = text.split('##');
    const base = parts.shift().trim();
    const pairs = [];
    for (let i = 0; i < parts.length; i += 2) {
      const pattern = parts[i];
      const value = parts[i + 1] === undefined ? '' : parts[i + 1];
      if (pattern) pairs.push({ pattern, value });
    }
    if (pairs.length) { replacements = pairs; text = base; }
  }
  if (text.startsWith('<js>') || /@js:/i.test(text) || /webJs/i.test(text)) throw new Error('此字段包含 JavaScript 规则，网页端不会执行');
  const regex = text.match(/^##([\s\S]*?)##([\s\S]*?)###?$/);
  if (regex) {
    const haystack = typeof scope === 'string' ? scope : $.html(scope);
    try {
      const match = haystack.match(new RegExp(regex[1]));
      return match ? String(regex[2] || '$0').replace(/\$(\d+)/g, (_, n) => match[Number(n)] || '') : '';
    } catch (e) { throw new Error(`正则规则错误：${e.message}`); }
  }
  let selector = text;
  let mode = 'text';
  if (/^(text|textNodes|html|href|src|_src|title|alt|value)$/i.test(text)) {
    selector = ':scope'; mode = text;
  }
  const at = text.lastIndexOf('@');
  if (at >= 0) {
    selector = text.slice(0, at).trim() || ':scope';
    mode = text.slice(at + 1).trim().replace(/^css:/i, '') || 'text';
  }
  if (selector.startsWith('@css:')) selector = selector.slice(5).trim();
  if (selector.startsWith('@json:')) throw new Error('JSONPath 规则暂未支持');
  if (selector.startsWith('@xpath:')) throw new Error('XPath 规则暂未支持');
  const indexMatch = selector.match(/!(\d+)(?::(-?\d+))?$/);
  let start = 0; let end = null;
  if (indexMatch) {
    start = Number(indexMatch[1]); end = indexMatch[2] === undefined ? start : Number(indexMatch[2]);
    selector = selector.slice(0, indexMatch.index);
  }
  let nodes;
  try { nodes = selector === ':scope' || !selector ? [scope] : $(scope).find(selector).toArray(); }
  catch (e) { throw new Error(`CSS 选择器不支持：${e.message}`); }
  if (indexMatch) nodes = nodes.slice(start, end === null ? undefined : (end < 0 ? nodes.length + end + 1 : end + 1));
  const values = nodes.map((node) => {
    const el = $(node);
    if (mode === 'text') return el.text().trim();
    if (mode === 'textNodes') return el.contents().filter((_, child) => child.type === 'text').text().trim();
    if (mode === 'html') return el.html() || '';
    const attr = mode.replace(/^_/, '');
    const value = el.attr(mode) ?? el.attr(attr) ?? '';
    return /^(href|src|_src)$/.test(mode) && value ? new URL(value, baseUrl).href : value;
  });
  let output = values.join(', ');
  if (replacements) {
    for (const replacement of replacements) {
      try {
        const re = new RegExp(replacement.pattern);
        const match = output.match(re);
        const value = String(replacement.value || '').replace(/\$(\d+)/g, (_, n) => match?.[Number(n)] || '');
        // Legado 替换语义：pattern 未命中时保留原文，命中才替换（替换值可为空＝删除命中部分）。
        output = match ? output.replace(re, value) : output;
      } catch (e) { throw new Error(`正則替換規則錯誤：${e.message}`); }
    }
  }
  return output;
}

function readSimpleJsonPath(value, rule) {
  const path = String(rule || '').trim().replace(/^@json:/, '').replace(/^\$\.?/, '').replace(/\[\*\]/g, '.*').replace(/\[(\d+)\]/g, '.$1');
  if (!path) return value;
  return path.split('.').filter(Boolean).reduce((current, key) => {
    if (key === '*') return Array.isArray(current) ? current : [];
    if (Array.isArray(current) && /^\d+$/.test(key)) return current[Number(key)];
    return current && typeof current === 'object' ? current[key] : undefined;
  }, value);
}

async function parseSubscriptionFeed(source) {
  if (!source.sourceUrl || !source.sourceName) throw new Error('訂閱源缺少 sourceName/sourceUrl');
  const page = await fetchRulePage(source, source.sourceUrl);
  const trimmed = page.html.trim();
  const rule = String(source.ruleArticles || '').trim();
  const rules = { title: source.ruleTitle, link: source.ruleLink, date: source.rulePubDate, image: source.ruleImage, description: source.ruleDescription, content: source.ruleContent };
  let rows = [];
  if (!rule) {
    const $ = cheerio.load(trimmed, { xmlMode: /<rss|<feed|<rdf:RDF/i.test(trimmed) });
    rows = $('item, entry').toArray().map((node) => {
      const item = $(node);
      return { title: item.find('title').first().text(), link: item.find('link').first().attr('href') || item.find('link').first().text(), date: item.find('pubDate, updated, published').first().text(), image: item.find('enclosure').attr('url') || item.find('media\\:thumbnail').attr('url') || '', description: item.find('description, summary, content').first().text() };
    });
  } else if (/^@json:|^\$\./.test(rule)) {
    let data; try { data = JSON.parse(trimmed); } catch { throw new Error('訂閱源返回的 JSON 格式錯誤'); }
    rows = readSimpleJsonPath(data, rule);
    if (!Array.isArray(rows)) rows = rows ? [rows] : [];
    rows = rows.slice(0, 100).map((item) => Object.fromEntries(Object.entries(rules).map(([key, path]) => [key, readSimpleJsonPath(item, path)])));
  } else {
    const $ = cheerio.load(trimmed); const nodes = $(rule.replace(/^@css:/, '')).toArray().slice(0, 100);
    rows = nodes.map((node) => Object.fromEntries(Object.entries(rules).map(([key, fieldRule]) => [key, parseRuleValue($, node, fieldRule, page.url)])));
  }
  return rows.map((row, index) => {
    const resolve = (value) => { try { return value ? new URL(String(value), page.url).href : ''; } catch { return ''; } };
    const link = resolve(row.link); const image = resolve(row.image);
    return { id: link || `${source.id}:${index}`, title: String(row.title || '').trim().slice(0, 200), link, date: String(row.date || '').trim().slice(0, 80), image, description: String(row.description || row.content || '').trim().slice(0, 2000) };
  }).filter((row) => row.title && row.link);
}

function parseSearchResults(source, html, baseUrl) {
  if (zjrtSearchAdapter(source)) {
    let payload;
    try { payload = JSON.parse(html); } catch { throw new Error('燃文搜索接口返回的 JSON 無效'); }
    const rows = payload?.data?.search;
    if (!Array.isArray(rows)) throw new Error(payload?.message || payload?.msg || '燃文搜索接口沒有返回 data.search 列表');
    const results = rows.slice(0, 60).map((book) => {
      const row = { name: String(book?.book_name || ''), author: String(book?.author || ''),
        intro: String(book?.intro || ''), kind: String(book?.cate_name || ''),
        lastChapter: String(book?.latest_chapter_name || ''), wordCount: '', coverUrl: '', bookUrl: '' };
      for (const [key, value] of [['coverUrl', book?.cover], ['bookUrl', book?.book_list_url]]) {
        try {
          const resolved = new URL(String(value || ''), baseUrl);
          if (resolved.hostname.toLowerCase() === sourceBaseUrl(source).hostname.toLowerCase()) row[key] = resolved.href;
        } catch { /* invalid or cross-origin link */ }
      }
      return row;
    }).filter((book) => book.name && book.bookUrl);
    return { results, warnings: [] };
  }
  const $ = cheerio.load(html);
  if (banzhuSearchAdapter(source)) {
    const results = [];
    $('.book-all-list .bd ul li.column-2').slice(0, 60).each((_, item) => {
      const row = $(item);
      const link = row.find('a.name').first();
      const name = link.text().trim();
      const href = link.attr('href');
      if (!name || !href) return;
      const author = row.find('.info a.author').first().text().trim()
        || row.find('.info').clone().find('.words').remove().end().text().replace(/^作者\s*[:：]?\s*/, '').trim();
      const wordCount = row.find('.words').first().text().trim().replace(/^字[数數]\s*[:：]?\s*/, '');
      const latest = row.find('.update a').first().text().trim();
      let bookUrl = '';
      try {
        const resolved = new URL(href, baseUrl);
        if (resolved.hostname.toLowerCase() === sourceBaseUrl(source).hostname.toLowerCase()) bookUrl = resolved.href;
      } catch { /* malformed result link */ }
      if (bookUrl) results.push({ name, author, coverUrl: '', intro: '', kind: '', lastChapter: latest, wordCount, bookUrl });
    });
    return { results, warnings: [] };
  }
  if (minjianSearchAdapter(source)) {
    const $ = cheerio.load(html);
    const cards = $('.g').toArray();
    const descriptions = $('.content').toArray();
    const results = [];
    for (const [index, card] of cards.slice(0, 60).entries()) {
      const row = $(card);
      const anchor = row.find('a').first();
      const name = anchor.text().trim();
      const href = anchor.attr('href');
      if (!name || !href) continue;
      try {
        const bookUrl = new URL(href, baseUrl);
        if (bookUrl.hostname.toLowerCase() !== new URL(baseUrl).hostname.toLowerCase()) continue;
        results.push({ name, author: row.find('font').first().text().trim(), intro: $(descriptions[index]).text().trim(),
          coverUrl: '', kind: '', lastChapter: '', wordCount: '', bookUrl: bookUrl.href });
      } catch { /* malformed or external result URL */ }
    }
    return { results, warnings: [] };
  }
  if (tomatoSearchAdapter(source) || String(source.ruleSearch?.bookList || '').trim().startsWith('$')) {
    return parseJsonSearchResults(source, html, baseUrl);
  }
  const rules = source.ruleSearch || {};
  if (typeof rules.bookList !== 'string' || !rules.bookList.trim()) throw new Error('未配置 ruleSearch.bookList');
  if (/<js>|@js:/i.test(rules.bookList)) throw new Error('搜索列表依赖 JavaScript 规则，网页端不会执行');
  let listRule = rules.bookList.trim().replace(/^@css:/i, '');
  if (listRule.startsWith(':') || listRule.startsWith('##')) throw new Error('搜索列表使用 Legado 正则组合语法，尚未兼容');
  const itemIndex = listRule.match(/!(\d+)(?::(-?\d+))?$/);
  if (itemIndex) listRule = listRule.slice(0, itemIndex.index);
  let items;
  try { items = $(listRule).toArray(); } catch (e) { throw new Error(`bookList CSS 规则错误：${e.message}`); }
  if (itemIndex) items = items.slice(Number(itemIndex[1]), itemIndex[2] === undefined ? Number(itemIndex[1]) + 1 : (Number(itemIndex[2]) < 0 ? items.length + Number(itemIndex[2]) + 1 : Number(itemIndex[2]) + 1));
  const results = [];
  const errors = [];
  for (const item of items.slice(0, 60)) {
    const row = {};
    for (const key of ['name', 'author', 'coverUrl', 'intro', 'kind', 'lastChapter', 'wordCount', 'bookUrl']) {
      try { row[key] = parseRuleValue($, item, rules[key], baseUrl); }
      catch (e) { errors.push(`${key}: ${e.message}`); }
    }
    if (row.name || row.bookUrl) {
      if (row.bookUrl) { try { row.bookUrl = new URL(row.bookUrl, baseUrl).href; } catch { row.bookUrl = ''; } }
      results.push(row);
    }
  }
  return { results, warnings: [...new Set(errors)] };
}

function compatibility(source) {
  if (source.sourceUrl || source.sourceName) {
    return { canSearch: false, status: 'subscription', reason: '這是 Legado 訂閱源（RSS），不是小說搜索書源；已保留原始 ruleArticles 等規則，需在訂閱閱讀功能中使用。' };
  }
  const base = sourceBaseUrl(source);
  if (!base) {
    if (source.exploreUrl) return { canSearch: false, status: 'browse-only', reason: '此來源只配置了分類瀏覽，沒有 HTTP 搜索地址或 searchUrl；不會參與搜索。' };
    return { canSearch: false, status: 'needs-config', reason: '書源沒有 HTTP(S) 地址，也沒有可推導主機的絕對 searchUrl。' };
  }
  const adapter = banzhuSearchAdapter(source);
  if (adapter) return { canSearch: true, status: 'adapter', reason: '已識別此源內嵌的搜索配置：GET /s.php，GBK 關鍵字編碼；無需標準 searchUrl。詳情、目錄和正文仍需另外兼容。', method: adapter.method };
  const zjrtAdapter = zjrtSearchAdapter(source);
  if (zjrtAdapter) return { canSearch: true, status: 'adapter', reason: '已識別燃文移動版搜索流程：讀取首頁與搜索頁 token，再以 POST 調用 /api/search；不執行書源 JavaScript。', method: zjrtAdapter.method };
  const tomatoAdapter = tomatoSearchAdapter(source);
  if (tomatoAdapter) return { canSearch: true, status: 'adapter', reason: '已適配番茄免費小說搜索、JSONPath 結果、目錄批次與正文接口；登入或付費章節由來源限制。', method: tomatoAdapter.method };
  if (tomatoSauceAdapter(source)) return { canSearch: true, status: 'adapter', reason: 'bookSourceUrl 是倉庫別名；已從 searchUrl 推導 fq.skybook1.top 作為請求主機，並支援 JSONPath 篩選搜索結果。', method: 'GET' };
  if (minjianSearchAdapter(source)) return { canSearch: true, status: 'adapter', reason: '已把民間故事源的 Java DOM 搜索規則轉成服務端 CSS 解析，並支援 GB2312 關鍵字與響應編碼。', method: 'GET' };
  if (/fanqiesdk\.com/i.test(String(source.searchUrl || '')) && /FQ_mg(?:Info|Toc|Html|Text)|x-argus|x-ladon/i.test(`${source.loginUrl || ''}\n${source.ruleSearch?.bookList || ''}${source.ruleBookInfo?.init || ''}${source.ruleToc?.chapterList || ''}${source.ruleContent?.content || ''}`)) {
    return { canSearch: false, status: 'needs-adapter', reason: '此番茄漫畫源依賴原生 App 專用簽名、加密通道與 FQ_mg Java 幫手，這些 API 不能安全移植到網頁端。' };
  }
  let conf;
  try { conf = requestConfig(source.searchUrl); }
  catch (e) { return { canSearch: false, status: 'unsupported', reason: e.message }; }
  if (!conf.url && source.exploreUrl) return { canSearch: false, status: 'browse-only', reason: '此來源只配置了分類瀏覽，沒有搜索入口；不會參與小說搜索。' };
  if (!conf.url) return { canSearch: false, status: 'unsupported', reason: '沒有 searchUrl 搜索入口。' };
  const macro = conf.url.match(/\{\{\s*(?!java\.encodeURI|encodeURIComponent)([A-Za-z_$][\w$]*)\s*\(/i);
  if (macro) return { canSearch: false, status: 'needs-adapter', reason: `searchUrl 依赖仓库专用模板函数 ${macro[1]}；当前网页引擎不会执行它。` };
  if (/<js>|@js:/i.test(conf.url)) return { canSearch: false, status: 'needs-adapter', reason: 'searchUrl 含 JavaScript 模板，当前网页引擎不会执行。' };
  if (/<js>|@js:/i.test(String(source.ruleSearch?.bookList || ''))) return { canSearch: false, status: 'needs-adapter', reason: '搜索结果列表依赖 JavaScript，当前网页引擎不会执行。' };
  const testUrl = replaceVars(conf.url, { key: 'test', keyword: 'test', page: 1 }, true)
    .replace(/\{\{\s*java\.encodeURI\(key\)\s*\}\}/gi, 'test');
  try {
    const resolved = new URL(testUrl, base);
    if (!['http:', 'https:'].includes(resolved.protocol) || resolved.hostname.toLowerCase() !== base.hostname.toLowerCase()) {
      return { canSearch: false, status: 'unsupported', reason: '搜索地址不是同站点 HTTP(S) 请求。' };
    }
  } catch { return { canSearch: false, status: 'unsupported', reason: 'searchUrl 模板无法解析为有效地址。' }; }
  return { canSearch: true, status: 'supported', reason: '', method: conf.method };
}

function readerCompatibility(source) {
  const tocRule = String(source.ruleToc?.chapterList || '');
  const contentRule = String(source.ruleContent?.content || '');
  if (!tocRule) return { canRead: false, reason: '來源沒有 ruleToc.chapterList 目錄規則。' };
  if (!contentRule) return { canRead: false, reason: '來源沒有 ruleContent.content 正文規則。' };
  if (tomatoSearchAdapter(source)) return { canRead: true, reason: '番茄書籍詳情、目錄分批和正文 JSON API 使用專用解析；需登入或付費的章節仍由來源控制。' };
  if (minjianSearchAdapter(source)) return { canRead: true, reason: '已適配民間故事文章正文與下一頁，使用本地 HTML 清理解析。' };
  if (isWashaiReaderSource(source)) return { canRead: true, reason: '正文使用來源的匿名閱讀接口；需要登入或訂閱的章節仍由來源限制。' };
  if (/webJs/i.test(tocRule) || /\bjava\.(?:ajax|webView|connect|getCookie|putCookie|setCookie|startBrowserAwait)\b/i.test(tocRule)) {
    return { canRead: false, reason: '目錄腳本需要 WebView、網絡或 Cookie API；沙箱不提供這些能力。' };
  }
  if (/webJs/i.test(contentRule) || /\bjava\.(?:ajax|webView|connect|getCookie|putCookie|setCookie|startBrowserAwait)\b/i.test(contentRule)) {
    return { canRead: false, reason: '正文腳本需要 WebView、網絡或 Cookie API；沙箱不提供這些能力。' };
  }
  if (/<js>|@js:/i.test(String(source.ruleBookInfo?.init || ''))) return { canRead: false, reason: '書籍詳情初始化規則依賴 JavaScript；為安全起見不執行。' };
  if (String(source.ruleBookInfo?.init || '').trim()) return { canRead: false, reason: '書籍詳情依賴尚未兼容的 init/正則組合規則。' };
  return { canRead: true, reason: '' };
}

async function searchOne(source, query, page = 1) {
  const started = Date.now();
  try {
    const support = compatibility(source);
    if (!support.canSearch) throw new Error(support.reason);
    const response = await fetchSource(source, query, page);
    const parsed = parseSearchResults(source, response.html, response.url);
    const reader = readerCompatibility(source);
    return { sourceId: source.id, sourceName: source.bookSourceName, ok: true, status: response.status, adapter: response.adapter || '',
      method: response.method, elapsedMs: Date.now() - started, count: parsed.results.length,
      readable: reader.canRead, readReason: reader.reason, results: parsed.results, warnings: parsed.warnings };
  } catch (e) {
    const causeCode = e.cause && e.cause.code;
    const error = causeCode === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' || causeCode === 'CERT_HAS_EXPIRED' || causeCode === 'ERR_TLS_CERT_ALTNAME_INVALID'
      ? `TLS 證書校驗失敗（${causeCode}）` : causeCode === 'ENOTFOUND' ? '域名无法解析' : causeCode === 'ECONNREFUSED' ? '來源拒絕連接' : e.name === 'TimeoutError' ? '请求超时（9 秒）' : e.message;
    return { sourceId: source.id, sourceName: source.bookSourceName, ok: false, elapsedMs: Date.now() - started,
      count: 0, results: [], error };
  }
}

async function runSearch(sources, query, page = 1) {
  const queue = [...sources]; const output = [];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) { const source = queue.shift(); output.push(await searchOne(source, query, page)); }
  });
  await Promise.all(workers);
  return output;
}

function sanitizeStoredSources(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Map(); const out = [];
  for (const source of raw.slice(0, 100)) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    const isSubscription = Boolean(source.sourceUrl || source.sourceName);
    const name = String(isSubscription ? source.sourceName : source.bookSourceName || '').trim().slice(0, 100);
    const rawUrl = String(isSubscription ? source.sourceUrl : source.bookSourceUrl || '').trim();
    if (!name) continue;
    let url = null;
    try { url = new URL(rawUrl); } catch { /* source warehouse pseudo identifiers are retained */ }
    if (url && (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)) url = null;
    const identity = url ? `${isSubscription ? 'rss:' : ''}${url.hostname.toLowerCase()}${url.pathname.replace(/\/$/, '').toLowerCase()}` : `repo:${name.toLowerCase()}:${rawUrl.toLowerCase()}`;
    const json = JSON.stringify(source);
    if (json.length > 200_000) continue;
    const baseId = url ? identity : `repo-${crypto.createHash('sha256').update(identity).digest('hex').slice(0, 20)}`;
    const id = seen.has(baseId) && seen.get(baseId) !== json
      ? `${baseId}~${crypto.createHash('sha256').update(json).digest('hex').slice(0, 12)}`
      : baseId;
    if (seen.has(id)) continue;
    seen.set(baseId, json);
    seen.set(id, json);
    out.push({ ...source, id, kind: isSubscription ? 'subscription' : 'book', enabled: source.enabled !== false,
      bookSourceName: name, bookSourceUrl: rawUrl });
  }
  return out;
}

module.exports = { requestConfig, replaceVars, fetchSource, fetchRulePage, assertPublicHost, parseSearchResults, parseBookDetails, parseToc, parseChapterContent, parseSubscriptionFeed, loadBook, loadChapter, compatibility, readerCompatibility, searchOne, runSearch, sanitizeStoredSources, exploreCategories, exploreList };
