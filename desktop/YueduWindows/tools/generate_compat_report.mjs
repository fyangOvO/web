import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const input = resolve(process.argv[2] || 'data/legado_real_sources.json');
const output = resolve(process.argv[3] || 'COMPATIBILITY_REPORT.md');
const sources = JSON.parse(await readFile(input, 'utf8'));
if (!Array.isArray(sources)) throw new Error('Expected a JSON array of sources');
const searchRequest = (value = '') => {
  const i = value.indexOf(',{');
  if (i < 0) return { url: value, method: 'GET', charset: 'auto', body: '' };
  const url = value.slice(0, i).trim();
  try {
    const opts = JSON.parse(value.slice(i + 1));
    return { url, method: String(opts.method || 'GET').toUpperCase(), charset: String(opts.charset || 'auto').toLowerCase(), body: opts.body || '' };
  } catch (e) { return { url, method: 'INVALID', charset: 'invalid', body: '', error: e.message }; }
};
const deepText = x => typeof x === 'string' ? x : JSON.stringify(x ?? '');
const uses = (s, regex) => regex.test(deepText(s));
const rows = sources.map(s => {
  const req = searchRequest(s.searchUrl);
  const tocJS = uses(s.ruleToc, /<js>|@js:/i);
  const contentJS = uses(s.ruleContent, /<js>|@js:|webJs/i);
  const tocPaging = uses(s.ruleToc, /nextTocUrl|\{\{\s*page\s*\}\}|page=/i);
  const api = [...new Set([...deepText([s.ruleSearch,s.ruleBookInfo,s.ruleToc,s.ruleContent]).matchAll(/\b(?:java\.[\w]+|org\.jsoup(?:\.[\w]+)*)\b/g)].map(x => x[0]))];
  return { s, req, tocJS, contentJS, tocPaging, api };
});
const post = rows.filter(x=>x.req.method==='POST').length;
const gbk = rows.filter(x=>x.req.charset==='gbk').length;
const jsSources = rows.filter(x=>x.tocJS||x.contentJS||uses(x.s.ruleSearch,/<js>|@js:/i)||uses(x.s.ruleBookInfo,/<js>|@js:/i)).length;
const pages = rows.filter(x=>x.tocPaging).length;
const esc = s => String(s ?? '').replaceAll('|','\\|').replaceAll('\n',' ');
const lines = [
  '# Legado 书源静态兼容性报告','',
  `- 样本：用户提供的真实 JSON，共 ${sources.length} 个书源。`,
  '- 分析方式：静态读取配置；未访问来源网站，未执行书源 JavaScript。','',
  '## 已支持','',
  '- JSON 对象／数组导入、必填字段校验、重复源识别，以及原始 JSON 字段保存和导出（现有 source_io.py / database.py）。','',
  '## 部分支持','',
  `- 已实现请求配置拆解和请求对象构造：样本中 POST ${post}/${sources.length}，显式 GBK ${gbk}/${sources.length}；保留 body／headers，支持 key／keyword／page 替换及 GBK／UTF-8 解码函数。没有联网发送请求。`,
  '- 搜索、详情、目录、正文规则可保存在原始 JSON；规则仅静态分类，尚无执行器。',
  `- 目录分页特征：${pages}/${sources.length} 个配置出现分页字段或 page 参数；尚未实现自动续页。`,
  '- CSS、XPath、JSONPath、正则、替换与模板字段目前只可静态识别，运行时解析尚未实现。','',
  '## 尚未支持','',
  '- 受控 GET／POST 网络执行、重定向／响应大小策略及重试；请求对象可构造但尚未发送。',
  '- Legado 组合规则求值、CSS／XPath／JSONPath／正则提取、详情／目录／正文到模型的转换。',
  `- 安全 JavaScript 沙箱：样本中 ${jsSources} 个来源含 JS 特征，均未执行。`,
  '- 来源级在线验证；本报告没有验证当前域名、权限、页面结构或网络响应。','',
  '## 需要额外兼容 API','',
  '- Legado JS 运行时接口按样本可见：'+[...new Set(rows.flatMap(x=>x.api))].join(', ')+'.',
  '- 斋书苑目录脚本依赖 org.jsoup.Jsoup、java.ajax、baseUrl、Cookie history、POST 表单及 JSON 分页响应；这些步骤须拆成受限、可审计的适配器。',
  '- `webJs`、动态 JavaScript 和站点特有接口无法只靠通用 CSS／XPath 解析器实现。','',
  '## 逐来源检查','',
  '| 书源 | 请求 | 搜索规则字段 | 详情规则 | 目录规则 | 正文规则 | 判定 |',
  '|---|---|---:|---|---|---|---|',
  ...rows.map(({s,req,tocJS,contentJS,tocPaging}) => `| ${esc(s.bookSourceName)} | ${req.method} / ${req.charset}${req.error?'（配置错误）':''} | ${Object.keys(s.ruleSearch||{}).length} | ${Object.keys(s.ruleBookInfo||{}).length?'已保存，未执行':'空/未配置'} | ${Object.keys(s.ruleToc||{}).length?'已保存，未执行':''}${tocJS?'（JS）':''}${tocPaging?'（分页特征）':''} | ${Object.keys(s.ruleContent||{}).length?'已保存，未执行':''}${contentJS?'（JS）':''} | 部分支持 |`)
];
await writeFile(output, lines.join('\n')+'\n', 'utf8');
console.log(`Generated ${output}: ${sources.length} sources, POST=${post}, GBK=${gbk}, JS=${jsSources}`);
