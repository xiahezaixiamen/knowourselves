import { useState } from 'react';
import { ArrowLeft, Trash2, Check, Pencil, X } from 'lucide-react';
import type { CoreNode } from '../types';

interface Props {
  node: CoreNode;
  focusedSourceId?: string | null;
  open: boolean;
  onClose: () => void;
  onClearFocusedSource?: () => void;
  onUpdateNode: (updated: CoreNode) => void;
}

export function DetailDrawer({
  node,
  focusedSourceId = null,
  open,
  onClose,
  onClearFocusedSource,
  onUpdateNode
}: Props) {
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(node.summary);

  if (!open) return null;

  const focusedSource = focusedSourceId
    ? node.sources.find((s) => s.id === focusedSourceId) ?? null
    : null;

  const handleSaveSummary = () => {
    onUpdateNode({ ...node, summary: summaryDraft.trim() || node.summary });
    setEditingSummary(false);
  };

  const handleDeleteSource = (sourceId: string) => {
    onUpdateNode({ ...node, sources: node.sources.filter((s) => s.id !== sourceId) });
    if (sourceId === focusedSourceId) {
      onClearFocusedSource?.();
    }
  };

  return (
    <>
      {/* 手机端轻遮罩，点击空白收起底部抽屉 */}
      <div
        className="sm:hidden fixed inset-0 z-20 bg-black/40"
        onClick={onClose}
      />

      <aside className="fixed inset-x-0 bottom-0 sm:inset-x-auto sm:right-4 sm:top-20 sm:bottom-16 max-h-[72vh] sm:max-h-none w-full sm:w-96 z-30 glass-panel rounded-t-2xl sm:rounded-2xl border-t sm:border border-slate-700/70 p-4 flex flex-col gap-3.5 overflow-y-auto shadow-2xl">
        {/* 手机端顶部拖拽条提示 */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-slate-600/80 mx-auto -mt-1 mb-0.5 shrink-0" />

        {focusedSource ? (
          /* 单条突触独立详情视图 */
          <>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: node.color }} />
                <h2 className="text-sm font-semibold truncate">{focusedSource.type}</h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={onClearFocusedSource}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 cursor-pointer"
                >
                  <ArrowLeft className="w-3 h-3" /> {node.label}
                </button>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 cursor-pointer"
                  aria-label="关闭抽屉"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-100">{focusedSource.title}</span>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">{focusedSource.time}</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                {focusedSource.raw}
              </p>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-500">归属节点：{node.label}</span>
              <button
                onClick={() => handleDeleteSource(focusedSource.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> 删除此突触
              </button>
            </div>
          </>
        ) : (
          /* 大节点完整视图 */
          <>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: node.color }} />
                <h2 className="text-sm font-semibold truncate">{node.label}</h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-mono text-slate-400">{node.sources.length} 个突触</span>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 cursor-pointer"
                  aria-label="关闭抽屉"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 整合结论 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">整合后的神经元结论（喂给 AI）</span>
                {!editingSummary ? (
                  <button
                    onClick={() => {
                      setSummaryDraft(node.summary);
                      setEditingSummary(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-sky-400 hover:bg-sky-500/10 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> 编辑
                  </button>
                ) : (
                  <button
                    onClick={handleSaveSummary}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> 保存
                  </button>
                )}
              </div>

              {editingSummary ? (
                <textarea
                  value={summaryDraft}
                  onChange={(e) => setSummaryDraft(e.target.value)}
                  rows={4}
                  className="w-full p-2.5 rounded-xl bg-slate-900/90 border border-sky-500/50 text-sm text-slate-100 leading-relaxed focus:outline-none"
                />
              ) : (
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                  {node.summary}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 pt-1">
                {node.tags.map((t) => (
                  <span
                    key={t}
                    className="text-xs px-2 py-0.5 rounded-full bg-slate-800/70 border border-slate-700/60 text-slate-300"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            </div>

            {/* 原始来源 */}
            <div className="space-y-2.5 pt-1 flex-1 pb-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">汇流到此节点的原始来源</span>
              </div>

              <div className="space-y-2">
                {node.sources.map((s) => (
                  <div
                    key={s.id}
                    className="group p-3 rounded-xl border border-slate-800 bg-slate-950/60 space-y-1 hover:border-slate-700 transition"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-200 truncate">
                        {s.type} · {s.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-slate-500">{s.time}</span>
                        <button
                          onClick={() => handleDeleteSource(s.id)}
                          className="sm:opacity-0 sm:group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition cursor-pointer p-0.5"
                          title="删除来源"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400 whitespace-pre-wrap">{s.raw}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
