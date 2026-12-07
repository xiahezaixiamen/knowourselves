import { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileArchive,
  HeartPulse,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react';
import type { HealthRawSnapshot } from '../types';
import {
  analyzeHealthSnapshot,
  formatSnapshotSizeKb,
  parseHealthExportFile,
  type ExportParseProgress,
  type HealthDigest
} from '../utils/healthSync';

interface Props {
  open: boolean;
  savedSnapshot?: HealthRawSnapshot | null;
  onClose: () => void;
  onApplyDigest: (digest: HealthDigest, snapshot?: HealthRawSnapshot) => Promise<void>;
  onDeleteSnapshot: () => Promise<void>;
  onViewTargetNode: () => void;
}

export function HealthSyncModal({
  open,
  savedSnapshot,
  onClose,
  onApplyDigest,
  onDeleteSnapshot,
  onViewTargetNode
}: Props) {
  const [appliedDigest, setAppliedDigest] = useState<HealthDigest | null>(null);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<ExportParseProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteSnap, setConfirmDeleteSnap] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleSelectExportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setAppliedDigest(null);
    setParsing(true);
    setProgress({ percent: 0, scannedRecords: 0, stage: '准备读取文件...' });

    try {
      const result = await parseHealthExportFile(file, (p) => setProgress(p));
      await onApplyDigest(result.digest, result.snapshot);
      setAppliedDigest(result.digest);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '解析失败，请确认选择的是 export.zip 或 export.xml');
      setProgress(null);
    } finally {
      setParsing(false);
    }
  };

  const handleReanalyzeSnapshot = async () => {
    if (!savedSnapshot || parsing) return;
    setErrorMsg(null);
    setProgress(null);
    const digest = analyzeHealthSnapshot(savedSnapshot);
    await onApplyDigest(digest, savedSnapshot);
    setAppliedDigest(digest);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-2xl bg-[#0e1526] border border-slate-700/70 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-rose-400" />
            <h3 className="text-sm font-semibold text-slate-100">iPhone 健康数据（近 90 天）</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 主体内容 */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* 自动写入成功反馈 + 结果摘要 */}
          {appliedDigest && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-emerald-300 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>已自动导入并更新到「作息与生活习惯」节点</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {(appliedDigest.profile?.sex ||
                  appliedDigest.profile?.age ||
                  appliedDigest.profile?.heightCm ||
                  appliedDigest.weightKg ||
                  appliedDigest.bodyFatPct) && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80 col-span-2">
                    <div className="text-slate-400">基础身体档案</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      {[
                        appliedDigest.profile?.sex,
                        appliedDigest.profile?.age ? `${appliedDigest.profile.age}岁` : null,
                        appliedDigest.profile?.heightCm ? `${appliedDigest.profile.heightCm} cm` : null,
                        appliedDigest.weightKg ? `${appliedDigest.weightKg.latest} kg` : null,
                        appliedDigest.bodyFatPct ? `体脂 ${appliedDigest.bodyFatPct.latest}%` : null
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                )}
                {appliedDigest.steps && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">日均步数</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      {Math.round(appliedDigest.steps.avg ?? 0)} 步
                    </div>
                  </div>
                )}
                {appliedDigest.activeKcal && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">日均活动消耗</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      {Math.round(appliedDigest.activeKcal.avg ?? 0)} kcal
                    </div>
                  </div>
                )}
                {appliedDigest.sleepHours && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">平均睡眠</div>
                    <div className="text-slate-100 font-semibold mt-0.5">{appliedDigest.sleepHours.avg} 小时</div>
                  </div>
                )}
                {appliedDigest.restingHr && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">静息心率</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      {Math.round(appliedDigest.restingHr.avg ?? 0)} bpm
                    </div>
                  </div>
                )}
                {(appliedDigest.workoutCount ?? 0) > 0 && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80 col-span-2">
                    <div className="text-slate-400">体能锻炼</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      共 {appliedDigest.workoutCount} 次 · 累计 {Math.round(appliedDigest.workoutMinutes ?? 0)} 分钟
                    </div>
                  </div>
                )}
              </div>
              {appliedDigest.insights && appliedDigest.insights.length > 0 && (
                <div className="pt-2 border-t border-emerald-500/20 space-y-1 text-[11px] text-sky-200">
                  {appliedDigest.insights.map((line, i) => (
                    <div key={i}>• {line}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 已保留的 90 天原始数据快照（支持免重新导出，直接用最新算法重算并自动写入） */}
          {savedSnapshot && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sky-200 font-medium">已保留近 90 天本地健康数据</span>
                <span className="text-[11px] font-mono text-sky-300/80">
                  {formatSnapshotSizeKb(savedSnapshot)} · {savedSnapshot.capturedAt.slice(0, 10)}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                含 {Object.keys(savedSnapshot.dailySteps).length} 天步数、
                {Object.keys(savedSnapshot.dailyRestingHr).length} 天心率、
                {savedSnapshot.workouts.length} 次锻炼记录。后续升级算法可直接重算，无需重新导出压缩包。
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleReanalyzeSnapshot}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-medium active:scale-95 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> 重新解析并更新
                </button>
                {confirmDeleteSnap ? (
                  <button
                    onClick={async () => {
                      await onDeleteSnapshot();
                      setAppliedDigest(null);
                      setConfirmDeleteSnap(false);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-medium active:scale-95 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 确认删除
                  </button>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteSnap(true)}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-medium active:scale-95 transition cursor-pointer"
                    title="删除本地保留的健康数据"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 删除
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 主入口：零配置直接选择 export.zip / export.xml */}
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-100 font-medium">导入 iPhone 健康压缩包</span>
              <span className="text-[11px] text-emerald-400">解析完成自动写入</span>
            </div>

            <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-400 leading-relaxed">
              <li>打开 iPhone「健康」App → 右上角头像 → 拉到底点「导出所有健康数据」</li>
              <li>存储到「文件」后，点下方按钮选中 <code className="text-sky-300">export.zip</code></li>
            </ol>

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={parsing}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 text-white font-medium active:scale-95 hover:opacity-90 disabled:opacity-50 transition cursor-pointer shadow-lg"
            >
              <FileArchive className="w-4 h-4" />
              {parsing ? '正在后台流式解析中...' : '选择 export.zip 或 export.xml'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.xml,application/zip,text/xml,application/xml"
              onChange={handleSelectExportFile}
              className="hidden"
            />

            {progress && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>{progress.stage}</span>
                  <span className="font-mono text-sky-300">
                    {progress.percent}% · {progress.scannedRecords.toLocaleString()} 条
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-400 to-sky-400 transition-all duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-2">
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        {/* 底部操作 */}
        <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950/60">
          {appliedDigest ? (
            <>
              <button
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                完成
              </button>
              <button
                onClick={() => {
                  onClose();
                  onViewTargetNode();
                }}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-medium cursor-pointer"
              >
                查看「作息与生活习惯」节点
              </button>
            </>
          ) : (
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              关闭
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
