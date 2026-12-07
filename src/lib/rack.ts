// Baies 19" : placement automatique, détection de conflits, géométrie de la vue « Baies »
import type { DeviceInstance, Project, Rack } from '../types';
import { rackUnits, uid } from './model';

export const RACK_W = 340;
export const RACK_GAP = 150;
export const UNIT_H = 24;
export const RACK_HEAD = 46;
export const RAIL = 28;
const STD_SIZES = [12, 18, 24, 32, 42, 47];

/** Ordre de haut en bas dans une baie. */
function rackPriority(d: DeviceInstance): number {
  const order: [RegExp, number][] = [
    [/réseau|router|switch/i, 0],
    [/synchro/i, 1],
    [/matrice/i, 2],
    [/conversion/i, 3],
    [/mélangeur|voie caméra|ccu/i, 4],
    [/monitoring/i, 5],
    [/enregistreur|codec|streaming/i, 6],
    [/système hf/i, 7],
    [/audio/i, 8],
    [/conférence|intercom/i, 9],
    [/contrôle/i, 10],
    [/amplification/i, 11],
    [/alimentation/i, 12],
  ];
  const s = `${d.category} ${d.visualType}`;
  return order.find(([re]) => re.test(s))?.[1] ?? 8;
}

export const racksOf = (p: Project): Rack[] => p.racks ?? [];

/** Occupation : U → deviceId pour une baie. */
function occupancy(p: Project, rackId: string, except?: string): Map<number, string> {
  const m = new Map<number, string>();
  for (const d of p.devices) {
    if (d.id === except || d.rack?.rackId !== rackId) continue;
    const h = rackUnits(d);
    for (let u = d.rack.u; u < d.rack.u + h; u++) m.set(u, d.id);
  }
  return m;
}

/** Premier emplacement libre en partant du haut. */
export function findFreeU(p: Project, rack: Rack, h: number, except?: string): number | null {
  const occ = occupancy(p, rack.id, except);
  for (let top = rack.units; top - h + 1 >= 1; top--) {
    const u = top - h + 1;
    let ok = true;
    for (let k = u; k < u + h; k++) if (occ.has(k)) ok = false;
    if (ok) return u;
  }
  return null;
}

export function placeDevice(p: Project, deviceId: string, rackId?: string): Project {
  const d = p.devices.find((x) => x.id === deviceId);
  const h = d ? rackUnits(d) : 0;
  if (!d || !h) return p;
  let racks = racksOf(p);
  const candidates = rackId ? racks.filter((r) => r.id === rackId) : [...racks.filter((r) => r.zone === d.zone), ...racks.filter((r) => r.zone !== d.zone)];
  for (const r of candidates) {
    const u = findFreeU(p, r, h, d.id);
    if (u) return { ...p, devices: p.devices.map((x) => (x.id === d.id ? { ...x, rack: { rackId: r.id, u } } : x)) };
  }
  // aucune place : nouvelle baie
  const nr: Rack = { id: uid('rack'), name: `Baie ${d.zone || racks.length + 1}`, units: 42, zone: d.zone };
  racks = [...racks, nr];
  return { ...p, racks, devices: p.devices.map((x) => (x.id === d.id ? { ...x, rack: { rackId: nr.id, u: 42 - h + 1 } } : x)) };
}

/** Range tous les équipements rackables, une ou plusieurs baies par zone. */
export function autoRack(p: Project): Project {
  const rackable = p.devices.filter((d) => rackUnits(d) > 0);
  const byZone = new Map<string, DeviceInstance[]>();
  for (const d of rackable) {
    const z = d.zone || 'Technique';
    if (!byZone.has(z)) byZone.set(z, []);
    byZone.get(z)!.push(d);
  }
  const old = racksOf(p);
  const racks: Rack[] = [];
  const pos = new Map<string, { rackId: string; u: number }>();
  for (const [zone, list] of [...byZone.entries()].sort((a, b) => b[1].length - a[1].length)) {
    list.sort((a, b) => rackPriority(a) - rackPriority(b) || a.name.localeCompare(b.name));
    // découpe en baies de 47U max
    const chunks: DeviceInstance[][] = [[]];
    let used = 0;
    for (const d of list) {
      const h = rackUnits(d) + 1;
      if (used + h > 44 && chunks[chunks.length - 1].length) {
        chunks.push([]);
        used = 0;
      }
      chunks[chunks.length - 1].push(d);
      used += h;
    }
    chunks.forEach((chunk, ci) => {
      const groups = new Set(chunk.map(rackPriority)).size;
      const need = chunk.reduce((s, d) => s + rackUnits(d), 0) + groups + 1;
      const units = STD_SIZES.find((s) => s >= Math.ceil(need * 1.15)) ?? 47;
      const name = `Baie ${zone}${chunks.length > 1 ? ` — ${ci + 1}` : ''}`;
      const prev = old.find((r) => r.name === name);
      const rack: Rack = { id: prev?.id ?? uid('rack'), name, units: Math.max(units, prev?.units ?? 0), zone };
      racks.push(rack);
      let top = rack.units;
      let lastPrio = -1;
      for (const d of chunk) {
        const pr = rackPriority(d);
        if (lastPrio >= 0 && pr !== lastPrio) top -= 1; // 1U de passe-câbles entre familles
        lastPrio = pr;
        const h = rackUnits(d);
        pos.set(d.id, { rackId: rack.id, u: top - h + 1 });
        top -= h;
      }
    });
  }
  return { ...p, racks, devices: p.devices.map((d) => ({ ...d, rack: pos.get(d.id) ?? null })) };
}

