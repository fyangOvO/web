"""Legado request configuration parsing and deterministic request preparation.

No HTTP is performed here. Imported source data remains untrusted; callers must
apply their network policy before sending a PreparedRequest.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Mapping
from urllib.parse import quote, urljoin

_PLACEHOLDER = re.compile(r"\{\{\s*([\w.-]+)\s*\}\}")
_MAX_CONFIG = 128_000


class RequestConfigError(ValueError):
    """Malformed or unsupported Legado request configuration."""


@dataclass(frozen=True)
class RequestConfig:
    url: str
    method: str = "GET"
    charset: str = "auto"
    headers: Mapping[str, str] | str = None  # type: ignore[assignment]
    body: Any = ""
    options: Mapping[str, Any] = None  # type: ignore[assignment]


@dataclass(frozen=True)
class PreparedRequest:
    url: str
    method: str
    headers: dict[str, str]
    body: bytes | None
    charset: str
    timeout: float


def parse_request_config(value: str) -> RequestConfig:
    """Parse `url,{ JSON options }`, respecting braces inside JSON strings."""
    if not isinstance(value, str) or not value.strip():
        raise RequestConfigError("searchUrl is empty")
    if len(value) > _MAX_CONFIG:
        raise RequestConfigError(f"request configuration exceeds {_MAX_CONFIG} characters")
    text = value.strip()
    comma = text.find(",{")
    if comma < 0:
        return RequestConfig(url=text, options={})
    url = text[:comma].strip()
    json_text = text[comma + 1:].strip()
    try:
        options = json.loads(json_text)
    except json.JSONDecodeError as exc:
        raise RequestConfigError(f"invalid request options JSON at line {exc.lineno}, column {exc.colno}: {exc.msg}") from exc
    if not isinstance(options, dict):
        raise RequestConfigError("request options after URL must be a JSON object")
    method = str(options.get("method", "GET")).strip().upper()
    if method not in {"GET", "POST"}:
        raise RequestConfigError(f"unsupported method {method!r}; only GET and POST are enabled")
    headers = options.get("headers", {})
    if isinstance(headers, str):
        try:
            headers = json.loads(headers)
        except json.JSONDecodeError as exc:
            raise RequestConfigError(f"headers must be a JSON object: {exc.msg}") from exc
    if not isinstance(headers, dict):
        raise RequestConfigError("headers must be a JSON object or JSON-encoded object")
    charset = str(options.get("charset", "auto") or "auto").strip().lower()
    if charset not in {"auto", "utf-8", "utf8", "gbk", "gb2312", "gb18030", "big5", "latin-1", "latin1"}:
        raise RequestConfigError(f"unsupported charset {charset!r}")
    return RequestConfig(url=url, method=method, charset=charset, headers=headers,
                         body=options.get("body", ""), options=options)


def replace_variables(value: str, variables: Mapping[str, Any], *, url_component: bool = False) -> str:
    """Replace known placeholders; keep unknown variables visible for diagnostics."""
    aliases = {"key": "key", "keyword": "key", "page": "page"}
    def replace(match: re.Match[str]) -> str:
        name = match.group(1)
        lookup = aliases.get(name.lower(), name)
        if lookup not in variables:
            return match.group(0)
        result = str(variables[lookup])
        return quote(result, safe="") if url_component else result
    return _PLACEHOLDER.sub(replace, str(value))


def prepare_request(config: RequestConfig, *, base_url: str, variables: Mapping[str, Any], timeout: float = 12.0) -> PreparedRequest:
    """Resolve URL/body templates while preserving original method and headers."""
    if not 0 < timeout <= 60:
        raise RequestConfigError("timeout must be greater than 0 and at most 60 seconds")
    template_url = replace_variables(config.url, variables, url_component=True)
    url = urljoin(base_url.rstrip("/") + "/", template_url)
    if not url.startswith(("http://", "https://")):
        raise RequestConfigError("resolved URL must use http or https")
    headers = {str(k): replace_variables(str(v), variables) for k, v in dict(config.headers or {}).items()}
    body = config.body
    if body in (None, ""):
        encoded_body = None
    elif isinstance(body, (dict, list)):
        # JSON bodies stay JSON; templates inside string values are substituted recursively.
        def substitute(x: Any) -> Any:
            if isinstance(x, str): return replace_variables(x, variables)
            if isinstance(x, list): return [substitute(v) for v in x]
            if isinstance(x, dict): return {k: substitute(v) for k, v in x.items()}
            return x
        encoded_body = json.dumps(substitute(body), ensure_ascii=False).encode("utf-8")
        headers.setdefault("Content-Type", "application/json; charset=utf-8")
    else:
        body_text = replace_variables(str(body), variables)
        body_encoding = "gb18030" if config.charset in {"gbk", "gb2312", "gb18030"} else ("big5" if config.charset == "big5" else "utf-8")
        try:
            encoded_body = body_text.encode(body_encoding)
        except UnicodeEncodeError as exc:
            raise RequestConfigError(f"POST body cannot be encoded as {body_encoding}: {exc}") from exc
    return PreparedRequest(url=url, method=config.method, headers=headers, body=encoded_body,
                           charset=config.charset, timeout=float(timeout))


def decode_response(payload: bytes, charset: str = "auto", content_type: str = "") -> tuple[str, str]:
    """Decode bytes with an explicit charset first; auto mode uses headers then UTF-8/GB18030."""
    requested = (charset or "auto").lower()
    candidates: list[str] = []
    if requested != "auto": candidates.append(requested)
    else:
        match = re.search(r"charset\s*=\s*['\"]?([\w-]+)", content_type, re.I)
        if match: candidates.append(match.group(1))
        candidates.extend(["utf-8", "gb18030"])
    seen: set[str] = set()
    for encoding in candidates:
        if encoding in seen: continue
        seen.add(encoding)
        try: return payload.decode(encoding), encoding
        except (LookupError, UnicodeDecodeError): pass
    return payload.decode("utf-8", errors="replace"), "utf-8 (replacement fallback)"
