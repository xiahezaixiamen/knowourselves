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

const MIN_SCALE = 0.45;
const MAX_SCALE = 2.6;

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
    panning: false,
    panStart: { x: 0, y: 0, camX: 0, camY: 0 },
    pointers: new Map<number, { x: number; y: number }>(),
    pinchStart: null as null | { dist: number; scale: number; midX: number; midY: number; camX: number; camY: number },
    cam: { x: 0, y: 0, scale: 1 },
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

  const resetCamera = () => {
    const s = stateRef.current;
    s.cam.x = 0;
    s.cam.y = 0;
    s.cam.scale = 1;
    s.onZoomChange?.(100);
  };

  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomAt(1.2, stateRef.current.width / 2, stateRef.current.height / 2),
    zoomOut: () => zoomAt(1 / 1.2, stateRef.current.width / 2, stateRef.current.height / 2),
    resetCamera
  }));

  // 重建图谱节点（保留已拖拽位置）
  useEffect(() => {
    const s = stateRef.current;
    const prevPositions = new Map(s.coreNodes.map((n) => [n.id, { baseX: n.baseX, baseY: n.baseY }]));
    const w = s.width || window.innerWidth;
    const h = s.height || window.innerHeight;
    const isMobile = w < 640;
    const usableW = isMobile ? w : w - 380;

    // 手机竖屏专属均衡坐标（充分利用顶部栏下方到工具栏上方的空间）
    const mobileSlots: Record<string, { x: number; y: number }> = {
      identity: { x: 0.28, y: 0.25 },
      'ai-pref': { x: 0.74, y: 0.27 },
      project: { x: 0.50, y: 0.48 },
      finance: { x: 0.24, y: 0.64 },
      lifestyle: { x: 0.76, y: 0.66 },
      recent: { x: 0.46, y: 0.81 }
    };

    s.coreNodes = nodes.map((d, i) => {
      const prev = prevPositions.get(d.id);
      const slot = mobileSlots[d.id];
      const defaultX = isMobile
        ? slot
          ? slot.x * w
          : Math.max(64, Math.min(w - 64, ((i % 2 === 0 ? 0.28 : 0.72) * w)))
        : Math.max(80, Math.min(usableW - 60, d.rx * usableW + 30));
      const defaultY = isMobile
        ? slot
          ? slot.y * h
          : Math.max(150, Math.min(h - 110, (0.24 + (i / Math.max(1, nodes.length)) * 0.58) * h))
        : Math.max(110, Math.min(h - 70, d.ry * h));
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
        r: isMobile ? 14 : 13
      };
    });

    // 计算星图质心，让外围来源节点朝背离中心的方向自然发散，减少文字与连线重叠
    const cx = s.coreNodes.reduce((sum, n) => sum + n.baseX, 0) / Math.max(1, s.coreNodes.length);
    const cy = s.coreNodes.reduce((sum, n) => sum + n.baseY, 0) / Math.max(1, s.coreNodes.length);

    const sources: SimSourceNode[] = [];
    s.coreNodes.forEach((cn, ci) => {
      const outward = Math.atan2(cn.baseY - cy, cn.baseX - cx);
      const count = cn.sources.length;
      cn.sources.forEach((src, si) => {
        const step = count <= 1 ? 0 : Math.min(0.68, (Math.PI * 1.45) / (count - 1));
        const spread = count <= 1 ? 0 : (si - (count - 1) / 2) * step;
        const angle = outward + spread;
        const dist = isMobile ? 54 + (si % 2) * 20 : 74 + (si % 2) * 24;
        sources.push({
          id: `${cn.id}__${src.id}`,
          type: src.type,
          title: src.title,
          isCore: false,
          parentId: cn.id,
          color: cn.color,
          angle,
          dist,
          x: cn.x + Math.cos(angle) * dist,
          y: cn.y + Math.sin(angle) * dist,
          phase: ci * 0.7 + si * 2.1,
          r: 4.5
        });
      });
    });
    s.sourceNodes = sources;

    const pulses: Pulse[] = [];
    links.forEach((l) => {
      pulses.push({ from: l.from, to: l.to, t: Math.random(), speed: 0.003 + Math.random() * 0.003, isSource: false });
    });
    sources.forEach((sn) => {
      pulses.push({ from: sn.id, to: sn.parentId, t: Math.random(), speed: 0.005 + Math.random() * 0.004, isSource: true });
    });
    s.pulses = pulses;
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
          n.x = n.baseX + Math.sin(t * 0.8 + n.phase) * 5;
          n.y = n.baseY + Math.cos(t * 0.65 + n.phase) * 5;
        }
      });
      s.sourceNodes.forEach((sn) => {
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const a = sn.angle + Math.sin(t * 0.4 + sn.phase) * 0.08;
        sn.x = p.x + Math.cos(a) * sn.dist;
        sn.y = p.y + Math.sin(a) * sn.dist;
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
        const my = (a.y + b.y) / 2 - 18;
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.strokeStyle = highlighted ? '#38bdf8' : '#94a3b8';
        ctx.globalAlpha = active ? (highlighted ? 0.55 : 0.22) : 0.05;
        ctx.lineWidth = highlighted ? 1.8 : 1.1;
        ctx.stroke();
      });

      // 2. 外围来源 -> 核心节点的汇流突触
      s.sourceNodes.forEach((sn) => {
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const active = isActive(p);
        const isSel = p.id === s.selectedId;

        ctx.beginPath();
        ctx.moveTo(sn.x, sn.y);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = sn.color;
        ctx.globalAlpha = active ? (isSel ? 0.68 : 0.22) : 0.05;
        ctx.lineWidth = isSel ? 1.4 : 0.9;
        ctx.setLineDash(isSel ? [] : [3, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // 3. 动态脉冲光点
      s.pulses.forEach((p) => {
        p.t += p.speed;
        if (p.t > 1) p.t = 0;

        if (p.isSource) {
          const sn = s.sourceNodes.find((item) => item.id === p.from);
          const cn = s.coreNodes.find((item) => item.id === p.to);
          if (!sn || !cn || !isActive(cn)) return;
          const px = sn.x + (cn.x - sn.x) * p.t;
          const py = sn.y + (cn.y - sn.y) * p.t;
          ctx.beginPath();
          ctx.arc(px, py, cn.id === s.selectedId ? 2.6 : 1.8, 0, Math.PI * 2);
          ctx.fillStyle = cn.color;
          ctx.globalAlpha = cn.id === s.selectedId ? 0.95 : 0.55;
          ctx.fill();
        } else {
          const a = s.coreNodes.find((item) => item.id === p.from);
          const b = s.coreNodes.find((item) => item.id === p.to);
          if (!a || !b || !isActive(a) || !isActive(b)) return;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2 - 18;
          const u = 1 - p.t;
          const px = u * u * a.x + 2 * u * p.t * mx + p.t * p.t * b.x;
          const py = u * u * a.y + 2 * u * p.t * my + p.t * p.t * b.y;
          ctx.beginPath();
          ctx.arc(px, py, 2.4, 0, Math.PI * 2);
          ctx.fillStyle = '#38bdf8';
          ctx.globalAlpha = 0.85;
          ctx.fill();
        }
      });

      // 4. 外围来源神经元（突触）
      s.sourceNodes.forEach((sn) => {
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const active = isActive(p);
        const isSel = p.id === s.selectedId;
        const isSourceSel = sn.id === s.selectedSourceId;

        if (isSourceSel && active) {
          ctx.beginPath();
          ctx.arc(sn.x, sn.y, 11, 0, Math.PI * 2);
          ctx.strokeStyle = sn.color;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.85;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sn.x, sn.y, isSourceSel ? 6.5 : isSel ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = isSourceSel ? sn.color : '#090d16';
        ctx.globalAlpha = active ? 1 : 0.2;
        ctx.fill();
        ctx.strokeStyle = sn.color;
        ctx.lineWidth = isSourceSel ? 2.2 : isSel ? 2 : 1.3;
        ctx.stroke();

        if ((isSel || isSourceSel) && active) {
          ctx.font = `${isSourceSel ? '600 12px' : '12px'} system-ui, sans-serif`;
          ctx.fillStyle = isSourceSel ? '#f8fafc' : '#94a3b8';
          ctx.globalAlpha = 0.95;
          ctx.textAlign = 'center';
          ctx.fillText(sn.type, sn.x, sn.y - 12);
        }
      });

      // 5. 核心整合神经元
      s.coreNodes.forEach((n) => {
        const active = isActive(n);
        const isSel = n.id === s.selectedId;
        const isHover = s.hovered === n;
        const pulseR = n.r + (isSel ? 12 + Math.sin(t * 3) * 3 : 6);

        if (active) {
          const grad = ctx.createRadialGradient(n.x, n.y, n.r * 0.4, n.x, n.y, pulseR * 1.7);
          grad.addColorStop(0, n.color);
          grad.addColorStop(1, 'transparent');
          ctx.beginPath();
          ctx.arc(n.x, n.y, pulseR * 1.7, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.globalAlpha = isSel ? 0.45 : isHover ? 0.32 : 0.18;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, isSel ? n.r + 2 : n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.globalAlpha = active ? 0.95 : 0.16;
        ctx.fill();

        if (isSel) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r + 6, 0, Math.PI * 2);
          ctx.strokeStyle = n.color;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.75;
          ctx.stroke();
        }

        ctx.font = `${isSel ? '600 13px' : '500 12px'} system-ui, sans-serif`;
        ctx.fillStyle = '#f1f5f9';
        ctx.globalAlpha = active ? 1 : 0.25;
        ctx.textAlign = 'center';
        ctx.fillText(n.label, n.x, n.y + n.r + 19);
      });

      ctx.restore();
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    const getHitNode = (wx: number, wy: number): SimCoreNode | SimSourceNode | null => {
      const scale = Math.max(0.7, s.cam.scale);
      // 优先检测外围突触小圆点，防止被附近大节点的热区抢占
      const sourcePad = 14 / scale;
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

      const corePad = 14 / scale;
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

      const wPos = screenToWorld(sx, sy);
      const hit = getHitNode(wPos.x, wPos.y);
      if (hit) {
        if (hit.isCore) {
          s.draggingNode = hit;
          s.onSelectNode(hit.id);
        } else if (s.onSelectSource) {
          s.onSelectSource(hit.parentId, hit.id);
        } else {
          s.onSelectNode(hit.parentId);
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

      if (s.draggingNode) {
        const wPos = screenToWorld(sx, sy);
        s.draggingNode.baseX = wPos.x;
        s.draggingNode.baseY = wPos.y;
        s.draggingNode.x = wPos.x;
        s.draggingNode.y = wPos.y;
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
        s.draggingNode = null;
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
