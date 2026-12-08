// Baies 19" : placement automatique, détection de conflits, géométrie de la vue « Baies »
import type { DeviceInstance, Project, Rack, RackFace, RackItem, RackItemKind } from '../types';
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

export const rackItemsOf = (p: Project): RackItem[] => p.rackItems ?? [];

/** Accessoires proposés dans la palette du module Baies. */
export const RACK_ITEM_TYPES: { kind: RackItemKind; label: string; units: number; face: RackFace; ports?: number; powerW: number; weightKg: number }[] = [
  { kind: 'patch', label: 'Panneau de brassage 24 ports', units: 1, face: 'front', ports: 24, powerW: 0, weightKg: 1.2 },
  { kind: 'patch', label: 'Panneau de brassage BNC 32', units: 1, face: 'front', ports: 32, powerW: 0, weightKg: 1.4 },
  { kind: 'cable', label: 'Passe-câbles à brosse', units: 1, face: 'front', powerW: 0, weightKg: 0.6 },
  { kind: 'blank', label: 'Obturateur 1U', units: 1, face: 'front', powerW: 0, weightKg: 0.3 },
  { kind: 'blank', label: 'Obturateur 2U', units: 2, face: 'front', powerW: 0, weightKg: 0.6 },
  { kind: 'vent', label: 'Panneau de ventilation', units: 1, face: 'front', powerW: 15, weightKg: 1.5 },
  { kind: 'shelf', label: 'Tablette fixe', units: 2, face: 'front', powerW: 0, weightKg: 3 },
  { kind: 'drawer', label: 'Tiroir de rangement', units: 2, face: 'front', powerW: 0, weightKg: 4 },
  { kind: 'pdu', label: 'Bandeau PDU 8 prises', units: 1, face: 'rear', ports: 8, powerW: 0, weightKg: 1.8 },
];

/** Occupation d'une face : U → id. Un équipement occupe les deux faces (pleine profondeur), un accessoire une seule. */
function occupancy(p: Project, rackId: string, face: RackFace | 'both', except?: string): Map<number, string> {
  const m = new Map<number, string>();
  for (const d of p.devices) {
    if (d.id === except || d.rack?.rackId !== rackId) continue;
    const h = rackUnits(d);
    for (let u = d.rack.u; u < d.rack.u + h; u++) m.set(u, d.id);
  }
  for (const it of rackItemsOf(p)) {
    if (it.id === except || it.rackId !== rackId) continue;
    if (face !== 'both' && it.face !== face) continue;
    for (let u = it.u; u < it.u + it.units; u++) m.set(u, it.id);
  }
  return m;
}

/** Premier emplacement libre en partant du haut ('both' = libre sur les deux faces, pour un équipement). */
export function findFreeU(p: Project, rack: Rack, h: number, except?: string, face: RackFace | 'both' = 'both'): number | null {
  const occ = occupancy(p, rack.id, face, except);
  for (let top = rack.units; top - h + 1 >= 1; top--) {
    const u = top - h + 1;
    let ok = true;
    for (let k = u; k < u + h; k++) if (occ.has(k)) ok = false;
    if (ok) return u;
  }
  return null;
}

/** Ajoute un accessoire dans une baie, au premier U libre de la face. */
export function addRackItem(p: Project, rackId: string, type: (typeof RACK_ITEM_TYPES)[number], face: RackFace): { project: Project; id: string | null } {
  const rack = racksOf(p).find((r) => r.id === rackId);
  if (!rack) return { project: p, id: null };
  const u = findFreeU(p, rack, type.units, undefined, face);
  if (!u) return { project: p, id: null };
  const it: RackItem = { id: uid('ri'), kind: type.kind, label: type.label, rackId, u, units: type.units, face, ports: type.ports, powerW: type.powerW || undefined, weightKg: type.weightKg };
  return { project: { ...p, rackItems: [...rackItemsOf(p), it] }, id: it.id };
}

// ───────── puissance / poids
const POWER_RULES: [RegExp, number, number][] = [
  // [catégorie, W par U, kg par U]
  [/amplification|ampli/i, 350, 9],
  [/réseau|switch|router/i, 90, 4],
  [/mélangeur|switcher|ccu|voie caméra/i, 220, 6],
  [/matrice|router vidéo/i, 150, 6],
  [/enregistreur|serveur|codec|streaming/i, 120, 5],
  [/conversion|synchro/i, 60, 3],
  [/audio|dsp|console/i, 80, 4],
  [/alimentation|pdu/i, 0, 3],
];

function rule(d: DeviceInstance): [number, number] {
  const s = `${d.category} ${d.visualType} ${d.model}`;
  const r = POWER_RULES.find(([re]) => re.test(s));
  return r ? [r[1], r[2]] : [70, 4];
}

/** Consommation (W) : valeur saisie ou estimation. */
export function devicePower(d: DeviceInstance): { value: number; estimated: boolean } {
  if (d.powerW != null) return { value: d.powerW, estimated: false };
  return { value: Math.round(rule(d)[0] * Math.max(1, rackUnits(d))), estimated: true };
}

/** Poids (kg) : valeur saisie ou estimation. */
export function deviceWeight(d: DeviceInstance): { value: number; estimated: boolean } {
  if (d.weightKg != null) return { value: d.weightKg, estimated: false };
  return { value: Math.round(rule(d)[1] * Math.max(1, rackUnits(d)) * 10) / 10, estimated: true };
}

export interface RackTotals {
  rack: Rack;
  usedU: number;
  freeU: number;
  powerW: number;
  btu: number;
  weightKg: number;
  estimated: boolean;
  devices: number;
  items: number;
}

