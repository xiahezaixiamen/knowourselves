import { useState } from 'react';
import { Plus, Trash2, Check, Pencil, X } from 'lucide-react';
import type { CoreNode, RawSource } from '../types';

interface Props {
  node: CoreNode;
  open: boolean;
  onClose: () => void;
  onUpdateNode: (updated: CoreNode) => void;
}

export function DetailDrawer({ node, open, onClose, onUpdateNode }: Props) {
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(node.summary);
  const [addingSource, setAddingSource] = useState(false);
  const [srcType, setSrcType] = useState('随手速记');
  const [srcTitle, setSrcTitle] = useState('');
  const [srcRaw, setSrcRaw] = useState('');

  if (!open) return null;

  const handleSaveSummary = () => {
    onUpdateNode({ ...node, summary: summaryDraft.trim() || node.summary });
    setEditingSummary(false);
  };

  const handleAddSource = () => {
    if (!srcRaw.trim()) return;
    const next: RawSource = {
      id: `s-${Date.now()}`,
      type: srcType.trim() || '原始碎片',
      title: srcTitle.trim() || '未命名片段',
      time: new Date().toISOString().slice(0, 10),
      raw: srcRaw.trim()
    };
    onUpdateNode({ ...node, sources: [next, ...node.sources] });
    setSrcTitle('');
    setSrcRaw('');
    setAddingSource(false);
  };

  const handleDeleteSource = (sourceId: string) => {
    onUpdateNode({ ...node, sources: node.sources.filter((s) => s.id !== sourceId) });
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
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-sm leading-relaxed text-slate-200">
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

        {/* 原始杂乱来源 */}
        <div className="space-y-2.5 pt-1 flex-1 pb-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">汇流到此节点的杂乱原始来源</span>
            <button
              onClick={() => setAddingSource((v) => !v)}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 注入碎片
            </button>
          </div>

          {addingSource && (
            <div className="p-3 rounded-xl border border-sky-500/40 bg-slate-900/90 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={srcType}
                  onChange={(e) => setSrcType(e.target.value)}
                  placeholder="来源类型（如聊天/账单）"
                  className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <input
                  value={srcTitle}
                  onChange={(e) => setSrcTitle(e.target.value)}
                  placeholder="标题 / 出处"
                  className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
              <textarea
                value={srcRaw}
                onChange={(e) => setSrcRaw(e.target.value)}
                rows={3}
                placeholder="粘贴杂乱的原始消息、聊天摘录、账单片段或灵感..."
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setAddingSource(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  取消
                </button>
                <button
                  onClick={handleAddSource}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-medium hover:bg-sky-400 cursor-pointer"
                >
                  写入本地
                </button>
              </div>
            </div>
          )}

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
                <p className="text-xs leading-relaxed text-slate-400">{s.raw}</p>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}
