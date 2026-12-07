import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { CoreLink, CoreNode, SceneId } from '../types';

export interface NeuralCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetCamera: () => void;
}

interface Props {
  nodes: CoreNode[];
  links: CoreLink[];
  activeScene: SceneId;
  selectedId: string;
  selectedSourceId?: string | null;
  onSelectNode: (id: string) => void;
  onSelectSource?: (nodeId: string, sourceId: string) => void;
  onZoomChange?: (percent: number) => void;
}

interface SimCoreNode extends CoreNode {
  isCore: true;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  phase: number;
  r: number;
}

interface SimSourceNode {
  id: string;
  type: string;
  title: string;
  isCore: false;
  parentId: string;
  color: string;
  angle: number;
  dist: number;
  ring: number;
  curveSign: number;
  x: number;
  y: number;
  phase: number;
  r: number;
}

interface Pulse {
  from: string;
  to: string;
  t: number;
  speed: number;
  isSource: boolean;
}

const MIN_SCALE = 0.28;
const MAX_SCALE = 3.0;

/** 计算多圈层放射延展的初始极坐标（支持任意数量突触向外自然生长） */
function computeRingPolar(index: number, total: number, outward: number) {
  // 各圈容量依次递增：第 0 圈 5 个、第 1 圈 8 个、第 2 圈 11 个……
  let ring = 0;
  let remaining = index;
  let capacity = 5;
  while (remaining >= capacity) {
    remaining -= capacity;
    ring += 1;
    capacity = 5 + ring * 3;
  }

  // 计算当前圈实际容纳了多少个突触
  let prevTotal = 0;
  for (let r = 0; r < ring; r++) prevTotal += 5 + r * 3;
  const countInRing = Math.min(capacity, Math.max(1, total - prevTotal));

  // 外圈半径逐层延展，同圈奇偶轻微错落，营造星云呼吸感
  const baseDist = 112 + ring * 68;
  const dist = baseDist + (remaining % 2) * 16;

  // 扇形展开角度：保证相邻突触之间有足够弧长，外圈交错半步
  const maxArc = ring === 0 ? Math.PI * 1.48 : Math.PI * 1.72;
  const idealStep = ring === 0 ? 0.62 : 0.48;
  const step = countInRing <= 1 ? 0 : Math.min(idealStep, maxArc / (countInRing - 1));
  const ringOffset = ring % 2 === 1 ? step * 0.5 : 0;
  const spread = countInRing <= 1 ? 0 : (remaining - (countInRing - 1) / 2) * step + ringOffset;
  const angle = outward + spread;

  return { angle, dist, ring };
}

