import { useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileArchive,
  HeartPulse,
  RefreshCw,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type { HealthRawSnapshot } from '../types';
import {
  analyzeHealthSnapshot,
  parseHealthExportFile,
  parseHealthInput,
  SAMPLE_HEALTH_TEXT,
  type ExportParseProgress,
  type HealthDigest
} from '../utils/healthSync';

interface Props {
  open: boolean;
  savedSnapshot?: HealthRawSnapshot | null;
  onClose: () => void;
  onApplyDigest: (digest: HealthDigest, snapshot?: HealthRawSnapshot) => Promise<void>;
  onDeleteSnapshot: () => Promise<void>;
}

export function HealthSyncModal({
  open,
  savedSnapshot,
  onClose,
  onApplyDigest,
  onDeleteSnapshot
}: Props) {
  const [rawText, setRawText] = useState('');
  const [fileResult, setFileResult] = useState<{
    digest: HealthDigest;
    snapshot?: HealthRawSnapshot;
  } | null>(null);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<ExportParseProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [clipboardTip, setClipboardTip] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteSnap, setConfirmDeleteSnap] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const textDigest = rawText.trim() ? parseHealthInput(rawText) : null;
  const activeDigest = fileResult?.digest || textDigest;

  const handleSelectExportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setFileResult(null);
    setParsing(true);
    setProgress({ percent: 0, scannedRecords: 0, stage: '准备读取文件...' });

    try {
      const result = await parseHealthExportFile(file, (p) => setProgress(p));
      setFileResult(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '解析失败，请确认选择的是 export.zip 或 export.xml');
      setProgress(null);
    } finally {
      setParsing(false);
    }
  };

  const handleReanalyzeSnapshot = () => {
    if (!savedSnapshot) return;
    setErrorMsg(null);
    setProgress(null);
    const digest = analyzeHealthSnapshot(savedSnapshot);
    setFileResult({ digest, snapshot: savedSnapshot });
  };

  const handleReadClipboard = async () => {
    setClipboardTip(null);
    setFileResult(null);
    try {
      if (!navigator.clipboard?.readText) {
        setClipboardTip('当前浏览器不支持直接读取剪贴板，请长按下方输入框粘贴。');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setClipboardTip('剪贴板为空，请先复制数据后重试。');
        return;
      }
      setRawText(text);
    } catch {
      setClipboardTip('浏览器拦截了剪贴板读取，请长按下方输入框手动粘贴。');
    }
  };

  const handleConfirmApply = async () => {
    if (!activeDigest || saving) return;
    setSaving(true);
    try {
      await onApplyDigest(activeDigest, fileResult?.snapshot);
      setRawText('');
      setFileResult(null);
      setProgress(null);
      onClose();
    } finally {
      setSaving(false);
    }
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
          {/* 已保留的 90 天原始数据快照（支持免重新导出，直接用最新算法重算） */}
          {savedSnapshot && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sky-200 font-medium">已保留近 90 天本地健康数据</span>
                <span className="text-[11px] font-mono text-sky-300/80">
                  {savedSnapshot.capturedAt.slice(0, 10)}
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
                  <RefreshCw className="w-3.5 h-3.5" /> 重新解析
                </button>
                {confirmDeleteSnap ? (
                  <button
                    onClick={async () => {
                      await onDeleteSnapshot();
                      setFileResult(null);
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
              <span className="text-[11px] text-emerald-400">100% 离线保留近 90 天</span>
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
              {parsing ? '正在流式解析中...' : '选择 export.zip 或 export.xml'}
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

          {/* 解析结果预览 */}
          {activeDigest && (
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium">
                <Activity className="w-3.5 h-3.5" />
                <span>已提炼近 {activeDigest.periodDays} 天健康基线（写入前预览）</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {activeDigest.steps && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">日均步数</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      {Math.round(activeDigest.steps.avg ?? 0)} 步
                    </div>
                  </div>
                )}
                {activeDigest.sleepHours && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">平均睡眠</div>
                    <div className="text-slate-100 font-semibold mt-0.5">{activeDigest.sleepHours.avg} 小时</div>
                  </div>
                )}
                {activeDigest.restingHr && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">静息心率</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      {Math.round(activeDigest.restingHr.avg ?? 0)} bpm
                    </div>
                  </div>
                )}
                {activeDigest.weightKg && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80">
                    <div className="text-slate-400">最新体重</div>
                    <div className="text-slate-100 font-semibold mt-0.5">{activeDigest.weightKg.latest} kg</div>
                  </div>
                )}
                {(activeDigest.workoutCount ?? 0) > 0 && (
                  <div className="bg-slate-950/70 rounded-lg p-2.5 border border-slate-800/80 col-span-2">
                    <div className="text-slate-400">体能锻炼</div>
                    <div className="text-slate-100 font-semibold mt-0.5">
                      共 {activeDigest.workoutCount} 次 · 累计 {Math.round(activeDigest.workoutMinutes ?? 0)} 分钟
                    </div>
                  </div>
                )}
              </div>
              {activeDigest.insights && activeDigest.insights.length > 0 && (
                <div className="pt-2 border-t border-slate-800/80 space-y-1 text-[11px] text-sky-200">
                  {activeDigest.insights.map((line, i) => (
                    <div key={i}>• {line}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 折叠高级选项：文本粘贴兜底 */}
          <div className="border-t border-slate-800/80 pt-2">
            <button
              onClick={() => setAdvancedOpen((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
            >
              <span>手动文本粘贴 / 示例体验</span>
              {advancedOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {advancedOpen && (
              <div className="mt-2 space-y-2">
                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => {
                      setFileResult(null);
                      setRawText(SAMPLE_HEALTH_TEXT);
                    }}
                    className="text-[11px] text-slate-400 hover:text-sky-300 cursor-pointer"
                  >
                    填入示例体验
                  </button>
                  <button
                    onClick={handleReadClipboard}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-medium active:scale-95 transition cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" /> 读取剪贴板
                  </button>
                </div>

                {clipboardTip && (
                  <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    {clipboardTip}
                  </div>
                )}

                <textarea
                  rows={3}
                  value={rawText}
                  onChange={(e) => {
                    setFileResult(null);
                    setRawText(e.target.value);
                  }}
                  placeholder="粘贴 JSON 或健康文本..."
                  className="w-full rounded-xl bg-slate-900/90 border border-slate-700/80 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-400 font-mono"
                />
              </div>
            )}
          </div>
        </div>

        {/* 底部操作 */}
        <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950/60">
          <button
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            取消
          </button>
          <button
            onClick={handleConfirmApply}
            disabled={!activeDigest || saving || parsing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 text-xs font-medium cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {saving ? '写入中...' : '写入「作息与生活习惯」节点'}
          </button>
        </div>
      </div>
    </div>
  );
}
