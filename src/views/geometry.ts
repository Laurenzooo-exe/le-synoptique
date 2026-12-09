// Géométrie des deux vues (pure, réutilisée pour l'écran ET l'export)
import type { Connection, Density, DeviceInstance, DisplayOptions, PortDef, Project, SignalTypeId } from '../types';
import { routeAll, type Anchor, type Rect, type Route, type Side, boundsOf } from '../routing/router';
import { portUsage } from '../lib/model';

// ───────────── Densité (espacement) ─────────────
export interface Spacing {
  /** écart entre câbles parallèles */
  cable: number;
  /** écart entre points d'accroche (vue Flux) */
  anchor: number;
  /** écart vertical entre appareils */
  row: number;
  /** multiplicateur de l'écart entre colonnes */
  col: number;
  /** marge de contournement autour des appareils */
  margin: number;
}

export const SPACING: Record<Density, Spacing> = {
  compact: { cable: 7, anchor: 19, row: 40, col: 1, margin: 12 },
  normal: { cable: 12, anchor: 24, row: 64, col: 1.4, margin: 16 },
  airy: { cable: 16, anchor: 28, row: 80, col: 1.6, margin: 20 },
};

export const spacingOf = (o: Partial<Pick<DisplayOptions, 'density'>>): Spacing => SPACING[o.density ?? 'normal'] ?? SPACING.normal;

// ───────────── Vue Patch E/S ─────────────
export const CARD_W = 256;
export const CARD_HEADER = 92;
export const ROW_H = 26;
export const CARD_FOOTER = 28;

export interface PortGeom {
  port: PortDef;
  side: Side;
  x: number;
  y: number;
  connId?: string;
}

export interface CardGeom {
  device: DeviceInstance;
  x: number;
  y: number;
  w: number;
  h: number;
  ports: PortGeom[];
  connected: number;
  total: number;
}

export function patchCardSize(d: DeviceInstance, project: Project, opts: Pick<DisplayOptions, 'showFreePorts'>): { w: number; h: number } {
  const g = patchCard(d, project, opts, portUsage(project), new Map(project.devices.map((x) => [x.id, x])));
  return { w: g.w, h: g.h };
}

function patchCard(
  d: DeviceInstance,
  project: Project,
  opts: Pick<DisplayOptions, 'showFreePorts'>,
  usage: Map<string, string>,
  devs: Map<string, DeviceInstance>,
): CardGeom {
  const left: PortGeom[] = [];
  const right: PortGeom[] = [];
  const cx = d.patchPos.x + CARD_W / 2;
  let connected = 0;
  const bidirFree: PortGeom[] = [];
  for (const p of d.ports) {
    const connId = usage.get(`${d.id}:${p.id}`);
    if (connId) connected++;
    if (!connId && !opts.showFreePorts) continue;
    const g: PortGeom = { port: p, side: 'left', x: 0, y: 0, connId };
    if (p.direction === 'in') left.push(g);
    else if (p.direction === 'out') {
      g.side = 'right';
      right.push(g);
    } else if (connId) {
      const c = project.connections.find((x) => x.id === connId)!;
      const peerId = c.from.deviceId === d.id ? c.to.deviceId : c.from.deviceId;
      const peer = devs.get(peerId);
      const peerCx = peer ? peer.patchPos.x + CARD_W / 2 : cx + 1;
      if (peerCx < cx) left.push(g);
      else {
        g.side = 'right';
        right.push(g);
      }
    } else bidirFree.push(g);
  }
  for (const g of bidirFree) {
    if (left.length < right.length) left.push(g);
    else {
      g.side = 'right';
      right.push(g);
    }
  }
  // ordre catalogue
  const order = new Map(d.ports.map((p, i) => [p.id, i]));
  const byOrder = (a: PortGeom, b: PortGeom) => order.get(a.port.id)! - order.get(b.port.id)!;
  left.sort(byOrder);
  right.sort(byOrder);
  const rows = Math.max(left.length, right.length, 1);
  const h = CARD_HEADER + rows * ROW_H + CARD_FOOTER + 6;
  const x = d.patchPos.x;
  const y = d.patchPos.y;
  left.forEach((g, i) => {
    g.side = 'left';
    g.x = x;
    g.y = y + CARD_HEADER + i * ROW_H + ROW_H / 2 + 2;
  });
  right.forEach((g, i) => {
    g.side = 'right';
    g.x = x + CARD_W;
    g.y = y + CARD_HEADER + i * ROW_H + ROW_H / 2 + 2;
  });
  return { device: d, x, y, w: CARD_W, h, ports: [...left, ...right], connected, total: d.ports.length };
}

