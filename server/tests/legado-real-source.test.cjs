const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../src/legado');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'YueduWindows', 'data', 'legado_real_sources.json'), 'utf8'));
const zhai = fixture.find((s) => String(s.bookSourceName).includes('斋书苑'));
assert.ok(zhai, 'the real user fixture includes ZhaiShuyuan');
const request = engine.requestConfig(zhai.searchUrl);
assert.equal(request.method, 'POST');
assert.equal(request.charset, 'gbk');
assert.equal(request.url, '/search/');
assert.equal(engine.replaceVars(request.body, { key: '三体', keyword: '三体', page: 2 }), 'key=三体&page=2');

const html = `<div id="sitembox"><dl><h3><a href="/book/42">星海漫游</a></h3><img class="lazyload" _src="/covers/42.jpg"><div class="book_des">一段简介</div><div class="book_other"><span>科幻</span><span>连载</span><span>中文</span><span>免费</span></div><p>作者：<span>林某</span></p><p>最新章节：<a>第十章</a></p><p>字数：<span>12万</span></p></dl></div>`;
const parsed = engine.parseSearchResults(zhai, html, 'https://www.zhaishuyuan.com/search/');
assert.equal(parsed.results.length, 1);
assert.equal(parsed.results[0].name, '星海漫游');
assert.equal(parsed.results[0].author, '林某');
assert.equal(parsed.results[0].bookUrl, 'https://www.zhaishuyuan.com/book/42');
assert.equal(parsed.results[0].coverUrl, 'https://www.zhaishuyuan.com/covers/42.jpg');
console.log('PASS: real ZhaiShuyuan POST/GBK config + sample-shaped CSS/regex search result parsing');
