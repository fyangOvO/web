# 个人网站 + 娱乐中心（Vue 3 + Node.js 全栈）

一个功能完整的个人全栈站点，采用**双主题**架构：

- **个人站**：博客、随笔、图文、作品集、留言板、相册、计划、日历、地图、导航、隐私政策等，UI 灵感参考 Inspira UI（极光背景、Spotlight 卡片、渐变流光文字、Bento 网格、打字机），动效组件零第三方 UI 依赖、手写实现。
- **娱乐中心**（`/hub`）：小说、漫画、视频、动漫、短剧、直播六大板块，支持可视化配置首页背景轮播、板块卡片与导航；内置统一「我的收藏」中心，聚合各板块收藏并直达详情。

后台（`/admin`）按主题大类分组管理，支持主题切换、页面显隐与娱乐中心可视化配置。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3.5 + Vite 6 + TypeScript + Vue Router 4 + Tailwind CSS v4 + axios + swiper（首页轮播）+ hls.js（视频播放）+ leaflet + 高德瓦片（地图）+ PhotoSwipe（图片预览）+ lunar-javascript（农历）+ JSZip（EPUB 本机解析） |
| 后端 | Node.js + Express 4 + CORS + multer（上传）+ cheerio / iconv-lite（页面解析）+ undici（上游请求）+ nodemailer（可选：友链申请邮件通知）+ sharp（图片处理） |
| 存储 | JSON 文件（`server/data/db.json`，改完刷新即生效，无需数据库）+ 浏览器 localStorage（收藏、阅读进度、本地书） |

## 快速开始

```bash
# 1. 安装依赖（首次）
cd server && npm install
cd ../web && npm install

# 2. 启动后端（端口 3001）
cd server && npm start

# 3. 启动前端（端口 8888，开发模式已代理 /api、/uploads → 3001）
cd web && npm run dev
```

打开 http://localhost:8888 即可访问。生产构建：`cd web && npm run build`（产物在 `web/dist`）。

> 另有 `APP_VARIANT=admin|user` 构建变体，用于拆分后台 / 前台独立产物（对应 `dist-admin` / `dist-user`）。

## 目录结构

```
personal-site/
├── server/                     # Node.js 后端
│   ├── src/
│   │   ├── index.js            # Express 入口 + 全部 API（含上传、后台鉴权、主题配置）
│   │   ├── store.js            # JSON 读写（readDb / saveDb / nextId）
│   │   ├── validate.js         # 表单校验 + 敏感词过滤 + honeypot
│   │   └── *.js                # 各数据源解析模块（小说/漫画/视频/短剧/直播/书目搜索等）
│   ├── uploads/                # 上传图片与壁纸素材（静态服务 /uploads）
│   │   └── wallpapers/         # 首页轮播 / 娱乐中心背景与卡片配图
│   └── data/
│       ├── db.json             # 站点全部内容与配置（含 settings.themeConfig）
│       └── novels/             # 内置公版书库
└── web/                        # Vue 3 前端
    └── src/
        ├── views/              # 前台页面 + views/admin/ 后台页面
        ├── components/
        │   ├── ui/             # 炫酷组件（Aurora/Spotlight/GradientText/Typewriter 等）
        │   ├── layout/         # 导航栏 / 页脚
        │   ├── admin/          # 后台编辑器与媒体选择器
        │   ├── anime/          # 动漫卡片
        │   └── home/           # 首页轮播
        ├── composables/        # 书架、收藏、主题、本地书等逻辑
        ├── api/                # 全部 API 封装与类型定义
        ├── router/index.ts     # 路由（懒加载 + 每页 title）
        └── style.css           # 设计系统（glass/极光/渐变文字等）
```

## 页面

**个人站**

- **首页** `/`：极光 Hero + 打字机标语 + 精选轮播 + 数据统计 + 技能 Bento + 精选项目 + 最新博客 + 留言引导
- **炫酷首页** `/fx`：独立特效首页
- **关于** `/about`：个人简介 + 技能 + 时间线 + 兴趣爱好
- **项目** `/projects`：全部项目，按标签筛选
- **博客** `/blog` / **随笔** `/essay`：列表（标签筛选 + 分页），详情支持图文混排、代码复制、上一篇/下一篇；宽屏右侧 sticky 栏含友链 + 日历 + 站点统计。博客与随笔共用文章数据模型（`category` 区分）
- **图文** `/notes`：小红书风格双列瀑布流 + 点赞 + 评论 + 发布 / 编辑（多图上传、内嵌登录）
- **留言板** `/guestbook`、**联系** `/contact`（表单 + 地图弹层）、**隐私政策** `/privacy`
- **网址导航** `/nav`（hao360 风格）、**相册** `/album`、**计划** `/plans`、**日历** `/calendar`、**诗词** `/verse`、**旅行** `/travel`、**图库** `/photo-gallery`

