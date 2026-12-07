import type { CoreLink, CoreNode } from '../types';

export const SEED_NODES: CoreNode[] = [
  {
    id: 'identity',
    label: '身份与技术底色',
    color: '#60a5fa',
    scenes: ['all', 'dev', 'life'],
    rx: 0.28,
    ry: 0.34,
    summary:
      '独立开发者，注重实用主义与极简架构。偏好纯前端 PWA、Local-First 工具，习惯 Windows + PowerShell 环境，追求零部署成本。',
    tags: ['独立开发', 'Local-First', '纯前端 PWA'],
    sources: [
      {
        id: 's1',
        type: '项目习惯',
        title: '记账 PWA 架构经验',
        time: '2026-12-04',
        raw: '“后续只会持续更新与维护手机版（PWA），电脑桌面版不会再跟着更新……所有源码统一 UTF-8 无 BOM，GitHub Pages 静态部署。”'
      },
      {
        id: 's2',
        type: '语音速记',
        title: '速记 #104',
        time: '2026-12-01',
        raw: '“不想搞一堆后端服务器和数据库，维护太累了，东西直接放本地、打开浏览器就能用最好。”'
      }
    ]
  },
  {
    id: 'ai-pref',
    label: 'AI 交互偏好',
    color: '#a78bfa',
    scenes: ['all', 'dev', 'life'],
    rx: 0.47,
    ry: 0.28,
    summary:
      '反感套话与传统卡片堆砌。希望 AI 直接给结论与可执行方案，视觉设计偏爱高级感、动态脉络与神经网络隐喻。',
    tags: ['直接给结论', '动态神经网络', '克制审美'],
    sources: [
      {
        id: 's3',
        type: '对话摘录',
        title: 'KnowOurselves 视觉讨论',
        time: '2026-12-07',
        raw: '“卡片化的呈现方式太丑陋和普遍了……还需要高级一点，呈现出来一种动态神经网络的样子。”'
      },
      {
        id: 's4',
        type: 'Prompt 备忘',
        title: '常用系统提示词',
        time: '2026-11-28',
        raw: '“回答保持简洁，先说结论再展开，不要每次都写一大段客套话。”'
      }
    ]
  },
  {
    id: 'project',
    label: '当前推进项目',
    color: '#34d399',
    scenes: ['all', 'dev'],
    rx: 0.37,
    ry: 0.52,
    summary:
      '正在从零构建开源项目 KnowOurselves（个人全息资料库 + AI 上下文编译器）。采用纯静态 PWA + IndexedDB + File System Access API 本地优先架构。',
    tags: ['KnowOurselves', 'MVP 阶段', '开源'],
    sources: [
      {
        id: 's5',
        type: '文档草稿',
        title: '想法萌生.txt',
        time: '2026-12-07',
        raw: '“做一个 GitHub 开源部署、100% 本地优先的个人全息资料库与 AI 上下文编译器——代码公开透明，个人数据绝对留在本地硬盘……”'
      },
      {
        id: 's6',
        type: '规则文件',
        title: 'AGENTS.md',
        time: '2026-12-07',
        raw: '“默认存储层 100% 存储在本地浏览器 IndexedDB 中，桌面端支持 File System Access API 绑定本地文件夹落盘。”'
      }
    ]
  },
  {
    id: 'finance',
    label: '消费与财务画像',
    color: '#fbbf24',
    scenes: ['all', 'life'],
    rx: 0.21,
    ry: 0.62,
    summary:
      '有长期记账习惯，消费理性实用，反感云端订阅锁死。偏好买断或开源免费工具，月度支出结构清晰。',
    tags: ['长期记账', '反订阅焦虑', '理性消费'],
    sources: [
      {
        id: 's7',
        type: '账单导入',
        title: '11 月汇总.json',
        time: '2026-12-05',
        raw: '“餐饮 38% / 固定居住 32% / 效率工具 6%（几乎全为买断或开源免费）。”'
      },
      {
        id: 's8',
        type: '碎片吐槽',
        title: '备忘录 #89',
        time: '2026-11-19',
        raw: '“云端会员越开越多，数据还锁在别人平台里，不如自己做开源工具。”'
      }
    ]
  },
  {
    id: 'lifestyle',
    label: '作息与生活习惯',
    color: '#f472b6',
    scenes: ['all', 'life'],
    rx: 0.49,
    ry: 0.68,
    summary:
      '下午至深夜深度工作效率最高；饮食偏清淡少糖，倾向低阻力、易坚持的生活方式建议。',
    tags: ['夜猫子倾向', '少糖清淡', '低阻力习惯'],
    sources: [
      {
        id: 's9',
        type: '聊天记录',
        title: '健康助手对话',
        time: '2026-12-02',
        raw: '“平时下午状态最好，晚上容易写代码到 1 点。别推荐要做一小时的减脂餐，坚持不下来。”'
      }
    ]
  },
  {
    id: 'recent',
    label: '近期动态碎片流',
    color: '#38bdf8',
    scenes: ['all', 'dev', 'life'],
    rx: 0.26,
    ry: 0.78,
    summary:
      '高频思考如何将杂乱日常输入低成本沉淀为结构化认知节点，并保留完整原始证据链以随时喂给不同大模型。',
    tags: ['信息整合', '证据链溯源', '高频思考'],
    sources: [
      {
        id: 's10',
        type: '即时灵感',
        title: '今日速记',
        time: '2026-12-07',
        raw: '“整合到的消息是非常杂乱的，节点里放整合后的信息，同时节点要能显示来源。”'
      }
    ]
  }
];

export const SEED_LINKS: CoreLink[] = [
  { id: 'l1', from: 'identity', to: 'project' },
  { id: 'l2', from: 'identity', to: 'ai-pref' },
  { id: 'l3', from: 'identity', to: 'finance' },
  { id: 'l4', from: 'ai-pref', to: 'project' },
  { id: 'l5', from: 'project', to: 'recent' },
  { id: 'l6', from: 'finance', to: 'lifestyle' },
  { id: 'l7', from: 'lifestyle', to: 'recent' },
  { id: 'l8', from: 'ai-pref', to: 'lifestyle' }
];
