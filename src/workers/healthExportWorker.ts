import { Unzip, UnzipInflate } from 'fflate';
import type { HealthProfile, HealthRawSnapshot, HealthWorkoutRecord } from '../types';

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

// 单次编译正则：由浏览器底层 C++/JIT 引擎直接跳过无关记录，只匹配基础档案与日常核心指标
const TARGET_TAG_RE =
  /<(?:Me\s+|Record\s+type="HK(?:QuantityTypeIdentifier(?:StepCount|ActiveEnergyBurned|RestingHeartRate|BodyMass|Height|BodyFatPercentage)|CategoryTypeIdentifierSleepAnalysis)"|Workout\s+)[^>]*>/g;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function mapWorkoutType(raw: string | null): string {
  if (!raw) return '其他运动';
  if (WORKOUT_NAME_MAP[raw]) return WORKOUT_NAME_MAP[raw];
  const short = raw.replace('HKWorkoutActivityType', '');
  return short || '其他运动';
}

function getAttr(tag: string, name: string): string | null {
  const key = `${name}="`;
  const idx = tag.indexOf(key);
  if (idx === -1) return null;
  const valStart = idx + key.length;
  const valEnd = tag.indexOf('"', valStart);
  if (valEnd === -1) return null;
  return tag.slice(valStart, valEnd);
}

function parseAppleDateMs(s: string): number {
  if (s.length < 19) return NaN;
  return Date.parse(`${s.slice(0, 10)}T${s.slice(11, 19)}`);
}

function isMainHealthXmlName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.endsWith('.xml') &&
    !lower.includes('cda') &&
    (lower.endsWith('export.xml') || lower.endsWith('导出.xml') || !lower.includes('/electrocardiograms/'))
  );
}

interface ZipEntryRange {
  name: string;
  compressionMethod: number;
  dataStart: number;
  compressedSize: number;
}

function readUint64LE(view: DataView, offset: number): number {
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  return hi * 4294967296 + lo;
}

/**
 * 直接从 ZIP 尾部读取 Central Directory，精准定位主 XML 字节偏移与压缩长度，
 * 跳过压缩包中其他文件，以便交给原生 C++ DecompressionStream('deflate-raw') 全速解压。
 */
async function locateMainXmlInZip(file: File): Promise<ZipEntryRange | null> {
  const tailSize = Math.min(file.size, 65557);
  if (tailSize < 22) return null;

  const tailOffset = file.size - tailSize;
  const tailBuf = await file.slice(tailOffset, file.size).arrayBuffer();
  const tailView = new DataView(tailBuf);

  let eocdPos = -1;
  for (let i = tailSize - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos === -1) return null;

  let cdSize = tailView.getUint32(eocdPos + 12, true);
  let cdOffset = tailView.getUint32(eocdPos + 16, true);

  // 兼容 ZIP64（大健康导出包）
  if (cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const locPos = eocdPos - 20;
    if (locPos < 0 || tailView.getUint32(locPos, true) !== 0x07064b50) return null;
    const zip64EocdOffset = readUint64LE(tailView, locPos + 8);
    const z64Buf = await file.slice(zip64EocdOffset, zip64EocdOffset + 56).arrayBuffer();
    const z64View = new DataView(z64Buf);
    if (z64View.getUint32(0, true) !== 0x06064b50) return null;
    cdSize = readUint64LE(z64View, 40);
    cdOffset = readUint64LE(z64View, 48);
  }

  if (cdSize <= 0 || cdOffset < 0 || cdOffset + cdSize > file.size) return null;

  const cdBuf = await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer();
  const cdView = new DataView(cdBuf);
  const cdBytes = new Uint8Array(cdBuf);
  const nameDecoder = new TextDecoder('utf-8');

  let p = 0;
  while (p + 46 <= cdSize) {
    if (cdView.getUint32(p, true) !== 0x02014b50) break;

    const compressionMethod = cdView.getUint16(p + 10, true);
    let compressedSize = cdView.getUint32(p + 20, true);
    let uncompressedSize = cdView.getUint32(p + 24, true);
    const nameLen = cdView.getUint16(p + 28, true);
    const extraLen = cdView.getUint16(p + 30, true);
    const commentLen = cdView.getUint16(p + 32, true);
    let localHeaderOffset = cdView.getUint32(p + 42, true);

    const name = nameDecoder.decode(cdBytes.subarray(p + 46, p + 46 + nameLen));

    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      let ep = p + 46 + nameLen;
      const extraEnd = ep + extraLen;
      while (ep + 4 <= extraEnd) {
        const headerId = cdView.getUint16(ep, true);
        const dataSize = cdView.getUint16(ep + 2, true);
        ep += 4;
        if (headerId === 0x0001) {
          let zp = ep;
          if (uncompressedSize === 0xffffffff && zp + 8 <= ep + dataSize) {
            uncompressedSize = readUint64LE(cdView, zp);
            zp += 8;
          }
          if (compressedSize === 0xffffffff && zp + 8 <= ep + dataSize) {
            compressedSize = readUint64LE(cdView, zp);
            zp += 8;
          }
          if (localHeaderOffset === 0xffffffff && zp + 8 <= ep + dataSize) {
            localHeaderOffset = readUint64LE(cdView, zp);
          }
          break;
        }
        ep += dataSize;
      }
    }

    if (isMainHealthXmlName(name) && (compressionMethod === 0 || compressionMethod === 8)) {
      const lhBuf = await file.slice(localHeaderOffset, localHeaderOffset + 30).arrayBuffer();
      const lhView = new DataView(lhBuf);
      if (lhView.getUint32(0, true) !== 0x04034b50) return null;
      const lhNameLen = lhView.getUint16(26, true);
      const lhExtraLen = lhView.getUint16(28, true);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      if (dataStart + compressedSize <= file.size) {
        return { name, compressionMethod, dataStart, compressedSize };
      }
    }

    p += 46 + nameLen + extraLen + commentLen;
  }

  return null;
}

