/**
 * AI 聊天 / 搜索 工具清单。
 * 由 Legado 订阅源（AI 聊天/搜索组）整理而来，供 /ai 卡片页使用。
 * 后续可在这里接入「看板娘」对话入口（页面已预留 companion 挂载点）。
 */
export interface AiTool {
  name: string;
  url: string;
  desc: string;
  icon: string;
  group: string;
}

export const AI_TOOLS: AiTool[] = [
  // AI 聊天 / 创作
  { name: '夜语AI', url: 'https://yeyu-ai.live/', desc: 'AI 角色聊天与创作（备用线路：.ink / .online / .site / .space / .us / .work / .xyz）', icon: 'sparkle', group: 'AI 聊天 / 创作' },
  { name: '豆包全能聊天', url: 'https://www.doubao.com/chat/', desc: '字节跳动 AI 对话助手', icon: 'message', group: 'AI 聊天 / 创作' },
  { name: '元宝AI搜索', url: 'https://so.qq.com/', desc: '腾讯元宝 AI 搜索', icon: 'search', group: 'AI 聊天 / 创作' },
  // AI 搜索
  { name: '秘塔AI搜索', url: 'https://metaso.cn/', desc: '无广告 AI 搜索引擎', icon: 'search', group: 'AI 搜索' },
  { name: 'AI 学术搜索', url: 'https://qiewenpaper.com/', desc: '学术论文 AI 搜索', icon: 'graduation', group: 'AI 搜索' },
  // AI 导航 / 工具集
  { name: 'AI-导航', url: 'https://www.ainav.cn/', desc: 'AI 工具导航站', icon: 'compass', group: 'AI 导航 / 工具集' },
  { name: 'AI-Hub', url: 'https://www.aihub.cn/', desc: 'AI 工具集合站', icon: 'grid', group: 'AI 导航 / 工具集' },
];

export const AI_GROUPS = [...new Set(AI_TOOLS.map((t) => t.group))];
