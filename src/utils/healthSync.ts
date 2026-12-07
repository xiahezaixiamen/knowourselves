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
  summaryLine: string;
  rawReport: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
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
      `• 步数：日均 ${Math.round(s.avg ?? 0)} 步（区间 ${Math.round(s.min ?? 0)}~${Math.round(s.max ?? 0)}，共 ${s.count} 条记录）`
    );
  }
  if (partial.sleepHours) {
    const sl = partial.sleepHours;
    parts.push(`平均睡眠 ${sl.avg}h`);
    reportLines.push(
      `• 睡眠：平均 ${sl.avg} 小时/晚（区间 ${sl.min}~${sl.max}h，共 ${sl.count} 条记录）`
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
    parts.push(`锻炼 ${wc} 次/${wm} 分钟`);
    reportLines.push(`• 体能锻炼：共 ${wc} 次，累计 ${wm} 分钟`);
  }

  const summaryLine =
    parts.length > 0
      ? `iPhone 健康（近 ${partial.periodDays} 天）：${parts.join('，')}。`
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