// ───────── géométrie
export interface RackGeom {
  rack: Rack;
  x: number;
  y: number;
  w: number;
  h: number; // hauteur totale avec tête
  innerY: number; // y du haut de l'U le plus haut
}

export interface RackDeviceGeom {
  device: DeviceInstance;
  rackId: string;
  u: number;
  units: number;
  x: number;
  y: number;
  w: number;
  h: number;
  conflict: boolean;
}

export interface RackLayout {
  racks: RackGeom[];
  devices: Map<string, RackDeviceGeom>;
  unplaced: DeviceInstance[];
  bounds: { x: number; y: number; w: number; h: number };
  rects: Map<string, { x: number; y: number; w: number; h: number }>;
  routes: never[];
}

export function computeRackLayout(p: Project): RackLayout {
  const racks = racksOf(p);
  const maxU = Math.max(12, ...racks.map((r) => r.units));
  const geoms: RackGeom[] = racks.map((r, i) => {
    const h = RACK_HEAD + r.units * UNIT_H + 20;
    const y = (maxU - r.units) * UNIT_H; // aligne les pieds de baie
    return { rack: r, x: i * (RACK_W + RACK_GAP), y, w: RACK_W, h, innerY: y + RACK_HEAD };
  });
  const byId = new Map(geoms.map((g) => [g.rack.id, g]));
  const devices = new Map<string, RackDeviceGeom>();
  const unplaced: DeviceInstance[] = [];
  const occ = new Map<string, string>();
  const conflicts = new Set<string>();
  for (const d of p.devices) {
    const units = rackUnits(d);
    if (!units) continue;
    const g = d.rack ? byId.get(d.rack.rackId) : undefined;
    if (!d.rack || !g) {
      unplaced.push(d);
      continue;
    }
    const u = d.rack.u;
    if (u < 1 || u + units - 1 > g.rack.units) conflicts.add(d.id);
    for (let k = u; k < u + units; k++) {
      const key = `${g.rack.id}:${k}`;
      const other = occ.get(key);
      if (other) {
        conflicts.add(other);
        conflicts.add(d.id);
      } else occ.set(key, d.id);
    }
    const yTop = g.innerY + (g.rack.units - (u + units - 1)) * UNIT_H;
    devices.set(d.id, { device: d, rackId: g.rack.id, u, units, x: g.x + RAIL, y: yTop, w: RACK_W - RAIL * 2, h: units * UNIT_H, conflict: false });
  }
  for (const id of conflicts) {
    const g = devices.get(id);
    if (g) g.conflict = true;
  }
  const bx = geoms.length ? geoms[geoms.length - 1].x + RACK_W : RACK_W;
  const by = maxU * UNIT_H + RACK_HEAD + 20;
  const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const [id, g] of devices) rects.set(id, { x: g.x, y: g.y, w: g.w, h: g.h });
  return { racks: geoms, devices, unplaced, bounds: { x: -60, y: -60, w: bx + 120, h: by + 120 }, rects, routes: [] };
}

/** Convertit un point (coin haut-gauche visé) en position baie. */
export function rackDrop(layout: RackLayout, units: number, topLeft: { x: number; y: number }): { rackId: string; u: number } | null {
  if (!layout.racks.length) return null;
  const cx = topLeft.x + (RACK_W - RAIL * 2) / 2;
  let best = layout.racks[0];
  let bd = Infinity;
  for (const g of layout.racks) {
    const d = Math.abs(g.x + g.w / 2 - cx);
    if (d < bd) {
      bd = d;
      best = g;
    }
  }
  const idxTop = Math.round((topLeft.y - best.innerY) / UNIT_H);
  const uTop = best.rack.units - idxTop;
  const u = Math.max(1, Math.min(best.rack.units - units + 1, uTop - units + 1));
  return { rackId: best.rack.id, u };
}
