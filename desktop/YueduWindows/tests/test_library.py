"""阶段二：本地书 / 章节 / 书架 / 进度 / 历史的 SQLite 持久化测试。"""

from __future__ import annotations

from pathlib import Path

from yuedu.database import Database
from yuedu.localbooks import ParsedBook, ParsedChapter


def _book(book_id: str = "local-test001", title: str = "测试书") -> ParsedBook:
    return ParsedBook(
        id=book_id,
        title=title,
        author="作者",
        file_path="/tmp/test.txt",
        chapters=[
            ParsedChapter("c001", 1, "第一章", "正文一"),
            ParsedChapter("c002", 2, "第二章", "正文二"),
        ],
        description="简介",
    )


def _db(tmp_path: Path) -> Database:
    return Database(tmp_path / "test.db")


def test_upsert_and_list_books(tmp_path: Path) -> None:
    db = _db(tmp_path)
    db.upsert_book(_book(), now=1000)
    rows = db.list_books()
    assert len(rows) == 1
    assert rows[0]["title"] == "测试书"
    assert rows[0]["chapter_count"] == 2
    assert db.get_book("local-test001")["author"] == "作者"
    assert db.get_book("missing") is None
    db.close()


def test_replace_chapters_and_read(tmp_path: Path) -> None:
    db = _db(tmp_path)
    book = _book()
    db.upsert_book(book, now=1000)
    db.replace_chapters(book.id, book.chapters)
    assert [row["chapter_id"] for row in db.list_chapters(book.id)] == ["c001", "c002"]
    assert db.get_chapter(book.id, "c002")["content"] == "正文二"
    assert db.get_chapter(book.id, "c999") is None

    # 重新导入：旧章节被整体替换
    db.replace_chapters(book.id, [ParsedChapter("c001", 1, "新版第一章", "新正文")])
    assert len(db.list_chapters(book.id)) == 1
    assert db.get_chapter(book.id, "c002") is None
    db.close()


def test_persistence_after_reopen(tmp_path: Path) -> None:
    path = tmp_path / "persist.db"
    db = Database(path)
    book = _book()
    db.upsert_book(book, now=1000)
    db.replace_chapters(book.id, book.chapters)
    db.close()

    reopened = Database(path)
    assert reopened.get_book(book.id)["title"] == "测试书"
    assert len(reopened.list_chapters(book.id)) == 2
    reopened.close()


def test_shelf_crud(tmp_path: Path) -> None:
    db = _db(tmp_path)
    db.upsert_book(_book(), now=1000)
    db.add_shelf("local-test001", now=1000)
    db.add_shelf("local-test001", now=1001)  # 幂等
    assert db.in_shelf("local-test001")
    assert len(db.list_shelf()) == 1
    assert db.remove_shelf("local-test001")
    assert not db.remove_shelf("local-test001")
    assert db.list_shelf() == []
    db.close()


def test_progress_and_history(tmp_path: Path) -> None:
    db = _db(tmp_path)
    book = _book()
    db.upsert_book(book, now=1000)
    db.replace_chapters(book.id, book.chapters)
    db.add_shelf(book.id, now=1000)

    db.save_progress(book.id, "c002", 0.65, now=1001)
    progress = db.get_progress(book.id)
    assert progress["chapter_id"] == "c002"
    assert abs(progress["scroll_pct"] - 0.65) < 1e-9

    db.save_progress(book.id, "c001", 5.0, now=1002)  # 越界值被夹到 1
    assert db.get_progress(book.id)["scroll_pct"] == 1.0

    db.add_history(book.id, "c001", now=1001)
    db.add_history(book.id, "c002", now=1002)
    history = db.list_history()
    assert [row["chapter_id"] for row in history] == ["c002", "c001"]
    assert db.list_shelf()[0]["last_read_at"] == 1002
    db.close()


def test_delete_book_cascades(tmp_path: Path) -> None:
    db = _db(tmp_path)
    book = _book()
    db.upsert_book(book, now=1000)
    db.replace_chapters(book.id, book.chapters)
    db.add_shelf(book.id, now=1000)
    db.save_progress(book.id, "c001", 0.2, now=1000)
    db.add_history(book.id, "c001", now=1000)

    assert db.delete_book(book.id)
    assert db.get_book(book.id) is None
    assert db.list_chapters(book.id) == []
    assert db.list_shelf() == []
    assert db.get_progress(book.id) is None
    assert db.list_history() == []
    assert not db.delete_book(book.id)
    db.close()


def test_books_do_not_interfere_with_book_sources(tmp_path: Path) -> None:
    """阶段一与阶段二数据互不干扰。"""
    from yuedu.models import BookSource

    db = _db(tmp_path)
    db.upsert_book(_book(), now=1000)
    db.upsert_source(BookSource(raw={"bookSourceName": "源A", "bookSourceUrl": "https://a.com"}), now=1000)
    assert len(db.list_books()) == 1
    assert len(db.list_sources()) == 1
    db.close()