**娱乐中心**

- **娱乐首页** `/hub`：英雄区 + 板块卡片，背景支持 3 张壁纸轮播（图片 / GIF / 视频），第四、五张卡片含「我的收藏」
- **我的收藏** `/favorites`：聚合小说 / 漫画 / 视频 / 动漫 / 短剧 / 直播的收藏，按板块筛选、搜索、直达详情、取消收藏
- **视频** `/video`（`/video/watch/:id` 播放页）、**解析** `/parse`
- **小说** `/novel`（`/novel/hub` 多源书城、`/novel/shelf` 书架、`/novel/read/:id/:chapterId` 阅读器）
- **漫画** `/manga`、**漫画在线阅读** `/manga/read-online`（支持 `?p=` 来源 + `?m=` 作品深链）
- **动漫** `/anime`、**短剧剧场** `/shortdrama`、**橙果短剧** `/orange-drama`、**黄果剧场** `/huangguo-drama`
- **直播** `/live`（`/live/watch/:id`）

各内容详情页均支持收藏，收藏后可从「我的收藏」直接打开查看。

## 娱乐中心与双主题配置

主题配置存于 `server/data/db.json` 的 `settings.themeConfig`，分 `personal`（个人站）与 `hub`（娱乐中心）两套，经后端 sanitize 后由 `GET /api/settings` 下发，前端按当前路由自动套用对应主题外壳。

- **顶部导航**：`hub.nav` 每项支持 `visible` 显隐；`hub.hideNavbar` 可整体隐藏娱乐中心顶部导航（隐藏时右上角保留悬浮展开入口）。
- **首页背景轮播**：`hub.hubHome.backgrounds` 为媒体数组（`{ url, type }`，type 为 image / video），每 6.5 秒淡入切换；兼容旧的单张 `background` 字段。
- **板块卡片**：`hub.hubHome.cards` 可配置标题、副标题、图标、路径、封面媒体、显隐与快捷链接；已内置第五张「我的收藏」卡片。
- **英雄区文字**：`hub.hubHome.heroBadge / heroTitle / heroSubtitle` 均可单独配置。
- **后台入口**：`/admin/hub-config` 提供上述内容的可视化编辑（媒体选择器支持上传图片 / GIF / 视频或填外链）。

壁纸素材放在 `server/uploads/wallpapers/`，通过 `/uploads/wallpapers/xxx.webp` 访问，可用于首页轮播、娱乐背景与卡片配图。

## 后台管理

地址：`http://localhost:8888/admin`（不在导航栏显示，直接输入 URL 访问）。

后台顶部按**主题大类**分组，侧栏随大类切换；预留扩展主题，末位固定「通用配置」：

| 大类 | 主要能力 |
|---|---|
| 个人网站 | 文章 / 项目 / 图文 / 相册 / 计划 / 日历 / 评论 / 留言 / 友链 / 联系消息 / 导航 / 资料 / 页面管理 |
| 娱乐中心 | 主题基础配置、**娱乐中心可视化配置**（背景轮播 / 卡片 / 导航显隐）、前台娱乐页面管理 |
| 通用配置 | 特效 / 音乐 / 背景 / 字体 / 语言 / 伴侣等跨站设置 |

文章支持新增 / 编辑 / 删除与可视化块编辑（段落 / 标题 / 引用 / 提示框 / 代码 / 列表）；友链、留言、评论、图文均可审核 / 隐藏 / 删除。

**登录密码**：默认 `admin123`，正式使用前用环境变量修改：

```bash
# Windows PowerShell（启动前设置）
$env:ADMIN_PASSWORD = "你的密码"
cd server && npm start
```

- **会话持久化**：token 写入 `db.json` 的 `adminTokens`，后端重启不退出登录，有效期 7 天。
- 管理接口 `/api/admin/*` 未登录一律 401；鉴权使用常量时间比较。
- 所有修改立即写入 `server/data/db.json`，刷新前台即生效。

## 统一收藏中心

各板块收藏原本分散在不同 localStorage key，收藏中心 `web/src/composables/useFavorites.ts` 负责聚合：

