import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { DisplayOptions, Point, Project, Selection, SignalTypeId, ViewId } from '../types';
import { computeFlowLayout, computePatchLayout, type FlowLayout, type PatchLayout } from './geometry';
import { FlowDiagram, PatchDiagram, RackDiagram, type HoverTarget } from './Diagrams';
import { computeRackLayout, rackDrop, type RackLayout } from '../lib/rack';
import type { DiagramTheme } from './theme';
import { checkpoint, updateProject } from '../store/store';
import { compatible, sig } from '../data/signals';
import { findPort, makeConnection, portUsage, rackUnits } from '../lib/model';
import { expandStubs, insertJog, moveBend, movableBends, movableSegments, moveSegment, nearestSegment, removeBend } from '../routing/edit';

export interface CanvasApi {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  focus(p: Point): void;
  center(): Point;
}

interface Props {
  view: ViewId;
  project: Project;
  theme: DiagramTheme;
  display: DisplayOptions;
  selection: Selection;
  setSelection: (s: Selection) => void;
  setHover: (h: HoverTarget) => void;
  highlight: { conns: Set<string>; devices: Set<string> } | null;
  emphasizeSignal: SignalTypeId | null;
  hidden: Set<SignalTypeId>;
  tool: 'select' | 'pan';
  toast: (m: string) => void;
  onZoom: (k: number) => void;
  onDeviceDouble: (id: string) => void;
}

