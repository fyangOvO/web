"""Main PySide6 application for the local YueduWindows library."""
from __future__ import annotations

import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PySide6.QtCore import QSettings, Qt, QUrl
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (QApplication, QComboBox, QFileDialog, QHBoxLayout,
    QLabel, QLineEdit, QListWidget, QMainWindow, QMessageBox, QPlainTextEdit,
    QPushButton, QSpinBox, QStackedWidget, QTableWidget, QTableWidgetItem,
    QVBoxLayout, QWidget)

from ..database import Database
from ..localbooks import parse_local_file
from ..source_io import deduplicate, export_sources, import_sources
from .context import api_base
from .reader import ReaderWindow

# 书源抓取规则字段：只展示，不执行
RULE_FIELDS = {
    "ruleSearch", "ruleExplore", "ruleBookInfo", "ruleToc", "ruleContent",
    "ruleReview", "jsLib", "searchUrl", "exploreUrl", "header",
}


class MainWindow(QMainWindow):
    def __init__(self, root: Path):
        super().__init__()
        self.root = root
        self.db = Database(root / "data" / "yuedu.db")
        self.settings = QSettings("YueduWindows", "YueduWindows")
        self.readers: list[ReaderWindow] = []
        self.setWindowTitle("YueduWindows · 本地阅读")
        self.resize(1100, 720)
        self.setMinimumSize(820, 560)
        self._build()
        self.show_page(0)

    def _build(self):
        host = QWidget(); self.setCentralWidget(host)
        outer = QHBoxLayout(host); outer.setContentsMargins(0, 0, 0, 0)
        self.nav = QListWidget()
        self.nav.addItems(["首页", "书架", "书籍搜索", "本地文件", "书源管理", "书源调试", "设置"])
        self.nav.setFixedWidth(180); self.nav.currentRowChanged.connect(self.show_page)
        outer.addWidget(self.nav)
        self.pages = QStackedWidget(); outer.addWidget(self.pages, 1)
        self.pages.addWidget(self._home()); self.pages.addWidget(self._shelf())
        self.pages.addWidget(self._search()); self.pages.addWidget(self._local())
        self.pages.addWidget(self._sources()); self.pages.addWidget(self._debug())
        self.pages.addWidget(self._settings())
        self.setStyleSheet("""
          QMainWindow,QWidget{background:#f5f6f8;color:#20242b;font-size:14px}
          QListWidget{background:#202b3b;color:#eaf0f8;border:0;padding:12px}
          QListWidget::item{padding:13px;border-radius:8px} QListWidget::item:selected{background:#405879}
          QPushButton{background:#3569aa;color:white;border:0;border-radius:7px;padding:9px 15px}
          QPushButton:hover{background:#28568f} QTableWidget{background:white;border:1px solid #e1e5eb}
        """)

    def _page(self, title: str):
        w=QWidget(); l=QVBoxLayout(w); l.setContentsMargins(30,26,30,26)
        h=QLabel(title); h.setStyleSheet("font-size:24px;font-weight:700")
        l.addWidget(h); return w,l

    def _home(self):
        w,l=self._page("歡迎使用 YueduWindows")
        l.addWidget(QLabel("本機閱讀 · 數據保存在本地 SQLite，書源配置只管理和備份，不執行未審核規則。"))
        row=QHBoxLayout()
        for label,value in [("書架藏書",lambda:len(self.db.list_shelf())),("本地書籍",lambda:len(self.db.list_books())),("已登記書源",lambda:len(self.db.list_sources()))]:
            box=QLabel(f"{label}\n{value()}"); box.setStyleSheet("background:white;padding:24px;border-radius:12px;font-size:18px")
            row.addWidget(box)
        l.addLayout(row); l.addWidget(QLabel("使用左側導覽匯入 TXT / EPUB，或管理 Legado JSON 書源設定。")); l.addStretch(); return w

    def _shelf(self):
        w,l=self._page("我的書架")
        bar=QHBoxLayout(); refresh=QPushButton("重新整理"); refresh.clicked.connect(self.refresh_shelf)
        openb=QPushButton("開始閱讀"); openb.clicked.connect(self.open_selected_book)
        remove=QPushButton("移出書架"); remove.clicked.connect(self.remove_selected_book)
        bar.addWidget(refresh);bar.addWidget(openb);bar.addWidget(remove);bar.addStretch();l.addLayout(bar)
        self.shelf_table=QTableWidget(0,5);self.shelf_table.setHorizontalHeaderLabels(["書名","作者","章節","閱讀進度","最近閱讀"]);self.shelf_table.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows);l.addWidget(self.shelf_table)
        self.refresh_shelf();return w

    def refresh_shelf(self):
        if not hasattr(self,"shelf_table"):return
        rows=self.db.list_shelf();self.shelf_table.setRowCount(len(rows))
        for i,r in enumerate(rows):
            vals=[r["title"],r["author"],str(r["chapter_count"]),f'{r.get("chapter_id") or "未開始"} {int((r.get("scroll_pct") or 0)*100)}%',time.strftime("%Y-%m-%d %H:%M",time.localtime(r["last_read_at"])) if r["last_read_at"] else "—"]
            for j,v in enumerate(vals):self.shelf_table.setItem(i,j,QTableWidgetItem(v))
            self.shelf_table.item(i,0).setData(Qt.ItemDataRole.UserRole,r["id"])

    def _selected_book_id(self):
        row=self.shelf_table.currentRow()
        return self.shelf_table.item(row,0).data(Qt.ItemDataRole.UserRole) if row>=0 and self.shelf_table.item(row,0) else None

    def open_selected_book(self):
        bid=self._selected_book_id()
        if not bid:return
        reader=ReaderWindow(self.db,self.settings,bid);self.readers.append(reader);reader.show()

    def remove_selected_book(self):
        bid=self._selected_book_id()
        if bid:self.db.remove_shelf(bid);self.refresh_shelf()

    def _local(self):
        w,l=self._page("本地文件")
        l.addWidget(QLabel("匯入自己擁有或獲授權的 TXT / EPUB 文件。文件只在本機解析。"))
        btn=QPushButton("選擇 TXT / EPUB 並加入書架");btn.clicked.connect(self.import_book);l.addWidget(btn,0,Qt.AlignmentFlag.AlignLeft)
        self.books_table=QTableWidget(0,4);self.books_table.setHorizontalHeaderLabels(["書名","作者","章節數","檔案"]);l.addWidget(self.books_table)
        refresh=QPushButton("重新整理書庫");refresh.clicked.connect(self.refresh_books);l.addWidget(refresh,0,Qt.AlignmentFlag.AlignLeft);self.refresh_books();return w

    def refresh_books(self):
        if not hasattr(self,"books_table"):return
        rows=self.db.list_books();self.books_table.setRowCount(len(rows))
        for i,r in enumerate(rows):
            for j,v in enumerate([r["title"],r["author"],str(r["chapter_count"]),r["file_path"]]):self.books_table.setItem(i,j,QTableWidgetItem(v))

    def import_book(self):
        file,_=QFileDialog.getOpenFileName(self,"匯入本地書籍","","書籍文件 (*.txt *.epub)")
        if not file:return
        try:
            book=parse_local_file(file);now=int(time.time());self.db.upsert_book(book,now);self.db.replace_chapters(book.id,book.chapters);self.db.add_shelf(book.id,now)
            self.refresh_books();self.refresh_shelf();QMessageBox.information(self,"匯入完成",f"{book.title}\n{book.chapter_count} 章已加入書架。")
        except (ValueError,OSError) as e:QMessageBox.warning(self,"匯入失敗",str(e))

    def _sources(self):
        w,l=self._page("書源管理")
        l.addWidget(QLabel("兼容 Legado JSON 的配置導入、啟用/停用、刪除與原始 JSON 導出。規則不會執行或發起網絡請求。"))
        bar=QHBoxLayout()
        for text,fn in [("導入 JSON",self.import_sources),("導出全部",self.export_sources),("啟用 / 停用",self.toggle_source),("刪除",self.delete_source),("刷新",self.refresh_sources)]:
            b=QPushButton(text);b.clicked.connect(fn);bar.addWidget(b)
        bar.addStretch();l.addLayout(bar)
        self.sources_table=QTableWidget(0,4);self.sources_table.setHorizontalHeaderLabels(["名稱","網址","分組","狀態"]);self.sources_table.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows);l.addWidget(self.sources_table)
        self.refresh_sources();return w

    def refresh_sources(self):
        rows=self.db.list_sources();self.sources_table.setRowCount(len(rows))
        for i,r in enumerate(rows):
            for j,v in enumerate([r["name"],r["url"],r["source_group"],"啟用" if r["enabled"] else "停用"]):self.sources_table.setItem(i,j,QTableWidgetItem(v))
            self.sources_table.item(i,0).setData(Qt.ItemDataRole.UserRole,r["fingerprint"])

    def _selected_source(self):
        row=self.sources_table.currentRow();return self.sources_table.item(row,0).data(Qt.ItemDataRole.UserRole) if row>=0 and self.sources_table.item(row,0) else None

    def import_sources(self):
        files,_=QFileDialog.getOpenFileNames(self,"導入書源 JSON","","JSON 文件 (*.json)")
        if not files:return
        valid=[];messages=[]
        for path in files:
            try:
                text=Path(path).read_text(encoding="utf-8-sig");items,results=import_sources(text);valid.extend(items)
                messages.extend(f"{Path(path).name}: {issue}" for result in results for issue in result.issues)
            except (OSError,UnicodeError) as e:messages.append(f"{Path(path).name}: {e}")
        unique,_=deduplicate(valid);added=updated=0
        for source in unique:
            if self.db.upsert_source(source,int(time.time())):added+=1
            else:updated+=1
        self.refresh_sources();summary=f"新增 {added}，更新 {updated}。規則內容以原始 JSON 保存，未執行。"
        if messages:summary+="\n\n"+"\n".join(messages[:30])
        QMessageBox.information(self,"導入結果",summary)

    def export_sources(self):
        path,_=QFileDialog.getSaveFileName(self,"導出書源","book-sources.json","JSON 文件 (*.json)")
        if not path:return
        sources=[self.db.source_to_book_source(r) for r in self.db.list_sources()]
        Path(path).write_text(export_sources(sources),encoding="utf-8")

    def toggle_source(self):
        fp=self._selected_source()
        if fp:
            row=self.db.get_source(fp);self.db.set_source_enabled(fp,not bool(row["enabled"]));self.refresh_sources()

    def delete_source(self):
        fp=self._selected_source()
        if fp and QMessageBox.question(self,"刪除書源","確定刪除此書源配置？")==QMessageBox.StandardButton.Yes:
            self.db.delete_source(fp);self.refresh_sources()

    def _search(self):
        w, l = self._page("書籍搜索")
        l.addWidget(QLabel("通過本機主站的合法公開書目 API 査詢 metadata（書名/作者/封面/簡介），不抓取正文。需先啟動主站。"))
        row = QHBoxLayout()
        self.search_input = QLineEdit(); self.search_input.setPlaceholderText("輸入書名")
        self.search_input.returnPressed.connect(self.run_search)
        self.provider = QComboBox()
        self.provider.addItem("Open Library", "openlibrary")
        self.provider.addItem("Google Books", "googlebooks")
        self.provider.addItem("Gutenberg 公版書目", "gutendex")
        self.limit = QSpinBox(); self.limit.setRange(1, 20); self.limit.setValue(8)
        go = QPushButton("査詢書目"); go.clicked.connect(self.run_search)
        for widget in (self.search_input, self.provider, self.limit, go): row.addWidget(widget)
        l.addLayout(row)
        self.search_status = QLabel(""); l.addWidget(self.search_status)
        self.result_table = QTableWidget(0, 5)
        self.result_table.setHorizontalHeaderLabels(["書名", "作者", "年份", "來源", "簡介"])
        self.result_table.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows)
        l.addWidget(self.result_table)
        official = QPushButton("開啓正版 / 官方頁面"); official.clicked.connect(self.open_official)
        l.addWidget(official, 0, Qt.AlignmentFlag.AlignLeft)
        self.search_results = []
        return w

    def run_search(self):
        q = self.search_input.text().strip()
        if not q:
            self.search_status.setText("請輸入書名")
            return
        params = urllib.parse.urlencode({
            "q": q[:60], "provider": self.provider.currentData(), "limit": self.limit.value(),
        })
        url = f"{api_base(self.settings)}/api/novels/search?{params}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "YueduWindows/1.0"})
            with urllib.request.urlopen(req, timeout=8) as response:
                data = json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            self.search_results = []
            self.result_table.setRowCount(0)
            self.search_status.setText(f"査詢失敗：{exc}。請確認主站已啟動且服務器可訪問外網。")
            return
        self.search_results = data.get("books", [])
        self.result_table.setRowCount(len(self.search_results))
        for i, book in enumerate(self.search_results):
            values = [book.get("title", ""), book.get("author", ""), str(book.get("year") or ""),
                      book.get("sourceLabel", ""), book.get("desc", "")[:120]]
            for j, value in enumerate(values):
                self.result_table.setItem(i, j, QTableWidgetItem(value))
        self.search_status.setText(f"共 {len(self.search_results)} 條結果（只含書目元數據）")

    def open_official(self):
        row = self.result_table.currentRow()
        if row < 0 or row >= len(self.search_results):
            return
        link = self.search_results[row].get("link", "")
        if link.startswith("https://"):
            QDesktopServices.openUrl(QUrl(link))
        else:
            QMessageBox.information(self, "暫無連結", "這條結果沒有可用的官方頁面連結")

    def _debug(self):
        w, l = self._page("書源調試")
        l.addWidget(QLabel("衹讀查看書源配置：規則字段僅作文本展示，本軟件不發請求、不執行 JS 或選擇器。"))
        row = QHBoxLayout()
        self.debug_combo = QComboBox(); self.debug_combo.currentIndexChanged.connect(self.show_debug_source)
        refresh = QPushButton("刷新"); refresh.clicked.connect(self.refresh_debug)
        row.addWidget(self.debug_combo, 1); row.addWidget(refresh)
        l.addLayout(row)
        self.debug_view = QPlainTextEdit(); self.debug_view.setReadOnly(True)
        l.addWidget(self.debug_view)
        self.refresh_debug()
        return w

    def refresh_debug(self):
        if not hasattr(self, "debug_combo"):
            return
        current = self.debug_combo.currentData()
        self.debug_combo.clear()
        for source in self.db.list_sources():
            self.debug_combo.addItem(source["name"], source["fingerprint"])
        if current:
            index = self.debug_combo.findData(current)
            if index >= 0:
                self.debug_combo.setCurrentIndex(index)
        self.show_debug_source(self.debug_combo.currentIndex())

    def show_debug_source(self, index: int):
        if not hasattr(self, "debug_view"):
            return
        fingerprint = self.debug_combo.itemData(index)
        record = self.db.get_source(fingerprint) if fingerprint else None
        if not record:
            self.debug_view.setPlainText("（暫無書源，請先在「書源管理」導入 JSON）")
            return
        raw = json.loads(record["raw_json"])
        lines = [f"書源名稱：{record['name']}", f"網址：{record['url']}",
                 f"狀態：{'啓用' if record['enabled'] else '停用'}", ""]
        for key, value in raw.items():
            marker = "【規則字段·不執行】" if key in RULE_FIELDS else ""
            text = json.dumps(value, ensure_ascii=False)
            if len(text) > 600:
                text = text[:600] + "…"
            lines.append(f"{marker}{key}: {text}")
        self.debug_view.setPlainText("\n".join(lines))

    def _settings(self):
        w,l=self._page("設定")
        l.addWidget(QLabel(f"數據庫位置：{self.db.path}"));l.addWidget(QLabel("目前所有書籍、書架、閱讀進度與書源配置均保存在此 SQLite 文件。"));l.addStretch();return w

    def show_page(self,index):
        if 0<=index<self.pages.count():self.pages.setCurrentIndex(index)
        if index==1:self.refresh_shelf()
        if index==4:self.refresh_sources()
        if index==5:self.refresh_debug()

    def closeEvent(self,event):
        self.db.close();super().closeEvent(event)


def main():
    app=QApplication(sys.argv)
    root=Path(__file__).resolve().parents[2]
    window=MainWindow(root);window.show()
    return app.exec()


if __name__=="__main__":raise SystemExit(main())
