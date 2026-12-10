"""阶段二：本地 TXT / EPUB 解析测试（全部离线，不访问网络）。"""

from __future__ import annotations

import zipfile
from pathlib import Path

import pytest

from yuedu.localbooks import (
    decode_bytes,
    parse_epub,
    parse_local_file,
    parse_txt,
    split_txt_chapters,
)


def _write_txt(tmp_path: Path, text: str, name: str = "book.txt", encoding: str = "utf-8") -> Path:
    path = tmp_path / name
    path.write_bytes(text.encode(encoding))
    return path


def test_split_chinese_chapters(tmp_path: Path) -> None:
    text = (
        "第一章 初见\n这是第一段正文。\n继续写。\n\n"
        "第二章 重逢\n第二段正文。\n\n"
        "第三章 告别\n第三段正文。\n"
    )
    path = _write_txt(tmp_path, text)
    book = parse_txt(path)
    assert book.title == "book"
    assert book.chapter_count == 3
    assert [c.title for c in book.chapters] == ["第一章 初见", "第二章 重逢", "第三章 告别"]
    assert [c.chapter_id for c in book.chapters] == ["c001", "c002", "c003"]
    assert "第一段正文" in book.chapters[0].content
    assert "第三章" not in book.chapters[1].content


def test_split_with_preamble(tmp_path: Path) -> None:
    text = (
        "这是一段很长的开篇说明文字，超过二十个字，应当单独成为开篇章节。\n\n"
        "第一章 开始\n正文内容在这里。\n"
    )
    path = _write_txt(tmp_path, text)
    book = parse_txt(path)
    assert book.chapter_count == 2
    assert book.chapters[0].title == "开篇"
    assert book.chapters[1].title == "第一章 开始"


def test_no_chapter_headers_becomes_single_chapter(tmp_path: Path) -> None:
    path = _write_txt(tmp_path, "没有章节标题的一段文字。\n第二行。\n", name="随笔.txt")
    book = parse_txt(path)
    assert book.chapter_count == 1
    assert book.chapters[0].title == "随笔"
    assert "第二行" in book.chapters[0].content


def test_gb18030_encoding(tmp_path: Path) -> None:
    text = "第一章 中文\nGB18030 编码正文。\n"
    path = _write_txt(tmp_path, text, encoding="gb18030")
    book = parse_txt(path)
    assert "GB18030 编码正文" in book.chapters[0].content


def test_crlf_normalized(tmp_path: Path) -> None:
    path = _write_txt(tmp_path, "第一章 A\r\n正文一\r\n\r\n第二章 B\r\n正文二\r\n")
    book = parse_txt(path)
    assert book.chapter_count == 2
    assert "\r" not in book.chapters[0].content


def test_chapter_line_detection_rules() -> None:
    assert split_txt_chapters("第一章 山门\n正文", "x")[0].title == "第一章 山门"
    assert split_txt_chapters("第001章 出山\n正文", "x")[0].title == "第001章 出山"
    assert split_txt_chapters("Chapter 1 Dawn\ntext", "x")[0].title == "Chapter 1 Dawn"
    assert split_txt_chapters("楔子\n正文", "x")[0].title == "楔子"
    # 普通句子不能被误判成章节标题
    assert split_txt_chapters("他走进第一章说的那个房间。\n正文", "x")[0].title == "x"


def test_book_id_is_content_stable(tmp_path: Path) -> None:
    text = "第一章 A\n正文。\n"
    a = _write_txt(tmp_path, text, name="a.txt")
    b = _write_txt(tmp_path, text, name="b.txt")
    assert parse_txt(a).id == parse_txt(b).id


def test_unsupported_extension(tmp_path: Path) -> None:
    path = tmp_path / "book.pdf"
    path.write_bytes(b"x")
    with pytest.raises(ValueError, match="不支持的文件类型"):
        parse_local_file(path)


def test_missing_file(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="文件不存在"):
        parse_txt(tmp_path / "missing.txt")


def test_oversized_file_rejected(tmp_path: Path) -> None:
    path = tmp_path / "huge.txt"
    with path.open("wb") as handle:
        handle.truncate(51 * 1024 * 1024)
    with pytest.raises(ValueError, match="超过"):
        parse_txt(path)


def test_decode_bytes_with_xml_declaration() -> None:
    raw = "第一章 编码\n正文".encode("gb18030")
    data = b'<?xml version="1.0" encoding="gb18030"?>' + raw
    assert "第一章 编码" in decode_bytes(data, "gb18030")


def _make_epub(tmp_path: Path, name: str = "book.epub", with_container: bool = True) -> Path:
    path = tmp_path / name
    opf = """<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>测试小说</dc:title>
    <dc:creator>测试作者</dc:creator>
    <dc:description>一段简介</dc:description>
  </metadata>
  <manifest>
    <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="cover" href="cover.jpg" media-type="image/jpeg"/>
  </manifest>
  <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>"""
    container = """<?xml version="1.0" encoding="utf-8"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles>
</container>"""
    ch1 = "<html><body><h1>第一章 清晨</h1><p>这是<strong>第一段</strong>正文。</p><p>第二段。</p></body></html>"
    ch2 = "<html><body><h2>第二章 午后</h2><p>另一章正文。</p><script>alert(1)</script></body></html>"

    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("mimetype", "application/epub+zip")
        if with_container:
            zf.writestr("META-INF/container.xml", container)
        zf.writestr("OEBPS/content.opf", opf)
        zf.writestr("OEBPS/ch1.xhtml", ch1)
        zf.writestr("OEBPS/ch2.xhtml", ch2)
        zf.writestr("OEBPS/cover.jpg", b"\xff\xd8\xff")
    return path


def test_parse_epub(tmp_path: Path) -> None:
    book = parse_epub(_make_epub(tmp_path))
    assert book.title == "测试小说"
    assert book.author == "测试作者"
    assert book.description == "一段简介"
    assert book.chapter_count == 2
    assert book.chapters[0].title == "第一章 清晨"
    assert "第一段" in book.chapters[0].content
    assert "第二段" in book.chapters[0].content
    assert "alert" not in book.chapters[1].content


def test_epub_without_container_falls_back_to_opf(tmp_path: Path) -> None:
    book = parse_epub(_make_epub(tmp_path, name="fallback.epub", with_container=False))
    assert book.chapter_count == 2


def test_epub_rejects_unsafe_path(tmp_path: Path) -> None:
    path = _make_epub(tmp_path, name="unsafe.epub")
    with zipfile.ZipFile(path, "a") as zf:
        zf.writestr("../evil.txt", "bad")
    with pytest.raises(ValueError, match="不安全"):
        parse_epub(path)


def test_epub_not_a_zip(tmp_path: Path) -> None:
    path = tmp_path / "bad.epub"
    path.write_bytes(b"not a zip")
    with pytest.raises(ValueError, match="不是有效的 EPUB"):
        parse_epub(path)