type Drag =
  | { type: 'pan'; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | { type: 'device'; id: string; start: Point; pos: Point; moved: boolean }
  | { type: 'rackdev'; id: string; off: Point; units: number; moved: boolean; item: boolean }
  | { type: 'ann'; id: string; mode: 'move' | 'resize'; start: Point; rect: { x: number; y: number; w: number; h: number }; moved: boolean }
  | { type: 'wire'; deviceId: string; portId: string; from: Point; cur: Point }
  | { type: 'seg'; id: string; pts: Point[]; i: number; start: Point; moved: boolean }
  | { type: 'bend'; id: string; pts: Point[]; k: number; start: Point; moved: boolean };

export const DiagramCanvas = forwardRef<CanvasApi, Props>(function DiagramCanvas(p, ref) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [vp, setVp] = useState({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 1000, h: 700 });
  const drag = useRef<Drag | null>(null);
  const [wire, setWire] = useState<{ from: Point; cur: Point; color: string } | null>(null);

  const layout = useMemo<PatchLayout | FlowLayout | RackLayout>(
    () =>
      p.view === 'patch' ? computePatchLayout(p.project, p.display, p.hidden) : p.view === 'flow' ? computeFlowLayout(p.project, p.display, p.hidden) : computeRackLayout(p.project, p.display.rackFace),
    [p.project, p.display, p.hidden, p.view],
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    const el = svgRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const el = svgRef.current;
    if (!el) return;
    const b = layoutRef.current.bounds;
    const W = el.clientWidth;
    const H = el.clientHeight - 90;
    const k = Math.max(0.1, Math.min(1.3, Math.min(W / b.w, H / b.h) * 0.94));
    setVp({ k, x: W / 2 - (b.x + b.w / 2) * k, y: H / 2 + 10 - (b.y + b.h / 2) * k });
  }, []);

  // ajustement automatique au changement de projet ou de vue
  useEffect(() => {
    const id = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(id);
  }, [p.project.id, p.view, fit]);

  useEffect(() => p.onZoom(vp.k), [vp.k]); // eslint-disable-line

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    setVp((v) => {
      const el = svgRef.current!;
      const px = cx ?? el.clientWidth / 2;
      const py = cy ?? el.clientHeight / 2;
      const k = Math.max(0.08, Math.min(4, v.k * factor));
      const f = k / v.k;
      return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f };
    });
  }, []);

  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomAt(1.2),
    zoomOut: () => zoomAt(1 / 1.2),
    fit,
    focus: (pt: Point) => {
      const el = svgRef.current!;
      setVp((v) => {
        const k = Math.max(v.k, 0.8);
        return { k, x: el.clientWidth / 2 - pt.x * k, y: el.clientHeight / 2 - pt.y * k };
      });
    },
    center: () => {
      const el = svgRef.current!;
      return { x: (el.clientWidth / 2 - vp.x) / vp.k, y: (el.clientHeight / 2 - vp.y) / vp.k };
    },
  }));

  useEffect(() => {
    const el = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      // pincement / Ctrl+molette / molette souris → zoom ; défilement trackpad → déplacement
      const trackpadPan = !e.ctrlKey && !e.metaKey && (Math.abs(e.deltaX) > 0.5 || (e.deltaMode === 0 && !Number.isInteger(e.deltaY)) || e.shiftKey);
      if (!trackpadPan) {
        const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018));
        zoomAt(factor, e.clientX - r.left, e.clientY - r.top);
        return;
      }
      setVp((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - vp.x) / vp.k, y: (e.clientY - r.top - vp.y) / vp.k };
  };
  const posKey = p.view === 'patch' ? 'patchPos' : 'flowPos';
  const snap = (v: number) => (p.display.snap ? Math.round(v / 8) * 8 : v);

  const capture = (e: React.PointerEvent) => svgRef.current?.setPointerCapture(e.pointerId);

  // ── édition des tracés de liaison (vues Patch et Flux)
  const routeView = p.view === 'patch' || p.view === 'flow' ? p.view : null;
  const stubLen = p.view === 'flow' ? 34 : 22;
  const editPoints = (id: string): Point[] | null => {
    if (!routeView) return null;
    const r = (layoutRef.current as FlowLayout | PatchLayout).routes?.find((x) => x.id === id);
    return r ? expandStubs(r.points, stubLen) : null;
  };
  const commitRoute = (id: string, pts: Point[], history: boolean) => {
    if (!routeView) return;
    const inner = pts.slice(1, -1).map((q) => ({ x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 }));
    updateProject((pr) => ({ ...pr, connections: pr.connections.map((c) => (c.id === id ? { ...c, route: { ...c.route, [routeView]: inner } } : c)) }), { history });
  };
  // double-clic détecté à la main (la capture du pointeur empêche l'événement dblclick natif)
  const lastDown = useRef<{ key: string; t: number }>({ key: '', t: 0 });
  const isDouble = (key: string) => {
    const now = performance.now();
    const dbl = lastDown.current.key === key && now - lastDown.current.t < 380;
    lastDown.current = dbl ? { key: '', t: 0 } : { key, t: now };
    return dbl;
  };
  const segDown = (e: React.PointerEvent, id: string, i: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const pts = editPoints(id);
    if (!pts) return;
    if (isDouble(`seg:${id}:${i}`)) {
      commitRoute(id, insertJog(pts, i, toWorld(e)), true);
      return;
    }
    drag.current = { type: 'seg', id, pts, i, start: toWorld(e), moved: false };
    capture(e);
  };
  const bendDown = (e: React.PointerEvent, id: string, k: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const pts = editPoints(id);
    if (!pts) return;
    if (isDouble(`bend:${id}:${k}`)) {
      commitRoute(id, removeBend(pts, k), true);
      return;
    }
    drag.current = { type: 'bend', id, pts, k, start: toWorld(e), moved: false };
    capture(e);
  };

  const startPan = (e: React.PointerEvent) => {
    drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: vp.x, vy: vp.y, moved: false };
    capture(e);
  };

  const handlers = {
    devDown: (e: React.PointerEvent, id: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (p.tool === 'pan') return startPan(e);
      p.setSelection({ kind: 'device', id });
      const d = p.project.devices.find((x) => x.id === id)!;
      if (p.view === 'rack') {
        const g = (layoutRef.current as RackLayout).devices.get(id);
        if (!g) return;
        const w = toWorld(e);
        drag.current = { type: 'rackdev', id, off: { x: w.x - g.x, y: w.y - g.y }, units: rackUnits(d), moved: false, item: false };
        capture(e);
        return;
      }
      drag.current = { type: 'device', id, start: toWorld(e), pos: { ...d[posKey] }, moved: false };
      capture(e);
    },
    portDown: (e: React.PointerEvent, deviceId: string, portId: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (p.tool === 'pan') return startPan(e);
      const d = p.project.devices.find((x) => x.id === deviceId);
      const port = findPort(d, portId);
      const cardPort = (layoutRef.current as PatchLayout).cards?.get(deviceId)?.ports.find((g) => g.port.id === portId);
      if (!port || !cardPort) return;
      const from = { x: cardPort.x, y: cardPort.y };
      drag.current = { type: 'wire', deviceId, portId, from, cur: from };
      setWire({ from, cur: from, color: sig(port.signalType).color });
      capture(e);
    },
    connDown: (e: React.PointerEvent, id: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (p.tool === 'pan') return startPan(e);
      const already = p.selection?.kind === 'conn' && p.selection.id === id;
      p.setSelection({ kind: 'conn', id });
      // double-clic sur une liaison sélectionnée : ajoute un coude à cet endroit
      if (isDouble(`conn:${id}`) && already) {
        const pts = editPoints(id);
        if (!pts) return;
        const w = toWorld(e);
        const i = nearestSegment(pts, w);
        if (movableSegments(pts).includes(i)) commitRoute(id, insertJog(pts, i, w), true);
      }
    },
    annDown: (e: React.PointerEvent, id: string, mode: 'move' | 'resize') => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (p.tool === 'pan') return startPan(e);
      p.setSelection({ kind: 'annotation', id });
      const a = p.project.annotations.find((x) => x.id === id)!;
      drag.current = { type: 'ann', id, mode, start: toWorld(e), rect: { x: a.x, y: a.y, w: a.w, h: a.h }, moved: false };
      capture(e);
    },
    hover: (t: HoverTarget) => {
      if (!drag.current) p.setHover(t);
    },
    devDouble: (id: string) => p.onDeviceDouble(id),
    itemDown: (e: React.PointerEvent, id: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (p.tool === 'pan') return startPan(e);
      p.setSelection({ kind: 'rackitem', id });
      const g = (layoutRef.current as RackLayout).items?.get(id);
      if (!g) return;
      const w = toWorld(e);
      drag.current = { type: 'rackdev', id, off: { x: w.x - g.x, y: w.y - g.y }, units: g.item.units, moved: false, item: true };
      capture(e);
    },
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || e.button === 0) startPan(e);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.type === 'pan') {
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      setVp((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
    } else if (d.type === 'device') {
      const w = toWorld(e);
      const dx = w.x - d.start.x;
      const dy = w.y - d.start.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      if (!d.moved) checkpoint();
      d.moved = true;
      const pos = { x: snap(d.pos.x + dx), y: snap(d.pos.y + dy) };
      updateProject((pr) => ({ ...pr, devices: pr.devices.map((x) => (x.id === d.id ? { ...x, [posKey]: pos } : x)) }), { history: false });
    } else if (d.type === 'rackdev') {
      const w = toWorld(e);
      const target = rackDrop(layoutRef.current as RackLayout, d.units, { x: w.x - d.off.x, y: w.y - d.off.y });
      if (!target) return;
      const cur = d.item ? p.project.rackItems?.find((x) => x.id === d.id) : p.project.devices.find((x) => x.id === d.id)?.rack;
      if (cur && cur.rackId === target.rackId && cur.u === target.u) return;
      if (!d.moved) checkpoint();
      d.moved = true;
      if (d.item) updateProject((pr) => ({ ...pr, rackItems: (pr.rackItems ?? []).map((x) => (x.id === d.id ? { ...x, ...target } : x)) }), { history: false });
      else updateProject((pr) => ({ ...pr, devices: pr.devices.map((x) => (x.id === d.id ? { ...x, rack: target } : x)) }), { history: false });
    } else if (d.type === 'ann') {
      const w = toWorld(e);
      const dx = w.x - d.start.x;
      const dy = w.y - d.start.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      if (!d.moved) checkpoint();
      d.moved = true;
      const r = d.mode === 'move' ? { ...d.rect, x: snap(d.rect.x + dx), y: snap(d.rect.y + dy) } : { ...d.rect, w: Math.max(80, snap(d.rect.w + dx)), h: Math.max(40, snap(d.rect.h + dy)) };
      updateProject((pr) => ({ ...pr, annotations: pr.annotations.map((a) => (a.id === d.id ? { ...a, ...r } : a)) }), { history: false });
    } else if (d.type === 'seg' || d.type === 'bend') {
      const w = toWorld(e);
      if (!d.moved && Math.abs(w.x - d.start.x) + Math.abs(w.y - d.start.y) < 3) return;
      if (!d.moved) checkpoint();
      d.moved = true;
      if (d.type === 'seg') {
        const a = d.pts[d.i];
        const horizontal = Math.abs(a.y - d.pts[d.i + 1].y) < 0.5;
        const v = horizontal ? snap(a.y + (w.y - d.start.y)) : snap(a.x + (w.x - d.start.x));
        commitRoute(d.id, moveSegment(d.pts, d.i, v), false);
      } else {
        const b = d.pts[d.k];
        commitRoute(d.id, moveBend(d.pts, d.k, { x: snap(b.x + (w.x - d.start.x)), y: snap(b.y + (w.y - d.start.y)) }), false);
      }
    } else if (d.type === 'wire') {
      d.cur = toWorld(e);
      setWire((wv) => (wv ? { ...wv, cur: d.cur } : wv));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.type === 'pan' && !d.moved) p.setSelection(null);
    if (d.type === 'wire') {
      setWire(null);
      const el = document.elementFromPoint(e.clientX, e.clientY) as Element | null;
      const target = el?.closest('[data-port]')?.getAttribute('data-port');
      if (!target) return;
      const [devId, portId] = target.split('|');
      if (devId === d.deviceId && portId === d.portId) return;
      const pr = p.project;
      const A = pr.devices.find((x) => x.id === d.deviceId);
      const B = pr.devices.find((x) => x.id === devId);
      const pa = findPort(A, d.portId);
      const pb = findPort(B, portId);
      if (!pa || !pb) return;
      const used = portUsage(pr);
      if (used.has(`${d.deviceId}:${d.portId}`) || used.has(`${devId}:${portId}`)) {
        p.toast('Port déjà raccordé — supprimez d\'abord la liaison existante.');
        return;
      }
      let from = { deviceId: d.deviceId, portId: d.portId };
      let to = { deviceId: devId, portId };
      if (pa.direction === 'in' && pb.direction !== 'in') [from, to] = [to, from];
      else if (pa.direction === 'in' && pb.direction === 'in') return p.toast('Deux entrées ne peuvent pas être reliées.');
      else if (pa.direction === 'out' && pb.direction === 'out') return p.toast('Deux sorties ne peuvent pas être reliées.');
      const cx = makeConnection(pr, from, to);
      if (!cx) return;
      updateProject((x) => ({ ...x, connections: [...x.connections, cx] }));
      p.setSelection({ kind: 'conn', id: cx.id });
      if (!compatible(pa.signalType, pb.signalType)) p.toast(`⚠ ${cx.ref} : ${sig(pa.signalType).short} → ${sig(pb.signalType).short} incompatible (alerte ajoutée)`);
      else p.toast(`Liaison ${cx.ref} créée`);
    }
  };

  const editOverlay = () => {
    if (!routeView || p.tool !== 'select' || p.selection?.kind !== 'conn') return null;
    const id = p.selection.id;
    const pts = editPoints(id);
    if (!pts) return null;
    const k = Math.max(0.35, vp.k);
    const s = 1 / k;
    return (
      <g>
        {movableSegments(pts).map((i) => {
          const a = pts[i];
          const b = pts[i + 1];
          const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
          if (len < 10 * s) return null;
          const h = Math.abs(a.y - b.y) < 0.5;
          const cx = (a.x + b.x) / 2;
          const cy = (a.y + b.y) / 2;
          const w = Math.min(len - 4 * s, 22 * s);
          return (
            <g key={`s${i}`} style={{ cursor: h ? 'ns-resize' : 'ew-resize' }} onPointerDown={(e) => segDown(e, id, i)}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={12 * s} />
              <rect x={h ? cx - w / 2 : cx - 3.5 * s} y={h ? cy - 3.5 * s : cy - w / 2} width={h ? w : 7 * s} height={h ? 7 * s : w} rx={3.5 * s} fill="#fff" stroke="#0284c7" strokeWidth={1.6 * s} />
            </g>
          );
        })}
        {movableBends(pts).map((i) => (
          <circle key={`b${i}`} cx={pts[i].x} cy={pts[i].y} r={4.6 * s} fill="#0284c7" stroke="#fff" strokeWidth={1.4 * s} style={{ cursor: 'move' }} onPointerDown={(e) => bendDown(e, id, i)} />
        ))}
        {[pts[0], pts[pts.length - 1]].map((q, i) => (
          <rect key={`e${i}`} x={q.x - 3.5 * s} y={q.y - 3.5 * s} width={7 * s} height={7 * s} fill="#fff" stroke="#0284c7" strokeWidth={1.4 * s} pointerEvents="none" />
        ))}
      </g>
    );
  };

  const gridSize = 24;
  const visible = { x: -vp.x / vp.k, y: -vp.y / vp.k, w: size.w / vp.k, h: size.h / vp.k };
  const common = {
    project: p.project,
    theme: p.theme,
    opts: p.display,
    highlight: p.highlight,
    selection: p.selection,
    emphasizeSignal: p.emphasizeSignal,
    h: handlers,
  };

  return (
    <svg
      ref={svgRef}
      className="absolute inset-0 h-full w-full touch-none select-none"
      style={{ background: p.theme.bg, cursor: p.tool === 'pan' ? 'grab' : 'default' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <defs>
        <pattern id="grid-dots" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse">
          <circle cx={1} cy={1} r={1.1} fill={p.theme.grid} />
        </pattern>
      </defs>
      <g transform={`translate(${vp.x},${vp.y}) scale(${vp.k})`}>
        {p.display.showGrid && <rect x={visible.x - gridSize} y={visible.y - gridSize} width={visible.w + gridSize * 2} height={visible.h + gridSize * 2} fill="url(#grid-dots)" pointerEvents="none" />}
        {p.view === 'patch' ? (
          <PatchDiagram {...common} layout={layout as PatchLayout} />
        ) : p.view === 'flow' ? (
          <FlowDiagram {...common} layout={layout as FlowLayout} />
        ) : (
          <RackDiagram {...common} layout={layout as RackLayout} />
        )}
        {editOverlay()}
        {wire && (
          <path
            d={`M${wire.from.x},${wire.from.y} H${(wire.from.x + wire.cur.x) / 2} V${wire.cur.y} H${wire.cur.x}`}
            fill="none"
            stroke={wire.color}
            strokeWidth={2.2 / Math.max(0.6, vp.k)}
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        )}
      </g>
    </svg>
  );
});
