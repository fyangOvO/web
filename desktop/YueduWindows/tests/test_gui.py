"""阶段三：GUI 构造与基础交互测试（无头 offscreen，不弹窗）。"""

from __future__ import annotations

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

pytest.importorskip("PySide6.QtWidgets")

from PySide6.QtWidgets import QApplication  # noqa: E402

from yuedu.database import Database  # noqa: E402
from yuedu.gui.app import MainWindow  # noqa: E402
from yuedu.gui.reader import ReaderWindow  # noqa: E402
from yuedu.localbooks import ParsedBook, ParsedChapter  # noqa: E402
from yuedu.models import BookSource  # noqa: E402


@pytest.fixture(scope="module")
def qapp():
    app = QApplication.instance() or QApplication([])
    yield app


def _seed(root) -> Database:
    db = Database(root / "data" / "yuedu.db")
    book = ParsedBook(
        id="local-gui001", title="GUI 测试书", author="作者", file_path="/tmp/x.txt",
        chapters=[
            ParsedChapter("c001", 1, "第一章", "正文一"),
            ParsedChapter("c002", 2, "第二章", "正文二"),
        ],
    )
    db.upsert_book(book, now=1000)
    db.replace_chapters(book.id, book.chapters)
    db.add_shelf(book.id, now=1000)
    db.upsert_source(BookSource(raw={
        "bookSourceName": "示例源", "bookSourceUrl": "https://example.com",
        "ruleSearch": "不執行的規則文本",
    }), now=1000)
    return db


def test_main_window_pages(qapp, tmp_path):
    db = _seed(tmp_path)
    db.close()
    window = MainWindow(tmp_path)
    assert window.nav.count() == 7
    assert window.pages.count() == 7
    assert [window.nav.item(i).text() for i in range(7)] == [
        "首页", "书架", "书籍搜索", "本地文件", "书源管理", "书源调试", "设置",
    ]
    window.show_page(1)
    assert window.shelf_table.rowCount() == 1
    window.show_page(4)
    assert window.sources_table.rowCount() == 1
    window.show_page(5)
    assert "示例源" in window.debug_view.toPlainText()
    assert "【規則字段·不執行】" in window.debug_view.toPlainText()


def test_search_empty_input(qapp, tmp_path):
    db = _seed(tmp_path)
    db.close()
    window = MainWindow(tmp_path)
    window.show_page(2)
    window.run_search()
    assert "請輸入書名" in window.search_status.text()


def test_reader_window(qapp, tmp_path):
    db = _seed(tmp_path)
    window = ReaderWindow(db, window_settings(), "local-gui001", "c002")
    assert window.catalog.count() == 2
    assert window.catalog.currentData() == "c002"
    assert "正文二" in window.text.toPlainText()
    assert not window.next_btn.isEnabled()
    db.close()


def window_settings():
    from PySide6.QtCore import QSettings
    settings = QSettings("YueduWindowsTests", "YueduWindowsTests")
    settings.clear()
    return settings
