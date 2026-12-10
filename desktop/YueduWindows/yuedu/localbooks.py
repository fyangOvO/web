"""本地书籍解析：只处理用户自己的 TXT / EPUB 文件，全部在本机完成。

边界：
- 不访问网络、不读取远程 URL、不执行书源规则或内嵌脚本。
- EPUB 只解析本地 zip 包内的 XHTML 文本，忽略图片 / 字体 / 脚本资源。
- 文件大小与解压总量有硬限制，防止异常文件耗尽内存。
"""

from __future__ import annotations

import hashlib
import posixpath
import re
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import List, Optional
from urllib.parse import urlsplit

MAX_SOURCE_BYTES = 50 * 1024 * 1024      # 单个本地文件 50MB
MAX_EPUB_UNCOMPRESSED = 100 * 1024 * 1024  # EPUB 解压总量 100MB

_ENCODING_HINTS = ("utf-8", "gb18030", "big5", "utf-16")

# 章节标题：整行独立出现、长度受限、不含句末标点
_CHAPTER_PATTERNS = (
    re.compile(r"^第\s*[0-9〇零一二三四五六七八九十百千万两]+\s*[章节回卷部篇集话](?:$|[\s:：.、·\-]).{0,30}$"),
    re.compile(r"^(?:Chapter|CHAPTER|chapter)\s+\d+(?:$|[\s:：.、·\-]).{0,40}$"),
    re.compile(r"^(?:序章|楔子|序言|前言|后记|尾声|终章|番外(?:篇)?|引子|自序|引言)(?:$|[\s:：.、·\-]).{0,30}$"),
    re.compile(r"^【[^】]{1,30}】$"),
)

_BLOCK_TAGS = {
    "p", "div", "br", "hr", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6",
    "section", "article", "blockquote", "pre", "tr", "table", "dd", "dt",
}
_SKIP_TAGS = {"script", "style", "nav", "head", "iframe", "object", "svg"}


@dataclass
class ParsedChapter:
    """一个本地章节。chapter_id 形如 c001，供 CLI / 阅读器稳定引用。"""

    chapter_id: str
    seq: int
    title: str
    content: str


@dataclass
class ParsedBook:
    """从本地文件解析出的书。"""

    id: str
    title: str
    author: str
    file_path: str
    chapters: List[ParsedChapter] = field(default_factory=list)
    description: str = ""
    cover: str = ""
    origin: str = "local"

    @property
    def chapter_count(self) -> int:
        return len(self.chapters)


class _TextExtractor(HTMLParser):
    """把 XHTML/HTML 正文抽成纯文本，跳过脚本与样式，块级标签换行。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: List[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list) -> None:
        tag = tag.lower()
        if tag in _SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth:
            return
        if tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in _SKIP_TAGS:
            self._skip_depth = max(0, self._skip_depth - 1)
            return
        if self._skip_depth:
            return
        if tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._skip_depth:
            self.parts.append(data)

    def text(self) -> str:
        return _clean_text("".join(self.parts))


class _HeadingExtractor(HTMLParser):
    """抓取 h1~h3 的文字作为章节标题。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.headings: List[str] = []
        self._active = False
        self._buffer: List[str] = []

    def handle_starttag(self, tag: str, attrs: list) -> None:
        if tag.lower() in ("h1", "h2", "h3") and not self._active:
            self._active = True
            self._buffer = []

    def handle_data(self, data: str) -> None:
        if self._active:
            self._buffer.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in ("h1", "h2", "h3") and self._active:
            value = _clean_text("".join(self._buffer)).replace("\n", " ").strip()
            if value:
                self.headings.append(value[:60])
            self._active = False
            self._buffer = []


def _clean_text(text: str) -> str:
    """统一换行，压缩连续空行，去掉行首尾空白。"""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    out: List[str] = []
    blank = 0
    for line in lines:
        stripped = line.strip()
        if not stripped:
            blank += 1
            if blank <= 1 and out:
                out.append("")
        else:
            blank = 0
            out.append(stripped)
    return "\n".join(out).strip()


