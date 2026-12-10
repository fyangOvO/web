"""GUI 各页面共享的上下文与小型工具函数。"""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

from PySide6.QtCore import QSettings

from ..database import Database


@dataclass
class AppContext:
    db: Database
    settings: QSettings
    project_root: Path
    open_reader: Callable[[str, Optional[str]], None]
    navigate: Callable[[str], None]


def fmt_time(timestamp: int) -> str:
    if not timestamp:
        return "—"
    return time.strftime("%Y-%m-%d %H:%M", time.localtime(timestamp))


def default_db_path(root: Path) -> Path:
    return root / "data" / "yuedu.db"


def api_base(settings: QSettings) -> str:
    """书目搜索接口地址，仅允许本机主站，避免把桌面端变成任意 URL 抓取器。"""
    raw = str(settings.value("api/base", "http://127.0.0.1:3001") or "").strip()
    if not raw.startswith(("http://127.0.0.1:", "http://localhost:")):
        return "http://127.0.0.1:3001"
    return raw.rstrip("/")
