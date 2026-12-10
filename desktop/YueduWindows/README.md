# YueduWindows（桌面 GUI 阶段）

Windows 本地阅读软件的分阶段实现，**嵌入在本仓库 `desktop/YueduWindows/`**。
已完成：书源 JSON 配置管理（阶段一）+ 本地 TXT/EPUB 导入、目录、书架与阅读进度持久化（阶段二）+ PySide6 桌面 GUI（阶段三）。

## 适用环境

- Windows 11，Python 3.11+（开发机实测 Python 3.13.14）
- 目标：尽可能免费、不依赖付费 API、不需要云端服务器

## 第一阶段功能

| 需求项 | 实现 |
|---|---|
| 单个 JSON 书源导入 | ✅ `source_io.parse_json` 接受单个对象 |
| 多个书源批量导入 | ✅ 接受 JSON 数组，逐条校验 |
| 自动检测 JSON 格式错误 | ✅ 定位到行列的语法错误、非对象元素提示 |
| 自动检测必要字段缺失 | ✅ `bookSourceName` / `bookSourceUrl` 必填 + URL 协议校验 |
| 自动识别重复书源 | ✅ 按归一化 URL 生成指纹（`http/https`、`www`、末尾 `/` 视为同一） |
| 启用 / 禁用 / 删除 | ✅ CLI `enable` / `disable` / `delete` |
| 编辑和导出 | ✅ 重新导入即更新；`export` 导出 JSON 数组 |
| 保留原始配置 | ✅ `raw` 字段原样保存，`rule*` 从不解析 |
| 不认识字段保留 | ✅ 未知字段随 `raw_json` 入库并原样导出 |
| SQLite 持久化 | ✅ 7 张表全部建好，重启不丢失 |

## 目录结构

```
desktop/YueduWindows/
├── README.md                 本文件
├── requirements.txt          依赖清单（第一阶段仅 pytest，其余为后续阶段预留）
├── yuedu/
│   ├── __init__.py           包说明 + 边界声明
│   ├── models.py             BookSource / ValidationResult 数据模型
│   ├── source_io.py          JSON 解析、校验、去重、导出
│   ├── database.py           SQLite 建表、书源 CRUD、书库 CRUD
│   ├── localbooks.py         TXT/EPUB 本机解析（阶段二）
│   └── cli.py                命令行入口（书源 + 本地书）
├── tests/
│   ├── test_source_io.py     导入校验测试（14 项）
│   ├── test_database.py      书源持久化测试（5 项）
│   ├── test_localbooks.py    本地文件解析测试（14 项）
│   └── test_library.py       书库持久化测试（8 项）
└── data/
    ├── sample_sources.json   演示用书源样例（含重复源与缺失字段源）
    └── sample_local_book.txt 原创演示文本（阶段二）
```

## 安装依赖

```bash
cd desktop/YueduWindows
python -m pip install -r requirements.txt
```

阶段一、阶段二核心逻辑只用 Python 标准库（`json` / `sqlite3` / `hashlib` /
`urllib.parse` / `zipfile` / `html.parser`），pytest 用于测试；桌面界面依赖 PySide6。

## 运行命令

全局参数 `--db` 必须放在子命令之前。

```bash
cd desktop/YueduWindows

# 导入书源（演示）
python -m yuedu.cli --db data/yuedu.db import data/sample_sources.json

# 列出书源
python -m yuedu.cli --db data/yuedu.db list

# 只列已启用
python -m yuedu.cli --db data/yuedu.db list --enabled-only

# 停用 / 启用 / 删除（fingerprint 由 list 输出）
python -m yuedu.cli --db data/yuedu.db disable src-a379a6f6eeafb9a5
python -m yuedu.cli --db data/yuedu.db enable  src-a379a6f6eeafb9a5
python -m yuedu.cli --db data/yuedu.db delete src-a379a6f6eeafb9a5

# 导出书源
python -m yuedu.cli --db data/yuedu.db export -o data/exported.json
```

## 测试方法

```bash
cd desktop/YueduWindows
python -m pytest tests/ -v
```

**预期测试结果**：`45 passed`（阶段一 23 + 阶段二 22）。

**端到端实测结果**（用 `data/sample_sources.json`，含 1 个重复源和 1 个缺失字段源）：

