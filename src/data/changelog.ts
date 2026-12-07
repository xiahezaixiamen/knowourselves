export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

export const APP_VERSION = '0.2.1';

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.2.1',
    date: '2026-12-07',
    items: [
      '「关于与更新」新增「检查更新」按钮：绕开旧缓存直连确认线上真实版本号，发现新版自动拉取并平滑刷新'
    ]
  },
  {
    version: '0.2.0',
    date: '2026-12-07',
    items: [
      '神经网络画布支持缩放与平移：手机端支持双指捏合缩放与单指拖动画布，电脑端支持滚轮缩放，新增缩放与复位按钮',
      '全面优化手机端体验：顶部控制栏更紧凑，节点溯源详情在手机端升级为底部抽屉（Bottom Sheet）',
      '将「写代码通路」更名为「工程通路」',
      '新增「关于与更新」弹窗，集中展示当前版本号与历史更新日志'
    ]
  },
  {
    version: '0.1.0',
    date: '2026-12-07',
    items: [
      '上线动态神经网络画布（外围原始来源 + 中枢整合节点 + 动态突触脉冲）',
      '实现 100% 本地优先存储（IndexedDB 持久化 + JSON 备份/导入 + 桌面端本地目录同步）',
      '支持按场景通路一键编译 Markdown 上下文并复制到剪贴板'
    ]
  }
];
