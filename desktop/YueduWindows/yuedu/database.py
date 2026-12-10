"""SQLite 持久化层。

建立需求中的全部数据表，重启后不丢失。第一阶段实际使用 book_sources，
其余表（books / chapters / bookshelf / reading_history / reading_progress /
request_cache）先建好结构，供「本地文件阅读」等合规功能后续阶段使用。
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Dict, List, Optional

from .localbooks import ParsedBook
from .models import BookSource
from .source_io import compute_fingerprint

SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS book_sources (
    fingerprint   TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    url           TEXT NOT NULL,
    source_group  TEXT NOT NULL DEFAULT '',
    source_type   TEXT NOT NULL DEFAULT '0',
    enabled       INTEGER NOT NULL DEFAULT 1,
    raw_json      TEXT NOT NULL,
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
    id            TEXT PRIMARY KEY,
    title         TEXT NOT NULL,
    author        TEXT NOT NULL DEFAULT '',
    origin        TEXT NOT NULL DEFAULT 'local',   -- local / public_api
    file_path     TEXT NOT NULL DEFAULT '',
    cover         TEXT NOT NULL DEFAULT '',
    description   TEXT NOT NULL DEFAULT '',
    chapter_count INTEGER NOT NULL DEFAULT 0,
    created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
    book_id     TEXT NOT NULL,
    chapter_id  TEXT NOT NULL,
    seq         INTEGER NOT NULL DEFAULT 0,
    title       TEXT NOT NULL,
    content     TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (book_id, chapter_id),
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookshelf (
    book_id     TEXT PRIMARY KEY,
    added_at    INTEGER NOT NULL,
    last_read_at INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reading_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id     TEXT NOT NULL,
    chapter_id  TEXT NOT NULL,
    read_at     INTEGER NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reading_progress (
    book_id     TEXT PRIMARY KEY,
    chapter_id  TEXT NOT NULL,
    scroll_pct  REAL NOT NULL DEFAULT 0,
    updated_at  INTEGER NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS request_cache (
    cache_key   TEXT PRIMARY KEY,
    payload     TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_book_sources_enabled ON book_sources(enabled);
CREATE INDEX IF NOT EXISTS idx_chapters_book ON chapters(book_id, seq);
CREATE INDEX IF NOT EXISTS idx_history_book ON reading_history(book_id, read_at);
"""


