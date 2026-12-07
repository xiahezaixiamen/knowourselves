import Dexie, { type EntityTable } from 'dexie';
import type { BackupPayload, CoreLink, CoreNode, HealthRawSnapshot, SceneId } from '../types';
import { SEED_LINKS, SEED_NODES } from '../data/seed';

class KnowOurselvesDB extends Dexie {
  nodes!: EntityTable<CoreNode, 'id'>;
  links!: EntityTable<CoreLink, 'id'>;
  healthSnapshots!: EntityTable<HealthRawSnapshot, 'id'>;

  constructor() {
    super('knowourselves_local_db');
    this.version(1).stores({
      nodes: 'id, label',
      links: 'id, from, to'
    });
    this.version(2).stores({
      nodes: 'id, label',
      links: 'id, from, to',
      healthSnapshots: 'id'
    });
  }
}

export const db = new KnowOurselvesDB();

// 桌面端 File System Access API 句柄（仅内存持有当前会话授权）
let boundDirHandle: FileSystemDirectoryHandle | null = null;

export function supportsLocalFolderSync(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export function getBoundFolderName(): string | null {
  return boundDirHandle ? boundDirHandle.name : null;
}

export async function bindLocalFolder(): Promise<string | null> {
  if (!supportsLocalFolderSync()) return null;
  const picker = (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  boundDirHandle = await picker();
  await syncToLocalFolder();
  return boundDirHandle.name;
}

export async function loadGraph(): Promise<{ nodes: CoreNode[]; links: CoreLink[] }> {
  const count = await db.nodes.count();
  if (count === 0) {
    await db.nodes.bulkPut(SEED_NODES);
    await db.links.bulkPut(SEED_LINKS);
  }
  const [nodes, links] = await Promise.all([db.nodes.toArray(), db.links.toArray()]);
  return { nodes, links };
}

export async function saveNode(node: CoreNode): Promise<void> {
  await db.nodes.put(node);
  await syncToLocalFolder();
}

export async function loadHealthSnapshot(): Promise<HealthRawSnapshot | undefined> {
  return db.healthSnapshots.get('health_90d');
}

export async function saveHealthSnapshot(snapshot: HealthRawSnapshot): Promise<void> {
  await db.healthSnapshots.put(snapshot);
  await syncToLocalFolder();
}

export async function deleteHealthSnapshot(): Promise<void> {
  await db.healthSnapshots.delete('health_90d');
  await syncToLocalFolder();
}

export async function clearAllLocalData(): Promise<{ nodes: CoreNode[]; links: CoreLink[] }> {
  await db.transaction('rw', db.nodes, db.links, db.healthSnapshots, async () => {
    await db.nodes.clear();
    await db.links.clear();
    await db.healthSnapshots.clear();
    await db.nodes.bulkPut(SEED_NODES);
    await db.links.bulkPut(SEED_LINKS);
  });
  await syncToLocalFolder();
  return { nodes: SEED_NODES, links: SEED_LINKS };
}

export async function replaceAllData(payload: BackupPayload): Promise<void> {
  await db.transaction('rw', db.nodes, db.links, db.healthSnapshots, async () => {
    await db.nodes.clear();
    await db.links.clear();
    await db.healthSnapshots.clear();
    await db.nodes.bulkPut(payload.nodes);
    await db.links.bulkPut(payload.links);
    if (payload.healthSnapshot) {
      await db.healthSnapshots.put(payload.healthSnapshot);
    }
  });
  await syncToLocalFolder();
}

export function buildCompiledMarkdown(nodes: CoreNode[], scene: SceneId): string {
  const activeNodes = nodes.filter((n) => n.scenes.includes(scene));
  const sceneLabel = scene === 'all' ? '全脑激活' : scene === 'dev' ? '工程通路' : '生活顾问';
  return [
    `# 个人上下文（激活通路：${sceneLabel}）`,
    `> 由 KnowOurselves 本地编译 · 仅包含已激活神经节点`,
    '',
    ...activeNodes.map(
      (n) =>
        `## ${n.label}\n${n.summary}\n- 标签：${n.tags.map((t) => `#${t}`).join(' ')}\n- 证据链：由 ${n.sources.length} 条本地原始素材汇流提炼\n`
    )
  ].join('\n');
}

export async function exportBackupJson(): Promise<string> {
  const [nodes, links, healthSnapshot] = await Promise.all([
    db.nodes.toArray(),
    db.links.toArray(),
    db.healthSnapshots.get('health_90d')
  ]);
  const payload: BackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    nodes,
    links,
    ...(healthSnapshot ? { healthSnapshot } : {})
  };
  return JSON.stringify(payload, null, 2);
}

export async function syncToLocalFolder(): Promise<void> {
  if (!boundDirHandle) return;
  try {
    const jsonText = await exportBackupJson();
    const jsonHandle = await boundDirHandle.getFileHandle('knowourselves-backup.json', { create: true });
    const jsonWritable = await jsonHandle.createWritable();
    await jsonWritable.write(jsonText);
    await jsonWritable.close();

    const nodes = await db.nodes.toArray();
    const mdText = buildCompiledMarkdown(nodes, 'all');
    const mdHandle = await boundDirHandle.getFileHandle('knowourselves-context.md', { create: true });
    const mdWritable = await mdHandle.createWritable();
    await mdWritable.write(mdText);
    await mdWritable.close();
  } catch (err) {
    console.warn('Local folder sync skipped:', err);
  }
}
