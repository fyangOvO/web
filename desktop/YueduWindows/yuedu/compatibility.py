"""Static compatibility inspection for imported Legado JSON sources.

This module never makes network requests and never executes source JavaScript.
It reports syntax/features present in the user's real source file.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

RULE_SECTIONS = ("ruleSearch", "ruleBookInfo", "ruleToc", "ruleContent", "ruleExplore")
PREFIX_RE = re.compile(r"@(css|xpath|json|js)\s*:", re.I)
PLACEHOLDER_RE = re.compile(r"\{\{\s*([\w.-]+)\s*\}\}")


def split_search_request(value: str) -> dict[str, Any]:
    """Split Legado's `path,{ JSON request options }` syntax without executing it."""
    text = str(value or "").strip()
    start = text.find(",{\n")
    if start < 0:
        start = text.find(",{\r\n")
    if start < 0:
        # Also accept a compact JSON object after the first comma.
        comma = text.find(",{")
        start = comma if comma >= 0 else -1
    if start < 0:
        return {"url": text, "method": "GET", "charset": "auto", "headers": {}, "body": "", "parse_error": ""}
    url = text[:start].strip()
    raw = text[start + 1:].strip()
    try:
        options = json.loads(raw)
        if not isinstance(options, dict):
            raise ValueError("request options must be a JSON object")
    except (json.JSONDecodeError, ValueError) as exc:
        return {"url": url, "method": "GET", "charset": "auto", "headers": {}, "body": "", "parse_error": str(exc)}
    return {
        "url": url,
        "method": str(options.get("method", "GET")).upper(),
        "charset": str(options.get("charset", "auto")).lower(),
        "headers": options.get("headers", {}),
        "body": options.get("body", ""),
        "options": options,
        "parse_error": "",
    }


def inspect_rule(value: Any) -> dict[str, Any]:
    text = value if isinstance(value, str) else ""
    prefixes = sorted({m.group(1).lower() for m in PREFIX_RE.finditer(text)})
    apis = sorted(set(re.findall(r"\b(?:java\.(?:ajax|get|put)|org\.jsoup|baseUrl|result|title)\b", text)))
    placeholders = sorted(set(PLACEHOLDER_RE.findall(text)))
    return {
        "prefixes": prefixes,
        "regex": bool(re.search(r"##.*?##", text, re.S) or re.search(r"/[^^\n]+/[gimuy]*", text)),
        "legado_apis": apis,
        "placeholders": placeholders,
        "has_js_block": "<js>" in text.lower(),
    }


def inspect_source(source: dict[str, Any]) -> dict[str, Any]:
    search = split_search_request(source.get("searchUrl", ""))
    sections: dict[str, dict[str, Any]] = {}
    for section in RULE_SECTIONS:
        raw = source.get(section, {})
        fields = raw if isinstance(raw, dict) else {}
        sections[section] = {key: inspect_rule(value) for key, value in fields.items() if value not in (None, "")}
    toc_blob = json.dumps(source.get("ruleToc", {}), ensure_ascii=False)
    search_text = json.dumps(source.get("ruleSearch", {}), ensure_ascii=False)
    content_text = json.dumps(source.get("ruleContent", {}), ensure_ascii=False)
    return {
        "name": source.get("bookSourceName", "(unnamed)"),
        "url": source.get("bookSourceUrl", ""),
        "search": search,
        "sections": sections,
        "uses_toc_pagination": bool(re.search(r"nextTocUrl|{{\s*page\s*}}|page=", toc_blob, re.I)),
        "uses_content_pagination": bool(re.search(r"nextContentUrl|{{\s*page\s*}}", content_text, re.I)),
        "uses_search_pagination": bool(re.search(r"{{\s*page\s*}}", search_text, re.I) or "page" in PLACEHOLDER_RE.findall(source.get("searchUrl", ""))),
        "valid_required_fields": bool(source.get("bookSourceName") and source.get("bookSourceUrl")),
    }


def inspect_file(path: str | Path) -> list[dict[str, Any]]:
    data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if not isinstance(data, list):
        raise ValueError("expected top-level JSON array")
    return [inspect_source(x) for x in data if isinstance(x, dict)]


def build_report(results: list[dict[str, Any]]) -> str:
    total = len(results)
    post = sum(r["search"]["method"] == "POST" for r in results)
    gbk = sum(r["search"]["charset"] == "gbk" for r in results)
    js = sum(any(x["has_js_block"] or "js" in x["prefixes"] for fields in r["sections"].values() for x in fields.values()) for r in results)
    toc_pages = sum(r["uses_toc_pagination"] for r in results)
    lines = ["# Legado 书源静态兼容性报告", "", f"- 样本：用户提供的真实 JSON，{total} 个书源。", "- 方法：静态 JSON／规则特征分析；未访问来源网站，未执行书源 JavaScript。", "", "## 已支持", "", "- JSON 数组读取与原始配置保留（由现有 `source_io.py` 实现）。", "- 必填字段与重复源校验（由现有 `source_io.py` 实现）。", "", "## 部分支持", "", f"- 搜索请求配置可静态拆解；样本中 POST {post}/{total}，GBK {gbk}/{total}。", "- CSS、XPath、JSONPath、正则、替换、编码与模板变量：可识别部分特征，运行时尚未实现。", f"- 目录分页：检测到相关配置 {toc_pages}/{total}；动态请求及规则尚未执行。", "", "## 尚未支持", "", "- 网络请求执行、GBK 解码、搜索结果／详情／目录／正文的规则解析。", "- Legado 组合规则语法、正则捕获组变量传递、分页续取和规则错误定位。", f"- JavaScript 规则沙箱：样本中 {js} 个书源含 JS 特征；当前一律不执行。", "", "## 需要额外兼容 API", "", "- `java.ajax`、`java.get`、`java.put`、`org.jsoup.Jsoup`、`baseUrl`、`result`、`title` 等 Legado 运行时接口。", "- 斋书苑目录规则还使用带 Cookie／表单 POST 的内嵌 JS 循环取页；其请求行为需在授权确认和安全策略后单独适配。", "", "## 逐书源摘要", "", "| 书源 | 搜索方式/编码 | 详情规则 | 目录 JS/分页 | 正文 JS |", "|---|---|---|---|---|"]
    for r in results:
        toc = r["sections"].get("ruleToc", {}).values()
        content = r["sections"].get("ruleContent", {}).values()
        toc_js = any(x["has_js_block"] or "js" in x["prefixes"] for x in toc)
        content_js = any(x["has_js_block"] or "js" in x["prefixes"] for x in content)
        lines.append(f"| {r['name']} | {r['search']['method']} / {r['search']['charset']} | {'有' if r['sections'].get('ruleBookInfo') else '無'} | {'JS' if toc_js else '無'} / {'有' if r['uses_toc_pagination'] else '無'} | {'有' if content_js else '無'} |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_json")
    parser.add_argument("-o", "--output", default="COMPATIBILITY_REPORT.md")
    args = parser.parse_args()
    report = build_report(inspect_file(args.source_json))
    Path(args.output).write_text(report, encoding="utf-8")
    print(f"报告已写入 {args.output}")
