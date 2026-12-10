"""本地书阅读器窗口：目录、字号、夜间模式、上下章、进度与阅读记录。"""

from __future__ import annotations

import time
from typing import Optional

from PySide6.QtGui import QFont
from PySide6.QtWidgets import (
    QMainWindow, QComboBox, QHBoxLayout, QLabel, QPushButton,
    QTextBrowser, QVBoxLayout, QWidget, QMessageBox,
)

from ..database import Database

_LIGHT = """
QMainWindow, QWidget { background: #fbfaf7; color: #24211d; }
QTextBrowser { background: #fffefb; color: #24211d; border: 1px solid #e6e1d8; border-radius: 8px; }
QComboBox, QPushButton { background: #fff; color: #24211d; border: 1px solid #d8d2c7; border-radius: 6px; padding: 4px 10px; }
QPushButton:hover { background: #f0ece3; }
"""
_DARK = """
QMainWindow, QWidget { background: #1d1d1f; color: #e8e6e1; }
QTextBrowser { background: #252527; color: #dedbd5; border: 1px solid #3b3b3e; border-radius: 8px; }
QComboBox, QPushButton { background: #2b2b2e; color: #e8e6e1; border: 1px solid #45454a; border-radius: 6px; padding: 4px 10px; }
QPushButton:hover { background: #38383c; }
"""


class ReaderWindow(QMainWindow):
    """一个独立的阅读窗口；只读取本地 SQLite 里的章节正文。"""

    def __init__(self, db: Database, settings, book_id: str, chapter_id: Optional[str] = None):
        super().__init__()
        self.db = db
        self.settings = settings
        self.book = db.get_book(book_id)
        self.chapters = db.list_chapters(book_id)
        self._loading = False
        self._dirty_progress: Optional[tuple[str, float]] = None

        if not self.book or not self.chapters:
            QMessageBox.warning(self, "无法打开", "这本书不存在或没有章节")
            self.book = None
            return

        self.setWindowTitle(f"阅读 · {self.book['title']}")
        self.resize(820, 640)
        self._build_ui()

        start = chapter_id
        progress = db.get_progress(book_id)
        if not start and progress:
            start = progress["chapter_id"]
        if start not in [row["chapter_id"] for row in self.chapters]:
            start = self.chapters[0]["chapter_id"]
        self.catalog.setCurrentIndex(
            [row["chapter_id"] for row in self.chapters].index(start)
        )
        self._load_chapter(start, record=False)
        if progress and progress["chapter_id"] == start:
            sb = self.text.verticalScrollBar()
            sb.setValue(int(sb.maximum() * (progress["scroll_pct"] or 0)))
        self._apply_theme()

    def _build_ui(self) -> None:
        central = QWidget()
        self.setCentralWidget(central)
        layout = QVBoxLayout(central)

        bar = QHBoxLayout()
        self.catalog = QComboBox()
        self.catalog.setMinimumWidth(240)
        for row in self.chapters:
            self.catalog.addItem(f"{row['seq']:>3}. {row['title']}", row["chapter_id"])
        self.catalog.currentIndexChanged.connect(self._on_catalog_changed)

        self.prev_btn = QPushButton("上一章")
        self.next_btn = QPushButton("下一章")
        self.prev_btn.clicked.connect(self._prev)
        self.next_btn.clicked.connect(self._next)

        self.small_btn = QPushButton("A-")
        self.big_btn = QPushButton("A+")
        self.small_btn.clicked.connect(lambda: self._change_font(-1))
        self.big_btn.clicked.connect(lambda: self._change_font(1))

        self.theme_btn = QPushButton("夜间" if not self._dark() else "日间")
        self.theme_btn.clicked.connect(self._toggle_theme)

        for widget in (
            self.catalog, self.prev_btn, self.next_btn,
            self.small_btn, self.big_btn, self.theme_btn,
        ):
            bar.addWidget(widget)
        layout.addLayout(bar)

        self.info = QLabel("")
        self.info.setStyleSheet("color: #888; font-size: 11px;")
        layout.addWidget(self.info)

        self.text = QTextBrowser()
        self.text.setLineWrapMode(QTextBrowser.LineWrapMode.WidgetWidth)
        layout.addWidget(self.text, 1)

        self._apply_font()

    # ---------- 主题 / 字号 ----------

    def _dark(self) -> bool:
        return bool(self.settings.value("reader/dark", False) in (True, "true", "1"))

    def _apply_theme(self) -> None:
        self.setStyleSheet(_DARK if self._dark() else _LIGHT)
        self.theme_btn.setText("日间" if self._dark() else "夜间")

    def _toggle_theme(self) -> None:
        self.settings.setValue("reader/dark", not self._dark())
        self._apply_theme()

    def _apply_font(self) -> None:
        size = int(self.settings.value("reader/fontSize", 16) or 16)
        size = max(11, min(30, size))
        font = QFont()
        font.setPointSize(size)
        self.text.setFont(font)

    def _change_font(self, delta: int) -> None:
        size = int(self.settings.value("reader/fontSize", 16) or 16)
        size = max(11, min(30, size + delta))
        self.settings.setValue("reader/fontSize", size)
        self._apply_font()

    # ---------- 章节 ----------

    def _current_id(self) -> str:
        index = self.catalog.currentIndex()
        return self.chapters[index]["chapter_id"] if 0 <= index < len(self.chapters) else ""

    def _on_catalog_changed(self, _index: int) -> None:
        if self._loading:
            return
        self._load_chapter(self._current_id(), record=True)

    def _load_chapter(self, chapter_id: str, record: bool) -> None:
        if not chapter_id:
            return
        self._loading = True
        chapter = self.db.get_chapter(self.book["id"], chapter_id)
        if not chapter:
            self._loading = False
            return
        self.text.setPlainText(chapter["content"])
        self.text.verticalScrollBar().setValue(0)
        index = [row["chapter_id"] for row in self.chapters].index(chapter_id)
        self.prev_btn.setEnabled(index > 0)
        self.next_btn.setEnabled(index < len(self.chapters) - 1)
        self.info.setText(
            f"{self.book['title']} · {chapter['title']} · "
            f"{index + 1}/{len(self.chapters)} · {len(chapter['content'])} 字"
        )
        if record:
            self.db.add_history(self.book["id"], chapter_id, int(time.time()))
        self._loading = False

    def _prev(self) -> None:
        index = self.catalog.currentIndex()
        if index > 0:
            self.catalog.setCurrentIndex(index - 1)

    def _next(self) -> None:
        index = self.catalog.currentIndex()
        if index < self.catalog.count() - 1:
            self.catalog.setCurrentIndex(index + 1)

    def _scroll_pct(self) -> float:
        sb = self.text.verticalScrollBar()
        if sb.maximum() <= 0:
            return 0.0
        return sb.value() / sb.maximum()

    def closeEvent(self, event) -> None:
        """关闭时保存当前章节与阅读进度。"""
        if self.book:
            chapter_id = self._current_id()
            if chapter_id:
                self.db.save_progress(
                    self.book["id"], chapter_id, self._scroll_pct(), int(time.time())
                )
        super().closeEvent(event)


__all__ = ["ReaderWindow", "fmt_time"]