self.onmessage = async (e: MessageEvent<{ file: File }>) => {
  const { file } = e.data;
  try {
    const periodDays = 90;
    const cutoffDate = new Date(Date.now() - periodDays * 86400 * 1000).toISOString().slice(0, 10);

    const dailySteps = new Map<string, number>();
    const dailyActiveKcal = new Map<string, number>();
    const dailySleepMin = new Map<string, number>();
    const dailyHr = new Map<string, { sum: number; count: number }>();
    const weights90: { date: string; kg: number }[] = [];
    const bodyFat90: { date: string; pct: number }[] = [];
    const workouts: HealthWorkoutRecord[] = [];
    const profile: HealthProfile = {};
    let latestHeightCm = 0;
    let latestHeightDate = '';
    let latestWeight: { date: string; kg: number } | null = null;
    let latestBodyFat: { date: string; pct: number } | null = null;
    let matchedRecords = 0;

    const decoder = new TextDecoder('utf-8');
    let carry = '';
    let foundXml = false;

    const processXmlChunk = (textChunk: string, isFinal = false) => {
      const buf = carry + textChunk;
      let scanPart = buf;

      if (!isFinal) {
        const splitIdx = buf.lastIndexOf('\n');
        if (splitIdx !== -1) {
          scanPart = buf.slice(0, splitIdx + 1);
          carry = buf.slice(splitIdx + 1);
        } else {
          const ltIdx = buf.lastIndexOf('<');
          if (ltIdx > 0) {
            scanPart = buf.slice(0, ltIdx);
            carry = buf.slice(ltIdx);
          } else {
            carry = buf;
            return;
          }
        }
      } else {
        carry = '';
      }

      TARGET_TAG_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = TARGET_TAG_RE.exec(scanPart)) !== null) {
        const tag = m[0];
        matchedRecords += 1;

        // <Me ...> 基础档案（性别、年龄）
        if (tag.charCodeAt(1) === 77) {
          const dob = getAttr(tag, 'HKCharacteristicTypeIdentifierDateOfBirth');
          if (dob && dob.length >= 4) {
            const birthYear = parseInt(dob.slice(0, 4), 10);
            const curYear = new Date().getFullYear();
            if (Number.isFinite(birthYear) && birthYear > 1900 && birthYear <= curYear) {
              profile.age = curYear - birthYear;
            }
          }
          const sexRaw = getAttr(tag, 'HKCharacteristicTypeIdentifierBiologicalSex');
          if (sexRaw === 'HKBiologicalSexMale') profile.sex = '男';
          else if (sexRaw === 'HKBiologicalSexFemale') profile.sex = '女';
          continue;
        }

        // <Workout ...>
        if (tag.charCodeAt(1) === 87) {
          const startDate = getAttr(tag, 'startDate');
          if (!startDate || startDate.slice(0, 10) < cutoffDate) continue;
          const durStr = getAttr(tag, 'duration');
          if (!durStr) continue;
          const dur = parseFloat(durStr);
          if (!Number.isFinite(dur) || dur <= 0) continue;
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
          continue;
        }

        // 4 种目标 <Record type="HK...">
        const startDate = getAttr(tag, 'startDate');
        if (!startDate) continue;
        const startDay = startDate.slice(0, 10);

        if (tag.includes('StepCount')) {
          if (startDay < cutoffDate) continue;
          const val = parseFloat(getAttr(tag, 'value') || '');
          if (Number.isFinite(val) && val > 0) {
            dailySteps.set(startDay, (dailySteps.get(startDay) || 0) + val);
          }
        } else if (tag.includes('ActiveEnergyBurned')) {
          if (startDay < cutoffDate) continue;
          let val = parseFloat(getAttr(tag, 'value') || '');
          if (!Number.isFinite(val) || val <= 0) continue;
          const unit = getAttr(tag, 'unit');
          if (unit === 'kJ') val = val / 4.184;
          dailyActiveKcal.set(startDay, (dailyActiveKcal.get(startDay) || 0) + val);
        } else if (tag.includes('RestingHeartRate')) {
          if (startDay < cutoffDate) continue;
          const val = parseFloat(getAttr(tag, 'value') || '');
          if (Number.isFinite(val) && val > 0) {
            const cur = dailyHr.get(startDay) || { sum: 0, count: 0 };
            cur.sum += val;
            cur.count += 1;
            dailyHr.set(startDay, cur);
          }
        } else if (tag.includes('Height')) {
          let val = parseFloat(getAttr(tag, 'value') || '');
          if (!Number.isFinite(val) || val <= 0) continue;
          const unit = getAttr(tag, 'unit');
          if (unit === 'm') val = val * 100;
          else if (unit === 'ft') val = val * 30.48;
          else if (unit === 'in') val = val * 2.54;
          if (val >= 80 && val <= 250 && startDay >= latestHeightDate) {
            latestHeightDate = startDay;
            latestHeightCm = round1(val);
          }
        } else if (tag.includes('BodyFatPercentage')) {
          let val = parseFloat(getAttr(tag, 'value') || '');
          if (!Number.isFinite(val) || val <= 0) continue;
          if (val <= 1) val = val * 100;
          if (val >= 3 && val <= 65) {
            const pct = round1(val);
            if (!latestBodyFat || startDay >= latestBodyFat.date) {
              latestBodyFat = { date: startDay, pct };
            }
            if (startDay >= cutoffDate) {
              bodyFat90.push({ date: startDay, pct });
            }
          }
        } else if (tag.includes('BodyMass')) {
          let val = parseFloat(getAttr(tag, 'value') || '');
          if (!Number.isFinite(val) || val <= 0) continue;
          const unit = getAttr(tag, 'unit');
          if (unit === 'lb') val = round1(val * 0.453592);
          if (!latestWeight || startDay >= latestWeight.date) {
            latestWeight = { date: startDay, kg: round1(val) };
          }
          if (startDay >= cutoffDate) {
            weights90.push({ date: startDay, kg: round1(val) });
          }
        } else if (tag.includes('SleepAnalysis')) {
          const val = getAttr(tag, 'value') || '';
          if (!val.includes('Asleep')) continue;
          const endDate = getAttr(tag, 'endDate');
          if (!endDate) continue;
          const endDay = endDate.slice(0, 10);
          if (endDay < cutoffDate) continue;
          const ms = parseAppleDateMs(endDate) - parseAppleDateMs(startDate);
          if (Number.isFinite(ms) && ms > 0 && ms < 18 * 3600 * 1000) {
            dailySleepMin.set(endDay, (dailySleepMin.get(endDay) || 0) + ms / 60000);
          }
        }
      }
    };

    const isZip = file.name.toLowerCase().endsWith('.zip') || file.type.includes('zip');
    let lastReportTime = 0;

    const reportProgress = (percent: number, stage: string, force = false) => {
      const now = performance.now();
      if (!force && now - lastReportTime < 120) return;
      lastReportTime = now;
      self.postMessage({
        type: 'progress',
        progress: {
          percent: Math.min(99, Math.max(0, percent)),
          scannedRecords: matchedRecords,
          stage
        }
      });
    };

    if (isZip) {
      // 优先走极速路径：直接定位主 XML + 浏览器原生 C++ DecompressionStream('deflate-raw')
      const entry =
        typeof DecompressionStream !== 'undefined' ? await locateMainXmlInZip(file) : null;

      if (entry) {
        foundXml = true;
        const entryTotal = Math.max(1, entry.compressedSize);
        let entryRead = 0;

        const progressStream = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            entryRead += chunk.byteLength;
            reportProgress(
              Math.round((entryRead / entryTotal) * 100),
              '原生引擎极速解压解析中...'
            );
            controller.enqueue(chunk);
          }
        });

        let xmlStream: ReadableStream<Uint8Array> = file
          .slice(entry.dataStart, entry.dataStart + entry.compressedSize)
          .stream()
          .pipeThrough(progressStream);

        if (entry.compressionMethod === 8) {
          xmlStream = xmlStream.pipeThrough(
            new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>
          );
        }

        const reader = xmlStream.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            processXmlChunk(decoder.decode(), true);
            break;
          }
          if (value) {
            processXmlChunk(decoder.decode(value, { stream: true }), false);
          }
        }
      } else {
        // 兜底路径：使用 fflate 流式解压
        const totalBytes = Math.max(1, file.size);
        let readBytes = 0;
        const unzipper = new Unzip((stream) => {
          if (isMainHealthXmlName(stream.name) && !foundXml) {
            foundXml = true;
            stream.ondata = (err, data, final) => {
              if (err) throw err;
              if (data && data.length > 0) {
                processXmlChunk(decoder.decode(data, { stream: !final }), final);
              } else if (final) {
                processXmlChunk(decoder.decode(), true);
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
            reportProgress(
              Math.round((readBytes / totalBytes) * 100),
              foundXml ? '后台流式解析健康记录...' : '正在定位导出 XML...'
            );
          }
        }
      }
    } else {
      foundXml = true;
      const totalBytes = Math.max(1, file.size);
      let readBytes = 0;
      const reader = file.stream().getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          processXmlChunk(decoder.decode(), true);
          break;
        }
        if (value) {
          readBytes += value.byteLength;
          processXmlChunk(decoder.decode(value, { stream: true }), false);
          reportProgress(Math.round((readBytes / totalBytes) * 100), '后台极速解析 XML...');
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

    const dailyActiveKcalObj: Record<string, number> = {};
    for (const [day, val] of dailyActiveKcal.entries()) {
      dailyActiveKcalObj[day] = Math.round(val);
    }

    if (latestHeightCm > 0) {
      profile.heightCm = latestHeightCm;
    }
    const hasProfile = Boolean(profile.sex || profile.age || profile.heightCm);
    const finalWeights = weights90.length > 0 ? weights90 : latestWeight ? [latestWeight] : [];
    const finalBodyFat = bodyFat90.length > 0 ? bodyFat90 : latestBodyFat ? [latestBodyFat] : [];

    if (
      !hasProfile &&
      Object.keys(dailyStepsObj).length === 0 &&
      Object.keys(dailyActiveKcalObj).length === 0 &&
      Object.keys(dailySleepHoursObj).length === 0 &&
      Object.keys(dailyRestingHrObj).length === 0 &&
      finalWeights.length === 0 &&
      finalBodyFat.length === 0 &&
      workouts.length === 0
    ) {
      throw new Error('已扫描文件，但未找到有效的个人健康或近 90 天活动记录');
    }

    const snapshot: HealthRawSnapshot = {
      id: 'health_90d',
      capturedAt: new Date().toISOString(),
      periodDays,
      ...(hasProfile ? { profile } : {}),
      dailySteps: dailyStepsObj,
      ...(Object.keys(dailyActiveKcalObj).length > 0 ? { dailyActiveKcal: dailyActiveKcalObj } : {}),
      dailySleepHours: dailySleepHoursObj,
      dailyRestingHr: dailyRestingHrObj,
      weights: finalWeights,
      ...(finalBodyFat.length > 0 ? { bodyFatPct: finalBodyFat } : {}),
      workouts
    };

    self.postMessage({
      type: 'progress',
      progress: { percent: 100, scannedRecords: matchedRecords, stage: '解析完成' }
    });
    self.postMessage({ type: 'done', snapshot });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : '解析失败，请确认选择的是 export.zip 或 export.xml'
    });
  }
};
