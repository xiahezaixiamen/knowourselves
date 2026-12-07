import { Unzip, UnzipInflate } from 'fflate';
import type { HealthRawSnapshot, HealthWorkoutRecord } from '../types';

export interface HealthMetricStat {
  avg?: number;
  min?: number;
  max?: number;
  latest?: number;
  count: number;
  unit: string;
}

export interface HealthDigest {
  periodDays: number;
  syncedAt: string;
  steps?: HealthMetricStat;
  sleepHours?: HealthMetricStat;
  restingHr?: HealthMetricStat;
  weightKg?: HealthMetricStat;
  workoutCount?: number;
  workoutMinutes?: number;
  insights?: string[];
  summaryLine: string;
  rawReport: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const WORKOUT_NAME_MAP: Record<string, string> = {
  HKWorkoutActivityTypeTraditionalStrengthTraining: '力量训练',
  HKWorkoutActivityTypeFunctionalStrengthTraining: '功能性力量',
  HKWorkoutActivityTypeCycling: '骑行',
  HKWorkoutActivityTypeRunning: '跑步',
  HKWorkoutActivityTypeWalking: '步行',
  HKWorkoutActivityTypeSwimming: '游泳',
  HKWorkoutActivityTypeHiking: '徒步',
  HKWorkoutActivityTypeYoga: '瑜伽',
  HKWorkoutActivityTypeHighIntensityIntervalTraining: 'HIIT',
  HKWorkoutActivityTypeCoreTraining: '核心训练',
  HKWorkoutActivityTypeElliptical: '椭圆机',
  HKWorkoutActivityTypeRowing: '划船机',
  HKWorkoutActivityTypeBadminton: '羽毛球',
  HKWorkoutActivityTypeBasketball: '篮球'
};

function mapWorkoutType(raw: string | null): string {
  if (!raw) return '其他运动';
  if (WORKOUT_NAME_MAP[raw]) return WORKOUT_NAME_MAP[raw];
  const short = raw.replace('HKWorkoutActivityType', '');
  return short || '其他运动';
}

function getTimeBucket(hour: number): string {
  if (hour >= 5 && hour < 9) return '清晨(5-9点)';
  if (hour >= 9 && hour < 12) return '上午(9-12点)';
  if (hour >= 12 && hour < 18) return '下午(12-18点)';
  if (hour >= 18 && hour < 22) return '晚间(18-22点)';
  return '深夜(22点后)';
}

function calcStat(values: number[], unit: string): HealthMetricStat | undefined {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length === 0) return undefined;
  const sum = valid.reduce((a, b) => a + b, 0);
  return {
    avg: round1(sum / valid.length),
    min: round1(Math.min(...valid)),
    max: round1(Math.max(...valid)),
    latest: round1(valid[valid.length - 1]),
    count: valid.length,
    unit
  };
}

function extractNumbers(input: unknown): number[] {
  if (typeof input === 'number') return Number.isFinite(input) ? [input] : [];
  if (typeof input === 'string') {
    const matches = input.match(/-?\d+(\.\d+)?/g);
    return matches ? matches.map(Number).filter((n) => Number.isFinite(n)) : [];
  }
  if (Array.isArray(input)) {
    const out: number[] = [];
    for (const item of input) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        out.push(item);
      } else if (typeof item === 'string') {
        const num = parseFloat(item);
        if (Number.isFinite(num)) out.push(num);
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const val = obj.value ?? obj.val ?? obj.count ?? obj.hours ?? obj.duration ?? obj.qty;
        if (typeof val === 'number' && Number.isFinite(val)) out.push(val);
        else if (typeof val === 'string') {
          const num = parseFloat(val);
          if (Number.isFinite(num)) out.push(num);
        }
      }
    }
    return out;
  }
  return [];
}

