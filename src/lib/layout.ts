// Disposition automatique « gauche → droite » par couches (Sugiyama simplifié)
import type { DeviceInstance, DisplayOptions, Project, Role, ViewId } from '../types';
import { sig } from '../data/signals';
import { CARD_W, NODE_MIN_H, NODE_W, patchCardSize, spacingOf } from '../views/geometry';

const ROLE_ORDER: Record<Role, number> = { source: 0, transport: 1, processing: 2, distribution: 3 };

export function computeLayers(project: Project): Map<string, number> {
  const ids = project.devices.map((d) => d.id);
  const edges = project.connections.filter((c) => sig(c.signalType).family !== 'power' && c.from.deviceId !== c.to.deviceId);
  const out = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const e of edges) out.get(e.from.deviceId)?.push(e.to.deviceId);
  // suppression des cycles (DFS)
  const state = new Map<string, number>();
  const dag = new Map<string, string[]>(ids.map((i) => [i, []]));
  const sorted = [...project.devices].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  const visit = (u: string) => {
    state.set(u, 1);
    for (const v of out.get(u) ?? []) {
      const s = state.get(v) ?? 0;
      if (s === 1) continue; // arête retour
      dag.get(u)!.push(v);
      if (s === 0) visit(v);
    }
    state.set(u, 2);
  };
  for (const d of sorted) if (!state.get(d.id)) visit(d.id);
  // plus long chemin
  const indeg = new Map<string, number>(ids.map((i) => [i, 0]));
  for (const [, vs] of dag) for (const v of vs) indeg.set(v, (indeg.get(v) ?? 0) + 1);
  const layer = new Map<string, number>(ids.map((i) => [i, 0]));
  const queue = ids.filter((i) => indeg.get(i) === 0);
  while (queue.length) {
    const u = queue.shift()!;
    for (const v of dag.get(u)!) {
      layer.set(v, Math.max(layer.get(v)!, layer.get(u)! + 1));
      indeg.set(v, indeg.get(v)! - 1);
      if (indeg.get(v) === 0) queue.push(v);
    }
  }
  // remonte les sources pures au plus près de leur cible
  for (const d of project.devices) {
    const tg = dag.get(d.id)!;
    const hasIn = edges.some((e) => e.to.deviceId === d.id);
    if (!hasIn && tg.length) {
      const minT = Math.min(...tg.map((t) => layer.get(t)!));
      if (d.role !== 'source') layer.set(d.id, Math.max(layer.get(d.id)!, minT - 1));
    }
  }
  // isolés : selon le rôle
  const maxL = Math.max(0, ...layer.values());
  for (const d of project.devices) {
    const linked = edges.some((e) => e.from.deviceId === d.id || e.to.deviceId === d.id);
    if (!linked) layer.set(d.id, d.role === 'source' ? 0 : d.role === 'distribution' ? maxL : Math.min(maxL, ROLE_ORDER[d.role]));
  }
  return layer;
}

export function autoLayout(project: Project, view: ViewId, opts: DisplayOptions): Project {
  if (!project.devices.length) return project;
  const layer = computeLayers(project);
  const nL = Math.max(...layer.values()) + 1;
  const cols: DeviceInstance[][] = Array.from({ length: nL }, () => []);
  for (const d of project.devices) cols[layer.get(d.id)!].push(d);
  for (const c of cols) c.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  const nbrs = new Map<string, string[]>(project.devices.map((d) => [d.id, []]));
  for (const c of project.connections) {
    if (sig(c.signalType).family === 'power') continue;
    nbrs.get(c.from.deviceId)?.push(c.to.deviceId);
    nbrs.get(c.to.deviceId)?.push(c.from.deviceId);
  }
  // barycentres
  const pos = new Map<string, number>();
  const refresh = () => cols.forEach((c) => c.forEach((d, i) => pos.set(d.id, (i + 0.5) / c.length)));
  refresh();
  for (let it = 0; it < 8; it++) {
    const range = it % 2 === 0 ? [...cols.keys()] : [...cols.keys()].reverse();
    for (const li of range) {
      const col = cols[li];
      const bc = new Map<string, number>();
      for (const d of col) {
        const ns = nbrs.get(d.id)!.filter((n) => layer.get(n) !== li);
        bc.set(d.id, ns.length ? ns.reduce((s, n) => s + pos.get(n)!, 0) / ns.length : pos.get(d.id)!);
      }
      col.sort((a, b) => bc.get(a.id)! - bc.get(b.id)!);
      refresh();
    }
  }

  const isPatch = view === 'patch';
  const W = isPatch ? CARD_W : NODE_W;
  const sp = spacingOf(opts);
  const rowGap = isPatch ? sp.row + 4 : sp.row;
  // espace inter-colonnes selon le nombre de câbles qui passent
  const xs: number[] = [];
  let x = 0;
  for (let li = 0; li < nL; li++) {
    xs.push(x);
    let crossing = 0;
    for (const c of project.connections) {
      const a = layer.get(c.from.deviceId)!;
      const b = layer.get(c.to.deviceId)!;
      if (Math.min(a, b) <= li && Math.max(a, b) > li) crossing++;
    }
    const base = isPatch ? Math.min(360, 130 + crossing * 8) : Math.min(opts.showPortLabels ? 360 : 300, (opts.showPortLabels ? 240 : 110) + crossing * 7);
    const gap = Math.round(base * sp.col);
    x += W + gap;
  }

  let next = { ...project, devices: project.devices.map((d) => ({ ...d })) };
  const byId = () => new Map(next.devices.map((d) => [d.id, d]));
  const place = (heights: Map<string, number>) => {
    const m = byId();
    cols.forEach((col, li) => {
      const total = col.reduce((s, d) => s + heights.get(d.id)!, 0) + rowGap * (col.length - 1);
      let y = -total / 2;
      for (const d0 of col) {
        const d = m.get(d0.id)!;
        const p = { x: xs[li], y: Math.round(y / 2) * 2 };
        if (isPatch) d.patchPos = p;
        else d.flowPos = p;
        y += heights.get(d.id)! + rowGap;
      }
    });
  };
  const heights = new Map<string, number>();
  for (let pass = 0; pass < 2; pass++) {
    for (const d of next.devices) {
      if (isPatch) heights.set(d.id, patchCardSize(d, next, opts).h);
      else {
        let l = 0,
          r = 0;
        for (const c of next.connections) {
          if (c.from.deviceId === d.id) {
            if (layer.get(c.to.deviceId)! >= layer.get(d.id)!) r++;
            else l++;
          } else if (c.to.deviceId === d.id) {
            if (layer.get(c.from.deviceId)! <= layer.get(d.id)!) l++;
            else r++;
          }
        }
        heights.set(d.id, Math.max(NODE_MIN_H, Math.max(l, r) * sp.anchor + 40));
      }
    }
    place(heights);
    next = { ...next, devices: [...next.devices] };
  }
  return next;
}