/** 轻量级局部力导向松弛：消除突触间重叠并远离其他核心节点，保持延展性 */
function relaxLayout(coreNodes: SimCoreNode[], sourceNodes: SimSourceNode[], preserveCoreIds: Set<string>) {
  // 1. 核心节点最小安全间距（仅推动未手动定位的节点）
  const minCoreDist = 275;
  for (let iter = 0; iter < 18; iter++) {
    for (let i = 0; i < coreNodes.length; i++) {
      for (let j = i + 1; j < coreNodes.length; j++) {
        const a = coreNodes[i];
        const b = coreNodes[j];
        const dx = b.baseX - a.baseX;
        const dy = b.baseY - a.baseY;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d < minCoreDist) {
          const push = (minCoreDist - d) * 0.45;
          const ux = dx / d;
          const uy = dy / d;
          const aFixed = preserveCoreIds.has(a.id);
          const bFixed = preserveCoreIds.has(b.id);
          if (!aFixed && !bFixed) {
            a.baseX -= ux * push * 0.5;
            a.baseY -= uy * push * 0.5;
            b.baseX += ux * push * 0.5;
            b.baseY += uy * push * 0.5;
          } else if (!aFixed) {
            a.baseX -= ux * push;
            a.baseY -= uy * push;
          } else if (!bFixed) {
            b.baseX += ux * push;
            b.baseY += uy * push;
          }
        }
      }
    }
  }

  coreNodes.forEach((cn) => {
    cn.x = cn.baseX;
    cn.y = cn.baseY;
  });

  // 同步突触初始坐标
  const coreMap = new Map(coreNodes.map((c) => [c.id, c]));
  sourceNodes.forEach((sn) => {
    const p = coreMap.get(sn.parentId);
    if (!p) return;
    sn.x = p.baseX + Math.cos(sn.angle) * sn.dist;
    sn.y = p.baseY + Math.sin(sn.angle) * sn.dist;
  });

  // 2. 突触碰撞松弛：突触之间保持舒展留白 + 避开非父级核心节点 + 保持合理树突长度
  const minSourceDist = 82;
  const minOtherCoreDist = 135;

  for (let iter = 0; iter < 28; iter++) {
    // 突触间互相排斥
    for (let i = 0; i < sourceNodes.length; i++) {
      for (let j = i + 1; j < sourceNodes.length; j++) {
        const a = sourceNodes[i];
        const b = sourceNodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d < minSourceDist) {
          const push = (minSourceDist - d) * 0.42;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push * 0.5;
          a.y -= uy * push * 0.5;
          b.x += ux * push * 0.5;
          b.y += uy * push * 0.5;
        }
      }
    }

    // 突触避让非父级核心节点 + 轻柔回拉到目标圈层半径范围
    for (const sn of sourceNodes) {
      for (const cn of coreNodes) {
        if (cn.id === sn.parentId) continue;
        const dx = sn.x - cn.baseX;
        const dy = sn.y - cn.baseY;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d < minOtherCoreDist) {
          const push = (minOtherCoreDist - d) * 0.55;
          sn.x += (dx / d) * push;
          sn.y += (dy / d) * push;
        }
      }

      const p = coreMap.get(sn.parentId);
      if (p) {
        const dx = sn.x - p.baseX;
        const dy = sn.y - p.baseY;
        const d = Math.hypot(dx, dy) || 0.01;
        const minR = 90 + sn.ring * 52;
        const maxR = sn.dist + 56;
        if (d < minR) {
          sn.x = p.baseX + (dx / d) * minR;
          sn.y = p.baseY + (dy / d) * minR;
        } else if (d > maxR) {
          const nextD = d - (d - maxR) * 0.35;
          sn.x = p.baseX + (dx / d) * nextD;
          sn.y = p.baseY + (dy / d) * nextD;
        }
      }
    }
  }

  // 回存相对极坐标，确保拖动父节点与呼吸漂浮时保留舒展结构
  sourceNodes.forEach((sn) => {
    const p = coreMap.get(sn.parentId);
    if (!p) return;
    sn.angle = Math.atan2(sn.y - p.baseY, sn.x - p.baseX);
    sn.dist = Math.hypot(sn.x - p.baseX, sn.y - p.baseY);
  });
}

/** 计算树突贝塞尔控制点 */
function getDendriteControlPoint(sn: SimSourceNode, p: SimCoreNode) {
  const mx = (sn.x + p.x) / 2;
  const my = (sn.y + p.y) / 2;
  const dx = p.x - sn.x;
  const dy = p.y - sn.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.min(24, len * 0.14) * sn.curveSign;
  return {
    cx: mx + (-dy / len) * bend,
    cy: my + (dx / len) * bend
  };
}