def decode_bytes(data: bytes, declared: str = "") -> str:
    """按 BOM / XML 声明 / 常见中文编码顺序解码，优先严格解码。"""
    candidates: List[str] = []
    if declared:
        candidates.append(declared)
    if data.startswith(b"\xef\xbb\xbf"):
        candidates.append("utf-8-sig")
    if data.startswith(b"\xff\xfe") or data.startswith(b"\xfe\xff"):
        candidates.append("utf-16")
    candidates.extend(_ENCODING_HINTS)

    tried = set()
    for enc in candidates:
        key = enc.lower()
        if key in tried:
            continue
        tried.add(key)
        try:
            return data.decode(enc)
        except (UnicodeDecodeError, LookupError):
            continue
    # 最后兜底：不丢字符，替换无法解码的字节
    return data.decode("utf-8", errors="replace")


def _looks_like_chapter(line: str) -> bool:
    if not line or len(line) > 50:
        return False
    if any(ch in line for ch in "。！？!?"):
        return False
    return any(pattern.match(line) for pattern in _CHAPTER_PATTERNS)


def split_txt_chapters(text: str, fallback_title: str) -> List[ParsedChapter]:
    """按独立成行的章节标题切分 TXT 文本。"""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    marks: List[tuple[int, str]] = []
    for index, line in enumerate(lines):
        stripped = line.strip()
        if _looks_like_chapter(stripped):
            marks.append((index, stripped))

    sections: List[tuple[str, str]] = []
    if not marks:
        content = _clean_text(text)
        return [_make_chapter(1, fallback_title or "全文", content)]

    preamble = _clean_text("\n".join(lines[: marks[0][0]]))
    if len(preamble) >= 20:
        sections.append(("开篇", preamble))

    for idx, (start, title) in enumerate(marks):
        end = marks[idx + 1][0] if idx + 1 < len(marks) else len(lines)
        content = _clean_text("\n".join(lines[start + 1 : end]))
        sections.append((title, content))

    chapters = [_make_chapter(i + 1, title, content) for i, (title, content) in enumerate(sections)]
    return chapters or [_make_chapter(1, fallback_title or "全文", _clean_text(text))]


def _make_chapter(seq: int, title: str, content: str) -> ParsedChapter:
    return ParsedChapter(chapter_id=f"c{seq:03d}", seq=seq, title=title[:60], content=content)


def _book_id(raw: bytes) -> str:
    return "local-" + hashlib.sha256(raw).hexdigest()[:16]


def parse_txt(path: str | Path) -> ParsedBook:
    """解析本地 TXT 文件。"""
    file_path = Path(path).expanduser().resolve()
    if not file_path.is_file():
        raise ValueError(f"文件不存在：{file_path}")
    raw = file_path.read_bytes()
    if len(raw) > MAX_SOURCE_BYTES:
        raise ValueError(f"文件超过 {MAX_SOURCE_BYTES // 1024 // 1024}MB 限制，请按卷拆分后再导入")
    text = decode_bytes(raw)
    title = file_path.stem.strip() or "未命名书籍"
    return ParsedBook(
        id=_book_id(raw),
        title=title,
        author="",
        file_path=str(file_path),
        chapters=split_txt_chapters(text, title),
    )


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _declared_encoding(data: bytes) -> str:
    match = re.search(br'<\?xml[^>]*encoding=["\']([^"\']+)["\']', data[:512], re.IGNORECASE)
    return match.group(1).decode("ascii", errors="ignore") if match else ""


def _safe_member(name: str) -> bool:
    if name.startswith("/") or "\\" in name:
        return False
    parts = name.split("/")
    return ".." not in parts and bool(name)


def _read_zip_text(zf: zipfile.ZipFile, name: str) -> str:
    data = zf.read(name)
    return decode_bytes(data, _declared_encoding(data))


def _extract_html(data: str) -> tuple[str, str]:
    """返回（章节标题, 正文文本）。"""
    heading = _HeadingExtractor()
    try:
        heading.feed(data)
        heading.close()
    except Exception:
        pass
    title = heading.headings[0] if heading.headings else ""

    extractor = _TextExtractor()
    extractor.feed(data)
    extractor.close()
    return title, extractor.text()