```
解析结果：有效 2 个，含错误 1 个，含警告 2 个
  示例书源A-重复 -> [warning] rule*: 未发现任何 rule 字段
  第 2 项 -> [error] bookSourceUrl: 缺少必填字段或为空
检测到 1 个重复书源（1 组），已按首次出现保留
入库完成：新增 1，更新 0
```

导出的 JSON 中 `ruleSearch` 与未知字段 `customNoteField` 均原样保留。

## 常见错误解决方案

| 错误 | 原因 | 解决 |
|---|---|---|
| `yuedu: error: unrecognized arguments: --db ...` | `--db` 放在子命令之后 | 放到子命令之前：`python -m yuedu.cli --db data/yuedu.db list` |
| `JSON 语法错误（第 N 行第 M 列）` | 粘贴的 JSON 有语法问题 | 按提示行列检查引号 / 逗号 / 括号 |
| `地址必须以 http:// 或 https:// 开头` | `bookSourceUrl` 协议缺失或错误 | 补全协议；去重会忽略 `http/https` 差异 |
| `检测到 N 个重复书源` | 归一化后 URL 相同 | 正常提示，已自动保留首次出现的 |
| Windows 控制台中文乱码 | 终端编码非 UTF-8 | `chcp 65001` 或设置 `PYTHONIOENCODING=utf-8` |

## 阶段二：本地书籍导入与阅读核心

本阶段只处理**用户自己的文件**，全部在本机完成，不访问网络、不执行书源规则。

| 需求项 | 实现 |
|---|---|
| 本地 TXT 导入 | ✅ `localbooks.parse_txt`：自动识别 UTF-8 / GB18030 / BIG5 / UTF-16，按「第X章 / Chapter N / 楔子 / 【标题】」切分目录 |
| 本地 EPUB 导入 | ✅ `localbooks.parse_epub`：解压 zip、读 OPF spine 顺序、抽 XHTML 正文、跳过图片 / 脚本 / 样式 |
| 目录与章节 | ✅ `c001` 格式的稳定章节 id，按 seq 排序，可逐章读取 |
| 加入书架 | ✅ 导入即入书架（可 `--no-shelf`），支持增删与查询 |
| 阅读进度 | ✅ `reading_progress` 表保存章节 id + 百分比，重启不丢失 |
| 阅读记录 | ✅ `reading_history` 表记录每次阅读，按时间倒序查询 |
| 重复导入 | ✅ 以文件内容生成书 id，重新导入同一文件会整体替换章节，不产生重复书 |
| 文件安全 | ✅ 单文件 50MB、EPUB 解压总量 100MB 上限，拒绝 zip 路径穿越 |

### 阶段二命令

```bash
cd desktop/YueduWindows

# 导入自己的 TXT / EPUB（演示文件为原创示例文本）
python -m yuedu.cli --db data/yuedu.db import-book data/sample_local_book.txt

# 查看书库 / 目录 / 正文
python -m yuedu.cli --db data/yuedu.db books
python -m yuedu.cli --db data/yuedu.db chapters <book_id>
python -m yuedu.cli --db data/yuedu.db read <book_id> c002 --limit 500
python -m yuedu.cli --db data/yuedu.db read <book_id> c002 --full

# 书架与进度
python -m yuedu.cli --db data/yuedu.db shelf
python -m yuedu.cli --db data/yuedu.db shelf-remove <book_id>
python -m yuedu.cli --db data/yuedu.db shelf-add <book_id>
python -m yuedu.cli --db data/yuedu.db progress <book_id> c002 0.6
python -m yuedu.cli --db data/yuedu.db history
```

**端到端实测**（`data/sample_local_book.txt`）：

```
已导入：sample_local_book（作者未知）  5 章  id=local-a0e19defdd8979a5
c001 [  1] 开篇 / c002 [  2] 第一章 起风 / ... / c005 [  5] 尾声
read c002 → 正常输出正文并写入阅读记录
progress c002 0.6 → shelf 显示「进度：c002 60%」
shelf-remove → 书架变空
```

**测试**：`python -m pytest tests/ -v` → **45 passed**（阶段一 23 + 阶段二 22）。

### 阶段二新增文件

