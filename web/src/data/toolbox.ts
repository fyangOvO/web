/**
 * 工具箱 / 网址导航清单。
 * 由「新闻工具箱 / 阅读工具箱 / 娱乐工具箱」三个 Legado 订阅源的
 * sortUrl（label::url 收藏夹）整理而来，供 /toolbox 卡片页使用。
 */
export interface ToolLink {
  name: string;
  url: string;
  desc: string;
}

export interface ToolGroup {
  box: string;
  category: string;
  items: ToolLink[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  // ── 新闻工具箱 ──
  {
    box: '新闻工具箱', category: '媒体新闻', items: [
      { name: '微软MSN', url: 'https://www.msn.cn/', desc: '新闻资讯财经天气体育' },
      { name: '央视网', url: 'https://m.cctv.com/', desc: '世界就在眼前' },
      { name: '中国搜索', url: 'https://m.chinaso.com/', desc: '权威搜索引擎' },
      { name: '环球网', url: 'https://www.huanqiu.com/', desc: '新闻' },
      { name: '澎湃新闻', url: 'https://m.thepaper.cn/', desc: '专注时政与思想' },
      { name: '人民网+', url: 'http://m.people.cn/', desc: '服务美好生活' },
      { name: '靠谱新闻', url: 'https://kaopu.news/', desc: '全球新闻多方视角' },
      { name: '参考消息', url: 'https://www.media.xinhuamm.net/statics/h5-news-media/index.html#/?siteId=2b0cbbb1d563414393513f147f7e9799', desc: '新闻网站' },
    ],
  },
  {
    box: '新闻工具箱', category: '聚合资讯', items: [
      { name: '今日热搜', url: 'https://tophub.today/', desc: '各平台热榜' },
      { name: '今日热榜', url: 'https://rebang.today/', desc: '全网热搜聚合' },
      { name: '即时热点', url: 'https://nowhots.com/', desc: '多平台聚合' },
      { name: '摸鱼热榜', url: 'https://momoyu.cc/', desc: '多平台热搜' },
      { name: '多摸鱼', url: 'https://duomoyu.com/', desc: '全网资讯一站式' },
      { name: 'ZAKER新闻', url: 'https://www.myzaker.com/', desc: '聚合新闻' },
      { name: 'TrendRadar', url: 'https://www.rebang.vip/', desc: '热搜聚合' },
      { name: '抽屉新热榜', url: 'https://m.ichouti.cn/hot/new', desc: '热门搞笑有趣' },
      { name: 'NewsNow', url: 'https://newsnow.busiyi.world/', desc: '热点新闻聚合' },
      { name: 'AnyKnew', url: 'https://www.anyknew.com/', desc: '5分钟遍历全网热点' },
      { name: 'Buzzing', url: 'https://www.buzzing.cc/', desc: '用中文浏览国外社交媒体' },
      { name: '沙雕Plus', url: 'https://shadiao.plus/', desc: '沙雕趣闻' },
    ],
  },
  {
    box: '新闻工具箱', category: '科技', items: [
      { name: '中关村在线', url: 'https://wap.zol.com.cn/', desc: '科技数码资讯行情' },
      { name: '少数派', url: 'https://sspai.com/', desc: '高品质数字消费指南' },
      { name: 'IT之家', url: 'https://m.ithome.com/', desc: '前沿科技新闻' },
      { name: '量子位', url: 'https://www.qbitai.com/', desc: '人工智能新趋势' },
      { name: 'Readhub', url: 'https://readhub.cn/', desc: 'AI与科技资讯' },
      { name: '品玩', url: 'https://www.pingwest.com/', desc: '有品好玩的科技' },
      { name: '虎嗅', url: 'https://m.huxiu.com/', desc: '商业科技资讯' },
      { name: '果壳', url: 'https://m.guokr.com/', desc: '泛科技主题' },
      { name: '爱范儿', url: 'https://www.ifanr.com/', desc: '新创和消费科技媒体' },
      { name: '钛媒体', url: 'https://m.tmtpost.com/', desc: '全球科技财经' },
      { name: '数字尾巴', url: 'https://m.dgtle.com/', desc: '分享美好数字生活' },
      { name: '购买网', url: 'https://m.maigoo.com/', desc: '百强排名' },
    ],
  },
  {
    box: '新闻工具箱', category: '财经', items: [
      { name: '中国经济网', url: 'http://m.ce.cn/', desc: '分析' },
      { name: '上海证券报', url: 'https://m.cnstock.com/', desc: '权威价值专业' },
      { name: '中财网', url: 'https://wap.cfi.cn/', desc: '股票频道' },
      { name: '东方财富网', url: 'https://wap.eastmoney.com/', desc: '股票行情基金净值' },
      { name: '南方财富网', url: 'https://m.southmoney.com/', desc: '股票行情' },
      { name: '金投热点网', url: 'https://m.cngold.org/news/', desc: '投资热点' },
      { name: '华尔街见闻', url: 'https://wallstreetcn.com/', desc: '7×24全球财经' },
      { name: '金融界', url: 'https://m.jrj.com.cn/', desc: '投资信息' },
      { name: '证券时报', url: 'https://wap.stcn.com/', desc: '证券新闻' },
      { name: '财新网', url: 'https://m.caixin.com/', desc: '证券新闻' },
      { name: '亿邦动力', url: 'https://m.ebrun.com/', desc: '电商知识服务' },
    ],
  },
  // ── 阅读工具箱 ──
  {
    box: '阅读工具箱', category: '论坛/社区', items: [
      { name: '电鸭社区', url: 'https://eleduck.com/', desc: '远程工作招聘交流' },
      { name: 'MT论坛', url: 'https://bbs.binmt.cc/', desc: 'MT管理器官方论坛' },
      { name: '阅读论坛', url: 'https://ycoo.net/', desc: '阅读论坛' },
      { name: '起点社区', url: 'https://qidianclub.com/', desc: '网络小说作者论坛' },
      { name: '吾爱破解', url: 'https://www.52pojie.cn/', desc: '编程交流论坛' },
      { name: '千白羽论坛', url: 'https://bbs.xiaoxiaoshuo8.com/', desc: 'Discuz社区' },
      { name: '优胜模具资料网', url: 'https://www.mjzl.cn/', desc: 'DISCUZ社区' },
      { name: 'Bonjour社区', url: 'https://bonjour.bio/', desc: 'AI讨论大厂找工' },
      { name: '树洞社区', url: 'https://dashudong.com/', desc: '寄存秘密与心事' },
      { name: '青青方块', url: 'https://qqmc.com/', desc: '中文Minecraft资源社区' },
    ],
  },
  {
    box: '阅读工具箱', category: '仓库', items: [
      { name: '书源仓库', url: 'https://yuancang.cc/', desc: '多平台书源仓库' },
      { name: '安卓书源仓库', url: 'https://www.yckceo.com/yuedu/shuyuan/index.html', desc: '发布页 link3.cc/yckceo' },
      { name: '阅读源导入更新页', url: 'http://yuedu.miaogongzi.net/gx.html', desc: '喵公子收集整理' },
      { name: '开源阅读使用说明', url: 'https://www.yuque.com/legado', desc: 'Legado文档' },
      { name: 'AOAOSTAR导入', url: 'https://legado.aoaostar.com/', desc: '书源订阅净化规则' },
      { name: '乌云净化', url: 'https://www.lanzout.com/b0bw8jwoh/', desc: '净化集合' },
      { name: '喵公子版阅读下载', url: 'https://miaogongzi.lanzout.com/b01rgkhhe', desc: '阅读Beta发布页' },
      { name: 'Legado | Yuedu', url: 'https://yolo52.github.io/Yuedu', desc: '书源发布页' },
      { name: 'xiaohan231', url: 'https://qyyuapi.com', desc: 'XH书源订阅源' },
      { name: '小宝库更新', url: 'https://link3.cc/jins_yd/', desc: '堇生个人主页' },
      { name: '吉王义昊', url: 'https://source.jwyihao.top', desc: '阅读源发布页' },
      { name: 'Pixiv源', url: 'https://pixivsource.pages.dev/', desc: 'Pixiv书源订阅源' },
      { name: 'Yiove官网', url: 'https://www.yiove.com/', desc: '官网导航页' },
    ],
  },
  {
    box: '阅读工具箱', category: '工具', items: [
      { name: '阅读全版本汇总', url: 'https://legado.erchuang.online/', desc: '搜索开源阅读分支版本' },
      { name: 'JSON在线工具', url: 'https://m.sojson.com/', desc: 'JSON解析格式化' },
      { name: '马克配音TTS', url: 'https://ttsmaker.cn/', desc: '在线文字转语音' },
      { name: '阅读书源转换工具', url: 'https://rc.real9.cn/', desc: '安卓转换IOS书源' },
      { name: '源阅发现转换工具', url: 'https://jijianconvert.netlify.app/yuedutool/', desc: '书源在线编程' },
    ],
  },
  {
    box: '阅读工具箱', category: '工具箱', items: [
      { name: '帮小忙', url: 'https://tool.browser.qq.com/', desc: '腾讯在线工具箱' },
      { name: '奇妙工具箱1', url: 'https://www.magictool.cc/toolbox', desc: '网页版' },
      { name: '奇妙工具箱2', url: 'https://www.magicalbox.cn/', desc: '网页登录版' },
      { name: '在线工具', url: 'https://tool.lu/', desc: '你的工具箱' },
      { name: '菜鸟工具箱', url: 'https://www.jyshare.com/', desc: '不止于工具箱' },
      { name: '一个木函', url: 'https://ol.woobx.cn/', desc: '多功能效率工具箱' },
    ],
  },
  {
    box: '阅读工具箱', category: '其它', items: [
      { name: '在线时间', url: 'https://onlinealarmclock.net/zh', desc: '看时间' },
      { name: 'Greasy Fork', url: 'https://greasyfork.org/zh-CN/', desc: '用户脚本站' },
      { name: '中国气象局', url: 'https://weather.cma.cn/', desc: '天气预报' },
      { name: '快递网', url: 'https://www.kuaidi.com/', desc: '快递单号查询' },
      { name: '邮编库', url: 'https://www.youbianku.com/', desc: '邮政编码查询' },
      { name: '小程序大全', url: 'https://www.84399.com/', desc: '微信小程序精品收集' },
    ],
  },
  // ── 娱乐工具箱 ──
  {
    box: '娱乐工具箱', category: '导航网', items: [
      { name: 'UC网址导航', url: 'https://hao.uc.cn/', desc: '多功能导航' },
      { name: '360导航', url: 'http://h5.mse.360.cn/', desc: '一个主页整个世界' },
      { name: '硬核指南', url: 'https://yinghezhinan.com/', desc: '高清硬核' },
      { name: '森林导航', url: 'http://549.tv/', desc: '在线网址导航' },
      { name: '维度导航', url: 'https://www.weidus.com/', desc: '优质免费资源' },
      { name: 'Noise导航', url: 'https://www.noisedh.cn/', desc: '值得珍藏的网站' },
      { name: '轻工具导航', url: 'https://qinggongju.com/', desc: '优质免费资源' },
      { name: '爱达杂货铺', url: 'https://adzhp.cc/', desc: '网址导航' },
      { name: '影猫', url: 'https://www.mvcat.com/', desc: '影视导航方案' },
      { name: '观影导航', url: 'https://www.guanyingdaohang.com/', desc: '在线导航网' },
      { name: 'iLinks炫猿导航', url: 'https://xydh.fun/', desc: '个人主页与知识便签' },
      { name: '华缘社导航', url: 'https://xydh.fun/hysdh', desc: '共创聚合互联无疆' },
    ],
  },
  {
    box: '娱乐工具箱', category: '音乐', items: [
      { name: '一起听歌吧', url: 'https://happy.alang.run/', desc: '在线创房间听歌' },
      { name: '一听音乐', url: 'https://h5.1ting.com/', desc: '老牌听歌网站' },
      { name: '清音陋屋', url: 'http://www.52qingyin.cn/', desc: '纯音乐精美散文' },
      { name: '在线音乐搜索', url: 'https://www.yyssq.cn/', desc: '音乐搜索下载' },
      { name: 'My Free MP3', url: 'https://www.myfreemp3.com.cn/', desc: '在线音乐搜索下载' },
      { name: '下歌吧', url: 'https://so.liumingye.cn/', desc: '音乐搜索下载' },
      { name: '歌曲海', url: 'https://www.gequhai.com/', desc: '找歌' },
      { name: '歌曲客', url: 'https://www.gequke.com/', desc: '找歌' },
      { name: '歌曲宝', url: 'https://www.gequbao.com/', desc: '找歌' },
      { name: '煎饼音乐网', url: 'https://www.jbmp3.com', desc: '在线音乐' },
    ],
  },
  {
    box: '娱乐工具箱', category: '广播电台', items: [
      { name: 'Roamd-Dial广播', url: 'https://roamdial.com/', desc: '世界收音广播网' },
      { name: '央广网电台fm', url: 'https://m.cnr.cn/#/', desc: '中央广播电视总台FM' },
      { name: '网络收音台', url: 'https://fm365.space/#/', desc: '网络收音广播' },
      { name: 'Sao.fm', url: 'https://sao.fm/', desc: '电台' },
      { name: '播客小镇', url: 'https://podtown.xyz/', desc: '播客节目聚合' },
    ],
  },
  {
    box: '娱乐工具箱', category: '动漫', items: [
      { name: 'AGE动漫', url: 'https://m.agedm.io/#/rank', desc: '老牌动漫追番' },
      { name: 'E站弹屏网', url: 'https://m.ezdmw.org/', desc: '动漫追番' },
      { name: '爱看番官网', url: 'https://www.aikanfan.com/', desc: '新番追番平台' },
      { name: '次元湾 AniBay', url: 'https://anibay.tv/', desc: '国漫日漫高清在线' },
      { name: '青空次元动漫', url: 'https://www.sorani.net/', desc: '发布页 sorani.org' },
      { name: 'AniFun动漫', url: 'https://anifun.cn/', desc: '追番社区情报' },
      { name: 'Ani-Moe动漫', url: 'https://animoe.org', desc: '动漫追番' },
      { name: 'TVT-Fun', url: 'https://www.tvtfun.net/', desc: '追动漫' },
      { name: '动漫科', url: 'https://www.anibk.com/', desc: '动漫百科收藏整理' },
      { name: '月之祠动漫', url: 'https://www.moonci.com/', desc: '动漫追番' },
      { name: '嘟嘟噜动漫', url: 'https://dudulu.moe/', desc: '追番个人小社区' },
      { name: '喵次元动画', url: 'https://www.miaocy.cc/', desc: '动画' },
      { name: '次元方舟动漫', url: 'https://www.cyfz.top/', desc: '动漫追番' },
      { name: '花子动漫', url: 'https://www.huazidm.com/', desc: '动漫追番' },
      { name: 'MiliMili米粒米粒', url: 'https://milimili.moe/', desc: '动漫在线观看' },
      { name: '风车动漫', url: 'https://dm530.org', desc: '老牌动漫追番' },
      { name: '樱花动漫', url: 'http://m.yinghuadm.io/', desc: '动漫追番' },
      { name: '饭团动漫', url: 'https://fantuantv.com/', desc: '动漫地址页' },
      { name: '动画世代', url: 'https://anime-sedai.egoist.dev/', desc: '动画排行' },
    ],
  },
  {
    box: '娱乐工具箱', category: '小游戏', items: [
      { name: '微软小游戏', url: 'https://www.msn.cn/', desc: '新闻游戏小游戏聚合' },
      { name: 'oldswf小游戏', url: 'https://oldswf.com/', desc: '无需Flash在线游玩' },
      { name: '在线小游戏', url: 'https://youxisgj.com/', desc: '经典复古怀旧游戏' },
      { name: 'Poki', url: 'https://poki.com/', desc: '摸鱼小游戏' },
      { name: '星入幻境', url: 'https://www.xrhshui.com/zh/', desc: '赛车对战生存游戏' },
      { name: '星月小游戏', url: 'https://xingye.me/game/', desc: '小游戏在线玩' },
      { name: 'Online Games.io', url: 'https://www.onlinegames.io/', desc: 'Free Games在线小游戏' },
      { name: '网易云游戏', url: 'https://cg.163.com/', desc: '免下载畅玩' },
      { name: '米哈游云玩', url: 'https://mhyy.mihoyo.com/', desc: '云玩网页' },
      { name: '3D模型', url: 'https://skowt.cc/', desc: '游戏美术' },
    ],
  },
  // ── GitHub / 开源工具（来自 Legado 源库导出）──
  {
    box: '开源 / 开发工具', category: 'Legado 工具', items: [
      { name: 'Legado 官方文档', url: 'https://www.yuque.com/legado', desc: '书源/订阅源编写教程' },
      { name: '新浏览器', url: 'https://dalaoha.github.io/box', desc: '可自定义增删分类链接的纯前端导航' },
      { name: 'legado 最全二开版本下载', url: 'http://legado.ccccocccc.cc/', desc: '各二开版本 / 改包发布页' },
      { name: 'Yiove 官网', url: 'https://www.yiove.com/', desc: '导航页收录站' },
    ],
  },
  {
    box: '开源 / 开发工具', category: '实用站点', items: [
      { name: '百度风云榜', url: 'http://top.baidu.com', desc: '实时热搜榜' },
      { name: '香哈菜谱', url: 'https://m.xiangha.com', desc: '做菜食谱查询' },
      { name: '推书君子', url: 'https://www.tuishujun.com/', desc: '推书点评社区' },
      { name: '书荒推荐', url: 'https://www.basequan.com/yqxs/page/1', desc: '芭莳圈优质小说推荐' },
      { name: '好用网站', url: 'https://lkssite.vip/', desc: '精品网站合集' },
      { name: '绝美壁纸', url: 'https://www.wanmeikk.me', desc: '高清壁纸站（参考源）' },
      { name: '推书榜单 API', url: 'https://pre-api.tuishujun.com/', desc: '畅销/人气/收藏榜数据接口' },
    ],
  },
];

export const TOOL_BOXES = [...new Set(TOOL_GROUPS.map((g) => g.box))];
