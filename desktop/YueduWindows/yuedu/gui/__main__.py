"""python -m yuedu.gui 入口。"""

from __future__ import annotations

import sys
from pathlib import Path

from .app import main

if __name__ == "__main__":
    # app.main() 会以 __file__ 的父目录定位项目根；此处只做透传
    sys.exit(main())