export const NeuralCanvas = forwardRef<NeuralCanvasHandle, Props>(function NeuralCanvas(
  { nodes, links, activeScene, selectedId, selectedSourceId = null, onSelectNode, onSelectSource, onZoomChange },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({
    activeScene,
    selectedId,
    selectedSourceId,
    onSelectNode,
    onSelectSource,
    onZoomChange,
    coreNodes: [] as SimCoreNode[],
    sourceNodes: [] as SimSourceNode[],
    pulses: [] as Pulse[],
    hovered: null as SimCoreNode | SimSourceNode | null,
    draggingNode: null as SimCoreNode | null,
    draggingSource: null as SimSourceNode | null,
    dragStartScreen: { x: 0, y: 0 },
    dragMoved: false,
    panning: false,
    panStart: { x: 0, y: 0, camX: 0, camY: 0 },
    pointers: new Map<number, { x: number; y: number }>(),
    pinchStart: null as null | { dist: number; scale: number; midX: number; midY: number; camX: number; camY: number },
    cam: { x: 0, y: 0, scale: 1 },
    hasAutoFitted: false,
    width: 0,
    height: 0
  });

  stateRef.current.activeScene = activeScene;
  stateRef.current.selectedId = selectedId;
  stateRef.current.selectedSourceId = selectedSourceId;
  stateRef.current.onSelectNode = onSelectNode;
  stateRef.current.onSelectSource = onSelectSource;
  stateRef.current.onZoomChange = onZoomChange;

  const clampScale = (v: number) => Math.max(MIN_SCALE, Math.min(MAX_SCALE, v));

  const zoomAt = (factor: number, cx: number, cy: number) => {
    const s = stateRef.current;
    const nextScale = clampScale(s.cam.scale * factor);
    const ratio = nextScale / s.cam.scale;
    s.cam.x = cx - (cx - s.cam.x) * ratio;
    s.cam.y = cy - (cy - s.cam.y) * ratio;
    s.cam.scale = nextScale;
    s.onZoomChange?.(Math.round(nextScale * 100));
  };

  /** 自动计算整个神经网络（含外围突触）的包围盒，优雅居中并留出 UI 安全边距 */
  const fitCameraToGraph = () => {
    const s = stateRef.current;
    const w = s.width || window.innerWidth;
    const h = s.height || window.innerHeight;
    if (s.coreNodes.length === 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const n of s.coreNodes) {
      minX = Math.min(minX, n.baseX - 65);
      maxX = Math.max(maxX, n.baseX + 65);
      minY = Math.min(minY, n.baseY - 45);
      maxY = Math.max(maxY, n.baseY + 55);
    }
    for (const sn of s.sourceNodes) {
      minX = Math.min(minX, sn.x - 60);
      maxX = Math.max(maxX, sn.x + 60);
      minY = Math.min(minY, sn.y - 34);
      maxY = Math.max(maxY, sn.y + 34);
    }

    const isMobile = w < 640;
    const padTop = isMobile ? 116 : 86;
    const padBottom = isMobile ? 96 : 84;
    const padLeft = isMobile ? 20 : 40;
    const padRight = isMobile ? 20 : 400;

    const availW = Math.max(200, w - padLeft - padRight);
    const availH = Math.max(240, h - padTop - padBottom);
    const graphW = Math.max(200, maxX - minX);
    const graphH = Math.max(200, maxY - minY);

    const fitScale = Math.min(availW / graphW, availH / graphH);
    const nextScale = clampScale(Math.min(1.05, Math.max(0.42, fitScale)));

    const graphCx = (minX + maxX) / 2;
    const graphCy = (minY + maxY) / 2;
    const viewCx = padLeft + availW / 2;
    const viewCy = padTop + availH / 2;

    s.cam.scale = nextScale;
    s.cam.x = viewCx - graphCx * nextScale;
    s.cam.y = viewCy - graphCy * nextScale;
    s.onZoomChange?.(Math.round(nextScale * 100));
  };

  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomAt(1.22, stateRef.current.width / 2, stateRef.current.height / 2),
    zoomOut: () => zoomAt(1 / 1.22, stateRef.current.width / 2, stateRef.current.height / 2),
    resetCamera: fitCameraToGraph
  }));

  // 重建图谱节点（保留已拖拽的核心节点位置，自动按多圈层延展并松弛防重叠）
  useEffect(() => {
    const s = stateRef.current;
    const prevPositions = new Map(s.coreNodes.map((n) => [n.id, { baseX: n.baseX, baseY: n.baseY }]));
    const preserveCoreIds = new Set(prevPositions.keys());
    const w = s.width || window.innerWidth;
    const isMobile = w < 640;

    // 宽敞的世界坐标系（不再挤在单屏视口里），随节点增长保持呼吸感
    const worldW = isMobile ? 760 : 1080;
    const worldH = isMobile ? 1080 : 780;

    // 手机竖屏专属宽松星图分布
    const mobileSlots: Record<string, { x: number; y: number }> = {
      identity: { x: 0.28, y: 0.19 },
      'ai-pref': { x: 0.75, y: 0.22 },
      project: { x: 0.48, y: 0.47 },
      finance: { x: 0.22, y: 0.67 },
      lifestyle: { x: 0.78, y: 0.68 },
      recent: { x: 0.47, y: 0.87 }
    };

    // 桌面横屏宽松星图分布（充分利用宽敞世界空间）
    const desktopSlots: Record<string, { x: number; y: number }> = {
      identity: { x: 0.24, y: 0.24 },
      'ai-pref': { x: 0.68, y: 0.22 },
      project: { x: 0.46, y: 0.48 },
      finance: { x: 0.20, y: 0.68 },
      lifestyle: { x: 0.76, y: 0.68 },
      recent: { x: 0.46, y: 0.82 }
    };

    s.coreNodes = nodes.map((d, i) => {
      const prev = prevPositions.get(d.id);
      const slot = isMobile ? mobileSlots[d.id] : desktopSlots[d.id];
      const angleFallback = (i / Math.max(1, nodes.length)) * Math.PI * 2;
      const defaultX = slot
        ? slot.x * worldW
        : worldW * 0.5 + Math.cos(angleFallback) * (worldW * 0.34);
      const defaultY = slot
        ? slot.y * worldH
        : worldH * 0.5 + Math.sin(angleFallback) * (worldH * 0.34);

      const baseX = prev ? prev.baseX : defaultX;
      const baseY = prev ? prev.baseY : defaultY;
      return {
        ...d,
        isCore: true,
        baseX,
        baseY,
        x: baseX,
        y: baseY,
        phase: i * 1.3,
        r: isMobile ? 15 : 14
      };
    });

    // 计算星图质心，让外围突触朝背离中心的方向自然发散生长
    const cx = s.coreNodes.reduce((sum, n) => sum + n.baseX, 0) / Math.max(1, s.coreNodes.length);
    const cy = s.coreNodes.reduce((sum, n) => sum + n.baseY, 0) / Math.max(1, s.coreNodes.length);

    const sources: SimSourceNode[] = [];
    s.coreNodes.forEach((cn, ci) => {
      const outward = Math.atan2(cn.baseY - cy, cn.baseX - cx);
      const count = cn.sources.length;
      cn.sources.forEach((src, si) => {
        const { angle, dist, ring } = computeRingPolar(si, count, outward);
        sources.push({
          id: `${cn.id}__${src.id}`,
          type: src.type,
          title: src.title,
          isCore: false,
          parentId: cn.id,
          color: cn.color,
          angle,
          dist,
          ring,
          curveSign: (si + ci) % 2 === 0 ? 1 : -1,
          x: cn.baseX + Math.cos(angle) * dist,
          y: cn.baseY + Math.sin(angle) * dist,
          phase: ci * 0.7 + si * 2.1,
          r: 5
        });
      });
    });

    // 轻量力导向松弛：防重叠 + 避开其他大节点
    relaxLayout(s.coreNodes, sources, preserveCoreIds);
    s.sourceNodes = sources;

    const pulses: Pulse[] = [];
    links.forEach((l) => {
      pulses.push({ from: l.from, to: l.to, t: Math.random(), speed: 0.0028 + Math.random() * 0.0028, isSource: false });
    });
    sources.forEach((sn) => {
      pulses.push({ from: sn.id, to: sn.parentId, t: Math.random(), speed: 0.0045 + Math.random() * 0.0038, isSource: true });
    });
    s.pulses = pulses;

    // 首次加载节点时自动全景适配视角
    if (!s.hasAutoFitted && s.coreNodes.length > 0) {
      s.hasAutoFitted = true;
      fitCameraToGraph();
    }
  }, [nodes, links]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const s = stateRef.current;
    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      s.width = window.innerWidth;
      s.height = window.innerHeight;
      canvas.width = s.width * dpr;
      canvas.height = s.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const screenToWorld = (sx: number, sy: number) => ({
      x: (sx - s.cam.x) / s.cam.scale,
      y: (sy - s.cam.y) / s.cam.scale
    });

    const isActive = (node: SimCoreNode | SimSourceNode) => {
      if (node.isCore) return node.scenes.includes(s.activeScene);
      const p = s.coreNodes.find((c) => c.id === node.parentId);
      return p ? p.scenes.includes(s.activeScene) : false;
    };

    const draw = (time: number) => {
      const t = time * 0.001;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, s.width, s.height);

      // 星云背景光晕（屏幕空间）
      const bgGrad = ctx.createRadialGradient(
        s.width * 0.4,
        s.height * 0.45,
        20,
        s.width * 0.4,
        s.height * 0.45,
        Math.max(s.width, s.height) * 0.65
      );
      bgGrad.addColorStop(0, 'rgba(56, 189, 248, 0.07)');
      bgGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.03)');
      bgGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, s.width, s.height);

      // 应用相机缩放与平移变换
      ctx.save();
      ctx.translate(s.cam.x, s.cam.y);
      ctx.scale(s.cam.scale, s.cam.scale);

      // 呼吸漂浮
      s.coreNodes.forEach((n) => {
        if (s.draggingNode !== n) {
          n.x = n.baseX + Math.sin(t * 0.75 + n.phase) * 4.5;
          n.y = n.baseY + Math.cos(t * 0.62 + n.phase) * 4.5;
        }
      });
      s.sourceNodes.forEach((sn) => {
        if (s.draggingSource === sn) return;
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const a = sn.angle + Math.sin(t * 0.36 + sn.phase) * 0.045;
        const rPulse = sn.dist + Math.cos(t * 0.5 + sn.phase) * 2.5;
        sn.x = p.x + Math.cos(a) * rPulse;
        sn.y = p.y + Math.sin(a) * rPulse;
      });

      // 1. 核心节点突触连线
      links.forEach((l) => {
        const a = s.coreNodes.find((n) => n.id === l.from);
        const b = s.coreNodes.find((n) => n.id === l.to);
        if (!a || !b) return;
        const active = isActive(a) && isActive(b);
        const highlighted = a.id === s.selectedId || b.id === s.selectedId;

        ctx.beginPath();
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 22;
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.strokeStyle = highlighted ? '#38bdf8' : '#94a3b8';
        ctx.globalAlpha = active ? (highlighted ? 0.52 : 0.2) : 0.05;
        ctx.lineWidth = highlighted ? 1.8 : 1.1;
        ctx.stroke();
      });

      // 2. 外围来源 -> 核心节点的有机树突曲线
      s.sourceNodes.forEach((sn) => {
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const active = isActive(p);
        const isSel = p.id === s.selectedId;
        const isSourceSel = sn.id === s.selectedSourceId;
        const { cx, cy } = getDendriteControlPoint(sn, p);

        ctx.beginPath();
        ctx.moveTo(sn.x, sn.y);
        ctx.quadraticCurveTo(cx, cy, p.x, p.y);
        ctx.strokeStyle = sn.color;
        ctx.globalAlpha = active ? (isSourceSel ? 0.92 : isSel ? 0.62 : 0.22) : 0.05;
        ctx.lineWidth = isSourceSel ? 2.1 : isSel ? 1.35 : 0.95;
        ctx.setLineDash(isSel || isSourceSel ? [] : [4, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // 3. 动态脉冲光点（沿树突曲线流动）
      s.pulses.forEach((p) => {
        p.t += p.speed;
        if (p.t > 1) p.t = 0;

        if (p.isSource) {
          const sn = s.sourceNodes.find((item) => item.id === p.from);
          const cn = s.coreNodes.find((item) => item.id === p.to);
          if (!sn || !cn || !isActive(cn)) return;
          const { cx, cy } = getDendriteControlPoint(sn, cn);
          const u = 1 - p.t;
          const px = u * u * sn.x + 2 * u * p.t * cx + p.t * p.t * cn.x;
          const py = u * u * sn.y + 2 * u * p.t * cy + p.t * p.t * cn.y;
          ctx.beginPath();
          ctx.arc(px, py, cn.id === s.selectedId ? 2.8 : 1.9, 0, Math.PI * 2);
          ctx.fillStyle = cn.color;
          ctx.globalAlpha = cn.id === s.selectedId ? 0.95 : 0.5;
          ctx.fill();
        } else {
          const a = s.coreNodes.find((item) => item.id === p.from);
          const b = s.coreNodes.find((item) => item.id === p.to);
          if (!a || !b || !isActive(a) || !isActive(b)) return;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2 - 22;
          const u = 1 - p.t;
          const px = u * u * a.x + 2 * u * p.t * mx + p.t * p.t * b.x;
          const py = u * u * a.y + 2 * u * p.t * my + p.t * p.t * b.y;
          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#38bdf8';
          ctx.globalAlpha = 0.85;
          ctx.fill();
        }
      });

      // 4. 外围来源神经元（突触）+ 放射状外侧防重叠标签
      const zoomRevealAlpha = s.cam.scale > 1.05 ? Math.min(0.72, (s.cam.scale - 1.05) * 1.4) : 0;

      s.sourceNodes.forEach((sn) => {
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const active = isActive(p);
        const isSel = p.id === s.selectedId;
        const isSourceSel = sn.id === s.selectedSourceId;
        const isHover = s.hovered === sn;

        if ((isSourceSel || isHover) && active) {
          ctx.beginPath();
          ctx.arc(sn.x, sn.y, isSourceSel ? 12.5 : 10, 0, Math.PI * 2);
          ctx.strokeStyle = sn.color;
          ctx.lineWidth = isSourceSel ? 1.8 : 1.2;
          ctx.globalAlpha = isSourceSel ? 0.88 : 0.5;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sn.x, sn.y, isSourceSel ? 7 : isSel ? 5.8 : 4.6, 0, Math.PI * 2);
        ctx.fillStyle = isSourceSel ? sn.color : '#090d16';
        ctx.globalAlpha = active ? 1 : 0.2;
        ctx.fill();
        ctx.strokeStyle = sn.color;
        ctx.lineWidth = isSourceSel ? 2.4 : isSel ? 2 : 1.4;
        ctx.stroke();

        // 选中核心节点、选中突触、悬停突触，或放大探索时显示外侧放射标签
        const showLabel = active && (isSel || isSourceSel || isHover || zoomRevealAlpha > 0.05);
        if (showLabel) {
          const labelAlpha = isSourceSel || isHover ? 1 : isSel ? 0.92 : zoomRevealAlpha;
          const dx = sn.x - p.x;
          const dy = sn.y - p.y;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;

          let lx = sn.x;
          let ly = sn.y;
          let align: CanvasTextAlign = 'center';

          if (ux > 0.36) {
            align = 'left';
            lx = sn.x + 12;
            ly = sn.y + 4;
          } else if (ux < -0.36) {
            align = 'right';
            lx = sn.x - 12;
            ly = sn.y + 4;
          } else if (uy < 0) {
            align = 'center';
            lx = sn.x;
            ly = sn.y - 13;
          } else {
            align = 'center';
            lx = sn.x;
            ly = sn.y + 20;
          }

          ctx.font = `${isSourceSel ? '600 13px' : '500 12px'} system-ui, sans-serif`;
          ctx.fillStyle = isSourceSel ? '#f8fafc' : isSel ? '#cbd5e1' : '#94a3b8';
          ctx.globalAlpha = labelAlpha;
          ctx.textAlign = align;
          ctx.fillText(sn.type, lx, ly);
        }
      });

      // 5. 核心整合神经元
      s.coreNodes.forEach((n) => {
        const active = isActive(n);
        const isSel = n.id === s.selectedId;
        const isHover = s.hovered === n;
        const pulseR = n.r + (isSel ? 13 + Math.sin(t * 3) * 3 : 7);

        if (active) {
          const grad = ctx.createRadialGradient(n.x, n.y, n.r * 0.4, n.x, n.y, pulseR * 1.8);
          grad.addColorStop(0, n.color);
          grad.addColorStop(1, 'transparent');
          ctx.beginPath();
          ctx.arc(n.x, n.y, pulseR * 1.8, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.globalAlpha = isSel ? 0.45 : isHover ? 0.32 : 0.18;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, isSel ? n.r + 2.5 : n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.globalAlpha = active ? 0.95 : 0.16;
        ctx.fill();

        if (isSel) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r + 7, 0, Math.PI * 2);
          ctx.strokeStyle = n.color;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.78;
          ctx.stroke();
        }

        ctx.font = `${isSel ? '600 14px' : '500 13px'} system-ui, sans-serif`;
        ctx.fillStyle = '#f1f5f9';
        ctx.globalAlpha = active ? 1 : 0.25;
        ctx.textAlign = 'center';
        ctx.fillText(n.label, n.x, n.y + n.r + 21);
      });

      ctx.restore();
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    const getHitNode = (wx: number, wy: number): SimCoreNode | SimSourceNode | null => {
      const scale = Math.max(0.55, s.cam.scale);
      // 优先检测外围突触小圆点，防止被附近大节点的热区抢占
      const sourcePad = 15 / scale;
      let bestSource: SimSourceNode | null = null;
      let bestSourceDist = Infinity;
      for (const sn of s.sourceNodes) {
        const d = Math.hypot(wx - sn.x, wy - sn.y);
        if (d <= sn.r + sourcePad && d < bestSourceDist) {
          bestSource = sn;
          bestSourceDist = d;
        }
      }
      if (bestSource) return bestSource;

      const corePad = 15 / scale;
      for (const n of s.coreNodes) {
        if (Math.hypot(wx - n.x, wy - n.y) <= n.r + corePad) return n;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      s.pointers.set(e.pointerId, { x: sx, y: sy });

      // 双指捏合缩放开始
      if (s.pointers.size === 2) {
        const [p1, p2] = Array.from(s.pointers.values());
        s.draggingNode = null;
        s.draggingSource = null;
        s.panning = false;
        s.pinchStart = {
          dist: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1,
          scale: s.cam.scale,
          midX: (p1.x + p2.x) / 2,
          midY: (p1.y + p2.y) / 2,
          camX: s.cam.x,
          camY: s.cam.y
        };
        return;
      }

      s.dragStartScreen = { x: sx, y: sy };
      s.dragMoved = false;

      const wPos = screenToWorld(sx, sy);
      const hit = getHitNode(wPos.x, wPos.y);
      if (hit) {
        if (hit.isCore) {
          s.draggingNode = hit;
          s.onSelectNode(hit.id);
        } else {
          // 支持直接拖拽单个突触延展位置，短按则选中该突触
          s.draggingSource = hit;
        }
      } else {
        s.panning = true;
        s.panStart = { x: sx, y: sy, camX: s.cam.x, camY: s.cam.y };
        canvas.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (s.pointers.has(e.pointerId)) {
        s.pointers.set(e.pointerId, { x: sx, y: sy });
      }

      // 双指捏合缩放中
      if (s.pointers.size === 2 && s.pinchStart) {
        const [p1, p2] = Array.from(s.pointers.values());
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const nextScale = clampScale(s.pinchStart.scale * (dist / s.pinchStart.dist));
        const ratio = nextScale / s.pinchStart.scale;
        s.cam.x = midX - (s.pinchStart.midX - s.pinchStart.camX) * ratio;
        s.cam.y = midY - (s.pinchStart.midY - s.pinchStart.camY) * ratio;
        s.cam.scale = nextScale;
        s.onZoomChange?.(Math.round(nextScale * 100));
        return;
      }

      if (Math.hypot(sx - s.dragStartScreen.x, sy - s.dragStartScreen.y) > 5) {
        s.dragMoved = true;
      }

      if (s.draggingNode) {
        const wPos = screenToWorld(sx, sy);
        s.draggingNode.baseX = wPos.x;
        s.draggingNode.baseY = wPos.y;
        s.draggingNode.x = wPos.x;
        s.draggingNode.y = wPos.y;
        canvas.style.cursor = 'grabbing';
        return;
      }

      if (s.draggingSource && s.dragMoved) {
        const wPos = screenToWorld(sx, sy);
        const parent = s.coreNodes.find((c) => c.id === s.draggingSource?.parentId);
        if (parent) {
          s.draggingSource.x = wPos.x;
          s.draggingSource.y = wPos.y;
          s.draggingSource.angle = Math.atan2(wPos.y - parent.y, wPos.x - parent.x);
          s.draggingSource.dist = Math.max(52, Math.hypot(wPos.x - parent.x, wPos.y - parent.y));
        }
        canvas.style.cursor = 'grabbing';
        return;
      }

      if (s.panning) {
        s.cam.x = s.panStart.camX + (sx - s.panStart.x);
        s.cam.y = s.panStart.camY + (sy - s.panStart.y);
        return;
      }

      const wPos = screenToWorld(sx, sy);
      s.hovered = getHitNode(wPos.x, wPos.y);
      canvas.style.cursor = s.hovered ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      s.pointers.delete(e.pointerId);
      if (s.pointers.size < 2) {
        s.pinchStart = null;
      }
      if (s.pointers.size === 0) {
        if (s.draggingSource && !s.dragMoved) {
          if (s.onSelectSource) {
            s.onSelectSource(s.draggingSource.parentId, s.draggingSource.id);
          } else {
            s.onSelectNode(s.draggingSource.parentId);
          }
        }
        s.draggingNode = null;
        s.draggingSource = null;
        s.panning = false;
        canvas.style.cursor = s.hovered ? 'pointer' : 'grab';
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAt(factor, sx, sy);
    };

    resize();
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [links]);

  return <canvas ref={canvasRef} className="w-full h-full" />;
});
