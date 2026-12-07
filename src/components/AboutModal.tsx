import { useRef, useState } from 'react';
import { X, Sparkles, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { APP_VERSION, CHANGELOG } from '../data/changelog';

interface Props {
  open: boolean;
  onClose: () => void;
}

type UpdateState =
  | { status: 'idle'; message?: string }
  | { status: 'checking'; message: string }
  | { status: 'updating'; message: string }
  | { status: 'latest'; message: string }
  | { status: 'error'; message: string };

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function AboutModal({ open, onClose }: Props) {
  const [upd, setUpd] = useState<UpdateState>({ status: 'idle' });
  const controllerHandlerRef = useRef<(() => void) | null>(null);

  if (!open) return null;

  const handleCheckUpdate = async () => {
    if (upd.status === 'checking' || upd.status === 'updating') return;

    if (!('serviceWorker' in navigator)) {
      setUpd({ status: 'error', message: '当前浏览器不支持离线缓存，直接刷新页面即可获取最新版。' });
      return;
    }

    setUpd({ status: 'checking', message: '正在向服务器确认最新版本…' });
    let reloading = false;

    if (controllerHandlerRef.current) {
      navigator.serviceWorker.removeEventListener('controllerchange', controllerHandlerRef.current);
      controllerHandlerRef.current = null;
    }

    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      setUpd({ status: 'updating', message: '新版本已就绪，正在刷新…' });
      setTimeout(() => window.location.reload(), 180);
    };
    controllerHandlerRef.current = onControllerChange;
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });

    try {
      const res = await fetch(`./?probe=${Date.now()}`, { cache: 'no-store' });
      const html = await res.text();
      const match = /name="app-version"\s+content="([^"]+)"/.exec(html);
      const serverVer = match ? match[1].trim() : '';

      if (serverVer && compareSemver(serverVer, APP_VERSION) <= 0) {
        setUpd({ status: 'latest', message: `已是最新版本（v${APP_VERSION}）。` });
        return;
      }

      setUpd({ status: 'updating', message: `发现新版本 v${serverVer || '?'}，正在拉取更新…` });

      try {
        const reg = await navigator.serviceWorker.register(`./sw.js?v=${serverVer || Date.now()}`, {
          updateViaCache: 'none'
        });
        await reg.update();
      } catch {
        // 交由下方兜底提示
      }

      setTimeout(() => {
        if (reloading) return;
        setUpd({
          status: 'error',
          message: `服务器上已是 v${serverVer || '?'}，请关闭页面重新打开或手动刷新即可生效。`
        });
      }, 8000);
    } catch {
      setUpd({ status: 'error', message: '检查更新失败，请确认网络连接后再试。' });
    }
  };

  const isBusy = upd.status === 'checking' || upd.status === 'updating';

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
          <div className="flex items-center gap-2">
            <button
              onClick={handleCheckUpdate}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30 text-xs font-medium hover:bg-sky-500/25 disabled:opacity-60 active:scale-95 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              {upd.status === 'checking' ? '检查中…' : upd.status === 'updating' ? '更新中…' : '检查更新'}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {upd.status !== 'idle' && upd.message && (
            <div
              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs border ${
                upd.status === 'latest'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : upd.status === 'error'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-sky-500/10 border-sky-500/30 text-sky-300'
              }`}
            >
              {upd.status === 'latest' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : upd.status === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
              )}
              <span>{upd.message}</span>
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs leading-relaxed text-slate-300 space-y-1">
            <div className="font-medium text-slate-100">KnowOurselves · 个人全息资料库与 AI 上下文编译器</div>
            <p className="text-slate-400">
              100% 本地优先（Local-First），所有个人资料仅保存在你的本地设备中，不经过任何第三方云端服务器。
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-400">版本更新记录（最近 5 个版本）</div>
            {CHANGELOG.slice(0, 5).map((entry, idx) => (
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
