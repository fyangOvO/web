import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const file = new URL('../data/legado_real_sources.json', import.meta.url);
const sources = JSON.parse(await readFile(file, 'utf8'));
assert.equal(sources.length, 30, 'real uploaded source count');
const zhai = sources.find(x => x.bookSourceName.includes('斋书苑'));
assert.ok(zhai, '斋书苑 entry exists');
const comma = zhai.searchUrl.indexOf(',{');
assert.ok(comma > 0, 'searchUrl contains embedded request JSON');
const request = JSON.parse(zhai.searchUrl.slice(comma + 1));
assert.equal(zhai.searchUrl.slice(0, comma), '/search/');
assert.equal(request.method, 'POST');
assert.equal(request.charset, 'gbk');
assert.equal(request.body, 'key={{key}}&page={{page}}');
assert.match(zhai.ruleToc.chapterList, /<js>[\s\S]*java\.ajax[\s\S]*@css:#readerlist a/);
assert.equal(zhai.ruleContent.webJs, "getDecode();$('#content').html();");
assert.ok(sources.every(x => x.bookSourceName && x.bookSourceUrl), 'required metadata present');
console.log('PASS: 30 real sources imported; Zhai POST/GBK/body/template/JS/Toc/content signatures verified.');
