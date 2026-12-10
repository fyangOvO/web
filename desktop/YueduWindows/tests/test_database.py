"""SQLite 持久化测试：书源增删改查、重启不丢失、其他表结构存在。"""

import json
import sqlite3

from yuedu.database import Database
from yuedu.models import BookSource
from yuedu.source_io import compute_fingerprint, import_sources


def make_source(name="测试源", url="https://example.com"):
    raw = {
        "bookSourceName": name,
        "bookSourceUrl": url,
        "bookSourceType": 0,
        "ruleSearch": {"bookList": ".list"},
        "unknownKept": "keep-me",
    }
    source = BookSource(raw=raw)
    source.fingerprint = compute_fingerprint(source)
    return source


def test_schema_tables_created(tmp_path):
    db = Database(tmp_path / "test.db")
    names = {r["name"] for r in db.conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'"
    ).fetchall()}
    expected = {
        "book_sources", "books", "chapters", "bookshelf",
        "reading_history", "reading_progress", "request_cache",
    }
    assert expected.issubset(names)
    db.close()


def test_upsert_and_persist(tmp_path):
    path = tmp_path / "test.db"
    source = make_source()

    db = Database(path)
    assert db.upsert_source(source, now=1000) is True
    assert len(db.list_sources()) == 1
    db.close()

    # 模拟重启：新建 Database 实例打开同一文件
    db2 = Database(path)
    records = db2.list_sources()
    assert len(records) == 1
    assert records[0]["name"] == "测试源"
    restored = db2.source_to_book_source(records[0])
    assert restored.raw["unknownKept"] == "keep-me"
    assert restored.raw["ruleSearch"] == {"bookList": ".list"}
    db2.close()


def test_upsert_updates_not_duplicates(tmp_path):
    db = Database(tmp_path / "test.db")
    source = make_source("原名")
    assert db.upsert_source(source, now=1000) is True

    source2 = make_source("新名")
    assert db.upsert_source(source2, now=2000) is False
    assert len(db.list_sources()) == 1
    assert db.list_sources()[0]["name"] == "新名"
    db.close()


def test_enable_disable_delete(tmp_path):
    db = Database(tmp_path / "test.db")
    source = make_source()
    db.upsert_source(source, now=1000)

    assert len(db.list_sources(enabled_only=True)) == 1
    assert db.set_source_enabled(source.fingerprint, False) is True
    assert len(db.list_sources(enabled_only=True)) == 0
    assert db.delete_source(source.fingerprint) is True
    assert db.list_sources() == []
    db.close()


def test_import_to_db_roundtrip(tmp_path):
    text = json.dumps([
        {"bookSourceName": "A", "bookSourceUrl": "https://a.com"},
        {"bookSourceName": "B", "bookSourceUrl": "https://b.com"},
    ], ensure_ascii=False)
    valid, _ = import_sources(text)

    db = Database(tmp_path / "test.db")
    for s in valid:
        db.upsert_source(s, now=1000)
    assert len(db.list_sources()) == 2
    db.close()