class Database:
    """轻量级 SQLite 封装，线程内使用；每个实例持有独立连接。"""

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(self.path))
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(SCHEMA)
        self.conn.commit()

    def close(self) -> None:
        self.conn.close()

    # ---------- 书源 ----------

    def upsert_source(self, source: BookSource, now: int) -> bool:
        """新增或更新书源；返回 True 表示新增，False 表示更新。"""
        fingerprint = source.fingerprint or compute_fingerprint(source)
        existing = self.conn.execute(
            "SELECT fingerprint FROM book_sources WHERE fingerprint = ?", (fingerprint,)
        ).fetchone()
        if existing:
            self.conn.execute(
                """UPDATE book_sources
                   SET name=?, url=?, source_group=?, source_type=?, enabled=?, raw_json=?, updated_at=?
                   WHERE fingerprint=?""",
                (
                    source.name, source.url, source.group, str(source.source_type),
                    1 if source.enabled else 0,
                    json.dumps(source.to_json(), ensure_ascii=False), now, fingerprint,
                ),
            )
            return False
        self.conn.execute(
            """INSERT INTO book_sources
               (fingerprint, name, url, source_group, source_type, enabled, raw_json, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                fingerprint, source.name, source.url, source.group, str(source.source_type),
                1 if source.enabled else 0,
                json.dumps(source.to_json(), ensure_ascii=False), now, now,
            ),
        )
        self.conn.commit()
        return True

    def delete_source(self, fingerprint: str) -> bool:
        cur = self.conn.execute("DELETE FROM book_sources WHERE fingerprint = ?", (fingerprint,))
        self.conn.commit()
        return cur.rowcount > 0

    def set_source_enabled(self, fingerprint: str, enabled: bool) -> bool:
        cur = self.conn.execute(
            "UPDATE book_sources SET enabled=?, updated_at=? WHERE fingerprint=?",
            (1 if enabled else 0, _now(), fingerprint),
        )
        self.conn.commit()
        return cur.rowcount > 0

    def list_sources(self, enabled_only: bool = False) -> List[Dict]:
        sql = "SELECT * FROM book_sources"
        if enabled_only:
            sql += " WHERE enabled = 1"
        sql += " ORDER BY rowid DESC"
        return [dict(row) for row in self.conn.execute(sql).fetchall()]

    def get_source(self, fingerprint: str) -> Optional[Dict]:
        row = self.conn.execute(
            "SELECT * FROM book_sources WHERE fingerprint = ?", (fingerprint,)
        ).fetchone()
        return dict(row) if row else None

    def source_to_book_source(self, record: Dict) -> BookSource:
        """从数据库记录还原 BookSource（raw_json 原样保留）。"""
        raw = json.loads(record["raw_json"])
        source = BookSource(raw=raw, fingerprint=record["fingerprint"])
        return source

    # ---------- 本地书 ----------

    def upsert_book(self, book: ParsedBook, now: int) -> None:
        """新增或覆盖一本本地书。重新导入同一文件时章节会被整体替换。"""
        self.conn.execute(
            """INSERT INTO books
               (id, title, author, origin, file_path, cover, description, chapter_count, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 title=excluded.title, author=excluded.author, origin=excluded.origin,
                 file_path=excluded.file_path, cover=excluded.cover,
                 description=excluded.description, chapter_count=excluded.chapter_count""",
            (
                book.id, book.title, book.author, book.origin, book.file_path,
                book.cover, book.description, book.chapter_count, now,
            ),
        )
        self.commit()

    def replace_chapters(self, book_id: str, chapters: list) -> None:
        """整本书替换章节（本地导入路径）。"""
        self.conn.execute("DELETE FROM chapters WHERE book_id = ?", (book_id,))
        self.conn.executemany(
            "INSERT INTO chapters (book_id, chapter_id, seq, title, content) VALUES (?, ?, ?, ?, ?)",
            [
                (book_id, chapter.chapter_id, chapter.seq, chapter.title, chapter.content)
                for chapter in chapters
            ],
        )
        self.commit()

    def get_book(self, book_id: str) -> Optional[Dict]:
        row = self.conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        return dict(row) if row else None

    def list_books(self) -> List[Dict]:
        return [
            dict(row)
            for row in self.conn.execute(
                "SELECT * FROM books ORDER BY created_at DESC, title"
            ).fetchall()
        ]

    def delete_book(self, book_id: str) -> bool:
        cur = self.conn.execute("DELETE FROM books WHERE id = ?", (book_id,))
        self.commit()
        return cur.rowcount > 0

    def get_chapter(self, book_id: str, chapter_id: str) -> Optional[Dict]:
        row = self.conn.execute(
            "SELECT * FROM chapters WHERE book_id = ? AND chapter_id = ?",
            (book_id, chapter_id),
        ).fetchone()
        return dict(row) if row else None

    def list_chapters(self, book_id: str) -> List[Dict]:
        return [
            dict(row)
            for row in self.conn.execute(
                "SELECT chapter_id, seq, title, length(content) AS length "
                "FROM chapters WHERE book_id=? ORDER BY seq",
                (book_id,),
            ).fetchall()
        ]

    # ---------- 书架 ----------

    def add_shelf(self, book_id: str, now: int) -> None:
        self.conn.execute(
            "INSERT OR IGNORE INTO bookshelf (book_id, added_at) VALUES (?, ?)",
            (book_id, now),
        )
        self.commit()

    def remove_shelf(self, book_id: str) -> bool:
        cur = self.conn.execute("DELETE FROM bookshelf WHERE book_id = ?", (book_id,))
        self.commit()
        return cur.rowcount > 0

    def list_shelf(self) -> List[Dict]:
        rows = self.conn.execute(
            """SELECT b.*, s.added_at, s.last_read_at, p.chapter_id, p.scroll_pct
               FROM bookshelf s JOIN books b ON b.id = s.book_id
               LEFT JOIN reading_progress p ON p.book_id = b.id
               ORDER BY s.last_read_at DESC, s.added_at DESC"""
        ).fetchall()
        return [dict(row) for row in rows]

    def in_shelf(self, book_id: str) -> bool:
        return self.conn.execute(
            "SELECT 1 FROM bookshelf WHERE book_id = ?", (book_id,)
        ).fetchone() is not None

    # ---------- 阅读进度 / 历史 ----------

    def save_progress(self, book_id: str, chapter_id: str, scroll_pct: float, now: int) -> None:
        self.conn.execute(
            """INSERT INTO reading_progress (book_id, chapter_id, scroll_pct, updated_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(book_id) DO UPDATE SET
                 chapter_id=excluded.chapter_id, scroll_pct=excluded.scroll_pct,
                 updated_at=excluded.updated_at""",
            (book_id, chapter_id, max(0.0, min(1.0, float(scroll_pct))), now),
        )
        self.commit()

    def get_progress(self, book_id: str) -> Optional[Dict]:
        row = self.conn.execute(
            "SELECT * FROM reading_progress WHERE book_id = ?", (book_id,)
        ).fetchone()
        return dict(row) if row else None

    def add_history(self, book_id: str, chapter_id: str, now: int) -> None:
        self.conn.execute(
            "INSERT INTO reading_history (book_id, chapter_id, read_at) VALUES (?, ?, ?)",
            (book_id, chapter_id, now),
        )
        self.conn.execute(
            "UPDATE bookshelf SET last_read_at=? WHERE book_id=?", (now, book_id)
        )
        self.commit()

    def list_history(self, limit: int = 20) -> List[Dict]:
        rows = self.conn.execute(
            """SELECT h.book_id, h.chapter_id, h.read_at, b.title
               FROM reading_history h JOIN books b ON b.id = h.book_id
               ORDER BY h.read_at DESC LIMIT ?""",
            (max(1, min(limit, 200)),),
        ).fetchall()
        return [dict(row) for row in rows]

    def commit(self) -> None:
        self.conn.commit()


def _now() -> int:
    import time

    return int(time.time())