export interface ViewLayout {
  rects: Map<string, Rect>;
  routes: Route[];
  bounds: Rect;
}

export interface PatchLayout extends ViewLayout {
  cards: Map<string, CardGeom>;
}

export function computePatchLayout(project: Project, opts: DisplayOptions, hidden: Set<SignalTypeId> = new Set()): PatchLayout {
  const usage = portUsage(project);
  const devs = new Map(project.devices.map((x) => [x.id, x]));
  const cards = new Map<string, CardGeom>();
  for (const d of project.devices) cards.set(d.id, patchCard(d, project, opts, usage, devs));
  const rects = new Map<string, Rect>();
  for (const [id, c] of cards) rects.set(id, { x: c.x, y: c.y, w: c.w, h: c.h });
  const reqs = [];
  for (const c of project.connections) {
    if (hidden.has(c.signalType)) continue;
    const a = cards.get(c.from.deviceId)?.ports.find((p) => p.port.id === c.from.portId);
    const b = cards.get(c.to.deviceId)?.ports.find((p) => p.port.id === c.to.portId);
    if (!a || !b) continue;
    reqs.push({
      id: c.id,
      start: { x: a.x, y: a.y, side: a.side } as Anchor,
      end: { x: b.x, y: b.y, side: b.side } as Anchor,
      label: opts.showLabels ? c.ref : undefined,
      fixed: c.route?.patch,
    });
  }
  const sp = spacingOf(opts);
  const routes = routeAll([...rects.values()], reqs, { crossing: opts.crossingStyle, spacing: sp.cable, margin: sp.margin + 2 });
  const annRects = project.annotations.filter((a) => a.view === 'patch').map((a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }));
  const bounds = boundsOf([...rects.values(), ...annRects, ...routes.flatMap((r) => r.points.map((p) => ({ x: p.x, y: p.y, w: 1, h: 1 })))], 40);
  return { cards, rects, routes, bounds };
}

// ───────────── Vue Schéma visuel & flux ─────────────
export const NODE_W = 184;
export const NODE_MIN_H = 128;
export const ANCHOR_GAP = 19; // valeur « compact » ; voir spacingOf(opts).anchor

export interface NodeAnchor {
  connId: string;
  side: Side;
  x: number;
  y: number;
  role: 'out' | 'in';
}

export interface NodeGeom {
  device: DeviceInstance;
  x: number;
  y: number;
  w: number;
  h: number;
  anchors: NodeAnchor[];
}

export interface FlowLayout extends ViewLayout {
  nodes: Map<string, NodeGeom>;
}