```
yuedu/localbooks.py       TXT/EPUB 本机解析、编码识别、章节切分、文件安全限制
tests/test_localbooks.py  解析测试（编码 / 章节识别 / EPUB / 安全限制）
tests/test_library.py     SQLite 书库 CRUD / 书架 / 进度 / 历史 / 级联删除
data/sample_local_book.txt  原创演示文本
```

### 启动桌面 GUI

```bash
cd desktop/YueduWindows
python -m pip install -r requirements.txt
python -m yuedu.gui.app
```

桌面窗口包含首页、书架、本地文件、书源管理與設定。書源管理支援批量 JSON 導入、啟用/停用、刪除和原始配置導出；閱讀頁支援目錄跳轉、字號、夜間模式、章節導航與進度持久化。數據文件位於 `data/yuedu.db`。

## 阶段三：PySide6 图形界面

只需运行一个命令启动桌面窗口：

```bash
cd desktop/YueduWindows
python -m pip install -r requirements.txt
python -m yuedu.gui
```

左侧导航共 7 页：

| 页面 | 功能 |
|---|---|
| 首页 | 书架 / 本地书 / 书源数量统计 |
| 书架 | 表格列出书籍、进度、最近阅读；选中后可继续阅读或移出书架 |
| 书籍搜索 | 调用本地主站的合法公开书目 API（Open Library / Google Books / Gutenberg），只显示书名/作者/年份/来源/简介，可打开官方页面 |
| 本地文件 | 选择自己的 TXT / EPUB 导入，本机解析并自动加入书架 |
| 书源管理 | Legado JSON 批量导入、启用/停用、删除、导出原始配置 |
| 书源调试 | 只读查看书源全部字段；`rule*` / `jsLib` 等标注「不执行」，不发请求 |
| 设置 | 显示数据库位置与本地存储说明 |

阅读器窗口（`yuedu/gui/reader.py`）：目录下拉切换、上一章/下一章、字号 A-/A+、夜间模式；切换章节写入阅读记录，关闭窗口时保存当前章节与滚动百分比。阅读设置存 QSettings，书籍/进度/书架存 SQLite。

「书籍搜索」依赖主站已在本机 3001 端口运行；若未启动或服务器无法访问外网，页面会显示明确错误，不影响本地阅读。

**验证**：在设置 `QT_QPA_PLATFORM=offscreen` 的无头环境下运行 `python -m pytest tests/ -v`，GUI 测试只构造窗口与检查状态，不弹窗。

## 阶段路线与边界

本项目按阶段交付，每阶段可运行后再进入下一阶段：

1. ✅ 分析参考项目与书源格式（阶段一）
2. ✅ JSON 书源导入校验 + SQLite 配置管理（阶段一）
3. ✅ 本地 TXT/EPUB 解析 + 书架 / 章节 / 进度 / 历史 SQLite CRUD（阶段二）
4. ✅ PySide6 GUI（首页 / 书架 / 搜索 / 本地文件 / 书源管理 / 调试 / 设置 + 阅读器）
5. ⬜ 打包 EXE 与安装验证
6. ⛔ 请求引擎 / 规则解析执行 / 内嵌 JS 沙箱 / 按书源抓取正文（边界外，见下）

**重要边界（后续阶段同样适用）**：

- 本项目**不执行**书源里的 `ruleSearch` / `ruleToc` / `ruleContent` 抓取规则，
  **不实现**按书源从第三方站点抓取正文的请求引擎，**不执行**书源内嵌 JavaScript。
  这些字段只作为配置字符串被保存、校验和导出。
- 阶段 3–6 中涉及「按书源规则抓取第三方站点内容」的部分不实现；
  替代方案是：书目搜索走合法公开书目 API（Open Library / Google Books / Gutenberg），
  阅读走用户自己导入的本地 TXT / EPUB 或公版书库。
- 若书源指向你拥有版权或获授权的内容，请通过内容方提供的官方 API / 下载方式获取，
  本工具不绕过登录、付费或版权保护。

## 与主站项目的关系

本桌面工具作为独立子项目嵌入 `desktop/YueduWindows/`，与主站（Vue 3 + Express）互不干扰：
主站已实现的合法书目搜索见 `web/src/views/NovelView.vue` 与 `server/src/booksearch.js`，
两者可共享「合法公开书目 API」这一数据源思路，但不共享抓取能力。
