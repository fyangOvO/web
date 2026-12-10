"""命令行入口：书源配置管理 + 本地书籍导入与阅读。

运行示例（--db 为全局参数，须放在子命令之前）：
    python -m yuedu.cli --db data/yuedu.db import sources.json
    python -m yuedu.cli --db data/yuedu.db list
    python -m yuedu.cli --db data/yuedu.db export -o exported.json
    python -m yuedu.cli --db data/yuedu.db import-book my_novel.txt
    python -m yuedu.cli --db data/yuedu.db books
    python -m yuedu.cli --db data/yuedu.db chapters <book_id>
    python -m yuedu.cli --db data/yuedu.db read <book_id> c001
    python -m yuedu.cli --db data/yuedu.db shelf
    python -m yuedu.cli --db data/yuedu.db progress <book_id> c002 0.5
    python -m yuedu.cli --db data/yuedu.db history

注意：本工具不发起网络请求、不执行任何书源抓取规则；阅读内容只来自本地文件。
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from .database import Database
from .localbooks import parse_local_file
from .source_io import deduplicate, export_sources, find_duplicates, import_sources


def _open_db(path: str) -> Database:
    return Database(Path(path))


def cmd_import(args: argparse.Namespace) -> int:
    text = Path(args.file).read_text(encoding="utf-8")
    valid, results = import_sources(text)

    errors = [r for r in results if r.errors]
    warnings = [r for r in results if r.warnings]
    print(f"解析结果：有效 {len(valid)} 个，含错误 {len(errors)} 个，含警告 {len(warnings)} 个")

    for result in results:
        label = result.source.name if result.source else f"第 {result.index} 项"
        for issue in result.issues:
            print(f"  {label} -> {issue}")

    kept, removed = deduplicate(valid)
    if removed:
        groups = find_duplicates(valid)
        print(f"检测到 {removed} 个重复书源（{len(groups)} 组），已按首次出现保留")

    db = _open_db(args.db)
    added = 0
    updated = 0
    now = int(time.time())
    for source in kept:
        if db.upsert_source(source, now=now):
            added += 1
        else:
            updated += 1
    db.commit()
    print(f"入库完成：新增 {added}，更新 {updated}，数据库 {args.db}")
    db.close()
    return 0 if valid else 1


def cmd_list(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    rows = db.list_sources(enabled_only=args.enabled_only)
    if not rows:
        print("（空）书源库里还没有书源")
    for row in rows:
        status = "启用" if row["enabled"] else "停用"
        print(f"{row['fingerprint']}  [{status}]  {row['name']}  {row['url']}")
    db.close()
    return 0


def cmd_enable(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    ok = db.set_source_enabled(args.fingerprint, True)
    print("已启用" if ok else "未找到该书源")
    db.close()
    return 0 if ok else 1


def cmd_disable(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    ok = db.set_source_enabled(args.fingerprint, False)
    print("已停用" if ok else "未找到该书源")
    db.close()
    return 0 if ok else 1


def cmd_delete(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    ok = db.delete_source(args.fingerprint)
    print("已删除" if ok else "未找到该书源")
    db.close()
    return 0 if ok else 1


def cmd_export(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    sources = [db.source_to_book_source(row) for row in db.list_sources()]
    text = export_sources(sources)
    Path(args.output).write_text(text, encoding="utf-8")
    print(f"已导出 {len(sources)} 个书源到 {args.output}")
    db.close()
    return 0


def cmd_import_book(args: argparse.Namespace) -> int:
    try:
        book = parse_local_file(args.file)
    except (ValueError, OSError) as exc:
        print(f"导入失败：{exc}")
        return 1
    now = int(time.time())
    db = _open_db(args.db)
    db.upsert_book(book, now=now)
    db.replace_chapters(book.id, book.chapters)
    if not args.no_shelf:
        db.add_shelf(book.id, now=now)
    db.close()
    print(
        f"已导入：{book.title}（{book.author or '作者未知'}）  "
        f"{book.chapter_count} 章  id={book.id}"
    )
    print(f"来源：{book.file_path}")
    print("已加入书架" if not args.no_shelf else "未加入书架（--no-shelf）")
    return 0


def cmd_books(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    rows = db.list_books()
    db.close()
    if not rows:
        print("（空）还没有本地书，用 import-book 导入一个 TXT 或 EPUB")
        return 0
    for row in rows:
        print(
            f"{row['id']}  {row['title']}  "
            f"作者：{row['author'] or '未知'}  {row['chapter_count']} 章"
        )
    return 0


def cmd_chapters(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    if not db.get_book(args.book_id):
        print("未找到这本书")
        db.close()
        return 1
    rows = db.list_chapters(args.book_id)
    db.close()
    for row in rows:
        print(f"{row['chapter_id']}  [{row['seq']:>3}]  {row['title']}  ({row['length']} 字)")
    return 0


def cmd_read(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    chapter = db.get_chapter(args.book_id, args.chapter_id)
    if not chapter:
        print("未找到该章节")
        db.close()
        return 1
    db.add_history(args.book_id, args.chapter_id, int(time.time()))
    db.close()
    content = chapter["content"]
    if not args.full and len(content) > args.limit:
        content = content[: args.limit] + f"\n……（已截断，使用 --full 查看全部）"
    print(f"=== {chapter['title']} ===")
    print(content)
    return 0


def cmd_shelf_add(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    if not db.get_book(args.book_id):
        print("未找到这本书")
        db.close()
        return 1
    db.add_shelf(args.book_id, int(time.time()))
    db.close()
    print("已加入书架")
    return 0


def cmd_shelf_remove(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    ok = db.remove_shelf(args.book_id)
    db.close()
    print("已从书架移除" if ok else "书架里没有这本书")
    return 0 if ok else 1


def cmd_shelf(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    rows = db.list_shelf()
    db.close()
    if not rows:
        print("（空）书架还没有书")
        return 0
    for row in rows:
        progress = f"{row['chapter_id'] or '-'} {int((row['scroll_pct'] or 0) * 100)}%"
        print(f"{row['id']}  {row['title']}  进度：{progress}")
    return 0


def cmd_progress(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    if not db.get_chapter(args.book_id, args.chapter_id):
        print("未找到该章节，进度未保存")
        db.close()
        return 1
    db.save_progress(args.book_id, args.chapter_id, args.pct, int(time.time()))
    db.close()
    print(f"已保存阅读进度：{args.chapter_id} {int(args.pct * 100)}%")
    return 0


def cmd_history(args: argparse.Namespace) -> int:
    db = _open_db(args.db)
    rows = db.list_history(args.limit)
    db.close()
    if not rows:
        print("（空）还没有阅读记录")
        return 0
    for row in rows:
        print(f"{row['title']} / {row['chapter_id']}  {time.strftime('%Y-%m-%d %H:%M', time.localtime(row['read_at']))}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="yuedu",
        description="YueduWindows：书源配置管理 + 本地书阅读（不抓取第三方正文）",
    )
    parser.add_argument("--db", default="data/yuedu.db", help="SQLite 数据库路径")
    sub = parser.add_subparsers(dest="command", required=True)

    p_import = sub.add_parser("import", help="导入书源 JSON（单个或数组）")
    p_import.add_argument("file", help="JSON 文件路径")
    p_import.set_defaults(func=cmd_import)

    p_list = sub.add_parser("list", help="列出书源")
    p_list.add_argument("--enabled-only", action="store_true", help="只显示已启用的")
    p_list.set_defaults(func=cmd_list)

    for name, func in (("enable", cmd_enable), ("disable", cmd_disable), ("delete", cmd_delete)):
        p = sub.add_parser(name, help=f"{name} 书源")
        p.add_argument("fingerprint", help="书源指纹")
        p.set_defaults(func=func)

    p_export = sub.add_parser("export", help="导出书源 JSON")
    p_export.add_argument("-o", "--output", default="exported.json", help="输出文件")
    p_export.set_defaults(func=cmd_export)

    # ---------- 本地书 ----------
    p_book = sub.add_parser("import-book", help="导入自己的 TXT / EPUB（本机解析）")
    p_book.add_argument("file", help="本地文件路径")
    p_book.add_argument("--no-shelf", action="store_true", help="导入后不自动加入书架")
    p_book.set_defaults(func=cmd_import_book)

    p_books = sub.add_parser("books", help="列出本地书")
    p_books.set_defaults(func=cmd_books)

    p_chapters = sub.add_parser("chapters", help="列出一本书的目录")
    p_chapters.add_argument("book_id", help="书籍 id")
    p_chapters.set_defaults(func=cmd_chapters)

    p_read = sub.add_parser("read", help="阅读章节正文（同时写入阅读记录）")
    p_read.add_argument("book_id", help="书籍 id")
    p_read.add_argument("chapter_id", help="章节 id，如 c001")
    p_read.add_argument("--limit", type=int, default=2000, help="默认显示字数")
    p_read.add_argument("--full", action="store_true", help="显示全部正文")
    p_read.set_defaults(func=cmd_read)

    p_add = sub.add_parser("shelf-add", help="加入书架")
    p_add.add_argument("book_id", help="书籍 id")
    p_add.set_defaults(func=cmd_shelf_add)

    p_rm = sub.add_parser("shelf-remove", help="从书架移除")
    p_rm.add_argument("book_id", help="书籍 id")
    p_rm.set_defaults(func=cmd_shelf_remove)

    p_shelf = sub.add_parser("shelf", help="查看书架与阅读进度")
    p_shelf.set_defaults(func=cmd_shelf)

    p_progress = sub.add_parser("progress", help="保存阅读进度")
    p_progress.add_argument("book_id", help="书籍 id")
    p_progress.add_argument("chapter_id", help="章节 id")
    p_progress.add_argument("pct", type=float, help="进度 0~1")
    p_progress.set_defaults(func=cmd_progress)

    p_history = sub.add_parser("history", help="查看阅读记录")
    p_history.add_argument("--limit", type=int, default=20, help="显示条数")
    p_history.set_defaults(func=cmd_history)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
