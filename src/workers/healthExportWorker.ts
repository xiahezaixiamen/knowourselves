import { Unzip, UnzipInflate } from 'fflate';
import type { HealthRawSnapshot, HealthWorkoutRecord } from '../types';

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

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function mapWorkoutType(raw: string | null): string {
  if (!raw) return '其他运动';
  if (WORKOUT_NAME_MAP[raw]) return WORKOUT_NAME_MAP[raw];
  const short = raw.replace('HKWorkoutActivityType', '');
  return short || '其他运动';
}

function getAttrInRange(buf: string, start: number, end: number, name: string): string | null {
  const key = `${name}="`;
  const idx = buf.indexOf(key, start);
  if (idx === -1 || idx >= end) return null;
  const valStart = idx + key.length;
  const valEnd = buf.indexOf('"', valStart);
  if (valEnd === -1 || valEnd > end) return null;
  return buf.slice(valStart, valEnd);
}

function parseAppleDateMs(s: string): number {
  if (s.length < 19) return NaN;
  return Date.parse(`${s.slice(0, 10)}T${s.slice(11, 19)}`);
}

self.onmessage = async (e: MessageEvent<{ file: File }>) => {
  const { file } = e.data;
  try {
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
      const len = buf.length;
      let pos = 0;

      while (pos < len) {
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
          const tailLen = Math.min(len - pos, 32);
          carry = buf.slice(len - tailLen);
          break;
        }

        const endIdx = buf.indexOf('>', nextIdx);
        if (endIdx === -1) {
          carry = buf.slice(nextIdx);
          break;
        }

        pos = endIdx + 1;
        scannedRecords += 1;

        if (isWorkout) {
          const startDate = getAttrInRange(buf, nextIdx, endIdx, 'startDate');
          if (startDate && startDate.slice(0, 10) >= cutoffDate) {
            const durStr = getAttrInRange(buf, nextIdx, endIdx, 'duration');
            if (durStr) {
              const dur = parseFloat(durStr);
              if (Number.isFinite(dur) && dur > 0) {
                const unit = getAttrInRange(buf, nextIdx, endIdx, 'durationUnit') || 'min';
                const mins = unit === 's' ? dur / 60 : unit === 'hr' || unit === 'h' ? dur * 60 : dur;
                const actName = mapWorkoutType(getAttrInRange(buf, nextIdx, endIdx, 'workoutActivityType'));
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

        // 不切整条 tag，直接按索引区间快速定位 type，过滤掉 90%+ 无关记录
        const type = getAttrInRange(buf, nextIdx, endIdx, 'type');
        if (!type) continue;

        if (type === 'HKQuantityTypeIdentifierStepCount') {
          const startDate = getAttrInRange(buf, nextIdx, endIdx, 'startDate');
          if (!startDate) continue;
          const day = startDate.slice(0, 10);
          if (day < cutoffDate) continue;
          const val = parseFloat(getAttrInRange(buf, nextIdx, endIdx, 'value') || '');
          if (Number.isFinite(val) && val > 0) {
            dailySteps.set(day, (dailySteps.get(day) || 0) + val);
          }
        } else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') {
          const startDate = getAttrInRange(buf, nextIdx, endIdx, 'startDate');
          if (!startDate) continue;
          const day = startDate.slice(0, 10);
          if (day < cutoffDate) continue;
          const val = parseFloat(getAttrInRange(buf, nextIdx, endIdx, 'value') || '');
          if (Number.isFinite(val) && val > 0) {
            const cur = dailyHr.get(day) || { sum: 0, count: 0 };
            cur.sum += val;
            cur.count += 1;
            dailyHr.set(day, cur);
          }
        } else if (type === 'HKQuantityTypeIdentifierBodyMass') {
          const startDate = getAttrInRange(buf, nextIdx, endIdx, 'startDate');
          if (!startDate) continue;
          const day = startDate.slice(0, 10);
          let val = parseFloat(getAttrInRange(buf, nextIdx, endIdx, 'value') || '');
          if (!Number.isFinite(val) || val <= 0) continue;
          const unit = getAttrInRange(buf, nextIdx, endIdx, 'unit');
          if (unit === 'lb') val = round1(val * 0.453592);
          if (!latestWeight || day >= latestWeight.date) {
            latestWeight = { date: day, kg: round1(val) };
          }
          if (day >= cutoffDate) {
            weights90.push({ date: day, kg: round1(val) });
          }
        } else if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
          const val = getAttrInRange(buf, nextIdx, endIdx, 'value') || '';
          if (!val.includes('Asleep')) continue;
          const startDate = getAttrInRange(buf, nextIdx, endIdx, 'startDate');
          const endDate = getAttrInRange(buf, nextIdx, endIdx, 'endDate');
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
    let lastReportTime = 0;

    const reportProgress = (stage: string, force = false) => {
      const now = performance.now();
      if (!force && now - lastReportTime < 120) return;
      lastReportTime = now;
      self.postMessage({
        type: 'progress',
        progress: {
          percent: Math.min(99, Math.round((readBytes / totalBytes) * 100)),
          scannedRecords,
          stage
        }
      });
    };

    if (isZip) {
      const unzipper = new Unzip((stream) => {
        const lower = stream.name.toLowerCase();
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
          reportProgress(foundXml ? '后台全速解析健康记录...' : '正在定位导出 XML...');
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
          reportProgress('后台全速解析 XML...');
        }
      }
    }

    if (!foundXml) {
      throw new Error('压缩包中未找到主 XML，请确认选择的是 iPhone「健康」导出的 export.zip');
    }

    const dailySleepHoursObj: Record<string, number> = {};
    for (const [day, mins] of dailySleepMin.entries()) {
      const h = round1(mins / 60);
      if (h >= 0.5 && h <= 18) dailySleepHoursObj[day] = h;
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

    self.postMessage({
      type: 'progress',
      progress: { percent: 100, scannedRecords, stage: '解析完成' }
    });
    self.postMessage({ type: 'done', snapshot });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : '解析失败，请确认选择的是 export.zip 或 export.xml'
    });
  }
};