/** Bilan d'une baie : U occupés (face avant + équipements), puissance, dissipation, poids. */
export function rackTotals(p: Project, rack: Rack): RackTotals {
  const devs = p.devices.filter((d) => d.rack?.rackId === rack.id && rackUnits(d) > 0);
  const items = rackItemsOf(p).filter((i) => i.rackId === rack.id);
  const used = occupancy(p, rack.id, 'front').size;
  let powerW = 0;
  let weightKg = 0;
  let estimated = false;
  for (const d of devs) {
    const pw = devicePower(d);
    const wk = deviceWeight(d);
    powerW += pw.value;
    weightKg += wk.value;
    estimated ||= pw.estimated || wk.estimated;
  }
  for (const i of items) {
    powerW += i.powerW ?? 0;
    weightKg += i.weightKg ?? 0;
  }
  return {
    rack,
    usedU: used,
    freeU: rack.units - used,
    powerW: Math.round(powerW),
    btu: Math.round(powerW * 3.412),
    weightKg: Math.round(weightKg * 10) / 10,
    estimated,
    devices: devs.length,
    items: items.length,
  };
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
  const nr: Rack = { id: uid('rack'), name: /^baie\b/i.test(d.zone) ? d.zone : `Baie ${d.zone || racks.length + 1}`, units: 42, zone: d.zone };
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
      const name = `${/^baie\b/i.test(zone) ? zone : `Baie ${zone}`}${chunks.length > 1 ? ` — ${ci + 1}` : ''}`;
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
  // les accessoires restent dans leur baie si elle existe toujours ; les U en collision sont signalés
  const keep = new Set(racks.map((r) => r.id));
  const rackItems = rackItemsOf(p).filter((i) => keep.has(i.rackId));
  return { ...p, racks, rackItems, devices: p.devices.map((d) => ({ ...d, rack: pos.get(d.id) ?? null })) };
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

export interface RackItemGeom {
  item: RackItem;
  x: number;
  y: number;
  w: number;
  h: number;
  conflict: boolean;
}

export interface RackLayout {
  face: RackFace;
  racks: RackGeom[];
  devices: Map<string, RackDeviceGeom>;
  /** accessoires de la face affichée */
  items: Map<string, RackItemGeom>;
  /** accessoires de l'autre face (affichés en filigrane) */
  ghosts: RackItemGeom[];
  unplaced: DeviceInstance[];
  bounds: { x: number; y: number; w: number; h: number };
  rects: Map<string, { x: number; y: number; w: number; h: number }>;
  routes: never[];
}

export function computeRackLayout(p: Project, face: RackFace = 'front'): RackLayout {
  // vue arrière : l'ordre des baies est inversé (on regarde la rangée de dos)
  const racks = face === 'rear' ? [...racksOf(p)].reverse() : racksOf(p);
  const maxU = Math.max(12, ...racks.map((r) => r.units));
  const geoms: RackGeom[] = racks.map((r, i) => {
    const h = RACK_HEAD + r.units * UNIT_H + 20;
    const y = (maxU - r.units) * UNIT_H; // aligne les pieds de baie
    return { rack: r, x: i * (RACK_W + RACK_GAP), y, w: RACK_W, h, innerY: y + RACK_HEAD };
  });
  const byId = new Map(geoms.map((g) => [g.rack.id, g]));
  const devices = new Map<string, RackDeviceGeom>();
  const items = new Map<string, RackItemGeom>();
  const ghosts: RackItemGeom[] = [];
  const unplaced: DeviceInstance[] = [];
  const occ = new Map<string, string>();
  const conflicts = new Set<string>();
  const mark = (rackId: string, u: number, units: number, id: string, max: number) => {
    if (u < 1 || u + units - 1 > max) conflicts.add(id);
    for (let k = u; k < u + units; k++) {
      const key = `${rackId}:${k}`;
      const other = occ.get(key);
      if (other) {
        conflicts.add(other);
        conflicts.add(id);
      } else occ.set(key, id);
    }
  };
  const yTop = (g: RackGeom, u: number, units: number) => g.innerY + (g.rack.units - (u + units - 1)) * UNIT_H;
  for (const d of p.devices) {
    const units = rackUnits(d);
    if (!units) continue;
    const g = d.rack ? byId.get(d.rack.rackId) : undefined;
    if (!d.rack || !g) {
      unplaced.push(d);
      continue;
    }
    mark(g.rack.id, d.rack.u, units, d.id, g.rack.units);
    devices.set(d.id, { device: d, rackId: g.rack.id, u: d.rack.u, units, x: g.x + RAIL, y: yTop(g, d.rack.u, units), w: RACK_W - RAIL * 2, h: units * UNIT_H, conflict: false });
  }
  for (const it of rackItemsOf(p)) {
    const g = byId.get(it.rackId);
    if (!g) continue;
    const geom: RackItemGeom = { item: it, x: g.x + RAIL, y: yTop(g, it.u, it.units), w: RACK_W - RAIL * 2, h: it.units * UNIT_H, conflict: false };
    if (it.face !== face) {
      ghosts.push(geom);
      continue;
    }
    mark(g.rack.id, it.u, it.units, it.id, g.rack.units);
    items.set(it.id, geom);
  }
  for (const id of conflicts) {
    const g = devices.get(id) ?? items.get(id);
    if (g) g.conflict = true;
  }
  const bx = geoms.length ? geoms[geoms.length - 1].x + RACK_W : RACK_W;
  const by = maxU * UNIT_H + RACK_HEAD + 20;
  const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const [id, g] of devices) rects.set(id, { x: g.x, y: g.y, w: g.w, h: g.h });
  for (const [id, g] of items) rects.set(id, { x: g.x, y: g.y, w: g.w, h: g.h });
  return { face, racks: geoms, devices, items, ghosts, unplaced, bounds: { x: -60, y: -60, w: bx + 120, h: by + 120 }, rects, routes: [] };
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
