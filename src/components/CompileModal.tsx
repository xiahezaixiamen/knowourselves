import { useState } from 'react';
import { Copy, Check, Download, X } from 'lucide-react';
import type { CoreNode, SceneId } from '../types';
import { buildCompiledMarkdown } from '../db/storage';

interface Props {
  open: boolean;
  nodes: CoreNode[];
  scene: SceneId;
  onClose: () => void;
}

export function CompileModal({ open, nodes, scene, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const activeCount = nodes.filter((n) => n.scenes.includes(scene)).length;
  const markdown = buildCompiledMarkdown(nodes, scene);

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `knowourselves-${scene}-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[82vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700/70 overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">神经通路 · AI 上下文编译包</h2>
            <p className="text-xs text-slate-400">
              已激活 {activeCount} 个核心神经元 · 约 {markdown.length} 字符（纯本地编译）
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadMd}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> 导出 MD
            </button>
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-medium hover:bg-sky-400 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '已复制' : '一键复制'}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <pre className="p-4 text-xs leading-relaxed overflow-auto whitespace-pre-wrap font-mono text-slate-200 bg-slate-950 flex-1">
          {markdown}
        </pre>
      </div>
    </div>
  );
}