def parse_epub(path: str | Path) -> ParsedBook:
    """解析本地 EPUB：只取文本，跳过图片 / 字体 / 脚本。"""
    file_path = Path(path).expanduser().resolve()
    if not file_path.is_file():
        raise ValueError(f"文件不存在：{file_path}")
    raw = file_path.read_bytes()
    if len(raw) > MAX_SOURCE_BYTES:
        raise ValueError(f"文件超过 {MAX_SOURCE_BYTES // 1024 // 1024}MB 限制")

    try:
        zf = zipfile.ZipFile(file_path)
    except zipfile.BadZipFile as exc:
        raise ValueError(f"不是有效的 EPUB（zip 文件损坏）：{exc}") from exc

    with zf:
        infos = zf.infolist()
        total = sum(info.file_size for info in infos)
        if total > MAX_EPUB_UNCOMPRESSED:
            raise ValueError("EPUB 解压后总量超过 100MB 限制，已拒绝解析")
        if not all(_safe_member(info.filename) for info in infos):
            raise ValueError("EPUB 含不安全的文件路径，已拒绝解析")
        names = set(zf.namelist())

        opf_path = ""
        if "META-INF/container.xml" in names:
            try:
                from xml.etree import ElementTree as ET

                root = ET.fromstring(zf.read("META-INF/container.xml"))
                for element in root.iter():
                    if _local_name(element.tag) == "rootfile" and element.get("full-path"):
                        opf_path = element.get("full-path", "")
                        break
            except Exception:
                opf_path = ""
        if not opf_path:
            candidates = [name for name in names if name.lower().endswith(".opf")]
            opf_path = candidates[0] if candidates else ""
        if not opf_path or opf_path not in names:
            raise ValueError("EPUB 缺少 OPF 描述文件，无法解析目录")

        try:
            from xml.etree import ElementTree as ET

            opf = ET.fromstring(zf.read(opf_path))
        except Exception as exc:
            raise ValueError(f"EPUB 的 OPF 文件无法解析：{exc}") from exc

        title = ""
        author = ""
        description = ""
        manifest: dict[str, str] = {}
        spine: List[str] = []
        base = posixpath.dirname(opf_path)

        for element in opf.iter():
            name = _local_name(element.tag)
            text = (element.text or "").strip()
            if name == "title" and not title and text:
                title = text
            elif name == "creator" and not author and text:
                author = text
            elif name == "description" and not description and text:
                description = text[:500]
            elif name == "item" and element.get("id"):
                media = (element.get("media-type") or "").lower()
                if media in ("application/xhtml+xml", "text/html", "application/xml"):
                    href = urlsplit(element.get("href") or "").path
                    if href:
                        manifest[element.get("id", "")] = posixpath.normpath(posixpath.join(base, href))
            elif name == "itemref" and element.get("idref"):
                spine.append(element.get("idref", ""))

        documents: List[str] = []
        for item_id in spine:
            member = manifest.get(item_id)
            if member and member in names:
                documents.append(member)
        if not documents:
            documents = sorted(
                value for value in manifest.values() if value in names
            )

        chapters: List[ParsedChapter] = []
        for index, member in enumerate(documents, start=1):
            data = _read_zip_text(zf, member)
            heading, content = _extract_html(data)
            if not heading:
                heading = Path(member).stem
            chapters.append(_make_chapter(index, heading, content))
        if not chapters:
            raise ValueError("EPUB 里没有可读取的正文文档")

    if not title:
        title = file_path.stem.strip() or "未命名书籍"
    return ParsedBook(
        id=_book_id(raw),
        title=title[:120],
        author=author[:80],
        file_path=str(file_path),
        chapters=chapters,
        description=description,
        origin="local",
    )


def parse_local_file(path: str | Path) -> ParsedBook:
    """按扩展名选择解析器：.txt → TXT，.epub → EPUB。"""
    file_path = Path(path)
    suffix = file_path.suffix.lower()
    if suffix == ".txt":
        return parse_txt(file_path)
    if suffix == ".epub":
        return parse_epub(file_path)
    raise ValueError(f"暂不支持的文件类型：{suffix or '（无扩展名）'}，目前仅支持 .txt 和 .epub")