function buildDigest(partial: {
  periodDays: number;
  steps?: HealthMetricStat;
  sleepHours?: HealthMetricStat;
  restingHr?: HealthMetricStat;
  weightKg?: HealthMetricStat;
  workoutCount?: number;
  workoutMinutes?: number;
  insights?: string[];
}): HealthDigest {
  const now = new Date();
  const syncedAt = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;

  const parts: string[] = [];
  const reportLines: string[] = [
    `[iPhone 健康近 ${partial.periodDays} 天基线 · 同步于 ${syncedAt}]`
  ];

  if (partial.steps) {
    const s = partial.steps;
    parts.push(`日均步数 ${Math.round(s.avg ?? 0)}`);
    reportLines.push(
      `• 步数：日均 ${Math.round(s.avg ?? 0)} 步（区间 ${Math.round(s.min ?? 0)}~${Math.round(s.max ?? 0)}，共 ${s.count} 天）`
    );
  }
  if (partial.sleepHours) {
    const sl = partial.sleepHours;
    const lowConfidence = sl.count < 7 ? `（仅 ${sl.count} 天样本，参考性有限）` : '';
    parts.push(`平均睡眠 ${sl.avg}h${lowConfidence}`);
    reportLines.push(
      `• 睡眠：平均 ${sl.avg} 小时/晚${lowConfidence}（区间 ${sl.min}~${sl.max}h，共 ${sl.count} 天）`
    );
  }
  if (partial.restingHr) {
    const hr = partial.restingHr;
    parts.push(`静息心率 ${Math.round(hr.avg ?? 0)} bpm`);
    reportLines.push(
      `• 静息心率：均值 ${Math.round(hr.avg ?? 0)} bpm（最新 ${Math.round(hr.latest ?? 0)} bpm，区间 ${Math.round(hr.min ?? 0)}~${Math.round(hr.max ?? 0)}）`
    );
  }
  if (partial.weightKg) {
    const w = partial.weightKg;
    parts.push(`体重 ${w.latest} kg`);
    reportLines.push(
      `• 体重：最新 ${w.latest} kg（${partial.periodDays} 天均值 ${w.avg} kg，区间 ${w.min}~${w.max} kg）`
    );
  }
  if ((partial.workoutCount ?? 0) > 0 || (partial.workoutMinutes ?? 0) > 0) {
    const wc = partial.workoutCount ?? 0;
    const wm = Math.round(partial.workoutMinutes ?? 0);
    const perWeek = round1(wc / (partial.periodDays / 7));
    parts.push(`锻炼 ${wc} 次/${wm} 分钟（约 ${perWeek} 次/周）`);
    reportLines.push(`• 体能锻炼：共 ${wc} 次，累计 ${wm} 分钟（约 ${perWeek} 次/周）`);
  }

  if (partial.insights && partial.insights.length > 0) {
    reportLines.push('• 行为与趋势洞察：');
    for (const item of partial.insights) {
      reportLines.push(`  - ${item}`);
    }
  }

  const insightText =
    partial.insights && partial.insights.length > 0 ? ` 特征：${partial.insights.join('；')}。` : '';

  const summaryLine =
    parts.length > 0
      ? `iPhone 健康（近 ${partial.periodDays} 天）：${parts.join('，')}。${insightText}`
      : `iPhone 健康（近 ${partial.periodDays} 天）：已同步原始记录。`;

  return {
    ...partial,
    syncedAt,
    summaryLine,
    rawReport: reportLines.join('\n')
  };
}

/**
 * 解析来自 iOS 快捷指令或手动粘贴的近 90 天健康数据。
 * 兼容：
 * 1. 标准 JSON 对象（{ steps, sleep, restingHr, weight, workouts, periodDays }）
 * 2. 快捷指令分段纯文本（【步数】...【睡眠】...【心率】...【体重】...【锻炼】...）
 * 3. 单行键值对文本（步数: 8200 / 睡眠: 7.2h / 心率: 62 / 体重: 68.5）
 */
