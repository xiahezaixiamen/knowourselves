import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  FolderSync,
  Sparkles,
  Info,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  HeartPulse,
  Trash2
} from 'lucide-react';
import type { BackupPayload, CoreLink, CoreNode, HealthRawSnapshot, SceneId } from './types';
import { APP_VERSION } from './data/changelog';
import {
  bindLocalFolder,
  clearAllLocalData,
  deleteHealthSnapshot,
  exportBackupJson,
  getBoundFolderName,
  loadGraph,
  loadHealthSnapshot,
  replaceAllData,
  saveHealthSnapshot,
  saveNode,
  supportsLocalFolderSync
} from './db/storage';
import { NeuralCanvas, type NeuralCanvasHandle } from './components/NeuralCanvas';
import { DetailDrawer } from './components/DetailDrawer';
import { CompileModal } from './components/CompileModal';
import { AboutModal } from './components/AboutModal';
import { HealthSyncModal } from './components/HealthSyncModal';
import type { HealthDigest } from './utils/healthSync';

export default function App() {
  const [nodes, setNodes] = useState<CoreNode[]>([]);
  const [links, setLinks] = useState<CoreLink[]>([]);
  const [activeScene, setActiveScene] = useState<SceneId>('all');
  const [selectedId, setSelectedId] = useState<string>('project');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() => window.innerWidth >= 640);
  const [compileOpen, setCompileOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<HealthRawSnapshot | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [boundFolder, setBoundFolder] = useState<string | null>(() => getBoundFolderName());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<NeuralCanvasHandle | null>(null);

  useEffect(() => {
    loadGraph().then(({ nodes: n, links: l }) => {
      setNodes(n);
      setLinks(l);
      if (n.length > 0 && !n.some((item) => item.id === 'project')) {
        setSelectedId(n[0].id);
      }
    });
    loadHealthSnapshot().then((snap) => {
      if (snap) setSavedSnapshot(snap);
    });
  }, []);

  const selectedNode = nodes.find((n) => n.id === selectedId) || nodes[0];

  const handleSelectNode = (id: string) => {
    setSelectedId(id);
    setSelectedSourceId(null);
    setDrawerOpen(true);
  };

  const handleSelectSource = (nodeId: string, sourceId: string) => {
    setSelectedId(nodeId);
    setSelectedSourceId(sourceId);
    setDrawerOpen(true);
  };

  const handleUpdateNode = async (updated: CoreNode) => {
    setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNode(updated);
  };

  const handleApplyHealthDigest = async (digest: HealthDigest, snapshot?: HealthRawSnapshot) => {
    if (snapshot) {
      await saveHealthSnapshot(snapshot);
      setSavedSnapshot(snapshot);
    }

    const target = nodes.find((n) => n.id === 'lifestyle') || nodes[0];
    if (!target) return;

    const today = new Date().toISOString().slice(0, 10);
    const sourceId = `health-sync-${today}`;
    const nextSource = {
      id: sourceId,
      type: 'Apple 健康',
      title: `iPhone 健康近 ${digest.periodDays} 天同步`,
      time: today,
      raw: digest.rawReport
    };

    // 同一天同步自动覆盖同一条来源，避免重复堆积
    const filteredSources = target.sources.filter((s) => s.id !== sourceId);
    const baseSummary = target.summary.replace(/\n*iPhone 健康（近 \d+ 天）：.*$/s, '').trim();
    const nextSummary = baseSummary ? `${baseSummary}\n\n${digest.summaryLine}` : digest.summaryLine;
    const nextTags = target.tags.includes('Apple 健康') ? target.tags : [...target.tags, 'Apple 健康'];

    const updated: CoreNode = {
      ...target,
      summary: nextSummary,
      tags: nextTags,
      sources: [nextSource, ...filteredSources]
    };

    await handleUpdateNode(updated);
    setSelectedId(updated.id);
  };

  const handleDeleteHealthSnapshot = async () => {
    await deleteHealthSnapshot();
    setSavedSnapshot(null);
  };

  const handleClearAllLocal = async () => {
    if (!window.confirm('确认清空全部本地数据（包含已保存的健康快照与节点修改）并恢复初始状态吗？')) {
      return;
    }
    const { nodes: n, links: l } = await clearAllLocalData();
    setNodes(n);
    setLinks(l);
    setSavedSnapshot(null);
    setSelectedId('project');
    setToolsOpen(false);
  };

  const handleExportJson = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `knowourselves-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.links)) {
        throw new Error('无效的备份文件格式');
      }
      await replaceAllData(parsed);
      setNodes(parsed.nodes);
      setLinks(parsed.links);
      setSavedSnapshot(parsed.healthSnapshot ?? null);
      if (parsed.nodes[0]) setSelectedId(parsed.nodes[0].id);
    } catch (err) {
      alert(`导入失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleBindFolder = async () => {
    try {
      const name = await bindLocalFolder();
      if (name) setBoundFolder(name);
    } catch {
      // 用户取消授权
    }
  };

  const scenes: { id: SceneId; label: string }[] = [
    { id: 'all', label: '全脑激活' },
    { id: 'dev', label: '工程通路' },
    { id: 'life', label: '生活顾问' }
  ];

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <NeuralCanvas
        ref={canvasRef}
        nodes={nodes}
        links={links}
        activeScene={activeScene}
        selectedId={selectedId}
        selectedSourceId={selectedSourceId}
        onSelectNode={handleSelectNode}
        onSelectSource={handleSelectSource}
        onZoomChange={setZoomPercent}
      />

      {/* 顶部极简透明栏（手机端预留足够顶部距离，避开 iOS 顶部边缘系统模糊区） */}
      <header className="fixed top-[calc(env(safe-area-inset-top,0px)+36px)] left-3 right-3 sm:top-4 sm:left-4 sm:right-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 min-w-0 py-1">
          <div className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sky-400" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-100 truncate">
            KnowOurselves
          </span>
          <button
            onClick={() => setAboutOpen(true)}
            className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-700/80 text-sky-300 hover:border-sky-500/60 transition cursor-pointer shrink-0"
            title="关于与更新日志"
          >
            <Info className="w-3 h-3" /> v{APP_VERSION}
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => setCompileOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 text-white text-xs font-medium active:scale-95 hover:opacity-90 transition cursor-pointer shrink-0 shadow-lg"
          >
            <Sparkles className="w-3.5 h-3.5" /> 打包给 AI
          </button>
        </div>
      </header>

      {/* 溯源与编辑抽屉（手机端底部抽屉 / 桌面端右侧悬浮） */}
      {selectedNode && (
        <DetailDrawer
          node={selectedNode}
          focusedSourceId={selectedSourceId}
          open={drawerOpen}
          onClose={() => {
            setDrawerOpen(false);
            setSelectedSourceId(null);
          }}
          onClearFocusedSource={() => setSelectedSourceId(null)}
          onUpdateNode={handleUpdateNode}
        />
      )}

      {/* 点击空白处关闭工具浮层 */}
      {toolsOpen && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setToolsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* 底部唯一极简控制坞：场景切换 + 折叠工具面板（缩放 / 备份 / 导入） */}
      <div className="fixed bottom-[max(16px,calc(env(safe-area-inset-bottom)+8px))] left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:bottom-5 z-20">
        {toolsOpen && (
          <div className="absolute bottom-[calc(100%+10px)] right-0 w-64 glass-panel rounded-2xl border border-slate-700/70 p-3 shadow-2xl space-y-3 text-xs text-slate-200">
            {/* 画布视图缩放 */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400 px-0.5">画布视角</div>
              <div className="flex items-center justify-between gap-1 bg-slate-900/70 border border-slate-800 rounded-xl p-1">
                <button
                  onClick={() => canvasRef.current?.zoomOut()}
                  className="p-1.5 rounded-lg hover:bg-slate-800 active:scale-95 transition cursor-pointer"
                  aria-label="缩小画布"
                  title="缩小"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-[11px] text-slate-300">{zoomPercent}%</span>
                <button
                  onClick={() => canvasRef.current?.zoomIn()}
                  className="p-1.5 rounded-lg hover:bg-slate-800 active:scale-95 transition cursor-pointer"
                  aria-label="放大画布"
                  title="放大"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-slate-700/80" />
                <button
                  onClick={() => canvasRef.current?.resetCamera()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800 text-sky-300 active:scale-95 transition cursor-pointer"
                  title="复位视角"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 复位
                </button>
              </div>
            </div>

            {/* 数据接入 */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400 px-0.5">数据接入</div>
              <button
                onClick={() => {
                  setToolsOpen(false);
                  setHealthOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 active:scale-95 transition cursor-pointer font-medium"
              >
                <HeartPulse className="w-3.5 h-3.5" /> iPhone 健康（近 90 天）
              </button>
            </div>

            {/* 本地数据管理 */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400 px-0.5">本地数据</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => {
                    setToolsOpen(false);
                    handleExportJson();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-sky-500/50 hover:text-sky-300 active:scale-95 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> 导出备份
                </button>
                <button
                  onClick={() => {
                    setToolsOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-sky-500/50 hover:text-sky-300 active:scale-95 transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> 导入恢复
                </button>
              </div>
              {supportsLocalFolderSync() && (
                <button
                  onClick={() => {
                    setToolsOpen(false);
                    handleBindFolder();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-emerald-500/50 hover:text-emerald-300 active:scale-95 transition cursor-pointer"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  {boundFolder ? `已同步: ${boundFolder}` : '绑定本地目录'}
                </button>
              )}
              <button
                onClick={handleClearAllLocal}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 hover:bg-rose-500/20 active:scale-95 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> 清空全部本地数据
              </button>
            </div>
          </div>
        )}

        <nav className="glass-panel p-1 rounded-2xl border border-slate-700/70 flex items-center gap-1 text-xs shadow-xl sm:min-w-[340px]">
          {scenes.map((sc) => (
            <button
              key={sc.id}
              onClick={() => setActiveScene(sc.id)}
              className={`flex-1 py-2 px-2.5 rounded-xl font-medium transition cursor-pointer text-center whitespace-nowrap ${
                activeScene === sc.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-slate-100 active:bg-slate-800/70'
              }`}
            >
              {sc.label}
            </button>
          ))}
          <div className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />
          <button
            onClick={() => setToolsOpen((prev) => !prev)}
            className={`p-2 rounded-xl transition cursor-pointer shrink-0 ${
              toolsOpen
                ? 'bg-slate-800 text-sky-300'
                : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/70 active:scale-95'
            }`}
            aria-label="更多工具"
            title="画布缩放与数据备份"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </nav>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={handleImportJson}
          className="hidden"
        />
      </div>

      <CompileModal
        open={compileOpen}
        nodes={nodes}
        scene={activeScene}
        onClose={() => setCompileOpen(false)}
      />

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <HealthSyncModal
        open={healthOpen}
        savedSnapshot={savedSnapshot}
        onClose={() => setHealthOpen(false)}
        onApplyDigest={handleApplyHealthDigest}
        onDeleteSnapshot={handleDeleteHealthSnapshot}
        onViewTargetNode={() => {
          setSelectedId('lifestyle');
          setDrawerOpen(true);
        }}
      />
    </div>
  );
}
