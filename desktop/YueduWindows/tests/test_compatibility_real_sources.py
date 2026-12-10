"""Compatibility checks against the user's supplied Legado source bundle."""
import json
from pathlib import Path

from yuedu.compatibility import inspect_file, split_search_request, build_report

SAMPLE = Path(__file__).parents[1] / "data" / "legado_real_sources.json"


def test_real_bundle_imports_and_preserves_all_sources():
    raw = json.loads(SAMPLE.read_text(encoding="utf-8"))
    inspected = inspect_file(SAMPLE)
    assert len(raw) == len(inspected) == 30
    assert raw[0]["bookSourceName"] == "🎉 斋书苑𖤓"
    assert raw[0]["ruleToc"]["chapterList"].startswith("<js>")


def test_zhaishuyuan_post_gbk_request_is_extracted():
    source = json.loads(SAMPLE.read_text(encoding="utf-8"))[0]
    request = split_search_request(source["searchUrl"])
    assert request["url"] == "/search/"
    assert request["method"] == "POST"
    assert request["charset"] == "gbk"
    assert request["body"] == "key={{key}}&page={{page}}"


def test_report_discloses_js_boundary_and_every_source():
    report = build_report(inspect_file(SAMPLE))
    assert "未执行书源 JavaScript" in report
    assert "🎉 斋书苑𖤓" in report
    assert "🎉 无弹窗小说网𖤓" in report