export function parseHealthInput(rawText: string): HealthDigest | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. 尝试 JSON 解析
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const periodDays =
          typeof parsed.periodDays === 'number' && parsed.periodDays > 0 ? parsed.periodDays : 90;

        const stepsArr = extractNumbers(parsed.steps ?? parsed.步数);
        // 睡眠支持小时或分钟（若均值 > 24 自动按分钟转小时）
        let sleepArr = extractNumbers(parsed.sleep ?? parsed.sleepHours ?? parsed.睡眠);
        if (sleepArr.length > 0 && sleepArr.reduce((a, b) => a + b, 0) / sleepArr.length > 24) {
          sleepArr = sleepArr.map((m) => round1(m / 60));
        }
        const hrArr = extractNumbers(parsed.restingHr ?? parsed.heartRate ?? parsed.心率 ?? parsed.静息心率);
        const weightArr = extractNumbers(parsed.weight ?? parsed.weightKg ?? parsed.体重);

        let workoutCount = 0;
        let workoutMinutes = 0;
        const wk = parsed.workouts ?? parsed.锻炼;
        if (Array.isArray(wk)) {
          workoutCount = wk.length;
          workoutMinutes = extractNumbers(wk).reduce((a, b) => a + b, 0);
        } else if (typeof wk === 'number') {
          workoutCount = wk;
        }
        if (typeof parsed.workoutCount === 'number') workoutCount = parsed.workoutCount;
        if (typeof parsed.workoutMinutes === 'number') workoutMinutes = parsed.workoutMinutes;

        const steps = calcStat(stepsArr, '步');
        const sleepHours = calcStat(sleepArr, 'h');
        const restingHr = calcStat(hrArr, 'bpm');
        const weightKg = calcStat(weightArr, 'kg');

        if (steps || sleepHours || restingHr || weightKg || workoutCount > 0) {
          return buildDigest({
            periodDays,
            steps,
            sleepHours,
            restingHr,
            weightKg,
            workoutCount: workoutCount || undefined,
            workoutMinutes: workoutMinutes || undefined
          });
        }
      }
    } catch {
      // 回退到文本解析
    }
  }

  // 2. 分段或键值对文本解析
  const sections: Record<'steps' | 'sleep' | 'hr' | 'weight' | 'workout', number[]> = {
    steps: [],
    sleep: [],
    hr: [],
    weight: [],
    workout: []
  };

  let currentSection: keyof typeof sections | null = null;
  const lines = trimmed.split(/\r?\n/);

  for (const line of lines) {
    const l = line.trim();
    if (!l) continue;

    if (/^(【|#|\[)?\s*(步数|steps)/i.test(l)) {
      currentSection = 'steps';
      sections.steps.push(...extractNumbers(l));
      continue;
    }
    if (/^(【|#|\[)?\s*(睡眠|sleep)/i.test(l)) {
      currentSection = 'sleep';
      sections.sleep.push(...extractNumbers(l));
      continue;
    }
    if (/^(【|#|\[)?\s*(静息心率|心率|heart|hr|resting)/i.test(l)) {
      currentSection = 'hr';
      sections.hr.push(...extractNumbers(l));
      continue;
    }
    if (/^(【|#|\[)?\s*(体重|weight)/i.test(l)) {
      currentSection = 'weight';
      sections.weight.push(...extractNumbers(l));
      continue;
    }
    if (/^(【|#|\[)?\s*(锻炼|运动|workout)/i.test(l)) {
      currentSection = 'workout';
      sections.workout.push(...extractNumbers(l));
      continue;
    }

    if (currentSection) {
      sections[currentSection].push(...extractNumbers(l));
    }
  }

  let sleepVals = sections.sleep;
  if (sleepVals.length > 0 && sleepVals.reduce((a, b) => a + b, 0) / sleepVals.length > 24) {
    sleepVals = sleepVals.map((m) => round1(m / 60));
  }

  const steps = calcStat(sections.steps, '步');
  const sleepHours = calcStat(sleepVals, 'h');
  const restingHr = calcStat(sections.hr, 'bpm');
  const weightKg = calcStat(sections.weight, 'kg');
  const workoutCount = sections.workout.length > 0 ? sections.workout.length : undefined;
  const workoutMinutes =
    sections.workout.length > 0 ? sections.workout.reduce((a, b) => a + b, 0) : undefined;

  if (!steps && !sleepHours && !restingHr && !weightKg && !workoutCount) {
    return null;
  }

  return buildDigest({
    periodDays: 90,
    steps,
    sleepHours,
    restingHr,
    weightKg,
    workoutCount,
    workoutMinutes
  });
}

export const SAMPLE_HEALTH_TEXT = `【步数】
7840, 9120, 6430, 10250, 8650, 7210, 9540
【睡眠】
7.1, 6.8, 7.5, 6.4, 7.8, 7.2, 6.9
【静息心率】
63, 61, 64, 62, 60, 62
【体重】
68.8, 68.5, 68.3, 68.1
【锻炼】
45, 30, 50, 40`;

export interface ExportParseProgress {
  percent: number;
  scannedRecords: number;
  stage: string;
}

function getAttr(tag: string, name: string): string | null {
  const key = `${name}="`;
  const idx = tag.indexOf(key);
  if (idx === -1) return null;
  const start = idx + key.length;
  const end = tag.indexOf('"', start);
  if (end === -1) return null;
  return tag.slice(start, end);
}

function parseAppleDateMs(s: string): number {
  // "2026-12-01 08:00:00 +0800" -> "2026-12-01T08:00:00+08:00"
  if (s.length < 19) return NaN;
  const iso = `${s.slice(0, 10)}T${s.slice(11, 19)}`;
  return Date.parse(iso);
}

/**
 * 基于本地持久化的 90 天健康原始快照，纯同步执行第二层分析（支持未来算法升级后一键重算）。
 */
export function analyzeHealthSnapshot(snapshot: HealthRawSnapshot): HealthDigest {
  const periodDays = snapshot.periodDays || 90;
  const recent14Date = new Date(Date.now() - 14 * 86400 * 1000).toISOString().slice(0, 10);

  const stepsArr = Object.values(snapshot.dailySteps);
  const sleepArr = Object.values(snapshot.dailySleepHours).filter((h) => h >= 0.5 && h <= 18);
  const hrArr = Object.values(snapshot.dailyRestingHr);
  const weightArr = snapshot.weights.map((w) => w.kg);

  const steps = calcStat(stepsArr, '步');
  const sleepHours = calcStat(sleepArr, 'h');
  const restingHr = calcStat(hrArr, 'bpm');
  const weightKg = calcStat(weightArr, 'kg');

  const workoutCount = snapshot.workouts.length;
  const workoutMinutes = snapshot.workouts.reduce((sum, w) => sum + w.minutes, 0);

  const insights: string[] = [];
  if (workoutCount > 0) {
    const workoutTypes = new Map<string, number>();
    const workoutBuckets = new Map<string, number>();
    for (const w of snapshot.workouts) {
      workoutTypes.set(w.type, (workoutTypes.get(w.type) || 0) + 1);
      const bucket = getTimeBucket(w.hour);
      workoutBuckets.set(bucket, (workoutBuckets.get(bucket) || 0) + 1);
    }

    const topTypes = Array.from(workoutTypes.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, cnt]) => `${name} ${cnt}次(${Math.round((cnt / workoutCount) * 100)}%)`);
    if (topTypes.length > 0) {
      insights.push(`运动构成以 ${topTypes.join('、')} 为主，单次均长 ${Math.round(workoutMinutes / workoutCount)} 分钟`);
    }
    const topBucket = Array.from(workoutBuckets.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topBucket) {
      insights.push(`偏好${topBucket[0]}锻炼（占 ${Math.round((topBucket[1] / workoutCount) * 100)}%）`);
    }
  }

  const stepEntries = Object.entries(snapshot.dailySteps);
  if (stepEntries.length >= 14) {
    let recentSum = 0;
    let recentCnt = 0;
    let prevSum = 0;
    let prevCnt = 0;
    let wdSum = 0;
    let wdCnt = 0;
    let weSum = 0;
    let weCnt = 0;

    for (const [day, val] of stepEntries) {
      if (day >= recent14Date) {
        recentSum += val;
        recentCnt += 1;
      } else {
        prevSum += val;
        prevCnt += 1;
      }
      const dow = new Date(`${day}T12:00:00`).getDay();
      if (dow === 0 || dow === 6) {
        weSum += val;
        weCnt += 1;
      } else {
        wdSum += val;
        wdCnt += 1;
      }
    }

    if (recentCnt >= 5 && prevCnt >= 10) {
      const rAvg = recentSum / recentCnt;
      const pAvg = prevSum / prevCnt;
      const pct = Math.round(((rAvg - pAvg) / Math.max(1, pAvg)) * 100);
      if (Math.abs(pct) >= 10) {
        insights.push(`近 14 天日均步数较前期${pct > 0 ? '提升' : '下降'} ${Math.abs(pct)}%`);
      }
    }

    if (wdCnt >= 5 && weCnt >= 2) {
      const wdAvg = Math.round(wdSum / wdCnt);
      const weAvg = Math.round(weSum / weCnt);
      const diffPct = Math.round(((weAvg - wdAvg) / Math.max(1, wdAvg)) * 100);
      if (Math.abs(diffPct) >= 15) {
        insights.push(
          diffPct > 0
            ? `周末活动量(${weAvg}步)明显高于工作日(${wdAvg}步)`
            : `工作日活动量(${wdAvg}步)高于周末(${weAvg}步)`
        );
      }
    }
  }

  return buildDigest({
    periodDays,
    steps,
    sleepHours,
    restingHr,
    weightKg,
    workoutCount: workoutCount || undefined,
    workoutMinutes: workoutMinutes || undefined,
    insights: insights.length > 0 ? insights : undefined
  });
}

/**
 * 流式解析 iPhone「健康」导出的 export.zip 或 export.xml，并返回可持久化的 90 天快照与分析摘要。
 */
export async function parseHealthExportFile(
  file: File,
  onProgress?: (p: ExportParseProgress) => void
): Promise<{ digest: HealthDigest; snapshot: HealthRawSnapshot }> {
  const periodDays = 90;
  const cutoffDate = new Date(Date.now() - periodDays * 86400 * 1000).toISOString().slice(0, 10);

  const dailySteps = new Map<string, number>();
  const dailySleepMin = new Map<string, number>();
  const dailyHr = new Map<string, { sum: number; count: number }>();
  const weights90: { date: string; kg: number }[] = [];
  const workouts: HealthWorkoutRecord[] = [];
  let latestWeight: { date: string; kg: number } | null = null;
  let scannedRecords = 0;

  const decoder = new TextDecoder('utf-8');
  let carry = '';
  let foundXml = false;

  const processXmlChunk = (textChunk: string) => {
    const buf = carry + textChunk;
    let pos = 0;

    while (true) {
      const recIdx = buf.indexOf('<Record ', pos);
      const wkIdx = buf.indexOf('<Workout ', pos);

      let nextIdx = -1;
      let isWorkout = false;
      if (recIdx !== -1 && (wkIdx === -1 || recIdx < wkIdx)) {
        nextIdx = recIdx;
      } else if (wkIdx !== -1) {
        nextIdx = wkIdx;
        isWorkout = true;
      }

      if (nextIdx === -1) {
        // 保留尾部可能截断的标签前缀
        const tailLen = Math.min(buf.length - pos, 32);
        carry = buf.slice(buf.length - tailLen);
        break;
      }

      const endIdx = buf.indexOf('>', nextIdx);
      if (endIdx === -1) {
        carry = buf.slice(nextIdx);
        break;
      }

      const tag = buf.slice(nextIdx, endIdx + 1);
      pos = endIdx + 1;
      scannedRecords += 1;

      if (isWorkout) {
        const startDate = getAttr(tag, 'startDate');
        if (startDate && startDate.slice(0, 10) >= cutoffDate) {
          const durStr = getAttr(tag, 'duration');
          if (durStr) {
            const dur = parseFloat(durStr);
            if (Number.isFinite(dur) && dur > 0) {
              const unit = getAttr(tag, 'durationUnit') || 'min';
              const mins = unit === 's' ? dur / 60 : unit === 'hr' || unit === 'h' ? dur * 60 : dur;
              const actName = mapWorkoutType(getAttr(tag, 'workoutActivityType'));
              const hour = parseInt(startDate.slice(11, 13), 10);
              workouts.push({
                date: startDate.slice(0, 10),
                hour: Number.isFinite(hour) ? hour : 12,
                type: actName,
                minutes: round1(mins)
              });
            }
          }
        }
        continue;
      }

      const type = getAttr(tag, 'type');
      if (!type) continue;

      if (type === 'HKQuantityTypeIdentifierStepCount') {
        const startDate = getAttr(tag, 'startDate');
        if (!startDate) continue;
        const day = startDate.slice(0, 10);
        if (day < cutoffDate) continue;
        const val = parseFloat(getAttr(tag, 'value') || '');
        if (Number.isFinite(val) && val > 0) {
          dailySteps.set(day, (dailySteps.get(day) || 0) + val);
        }
      } else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') {
        const startDate = getAttr(tag, 'startDate');
        if (!startDate) continue;
        const day = startDate.slice(0, 10);
        if (day < cutoffDate) continue;
        const val = parseFloat(getAttr(tag, 'value') || '');
        if (Number.isFinite(val) && val > 0) {
          const cur = dailyHr.get(day) || { sum: 0, count: 0 };
          cur.sum += val;
          cur.count += 1;
          dailyHr.set(day, cur);
        }
      } else if (type === 'HKQuantityTypeIdentifierBodyMass') {
        const startDate = getAttr(tag, 'startDate');
        if (!startDate) continue;
        const day = startDate.slice(0, 10);
        let val = parseFloat(getAttr(tag, 'value') || '');
        if (!Number.isFinite(val) || val <= 0) continue;
        const unit = getAttr(tag, 'unit');
        if (unit === 'lb') val = round1(val * 0.453592);
        if (!latestWeight || day >= latestWeight.date) {
          latestWeight = { date: day, kg: round1(val) };
        }
        if (day >= cutoffDate) {
          weights90.push({ date: day, kg: round1(val) });
        }
      } else if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
        const val = getAttr(tag, 'value') || '';
        // 只统计真正入睡状态，排除仅“卧床(InBed)”与“清醒(Awake)”
        if (!val.includes('Asleep')) continue;
        const startDate = getAttr(tag, 'startDate');
        const endDate = getAttr(tag, 'endDate');
        if (!startDate || !endDate) continue;
        const day = endDate.slice(0, 10);
        if (day < cutoffDate) continue;
        const ms = parseAppleDateMs(endDate) - parseAppleDateMs(startDate);
        if (Number.isFinite(ms) && ms > 0 && ms < 18 * 3600 * 1000) {
          dailySleepMin.set(day, (dailySleepMin.get(day) || 0) + ms / 60000);
        }
      }
    }
  };

  const isZip = file.name.toLowerCase().endsWith('.zip') || file.type.includes('zip');
  const totalBytes = Math.max(1, file.size);
  let readBytes = 0;

  if (isZip) {
    const unzipper = new Unzip((stream) => {
      const lower = stream.name.toLowerCase();
      // 兼容英文版 export.xml 与中文版 iOS 导出的 导出.xml，排除临床文档 export_cda.xml
      const isMainXml =
        lower.endsWith('.xml') &&
        !lower.includes('cda') &&
        (lower.endsWith('export.xml') || lower.endsWith('导出.xml') || !lower.includes('/electrocardiograms/'));
      if (isMainXml && !foundXml) {
        foundXml = true;
        stream.ondata = (err, data, final) => {
          if (err) throw err;
          if (data && data.length > 0) {
            processXmlChunk(decoder.decode(data, { stream: !final }));
          } else if (final) {
            processXmlChunk(decoder.decode());
          }
        };
        stream.start();
      }
    });
    unzipper.register(UnzipInflate);

    const reader = file.stream().getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        unzipper.push(new Uint8Array(0), true);
        break;
      }
      if (value) {
        readBytes += value.byteLength;
        unzipper.push(value, false);
        onProgress?.({
          percent: Math.min(99, Math.round((readBytes / totalBytes) * 100)),
          scannedRecords,
          stage: foundXml ? '正在流式解析健康记录...' : '正在定位 export.xml...'
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } else {
    foundXml = true;
    const reader = file.stream().getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        processXmlChunk(decoder.decode());
        break;
      }
      if (value) {
        readBytes += value.byteLength;
        processXmlChunk(decoder.decode(value, { stream: true }));
        onProgress?.({
          percent: Math.min(99, Math.round((readBytes / totalBytes) * 100)),
          scannedRecords,
          stage: '正在流式解析 export.xml...'
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }

  if (!foundXml) {
    throw new Error('压缩包中未找到 export.xml，请确认选择的是 iPhone「健康」导出的 export.zip');
  }

  const dailySleepHoursObj: Record<string, number> = {};
  for (const [day, mins] of dailySleepMin.entries()) {
    const h = round1(mins / 60);
    if (h >= 0.5 && h <= 18) {
      dailySleepHoursObj[day] = h;
    }
  }

  const dailyRestingHrObj: Record<string, number> = {};
  for (const [day, v] of dailyHr.entries()) {
    dailyRestingHrObj[day] = round1(v.sum / v.count);
  }

  const dailyStepsObj: Record<string, number> = {};
  for (const [day, val] of dailySteps.entries()) {
    dailyStepsObj[day] = Math.round(val);
  }

  const finalWeights = weights90.length > 0 ? weights90 : latestWeight ? [latestWeight] : [];

  if (
    Object.keys(dailyStepsObj).length === 0 &&
    Object.keys(dailySleepHoursObj).length === 0 &&
    Object.keys(dailyRestingHrObj).length === 0 &&
    finalWeights.length === 0 &&
    workouts.length === 0
  ) {
    throw new Error('已扫描文件，但近 90 天内未找到步数、睡眠、心率、体重或锻炼记录');
  }

  onProgress?.({
    percent: 100,
    scannedRecords,
    stage: '解析完成'
  });

  const snapshot: HealthRawSnapshot = {
    id: 'health_90d',
    capturedAt: new Date().toISOString(),
    periodDays,
    dailySteps: dailyStepsObj,
    dailySleepHours: dailySleepHoursObj,
    dailyRestingHr: dailyRestingHrObj,
    weights: finalWeights,
    workouts
  };

  return {
    digest: analyzeHealthSnapshot(snapshot),
    snapshot
  };
}
