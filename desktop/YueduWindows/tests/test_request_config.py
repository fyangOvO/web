import json
from pathlib import Path

import pytest

from yuedu.request_config import (RequestConfigError, decode_response, parse_request_config,
                                  prepare_request, replace_variables)

SAMPLE = Path(__file__).parents[1] / "data" / "legado_real_sources.json"


def test_zhaishuyuan_post_gbk_request_from_real_fixture():
    source = json.loads(SAMPLE.read_text(encoding="utf-8"))[0]
    config = parse_request_config(source["searchUrl"])
    req = prepare_request(config, base_url=source["bookSourceUrl"], variables={"key": "三体", "page": 2})
    assert req.method == "POST"
    assert req.url == "https://www.zhaishuyuan.com/search/"
    assert req.charset == "gbk"
    assert req.body.decode("gbk") == "key=三体&page=2"


def test_preserves_headers_body_and_parses_stringified_headers():
    config = parse_request_config('/query,{' + json.dumps({
        "method": "POST", "charset": "utf-8", "headers": json.dumps({"X-Test": "{{keyword}}"}),
        "body": "q={{key}}&page={{page}}",
    }) + '}')
    req = prepare_request(config, base_url="https://example.test", variables={"key": "A B", "page": 3})
    assert req.headers == {"X-Test": "A B"}
    assert req.body == b"q=A B&page=3"


def test_get_templates_quote_values_and_keep_unknown_placeholders():
    config = parse_request_config('/search?q={{key}}&p={{page}}')
    req = prepare_request(config, base_url="https://example.test", variables={"key": "A B", "page": 1})
    assert req.url == "https://example.test/search?q=A%20B&p=1"
    assert replace_variables("{{custom}}", {}) == "{{custom}}"


def test_invalid_method_and_malformed_request_options_are_explicit():
    with pytest.raises(RequestConfigError, match="invalid request options"):
        parse_request_config('/x,{"method":')
    with pytest.raises(RequestConfigError, match="only GET and POST"):
        parse_request_config('/x,{"method":"PUT"}')


def test_response_decode_explicit_gbk_and_auto_fallback():
    text = "中文字符"
    encoded = text.encode("gbk")
    assert decode_response(encoded, "gbk")[0] == text
    assert decode_response(encoded, "auto")[0] == text
