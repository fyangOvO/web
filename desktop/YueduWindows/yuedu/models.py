"""书源数据模型。

只描述 Legado 3.x 书源 JSON 的「配置字段结构」，用于导入校验、去重与导出。
本模块不解析、不执行 ruleSearch / ruleToc / ruleContent 等抓取规则，
也不发起任何网络请求——这些字段只作为字符串被原样保留。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

# Legado 3.x 常见字段。分为：必要字段、常用可选字段、规则字段（只保留不执行）。
REQUIRED_FIELDS = ("bookSourceUrl", "bookSourceName")

OPTIONAL_FIELDS = (
    "bookSourceGroup",
    "bookSourceType",
    "customOrder",
    "enabled",
    "enabledExplore",
    "header",
    "searchUrl",
    "exploreUrl",
    "concurrentRate",
    "retry",
    "timeout",
    "waitTime",
    "jsLib",
    "loginUrl",
    "loginUi",
    "loginCheckJs",
    "bookSourceComment",
    "respondTime",
    "weight",
)

# 规则字段一律当作不透明字符串对待，绝不在这里解释或执行
RULE_FIELDS = (
    "ruleSearch",
    "ruleExplore",
    "ruleBookInfo",
    "ruleToc",
    "ruleContent",
    "ruleReview",
    "ruleKind",
    "ruleWord",
    "rssContent",
)

KNOWN_FIELDS = set(REQUIRED_FIELDS) | set(OPTIONAL_FIELDS) | set(RULE_FIELDS)

# 指纹前缀，便于在数据库里区分书源记录
BOOK_SOURCE_FINGERPRINT_PREFIX = "src-"


@dataclass
class SourceIssue:
    """一条校验问题。"""

    level: str          # 'error' 或 'warning'
    field: str
    message: str

    def __str__(self) -> str:
        return f"[{self.level}] {self.field}: {self.message}"


@dataclass
class ValidationResult:
    """单个书源的校验结果。"""

    index: int
    source: Optional["BookSource"] = None
    issues: List[SourceIssue] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return self.source is not None and not any(i.level == "error" for i in self.issues)

    @property
    def errors(self) -> List[SourceIssue]:
        return [i for i in self.issues if i.level == "error"]

    @property
    def warnings(self) -> List[SourceIssue]:
        return [i for i in self.issues if i.level == "warning"]


@dataclass
class BookSource:
    """一个书源配置。raw 保存原始 JSON 的全部字段（含未知字段），不丢失信息。"""

    raw: Dict[str, Any]
    fingerprint: str = ""

    @property
    def name(self) -> str:
        return str(self.raw.get("bookSourceName", "") or "").strip()

    @property
    def url(self) -> str:
        return str(self.raw.get("bookSourceUrl", "") or "").strip()

    @property
    def group(self) -> str:
        return str(self.raw.get("bookSourceGroup", "") or "").strip()

    @property
    def source_type(self) -> Any:
        return self.raw.get("bookSourceType", 0)

    @property
    def enabled(self) -> bool:
        value = self.raw.get("enabled", True)
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return bool(value)
        return str(value).strip().lower() in ("true", "1", "yes")

    @property
    def unknown_fields(self) -> Dict[str, Any]:
        """未识别字段——导入导出时必须保留。"""
        return {k: v for k, v in self.raw.items() if k not in KNOWN_FIELDS}

    def to_json(self) -> Dict[str, Any]:
        """导出为原始配置：返回浅拷贝，字段顺序与内容不变。"""
        return dict(self.raw)