export function computeFlowLayout(project: Project, opts: DisplayOptions, hidden: Set<SignalTypeId> = new Set()): FlowLayout {
  const devs = new Map(project.devices.map((x) => [x.id, x]));
  const conns = project.connections.filter((c) => devs.has(c.from.deviceId) && devs.has(c.to.deviceId));
  // côtés
  const sides = new Map<string, { a: Side; b: Side }>();
  for (const c of conns) {
    const A = devs.get(c.from.deviceId)!;
    const B = devs.get(c.to.deviceId)!;
    const forward = B.flowPos.x + NODE_W / 2 >= A.flowPos.x + NODE_W / 2;
    sides.set(c.id, forward ? { a: 'right', b: 'left' } : { a: 'left', b: 'right' });
  }
  const per = new Map<string, { connId: string; side: Side; role: 'out' | 'in'; peerY: number }[]>();
  for (const c of conns) {
    const s = sides.get(c.id)!;
    const A = devs.get(c.from.deviceId)!;
    const B = devs.get(c.to.deviceId)!;
    const pa = A.ports.findIndex((p) => p.id === c.from.portId);
    const pb = B.ports.findIndex((p) => p.id === c.to.portId);
    if (!per.has(A.id)) per.set(A.id, []);
    if (!per.has(B.id)) per.set(B.id, []);
    per.get(A.id)!.push({ connId: c.id, side: s.a, role: 'out', peerY: B.flowPos.y + pb * 0.01 });
    per.get(B.id)!.push({ connId: c.id, side: s.b, role: 'in', peerY: A.flowPos.y + pa * 0.01 });
  }
  const sp = spacingOf(opts);
  const AG = sp.anchor;
  const nodes = new Map<string, NodeGeom>();
  for (const d of project.devices) {
    const list = per.get(d.id) ?? [];
    const L = list.filter((a) => a.side === 'left').sort((a, b) => a.peerY - b.peerY);
    const R = list.filter((a) => a.side === 'right').sort((a, b) => a.peerY - b.peerY);
    const h = Math.max(NODE_MIN_H, Math.max(L.length, R.length) * AG + 40);
    const x = d.flowPos.x;
    const y = d.flowPos.y;
    const place = (arr: typeof L, side: Side): NodeAnchor[] => {
      const n = arr.length;
      const span = (n - 1) * AG;
      const y0 = y + h / 2 - span / 2;
      return arr.map((a, i) => ({ connId: a.connId, side, role: a.role, x: side === 'left' ? x : x + NODE_W, y: y0 + i * AG }));
    };
    nodes.set(d.id, { device: d, x, y, w: NODE_W, h, anchors: [...place(L, 'left'), ...place(R, 'right')] });
  }
  const rects = new Map<string, Rect>();
  for (const [id, n] of nodes) rects.set(id, { x: n.x, y: n.y, w: n.w, h: n.h });
  const reqs = [];
  for (const c of conns) {
    if (hidden.has(c.signalType)) continue;
    const a = nodes.get(c.from.deviceId)!.anchors.find((x) => x.connId === c.id && x.role === 'out');
    const b = nodes.get(c.to.deviceId)!.anchors.find((x) => x.connId === c.id && x.role === 'in');
    if (!a || !b) continue;
    reqs.push({ id: c.id, start: a as Anchor, end: b as Anchor, label: opts.showLabels ? c.ref : undefined, fixed: c.route?.flow });
  }
  // zones réservées aux noms de ports (les badges de câbles les évitent)
  const portLabelRects: Rect[] = [];
  if (opts.showPortLabels) {
    for (const n of nodes.values())
      for (const a of n.anchors) {
        const w = 64;
        portLabelRects.push({ x: a.side === 'right' ? a.x + 4 : a.x - 4 - w, y: a.role === 'out' ? a.y - 13 : a.y + 3, w, h: 10 });
      }
  }
  const routes = routeAll([...rects.values()], reqs, { crossing: opts.crossingStyle, stub: 34, margin: sp.margin, spacing: sp.cable }, portLabelRects);
  const annRects = project.annotations.filter((a) => a.view === 'flow').map((a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }));
  const bounds = boundsOf([...rects.values(), ...annRects, ...routes.flatMap((r) => r.points.map((p) => ({ x: p.x, y: p.y, w: 1, h: 1 })))], 40);
  return { nodes, rects, routes, bounds };
}

export function connById(project: Project): Map<string, Connection> {
  return new Map(project.connections.map((c) => [c.id, c]));
}
