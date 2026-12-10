"""书源导入 / 校验 / 去重 / 导出 测试。"""

import json

import pytest

from yuedu.models import BookSource
from yuedu.source_io import (
    compute_fingerprint,
    deduplicate,
    export_sources,
    find_duplicates,
    import_sources,
    normalize_url,
    parse_json,
)


def sample_source(name="测试源", url="https://example.com", **extra):
    data = {"bookSourceName": name, "bookSourceUrl": url, "bookSourceType": 0}
    data.update(extra)
    return data


class TestParseJson:
    def test_empty_input(self):
        items, issues = parse_json("")
        assert items == []
        assert issues and issues[0].level == "error"

    def test_bad_syntax(self):
        items, issues = parse_json("{ bad json")
        assert items == []
        assert "JSON 语法错误" in issues[0].message

    def test_single_object(self):
        items, issues = parse_json(json.dumps(sample_source()))
        assert len(items) == 1
        assert issues == []

    def test_array(self):
        items, issues = parse_json(json.dumps([sample_source("A"), sample_source("B")]))
        assert len(items) == 2
        assert issues == []

    def test_array_with_non_object(self):
        payload = json.dumps([sample_source(), 123, "text"])
        items, issues = parse_json(payload)
        assert len(items) == 1
        assert len(issues) == 2
        assert all(i.level == "error" for i in issues)

    def test_top_level_scalar(self):
        items, issues = parse_json("42")
        assert items == []
        assert "对象或数组" in issues[0].message


class TestValidateSource:
    def test_valid_source(self):
        valid, results = import_sources(json.dumps(sample_source()))
        assert len(valid) == 1
        assert results[0].ok

    def test_missing_name(self):
        raw = {"bookSourceUrl": "https://example.com"}
        valid, results = import_sources(json.dumps(raw))
        assert valid == []
        assert any(i.field == "bookSourceName" and i.level == "error" for i in results[0].issues)

    def test_missing_url(self):
        raw = {"bookSourceName": "x"}
        valid, results = import_sources(json.dumps(raw))
        assert valid == []
        assert any(i.field == "bookSourceUrl" for i in results[0].issues)

    def test_bad_url_protocol(self):
        raw = sample_source(url="ftp://example.com")
        valid, results = import_sources(json.dumps(raw))
        assert valid == []
        assert any("http://" in i.message for i in results[0].errors)

    def test_warning_for_no_rules(self):
        valid, results = import_sources(json.dumps(sample_source()))
        assert results[0].ok
        assert any(i.level == "warning" and i.field == "rule*" for i in results[0].issues)

    def test_unknown_fields_preserved(self):
        raw = sample_source(weirdCustomField={"a": [1, 2]}, another=42)
        valid, _ = import_sources(json.dumps(raw))
        assert valid[0].raw["weirdCustomField"] == {"a": [1, 2]}
        assert valid[0].raw["another"] == 42
        assert "weirdCustomField" in valid[0].unknown_fields

    def test_rules_kept_verbatim(self):
        rule = {"bookList": ".list li", "name": "a@text", "author": "b@text"}
        raw = sample_source(ruleSearch=rule)
        valid, _ = import_sources(json.dumps(raw))
        assert valid[0].raw["ruleSearch"] == rule


class TestDuplicates:
    def test_normalize_url(self):
        assert normalize_url("https://www.Example.com/books/") == "example.com/books"
        assert normalize_url("http://example.com/books") == "example.com/books"

    def test_fingerprint_stable(self):
        a = BookSource(sample_source(url="https://www.example.com/a/"))
        b = BookSource(sample_source(url="http://example.com/a"))
        assert compute_fingerprint(a) == compute_fingerprint(b)

    def test_find_duplicates(self):
        sources = [
            BookSource(sample_source("A", "https://example.com/")),
            BookSource(sample_source("B", "http://www.example.com")),
            BookSource(sample_source("C", "https://other.com")),
        ]
        for s in sources:
            s.fingerprint = compute_fingerprint(s)
        dup = find_duplicates(sources)
        assert len(dup) == 1
        assert len(next(iter(dup.values()))) == 2

    def test_deduplicate_keeps_first(self):
        sources = [
            BookSource(sample_source("A", "https://example.com/")),
            BookSource(sample_source("B", "http://www.example.com")),
        ]
        for s in sources:
            s.fingerprint = compute_fingerprint(s)
        kept, removed = deduplicate(sources)
        assert len(kept) == 1
        assert removed == 1
        assert kept[0].name == "A"


class TestExport:
    def test_export_roundtrip(self):
        raw = sample_source(ruleContent={"content": "div@text"}, customFlag=True)
        valid, _ = import_sources(json.dumps(raw))
        text = export_sources(valid)
        restored = json.loads(text)
        assert restored[0] == raw
