"""书源 JSON 的导入、校验与去重。

支持：
- 单个 JSON 对象 / JSON 数组批量导入
- 格式错误检测（JSON 语法、非对象、必填字段缺失）
- 重复检测（按 bookSourceUrl，忽略协议与末尾斜杠差异）
- 保留原始配置与未知字段

安全边界：本模块只处理 JSON 文本，不访问网络、不解释规则、不执行 JS。
"""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Dict, List, Tuple
from urllib.parse import urlsplit

from .models import BOOK_SOURCE_FINGERPRINT_PREFIX, BookSource, SourceIssue, ValidationResult


def normalize_url(url: str) -> str:
    """归一化书源地址用于去重：去掉协议、www、末尾斜杠、统一小写。"""
    value = (url or "").strip().lower()
    try:
        parts = urlsplit(value if "://" in value else "http://" + value)
        host = parts.netloc
        if host.startswith("www."):
            host = host[4:]
        path = parts.path.rstrip("/")
        return f"{host}{path}"
    except ValueError:
        return value.rstrip("/")


def compute_fingerprint(source: "BookSource") -> str:
    """稳定指纹：基于归一化的 bookSourceUrl。"""
    normalized = normalize_url(source.url)
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]
    return f"{BOOK_SOURCE_FINGERPRINT_PREFIX}{digest}"


def parse_json(text: str) -> Tuple[List[Dict[str, Any]], List[SourceIssue]]:
    """解析 JSON 文本，返回 (对象列表, 全局错误)。

    接受：单个对象 {...} 或数组 [...]。数组中的非对象元素会记录为 error 并跳过。
    """
    issues: List[SourceIssue] = []
    if not text or not text.strip():
        return [], [SourceIssue("error", "json", "输入为空，请粘贴书源 JSON")]

    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        line, col = exc.lineno, exc.colno
        return [], [SourceIssue("error", "json", f"JSON 语法错误（第 {line} 行第 {col} 列）：{exc.msg}")]

    if isinstance(data, dict):
        items = [data]
    elif isinstance(data, list):
        items = data
    else:
        return [], [SourceIssue("error", "json", f"顶层必须是对象或数组，实际为 {type(data).__name__}")]

    objects: List[Dict[str, Any]] = []
    for i, item in enumerate(items):
        if isinstance(item, dict):
            objects.append(item)
        else:
            issues.append(SourceIssue("error", f"[{i}]", f"数组第 {i} 项不是对象，已跳过"))
    return objects, issues


def validate_source(raw: Dict[str, Any], index: int) -> ValidationResult:
    """校验单个书源对象；错误时 source 为 None。"""
    issues: List[SourceIssue] = []

    name = str(raw.get("bookSourceName", "") or "").strip()
    url = str(raw.get("bookSourceUrl", "") or "").strip()

    if not name:
        issues.append(SourceIssue("error", "bookSourceName", "缺少必填字段或为空"))
    elif len(name) > 60:
        issues.append(SourceIssue("warning", "bookSourceName", "名称超过 60 字符，界面可能截断"))

    if not url:
        issues.append(SourceIssue("error", "bookSourceUrl", "缺少必填字段或为空"))
    elif not re.match(r"^https?://", url, re.IGNORECASE):
        issues.append(SourceIssue("error", "bookSourceUrl", "地址必须以 http:// 或 https:// 开头"))

    source_type = raw.get("bookSourceType", 0)
    if not isinstance(source_type, (int, str)):
        issues.append(SourceIssue("warning", "bookSourceType", "类型应为数字或字符串，已原样保留"))

    # 只统计规则字段是否存在，不解析其内容
    rule_like = [k for k in raw if k.startswith("rule")]
    if not rule_like:
        issues.append(SourceIssue("warning", "rule*", "未发现任何 rule 字段，该配置可能无法用于搜索"))

    if not name or not url or not re.match(r"^https?://", url, re.IGNORECASE):
        return ValidationResult(index=index, source=None, issues=issues)

    source = BookSource(raw=dict(raw))
    source.fingerprint = compute_fingerprint(source)
    return ValidationResult(index=index, source=source, issues=issues)


def import_sources(text: str) -> Tuple[List[BookSource], List[ValidationResult]]:
    """导入入口：解析 + 逐条校验（不去重）。

    返回 (有效书源列表, 全部校验结果)。调用方再决定是否落库。
    """
    items, parse_issues = parse_json(text)
    results: List[ValidationResult] = []

    for global_issue in parse_issues:
        results.append(ValidationResult(index=-1, source=None, issues=[global_issue]))

    for i, raw in enumerate(items):
        results.append(validate_source(raw, i))

    valid = [r.source for r in results if r.source is not None]
    return valid, results


def find_duplicates(sources: List[BookSource]) -> Dict[str, List[BookSource]]:
    """按指纹分组，返回出现次数 > 1 的重复组。"""
    groups: Dict[str, List[BookSource]] = {}
    for source in sources:
        groups.setdefault(source.fingerprint, []).append(source)
    return {fp: group for fp, group in groups.items() if len(group) > 1}


def deduplicate(sources: List[BookSource]) -> Tuple[List[BookSource], int]:
    """去重：保留首次出现的书源，返回 (去重后列表, 移除数量)。"""
    seen: set[str] = set()
    kept: List[BookSource] = []
    removed = 0
    for source in sources:
        if source.fingerprint in seen:
            removed += 1
            continue
        seen.add(source.fingerprint)
        kept.append(source)
    return kept, removed


def export_sources(sources: List[BookSource]) -> str:
    """导出为 JSON 数组字符串，保留所有原始字段与未知字段。"""
    return json.dumps([s.to_json() for s in sources], ensure_ascii=False, indent=2)
