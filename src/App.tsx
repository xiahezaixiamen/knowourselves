import { useEffect, useRef, useState } from 'react';
import { Download, Upload, FolderSync, Sparkles } from 'lucide-react';
import type { BackupPayload, CoreLink, CoreNode, SceneId } from './types';
import {
  bindLocalFolder,
  exportBackupJson,
  getBoundFolderName,
  loadGraph,
  replaceAllData,
  saveNode,
  supportsLocalFolderSync
} from './db/storage';
import { NeuralCanvas } from './components/NeuralCanvas';
import { DetailDrawer } from './components/DetailDrawer';
import { CompileModal } from './components/CompileModal';

export default function App() {
  const [nodes, setNodes] = useState<CoreNode[]>([]);
  const [links, setLinks] = useState<CoreLink[]>([]);
  const [activeScene, setActiveScene] = useState<SceneId>('all');
  const [selectedId, setSelectedId] = useState<string>('project');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() => window.innerWidth >= 640);
  const [compileOpen, setCompileOpen] = useState(false);
  const [boundFolder, setBoundFolder] = useState<string | null>(() => getBoundFolderName());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadGraph().then(({ nodes: n, links: l }) => {
      setNodes(n);
      setLinks(l);
      if (n.length > 0 && !n.some((item) => item.id === 'project')) {
        setSelectedId(n[0].id);
      }
    });
  }, []);

  const selectedNode = nodes.find((n) => n.id === selectedId) || nodes[0];

  const handleSelectNode = (id: string) => {
    setSelectedId(id);
    setDrawerOpen(true);
  };

  const handleUpdateNode = async (updated: CoreNode) => {
    setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNode(updated);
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
    { id: 'dev', label: '写代码通路' },
    { id: 'life', label: '生活顾问' }
  ];

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <NeuralCanvas
        nodes={nodes}
        links={links}
        activeScene={activeScene}
        selectedId={selectedId}
        onSelectNode={handleSelectNode}
      />

      {/* 顶部悬浮 HUD */}
      <header className="fixed top-3 sm:top-4 left-3 sm:left-4 right-3 sm:right-4 z-20 flex flex-wrap items-center justify-between gap-2.5 pointer-events-none">
        <div className="glass-panel pointer-events-auto px-3.5 py-2 rounded-xl border border-slate-700/60 flex items-center gap-3">
          <div className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sky-400" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight leading-none text-slate-100">
              KnowOurselves · 个人全息神经网络
            </div>
            <div className="text-xs text-slate-400 mt-1 hidden sm:block">
              100% 本地优先（IndexedDB）· 拖拽节点调整星图 · 点击溯源与编辑
            </div>
          </div>
        </div>

        <div className="glass-panel pointer-events-auto p-1.5 rounded-xl border border-slate-700/60 flex flex-wrap items-center gap-1.5 text-xs">
          {scenes.map((sc) => (
            <button
              key={sc.id}
              onClick={() => setActiveScene(sc.id)}
              className={`px-2.5 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                activeScene === sc.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/70'
              }`}
            >
              {sc.label}
            </button>
          ))}
          <div className="w-px h-4 bg-slate-700 mx-0.5" />
          <button
            onClick={() => setCompileOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 text-white font-medium hover:opacity-90 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> 编译通路
          </button>
        </div>
      </header>

      {/* 右侧溯源与编辑抽屉 */}
      {selectedNode && (
        <DetailDrawer
          node={selectedNode}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onUpdateNode={handleUpdateNode}
        />
      )}

      {/* 左下角本地存储操作栏 */}
      <footer className="fixed bottom-3 sm:bottom-4 left-3 sm:left-4 z-10 flex flex-wrap items-center gap-2 glass-panel px-3 py-1.5 rounded-xl border border-slate-700/60 text-xs text-slate-300">
        <button
          onClick={handleExportJson}
          className="inline-flex items-center gap-1 hover:text-sky-300 transition cursor-pointer"
          title="导出本地 JSON 备份"
        >
          <Download className="w-3.5 h-3.5" /> 备份
        </button>
        <span className="text-slate-700">|</span>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1 hover:text-sky-300 transition cursor-pointer"
          title="导入本地 JSON 备份"
        >
          <Upload className="w-3.5 h-3.5" /> 导入
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={handleImportJson}
          className="hidden"
        />
        {supportsLocalFolderSync() && (
          <>
            <span className="text-slate-700">|</span>
            <button
              onClick={handleBindFolder}
              className="inline-flex items-center gap-1 hover:text-emerald-300 transition cursor-pointer"
              title="绑定本地硬盘文件夹自动落盘"
            >
              <FolderSync className="w-3.5 h-3.5" />
              {boundFolder ? `已同步: ${boundFolder}` : '绑定本地目录'}
            </button>
          </>
        )}
      </footer>

      <CompileModal
        open={compileOpen}
        nodes={nodes}
        scene={activeScene}
        onClose={() => setCompileOpen(false)}
      />
    </div>
  );
}
