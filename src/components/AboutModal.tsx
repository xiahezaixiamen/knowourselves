import { X, Sparkles } from 'lucide-react';
import { APP_VERSION, CHANGELOG } from '../data/changelog';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[82vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-slate-900 border-t sm:border border-slate-700/70 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">关于与更新</h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
              v{APP_VERSION}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs leading-relaxed text-slate-300 space-y-1">
            <div className="font-medium text-slate-100">KnowOurselves · 个人全息资料库与 AI 上下文编译器</div>
            <p className="text-slate-400">
              100% 本地优先（Local-First），所有个人资料仅保存在你的本地设备中，不经过任何第三方云端服务器。
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-400">版本更新记录</div>
            {CHANGELOG.map((entry, idx) => (
              <div
                key={entry.version}
                className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/50 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-sky-400">v{entry.version}</span>
                    {idx === 0 && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        当前版本
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-500">{entry.date}</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-disc pl-4">
                  {entry.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
