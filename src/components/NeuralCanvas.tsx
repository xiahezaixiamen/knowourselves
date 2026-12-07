import { useEffect, useRef } from 'react';
import type { CoreLink, CoreNode, SceneId } from '../types';

interface Props {
  nodes: CoreNode[];
  links: CoreLink[];
  activeScene: SceneId;
  selectedId: string;
  onSelectNode: (id: string) => void;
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

export function NeuralCanvas({ nodes, links, activeScene, selectedId, onSelectNode }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    activeScene,
    selectedId,
    onSelectNode,
    coreNodes: [] as SimCoreNode[],
    sourceNodes: [] as SimSourceNode[],
    pulses: [] as Pulse[],
    hovered: null as SimCoreNode | SimSourceNode | null,
    dragging: null as SimCoreNode | null,
    width: 0,
    height: 0
  });

  stateRef.current.activeScene = activeScene;
  stateRef.current.selectedId = selectedId;
  stateRef.current.onSelectNode = onSelectNode;

  // 当 nodes / links 数据变化时重建图谱运行态（保留已拖拽位置）
  useEffect(() => {
    const s = stateRef.current;
    const prevPositions = new Map(s.coreNodes.map((n) => [n.id, { baseX: n.baseX, baseY: n.baseY }]));
    const w = s.width || window.innerWidth;
    const h = s.height || window.innerHeight;
    const usableW = w >= 640 ? w - 380 : w;

    s.coreNodes = nodes.map((d, i) => {
      const prev = prevPositions.get(d.id);
      const baseX = prev ? prev.baseX : Math.max(80, Math.min(usableW - 60, d.rx * usableW + 30));
      const baseY = prev ? prev.baseY : Math.max(110, Math.min(h - 70, d.ry * h));
      return {
        ...d,
        isCore: true,
        baseX,
        baseY,
        x: baseX,
        y: baseY,
        phase: i * 1.3,
        r: 13
      };
    });

    const sources: SimSourceNode[] = [];
    s.coreNodes.forEach((cn, ci) => {
      cn.sources.forEach((src, si) => {
        const angle = ci * 1.1 + (si % 2 === 0 ? -2.2 : 2.3) + si * 0.85;
        const dist = 76 + (si % 2) * 24;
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

    const isActive = (node: SimCoreNode | SimSourceNode) => {
      if (node.isCore) return node.scenes.includes(s.activeScene);
      const p = s.coreNodes.find((c) => c.id === node.parentId);
      return p ? p.scenes.includes(s.activeScene) : false;
    };

    const draw = (time: number) => {
      const t = time * 0.001;
      ctx.clearRect(0, 0, s.width, s.height);

      // 微弱星云背景光晕
      const bgGrad = ctx.createRadialGradient(
        s.width * 0.35,
        s.height * 0.45,
        20,
        s.width * 0.35,
        s.height * 0.45,
        Math.max(s.width, s.height) * 0.65
      );
      bgGrad.addColorStop(0, 'rgba(56, 189, 248, 0.07)');
      bgGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.03)');
      bgGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, s.width, s.height);

      // 呼吸漂浮
      s.coreNodes.forEach((n) => {
        if (s.dragging !== n) {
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

      // 4. 外围来源神经元
      s.sourceNodes.forEach((sn) => {
        const p = s.coreNodes.find((c) => c.id === sn.parentId);
        if (!p) return;
        const active = isActive(p);
        const isSel = p.id === s.selectedId;

        ctx.beginPath();
        ctx.arc(sn.x, sn.y, isSel ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fillStyle = '#090d16';
        ctx.globalAlpha = active ? 1 : 0.2;
        ctx.fill();
        ctx.strokeStyle = sn.color;
        ctx.lineWidth = isSel ? 2 : 1.3;
        ctx.stroke();

        if (isSel && active) {
          ctx.font = '12px system-ui, sans-serif';
          ctx.fillStyle = '#94a3b8';
          ctx.globalAlpha = 0.95;
          ctx.textAlign = 'center';
          ctx.fillText(sn.type, sn.x, sn.y - 10);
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

      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    const getHitNode = (mx: number, my: number): SimCoreNode | SimSourceNode | null => {
      for (const n of s.coreNodes) {
        if (Math.hypot(mx - n.x, my - n.y) <= n.r + 14) return n;
      }
      for (const sn of s.sourceNodes) {
        if (Math.hypot(mx - sn.x, my - sn.y) <= sn.r + 10) return sn;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const hit = getHitNode(e.clientX - rect.left, e.clientY - rect.top);
      if (!hit) return;
      if (hit.isCore) {
        s.dragging = hit;
        s.onSelectNode(hit.id);
      } else {
        s.onSelectNode(hit.parentId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (s.dragging) {
        s.dragging.baseX = mx;
        s.dragging.baseY = my;
        s.dragging.x = mx;
        s.dragging.y = my;
        canvas.style.cursor = 'grabbing';
        return;
      }
      s.hovered = getHitNode(mx, my);
      canvas.style.cursor = s.hovered ? 'pointer' : 'default';
    };

    const onPointerUp = () => {
      s.dragging = null;
      canvas.style.cursor = s.hovered ? 'pointer' : 'default';
    };

    resize();
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [links]);

  return <canvas ref={canvasRef} className="w-full h-full" />;
}