| 来源 | 存储 key | 说明 |
|---|---|---|
| 小说书架 | `novel:shelf:v1` | 完整对象 + 阅读进度 |
| 漫画收藏 | `manga:shelf:v1` | 路径直达 `/manga?m=id` |
| 短剧 / 橙果 / 黄果 | `shortdrama:shelf` 等 | 统一归一化 |
| 视频 / 直播 / 动漫 | `favorites:custom:v1` | 卡片上的星标按钮写入 |

收藏项含 `payload` 快照字段，用于动漫这类无独立路由的弹窗详情还原；在收藏页取消收藏会同步回原板块，保持数据一致。

## 首页轮播与动态背景

- **精选轮播**（`web/src/components/home/HeroCarousel.vue`）：页面顶部全宽大图轮播，自动聚合最新博客 / 图文 / 精选项目，3D 层叠切换 + Ken Burns 慢推 + 自动播放（悬停暂停），指示条置于图内底部。
- **动态虚化背景**（`web/src/components/ui/AnimatedBackground.vue`）：全局固定背景层，渐变底色 + 大尺寸渐变光斑缓慢漂移 + 网格纹理，暗色模式自适应，尊重系统「减少动态效果」。
- **侧边栏**（博客 / 随笔宽屏右侧）：友链卡（含申请表单，可配置 SMTP 邮件通知）+ 日历卡（农历 / 节日 / 倒计时）+ 站点统计卡（时间进度条）。

## 小说阅读室 · 书目搜索与本地导入

面向个人自用，**只用合法数据源、只存自己的文件**。

| 功能 | 实现 | 数据来源 |
|---|---|---|
| 站内公版阅读 | 目录 / 章节切换 / 字号主题 / 进度保存 | 内置公版书库 `server/data/novels/` |
| 书目搜索 | 书名 / 作者 / 封面 / 简介 / 出版年，可加书架 | Open Library / Google Books / Gutenberg（**只返回元数据，不含正文**） |
| 加入书架 | 存元数据 + 官方入口链接，标为「去正版找书」 | 本机 localStorage |
| 本地导入 | 导入自己的 TXT / EPUB，本机解析分章阅读 | 浏览器 FileReader + JSZip，**不上传** |
| 阅读进度 | 章节 id + 百分比 + 时间戳 | 本机 localStorage |

后端 `server/src/booksearch.js` 对上游域名做硬白名单，超时 8 秒、缓存 10 分钟。**只返回元数据，本站不抓取、不托管任何章节正文。**

相关文件：`web/src/composables/useLocalBooks.ts`（本机解析）、`web/src/views/NovelView.vue`（搜索 / 导入）、`web/src/views/NovelReadView.vue`（阅读器）、`web/src/views/NovelShelfView.vue`（书架）。

## 修改内容

全部内容在 `server/data/db.json`：`profile`、`skills`、`projects`、`posts`（含结构化 `blocks`）、`notes`、`timeline`、`messages`、`contactMessages`、`settings.themeConfig` 等。更推荐直接用后台管理页操作。

## API 一览

- **公开**：`/api/profile`、`/api/skills`、`/api/timeline`、`/api/projects`、`/api/posts`、`/api/posts/:id`、`/api/friend-links`、`/api/stats`、`/api/messages`、`/api/notes`、`/api/notes/:id`、`/api/notes/:id/comments`、`/api/settings`、`/api/map`、`/api/nav-links`、`/api/novels/*` 等。
- **管理**：`/api/admin/*`（均需 Bearer Token），含文章 / 项目 / 图文 / 相册 / 评论 / 友链 / 留言 / 联系 / 资料 / 主题配置，以及图片上传（multipart `images`，最多 9 张、单张 ≤ 8MB，JPG/PNG/WebP/GIF）。

## 部署提示

- 前端构建产物 `web/dist`（或 `dist-admin` / `dist-user` 变体）用任意静态托管，把 `/api` 与 `/uploads` 反向代理到 Node 服务的 3001 端口。
- 后端部署到 Node 环境，`ADMIN_PASSWORD` 用环境变量注入。
- `server/uploads/` 需可写且持久化。
- 若启用书目搜索，服务器需能访问 `openlibrary.org`、`www.googleapis.com`、`gutendex.com`、`covers.openlibrary.org` 出站 HTTPS。
- 页脚 ICP 备案号为占位符，上线前替换为真实备案号。
