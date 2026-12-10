/** Browser-safe Legado JSON inspection helpers.
 * These functions preserve the raw source and only inspect request metadata;
 * they never execute source rules or send requests to source websites.
 */
export interface LegadoSourceRecord {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  raw: Record<string, unknown>;
  request: {
    url: string;
    method: string;
    charset: string;
    body: string;
    headers: Record<string, unknown>;
    error?: string;
  };
  features: { search: string[]; detail: string[]; toc: string[]; content: string[] };
}

function parseRequest(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : '';
  const comma = text.indexOf(',{');
  if (comma < 0) return { url: text, method: 'GET', charset: 'auto', body: '', headers: {} as Record<string, unknown> };
  const url = text.slice(0, comma).trim();
  try {
    const options = JSON.parse(text.slice(comma + 1)) as Record<string, unknown>;
    let headers = options.headers ?? {};
    if (typeof headers === 'string') headers = JSON.parse(headers);
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new Error('headers must be an object');
    return {
      url,
      method: String(options.method || 'GET').toUpperCase(),
      charset: String(options.charset || 'auto').toLowerCase(),
      body: typeof options.body === 'string' ? options.body : '',
      headers: headers as Record<string, unknown>,
    };
  } catch (error) {
    return { url, method: 'INVALID', charset: 'invalid', body: '', headers: {}, error: error instanceof Error ? error.message : 'Invalid request options' };
  }
}

function featureList(value: unknown): string[] {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? {});
  const features = new Set<string>();
  for (const match of text.matchAll(/@(css|xpath|json|js)\s*:/gi)) features.add(`@${match[1].toLowerCase()}`);
  if (/##[\s\S]*?##/.test(text)) features.add('正則提取/替換');
  if (/nextTocUrl|nextContentUrl|\{\{\s*page\s*\}\}/i.test(text)) features.add('分頁特徵');
  if (/<js>|webJs|java\.(?:ajax|get|put)|org\.jsoup/i.test(text)) features.add('Legado JS/API');
  return [...features];
}

export function parseLegadoSources(text: string): { sources: LegadoSourceRecord[]; errors: string[] } {
  let data: unknown;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch (error) { return { sources: [], errors: [error instanceof Error ? error.message : 'JSON 格式错误'] }; }
  const items = Array.isArray(data) ? data : [data];
  const sources: LegadoSourceRecord[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  items.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`第 ${index + 1} 项不是 JSON 对象`); return;
    }
    const raw = entry as Record<string, unknown>;
    const name = String(raw.bookSourceName || '').trim();
    const url = String(raw.bookSourceUrl || '').trim();
    let parsed: URL | null = null;
    try { parsed = new URL(url); } catch { /* reported below */ }
    if (!name || !parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      errors.push(`第 ${index + 1} 项缺少有效的书源名称或 HTTP(S) 地址`); return;
    }
    const identity = `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/$/, '').toLowerCase()}`;
    if (seen.has(identity)) { errors.push(`${name}：与本批次中的书源地址重复，已跳过`); return; }
    seen.add(identity);
    const request = parseRequest(raw.searchUrl);
    sources.push({
      id: `legado-${identity}`.replace(/[^a-z0-9-]/gi, '-').slice(0, 80),
      name, url, enabled: raw.enabled !== false, raw, request,
      features: {
        search: featureList(raw.ruleSearch), detail: featureList(raw.ruleBookInfo),
        toc: featureList(raw.ruleToc), content: featureList(raw.ruleContent),
      },
    });
  });
  return { sources, errors };
}
