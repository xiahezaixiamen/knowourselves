import type { HealthProfile, HealthRawSnapshot, RawSource } from '../types';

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
  profile?: HealthProfile;
  steps?: HealthMetricStat;
  activeKcal?: HealthMetricStat;
  sleepHours?: HealthMetricStat;
  restingHr?: HealthMetricStat;
  weightKg?: HealthMetricStat;
  bodyFatPct?: HealthMetricStat;
  workoutCount?: number;
  workoutMinutes?: number;
  insights?: string[];
  synapses: RawSource[];
  summaryLine: string;
  rawReport: string;
}

export interface ExportParseProgress {
  percent: number;
  scannedRecords: number;
  stage: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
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

function buildDigest(partial: {
  periodDays: number;
  profile?: HealthProfile;
  steps?: HealthMetricStat;
  activeKcal?: HealthMetricStat;
  sleepHours?: HealthMetricStat;
  restingHr?: HealthMetricStat;
  weightKg?: HealthMetricStat;
  bodyFatPct?: HealthMetricStat;
  workoutCount?: number;
  workoutMinutes?: number;
  workoutInsights?: string[];
  activityInsights?: string[];
  insights?: string[];
}): HealthDigest {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const syncedAt = `${today} ${now.toTimeString().slice(0, 5)}`;

  const parts: string[] = [];
  const reportLines: string[] = [
    `[iPhone 健康近 ${partial.periodDays} 天基线 · 同步于 ${syncedAt}]`
  ];
  const synapses: RawSource[] = [];

  const profileBits: string[] = [];
  if (partial.profile?.sex) profileBits.push(partial.profile.sex);
  if (partial.profile?.age) profileBits.push(`${partial.profile.age}岁`);
  if (partial.profile?.heightCm) profileBits.push(`身高 ${partial.profile.heightCm}cm`);
  if (partial.weightKg?.latest) profileBits.push(`体重 ${partial.weightKg.latest}kg`);
  if (partial.bodyFatPct?.latest) profileBits.push(`体脂 ${partial.bodyFatPct.latest}%`);

  if (profileBits.length > 0) {
    parts.push(profileBits.join(' / '));
    reportLines.push(`• 基础档案：${profileBits.join(' · ')}`);
    const profileRaw: string[] = [`基础身体档案：${profileBits.join(' · ')}`];
    if (partial.weightKg && partial.weightKg.count > 1) {
      profileRaw.push(
        `近 ${partial.periodDays} 天体重均值 ${partial.weightKg.avg} kg（区间 ${partial.weightKg.min}~${partial.weightKg.max} kg，共 ${partial.weightKg.count} 条记录）`
      );
    }
    if (partial.bodyFatPct && partial.bodyFatPct.count > 1) {
      profileRaw.push(
        `近 ${partial.periodDays} 天体脂均值 ${partial.bodyFatPct.avg}%（区间 ${partial.bodyFatPct.min}~${partial.bodyFatPct.max}%）`
      );
    }
    synapses.push({
      id: 'health-synapse-profile',
      type: '基础档案',
      title: '身高体重与基础体征',
      time: today,
      raw: profileRaw.join('\n')
    });
  }

  const activityLines: string[] = [];
  if (partial.steps) {
    const s = partial.steps;
    parts.push(`日均步数 ${Math.round(s.avg ?? 0)}`);
    const line = `日均步数：${Math.round(s.avg ?? 0)} 步（区间 ${Math.round(s.min ?? 0)}~${Math.round(s.max ?? 0)}，共 ${s.count} 天）`;
    reportLines.push(`• ${line}`);
    activityLines.push(line);
  }
  if (partial.activeKcal) {
    const k = partial.activeKcal;
    parts.push(`日均活动消耗 ${Math.round(k.avg ?? 0)} kcal`);
    const line = `日均活动消耗：${Math.round(k.avg ?? 0)} kcal（区间 ${Math.round(k.min ?? 0)}~${Math.round(k.max ?? 0)} kcal，共 ${k.count} 天）`;
    reportLines.push(`• ${line}`);
    activityLines.push(line);
  }
  if (partial.activityInsights && partial.activityInsights.length > 0) {
    partial.activityInsights.forEach((item) => activityLines.push(`• ${item}`));
  }
  if (activityLines.length > 0) {
    synapses.push({
      id: 'health-synapse-activity',
      type: '日常活动',
      title: `近 ${partial.periodDays} 天步数与消耗`,
      time: today,
      raw: activityLines.join('\n')
    });
  }

  if ((partial.workoutCount ?? 0) > 0 || (partial.workoutMinutes ?? 0) > 0) {
    const wc = partial.workoutCount ?? 0;
    const wm = Math.round(partial.workoutMinutes ?? 0);
    const perWeek = round1(wc / (partial.periodDays / 7));
    parts.push(`锻炼 ${wc} 次/${wm} 分钟（约 ${perWeek} 次/周）`);
    reportLines.push(`• 体能锻炼：共 ${wc} 次，累计 ${wm} 分钟（约 ${perWeek} 次/周）`);

    const wkLines = [`近 ${partial.periodDays} 天累计锻炼 ${wc} 次，总时长 ${wm} 分钟（约 ${perWeek} 次/周）`];
    if (partial.workoutInsights && partial.workoutInsights.length > 0) {
      partial.workoutInsights.forEach((item) => wkLines.push(`• ${item}`));
    }
    synapses.push({
      id: 'health-synapse-workout',
      type: '体能锻炼',
      title: `近 ${partial.periodDays} 天运动画像`,
      time: today,
      raw: wkLines.join('\n')
    });
  }

  if (partial.sleepHours) {
    const sl = partial.sleepHours;
    const lowConfidence = sl.count < 7 ? `（仅 ${sl.count} 天样本，参考性有限）` : '';
    parts.push(`平均睡眠 ${sl.avg}h${lowConfidence}`);
    const line = `平均睡眠 ${sl.avg} 小时/晚${lowConfidence}（区间 ${sl.min}~${sl.max}h，共 ${sl.count} 天）`;
    reportLines.push(`• 睡眠：${line}`);
    synapses.push({
      id: 'health-synapse-sleep',
      type: '睡眠节律',
      title: `近 ${partial.periodDays} 天睡眠统计`,
      time: today,
      raw: line
    });
  }

  if (partial.restingHr) {
    const hr = partial.restingHr;
    parts.push(`静息心率 ${Math.round(hr.avg ?? 0)} bpm`);
    const line = `静息心率均值 ${Math.round(hr.avg ?? 0)} bpm（最新 ${Math.round(hr.latest ?? 0)} bpm，区间 ${Math.round(hr.min ?? 0)}~${Math.round(hr.max ?? 0)}，共 ${hr.count} 天）`;
    reportLines.push(`• 静息心率：${line}`);
    synapses.push({
      id: 'health-synapse-hr',
      type: '静息心率',
      title: `近 ${partial.periodDays} 天心率基线`,
      time: today,
      raw: line
    });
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
    synapses,
    summaryLine,
    rawReport: reportLines.join('\n')
  };
}

export function formatSnapshotSizeKb(snapshot: HealthRawSnapshot): string {
  const bytes = new Blob([JSON.stringify(snapshot)]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * 基于本地持久化的 90 天健康原始快照，纯同步执行第二层分析（支持算法升级后一键重算）。
 */
export function analyzeHealthSnapshot(snapshot: HealthRawSnapshot): HealthDigest {
  const periodDays = snapshot.periodDays || 90;
  const recent14Date = new Date(Date.now() - 14 * 86400 * 1000).toISOString().slice(0, 10);

  const stepsArr = Object.values(snapshot.dailySteps);
  const activeKcalArr = snapshot.dailyActiveKcal ? Object.values(snapshot.dailyActiveKcal) : [];
  const sleepArr = Object.values(snapshot.dailySleepHours).filter((h) => h >= 0.5 && h <= 18);
  const hrArr = Object.values(snapshot.dailyRestingHr);
  const weightArr = snapshot.weights.map((w) => w.kg);
  const bodyFatArr = snapshot.bodyFatPct ? snapshot.bodyFatPct.map((b) => b.pct) : [];

  const steps = calcStat(stepsArr, '步');
  const activeKcal = calcStat(activeKcalArr, 'kcal');
  const sleepHours = calcStat(sleepArr, 'h');
  const restingHr = calcStat(hrArr, 'bpm');
  const weightKg = calcStat(weightArr, 'kg');
  const bodyFatPct = calcStat(bodyFatArr, '%');

  const workoutCount = snapshot.workouts.length;
  const workoutMinutes = snapshot.workouts.reduce((sum, w) => sum + w.minutes, 0);

  const workoutInsights: string[] = [];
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
      workoutInsights.push(
        `运动构成以 ${topTypes.join('、')} 为主，单次均长 ${Math.round(workoutMinutes / workoutCount)} 分钟`
      );
    }
    const topBucket = Array.from(workoutBuckets.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topBucket) {
      workoutInsights.push(
        `偏好${topBucket[0]}锻炼（占 ${Math.round((topBucket[1] / workoutCount) * 100)}%）`
      );
    }
  }

  const activityInsights: string[] = [];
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
        activityInsights.push(`近 14 天日均步数较前期${pct > 0 ? '提升' : '下降'} ${Math.abs(pct)}%`);
      }
    }

    if (wdCnt >= 5 && weCnt >= 2) {
      const wdAvg = Math.round(wdSum / wdCnt);
      const weAvg = Math.round(weSum / weCnt);
      const diffPct = Math.round(((weAvg - wdAvg) / Math.max(1, wdAvg)) * 100);
      if (Math.abs(diffPct) >= 15) {
        activityInsights.push(
          diffPct > 0
            ? `周末活动量(${weAvg}步)明显高于工作日(${wdAvg}步)`
            : `工作日活动量(${wdAvg}步)高于周末(${weAvg}步)`
        );
      }
    }
  }

  const insights = [...workoutInsights, ...activityInsights];

  return buildDigest({
    periodDays,
    profile: snapshot.profile,
    steps,
    activeKcal,
    sleepHours,
    restingHr,
    weightKg,
    bodyFatPct,
    workoutCount: workoutCount || undefined,
    workoutMinutes: workoutMinutes || undefined,
    workoutInsights: workoutInsights.length > 0 ? workoutInsights : undefined,
    activityInsights: activityInsights.length > 0 ? activityInsights : undefined,
    insights: insights.length > 0 ? insights : undefined
  });
}

/**
 * 通过独立 Web Worker 后台流式解压并解析 export.zip / export.xml：
 * - 主线程零阻塞（画布不掉帧）
 * - 解析完成后立即 terminate() 销毁 Worker，整块释放临时内存，避免读完后 GC 卡顿
 */
export function parseHealthExportFile(
  file: File,
  onProgress?: (p: ExportParseProgress) => void
): Promise<{ digest: HealthDigest; snapshot: HealthRawSnapshot }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/healthExportWorker.ts', import.meta.url), {
      type: 'module'
    });

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress?.(msg.progress);
      } else if (msg.type === 'done') {
        cleanup();
        const snapshot = msg.snapshot as HealthRawSnapshot;
        resolve({
          digest: analyzeHealthSnapshot(snapshot),
          snapshot
        });
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(msg.message || '解析失败'));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || '后台解析线程异常'));
    };

    worker.postMessage({ file });
  });
}
