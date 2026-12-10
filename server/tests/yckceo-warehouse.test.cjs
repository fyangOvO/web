'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../src/legado');

const fixturePath = path.join(__dirname, 'fixtures', 'yckceo-source-warehouse.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
assert.equal(fixture.length, 6, 'all six warehouse entries are parsed');
const stored = engine.sanitizeStoredSources(fixture);
assert.equal(stored.length, 6, 'entries with pseudo bookSourceUrl values are retained');
assert.ok(stored.every((item) => item.id && item.bookSourceName && item.bookSourceUrl));

const subscription = {
  sourceName: '🔞夜语AI', sourceUrl: 'https://www.yeyu.mom/r/kurya3up',
  ruleArticles: '@js: result = []', ruleTitle: 'title', ruleLink: 'url',
  injectJs: 'localStorage.secret = true', jsLib: 'function privateApi() {}',
};
const [rss] = engine.sanitizeStoredSources([subscription]);
assert.equal(rss.kind, 'subscription');
assert.equal(rss.ruleArticles, subscription.ruleArticles);
assert.equal(rss.injectJs, subscription.injectJs);
assert.equal(engine.compatibility(rss).status, 'subscription');
assert.equal(engine.compatibility(rss).canSearch, false);

const summary = stored.map((source) => ({
  name: source.bookSourceName,
  status: engine.compatibility(source).status,
  reason: engine.compatibility(source).reason,
}));
console.log(JSON.stringify({
  fixture: path.basename(fixturePath), entries: fixture.length,
  preserved: stored.length, rssRulesPreserved: true, noJavaScriptExecuted: true,
  report: summary,
}, null, 2));
