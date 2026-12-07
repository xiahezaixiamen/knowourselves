import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  ExternalLink,
  HeartPulse,
  Sparkles,
  X
} from 'lucide-react';
import { parseHealthInput, SAMPLE_HEALTH_TEXT, type HealthDigest } from '../utils/healthSync';

interface Props {
  open: boolean;
  initialRaw?: string;
  autoHintFromShortcut?: boolean;
  onClose: () => void;
  onApplyDigest: (digest: HealthDigest) => Promise<void>;
}

const SHORTCUT_NAME = 'KnowOurselves健康同步';
const CALLBACK_URL = 'https://xiahezaixiamen.github.io/knowourselves/#health-paste';

export function HealthSyncModal({
  open,
  initialRaw = '',
  autoHintFromShortcut = false,
  onClose,
  onApplyDigest
}: Props) {
  const [rawText, setRawText] = useState(initialRaw);
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [clipboardTip, setClipboardTip] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && initialRaw) {
      setRawText(initialRaw);
    }
  }, [open, initialRaw]);

  useEffect(() => {
    if (open && autoHintFromShortcut) {
      setClipboardTip('已从快捷指令返回！点下方「读取剪贴板」即可完成同步。');
    } else if (!open) {
      setClipboardTip(null);
    }
  }, [open, autoHintFromShortcut]);

  if (!open) return null;

  const digest = parseHealthInput(rawText);

  const handleLaunchShortcut = () => {
    const url = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;
    window.location.href = url;
  };

  const handleReadClipboard = async () => {
    setClipboardTip(null);
    try {
      if (!navigator.clipboard?.readText) {
        setClipboardTip('当前浏览器不支持直接读取剪贴板，请长按下方输入框粘贴。');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setClipboardTip('剪贴板为空，请先运行快捷指令或复制数据后重试。');
        return;
      }
      setRawText(text);
    } catch {
      setClipboardTip('浏览器拦截了剪贴板读取，请长按下方输入框手动粘贴。');
    }
  };

  const handleCopyCallbackUrl = async () => {
    try {
      await navigator.clipboard.writeText(CALLBACK_URL);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // 忽略剪贴板异常
    }
  };

  const handleConfirmApply = async () => {
    if (!digest || saving) return;
    setSaving(true);
    try {
      await onApplyDigest(digest);
      setRawText('');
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
            <h3 className="text-sm font-semibold text-slate-100">iPhone 健康同步（近 90 天）</h3>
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
          {/* 一键拉起快捷指令 */}
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-200 font-medium">在手机上一键同步最近 90 天健康</span>
              <span className="text-[11px] text-emerald-400">100% 本地解析</span>
            </div>
            <button
              onClick={handleLaunchShortcut}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 text-white font-medium active:scale-95 hover:opacity-90 transition cursor-pointer shadow-lg"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              拉起「{SHORTCUT_NAME}」快捷指令
            </button>

            <button
              onClick={() => setGuideOpen((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 pt-1 cursor-pointer"
            >
              <span>首次使用？查看 1 分钟快捷指令配置步骤</span>
              {guideOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {guideOpen && (
              <div className="pt-2 border-t border-slate-800/80 space-y-2 text-[11px] text-slate-300 leading-relaxed">
                <p>
                  在 iPhone「快捷指令」App 新建一个名为{' '}
                  <code className="px-1 py-0.5 rounded bg-slate-800 text-sky-300">{SHORTCUT_NAME}</code>{' '}
                  的指令，按顺序添加以下动作：
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400">
                  <li>
                    分别添加「查找健康样本」：类型选{' '}
                    <span className="text-slate-200">步数 / 睡眠 / 静息心率 / 体重 / 体能训练</span>
                    ，过滤条件选「开始日期 在最近 90 天内」。
                  </li>
                  <li>
                    添加「文本」动作，用 <code className="text-sky-300">【步数】</code>、
                    <code className="text-sky-300">【睡眠】</code>、
                    <code className="text-sky-300">【静息心率】</code>、
                    <code className="text-sky-300">【体重】</code>、
                    <code className="text-sky-300">【锻炼】</code> 分段放入对应样本。
                  </li>
                  <li>添加「拷贝至剪贴板」，将上一步文本写入剪贴板。</li>
                  <li>添加「打开 URL」，填入下方回调地址，运行完会自动跳回本页面。</li>
                </ol>
                <div className="flex items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
                  <span className="font-mono text-[10px] text-slate-400 truncate flex-1">{CALLBACK_URL}</span>
                  <button
                    onClick={handleCopyCallbackUrl}
                    className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200 shrink-0 cursor-pointer"
                  >
                    {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copiedUrl ? '已复制' : '复制'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 剪贴板读取 & 文本输入 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-300 font-medium">接收与解析健康数据</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setRawText(SAMPLE_HEALTH_TEXT)}
                  className="text-[11px] text-slate-400 hover:text-sky-300 cursor-pointer"
                >
                  填入示例
                </button>
                <button
                  onClick={handleReadClipboard}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-medium active:scale-95 transition cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" /> 读取剪贴板
                </button>
              </div>
            </div>

            {clipboardTip && (
              <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                {clipboardTip}
              </div>
            )}

            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="从快捷指令拷贝后点上方「读取剪贴板」，或长按此处直接粘贴 JSON / 健康文本..."
              className="w-full rounded-xl bg-slate-900/90 border border-slate-700/80 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-400 font-mono"
            />
          </div>

          {/* 解析预览 */}
          {rawText.trim() && (
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Activity className="w-3.5 h-3.5 text-sky-400" />
                <span>{digest ? '已识别到健康基线（写入前预览）' : '未识别到有效数值，请检查格式'}</span>
              </div>
              {digest && (
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  {digest.steps && (
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800/80">
                      <div className="text-slate-400">日均步数</div>
                      <div className="text-slate-100 font-semibold mt-0.5">
                        {Math.round(digest.steps.avg ?? 0)} 步
                      </div>
                    </div>
                  )}
                  {digest.sleepHours && (
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800/80">
                      <div className="text-slate-400">平均睡眠</div>
                      <div className="text-slate-100 font-semibold mt-0.5">{digest.sleepHours.avg} 小时</div>
                    </div>
                  )}
                  {digest.restingHr && (
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800/80">
                      <div className="text-slate-400">静息心率</div>
                      <div className="text-slate-100 font-semibold mt-0.5">
                        {Math.round(digest.restingHr.avg ?? 0)} bpm
                      </div>
                    </div>
                  )}
                  {digest.weightKg && (
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800/80">
                      <div className="text-slate-400">最新体重</div>
                      <div className="text-slate-100 font-semibold mt-0.5">{digest.weightKg.latest} kg</div>
                    </div>
                  )}
                  {(digest.workoutCount ?? 0) > 0 && (
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800/80 col-span-2">
                      <div className="text-slate-400">体能锻炼</div>
                      <div className="text-slate-100 font-semibold mt-0.5">
                        共 {digest.workoutCount} 次 · 累计 {Math.round(digest.workoutMinutes ?? 0)} 分钟
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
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
            disabled={!digest || saving}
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
