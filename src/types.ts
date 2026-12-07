export type SceneId = 'all' | 'dev' | 'life';

export interface RawSource {
  id: string;
  type: string;
  title: string;
  time: string;
  raw: string;
}

export interface CoreNode {
  id: string;
  label: string;
  color: string;
  scenes: SceneId[];
  rx: number;
  ry: number;
  summary: string;
  tags: string[];
  sources: RawSource[];
}

export interface CoreLink {
  id: string;
  from: string;
  to: string;
}

export interface HealthWorkoutRecord {
  date: string;
  hour: number;
  type: string;
  minutes: number;
}

export interface HealthRawSnapshot {
  id: 'health_90d';
  capturedAt: string;
  periodDays: number;
  dailySteps: Record<string, number>;
  dailySleepHours: Record<string, number>;
  dailyRestingHr: Record<string, number>;
  weights: { date: string; kg: number }[];
  workouts: HealthWorkoutRecord[];
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  nodes: CoreNode[];
  links: CoreLink[];
  healthSnapshot?: HealthRawSnapshot;
}
