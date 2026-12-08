// Construction d'un projet Synoptique à partir d'une description simple (utilisé par le plugin Claude).
// Le résultat est un Project identique à ceux créés dans l'app : nomenclature, références, placement, baies.
import type { CatalogItem, DeviceInstance, DisplayOptions, PortDef, Project, SignalTypeId } from '../types';
import { compatible, sig } from '../data/signals';
import { devMap, effectiveStatus, generateSources, instantiate, makeConnection, portUsage, rackUnits, uid } from './model';
import { autoLayout } from './layout';
import { autoRack, placeDevice } from './rack';
import { computeFlowLayout, computePatchLayout, spacingOf } from '../views/geometry';
import type { Rect } from '../routing/router';

export interface DeviceSpec {
  /** Identifiant local, utilisé dans les liaisons (ex. "cam1") */
  key: string;
  /** Référence du catalogue Synoptique */
  catalogId: string;
  name?: string;
  zone?: string;
  notes?: string;
}

export interface ConnectionSpec {
  from: string;
  to: string;
  /** Type de signal souhaité (sdi, hdmi, dante, ethernet…) ; sinon le premier couple compatible */
  signal?: SignalTypeId;
  fromPort?: string;
  toPort?: string;
  notes?: string;
}

export interface ProjectSpec {
  name: string;
  client?: string;
  location?: string;
  author?: string;
  version?: string;
  devices: DeviceSpec[];
  connections?: ConnectionSpec[];
}

export interface BuildReport {
  project: Project;
  devices: number;
  connections: number;
  racks: number;
  warnings: string[];
  alerts: string[];
  unconnected: string[];
}

const outish = (p: PortDef) => p.direction === 'out' || p.direction === 'bidir';
const inish = (p: PortDef) => p.direction === 'in' || p.direction === 'bidir';

/** Choisit un couple de ports libres et compatibles entre deux équipements. */
export function pickPorts(project: Project, A: DeviceInstance, B: DeviceInstance, c: ConnectionSpec): { pa: PortDef; pb: PortDef } | string {
  const used = portUsage(project);
  const free = (d: DeviceInstance, p: PortDef) => !used.has(`${d.id}:${p.id}`);
  const wanted = (p: PortDef) => !c.signal || compatible(p.signalType, c.signal);
  const fromPorts = c.fromPort ? A.ports.filter((p) => p.id === c.fromPort || p.label === c.fromPort) : A.ports.filter((p) => outish(p) && free(A, p) && wanted(p) && p.signalType !== 'power');
  const toPorts = c.toPort ? B.ports.filter((p) => p.id === c.toPort || p.label === c.toPort) : B.ports.filter((p) => inish(p) && free(B, p) && wanted(p) && p.signalType !== 'power');
  if (!fromPorts.length) return `${A.name} : aucun port de sortie libre${c.signal ? ` ${sig(c.signal).short}` : ''}`;
  if (!toPorts.length) return `${B.name} : aucun port d'entrée libre${c.signal ? ` ${sig(c.signal).short}` : ''}`;
  let best: { pa: PortDef; pb: PortDef; score: number } | null = null;
  for (const pa of fromPorts)
    for (const pb of toPorts) {
      if (!compatible(pa.signalType, pb.signalType)) continue;
      // préférer : même signal exact, sortie→entrée franche plutôt que bidirectionnel
      const score = (pa.signalType === pb.signalType ? 4 : 0) + (pa.direction === 'out' ? 2 : 0) + (pb.direction === 'in' ? 2 : 0) + (c.signal && pa.signalType === c.signal ? 3 : 0);
      if (!best || score > best.score) best = { pa, pb, score };
    }
  if (!best) return `${A.name} → ${B.name} : aucun couple de ports compatibles${c.signal ? ` en ${sig(c.signal).short}` : ''}`;
  return best;
}

export function buildProjectFromSpec(spec: ProjectSpec, catalog: CatalogItem[], display: DisplayOptions): BuildReport {
  const cat = new Map(catalog.map((c) => [c.id, c]));
  const warnings: string[] = [];
  const keys = new Map<string, DeviceInstance>();
  let project: Project = {
    id: uid('prj'),
    name: spec.name || 'Projet Claude',
    client: spec.client ?? '',
    location: spec.location ?? '',
    author: spec.author ?? '',
    version: spec.version ?? 'A',
    date: new Date().toISOString().slice(0, 10),
    devices: [],
    connections: [],
    sources: [],
    annotations: [],
  };
  for (const d of spec.devices) {
    const c = cat.get(d.catalogId);
    if (!c) {
      warnings.push(`Référence catalogue inconnue : ${d.catalogId} (${d.key})`);
      continue;
    }
    if (keys.has(d.key)) {
      warnings.push(`Clé en double ignorée : ${d.key}`);
      continue;
    }
    const inst = instantiate(c, d.name || c.model, d.zone || c.defaultLocation);
    if (d.notes) inst.notes = d.notes;
    keys.set(d.key, inst);
    project.devices.push(inst);
  }
  for (const c of spec.connections ?? []) {
    const A = keys.get(c.from);
    const B = keys.get(c.to);
    if (!A || !B) {
      warnings.push(`Liaison ignorée : ${c.from} → ${c.to} (équipement inconnu)`);
      continue;
    }
    const pick = pickPorts(project, A, B, c);
    if (typeof pick === 'string') {
      warnings.push(pick);
      continue;
    }
    const cx = makeConnection(project, { deviceId: A.id, portId: pick.pa.id }, { deviceId: B.id, portId: pick.pb.id });
    if (!cx) {
      warnings.push(`Liaison impossible : ${A.name} → ${B.name}`);
      continue;
    }
    if (c.notes) cx.notes = c.notes;
    project.connections.push(cx);
  }
  project = autoLayout(project, 'patch', display);
  project = autoLayout(project, 'flow', display);
  project.sources = generateSources(project);
  project = autoRack(project);

  const devs = devMap(project);
  const alerts = project.connections
    .filter((c) => effectiveStatus(c, devs) === 'alert')
    .map((c) => `${c.ref} : ${devs.get(c.from.deviceId)?.name} → ${devs.get(c.to.deviceId)?.name} (signaux incompatibles)`);
  const linked = new Set(project.connections.flatMap((c) => [c.from.deviceId, c.to.deviceId]));
  const unconnected = project.devices.filter((d) => !linked.has(d.id)).map((d) => d.name);
  return {
    project,
    devices: project.devices.length,
    connections: project.connections.length,
    racks: project.racks?.length ?? 0,
    warnings,
    alerts,
    unconnected,
  };
}

/** Résumé compact d'une fiche catalogue (pour Claude). */
export function catalogSummary(c: CatalogItem) {
  const count = (dir: string) => {
    const m = new Map<string, number>();
    for (const p of c.ports) if (p.direction === dir && p.signalType !== 'power') m.set(sig(p.signalType).short, (m.get(sig(p.signalType).short) ?? 0) + 1);
    return [...m].map(([k, n]) => `${n}× ${k}`).join(', ');
  };
  return {
    id: c.id,
    brand: c.brand,
    model: c.model,
    category: c.category,
    subcategory: c.subcategory,
    rack: rackUnits({ formFactor: c.formFactor, uHeight: c.uHeight } as DeviceInstance) ? `${c.uHeight}U` : c.formFactor,
    inputs: count('in'),
    outputs: count('out'),
    bidir: count('bidir'),
  };
}

// ───────── Ajout au projet ouvert (schéma en cours)

export interface AddSpec {
  /** Nouveaux équipements (clé locale → référence catalogue) */
  devices: DeviceSpec[];
  /** Liaisons : from/to = clé d'un nouvel équipement OU id/nom d'un équipement existant du projet */
  connections?: ConnectionSpec[];
}

export interface AddReport {
  project: Project;
  added: { key: string; id: string; name: string; zone: string; rack?: string }[];
  connections: { ref: string; from: string; to: string; signal: string }[];
  warnings: string[];
  alerts: string[];
}

const overlaps = (a: Rect, b: Rect, m: number) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

/**
 * Place les nouveaux équipements dans une vue sans bouger l'existant :
 * à droite d'un équipement amont relié, à gauche d'un équipement aval, sinon à droite de l'ensemble.
 */
function placeNew(project: Project, newIds: string[], view: 'patch' | 'flow', display: DisplayOptions): Project {
  const layout = view === 'patch' ? computePatchLayout(project, display) : computeFlowLayout(project, display);
  const sp = spacingOf(display);
  const gapX = Math.round((view === 'patch' ? 200 : 180) * sp.col);
  const gapY = sp.row + 8;
  const fresh = new Set(newIds);
  const occupied: Rect[] = [...layout.rects].filter(([id]) => !fresh.has(id)).map(([, r]) => r);
  const all = occupied.length ? occupied : [{ x: 0, y: 0, w: 0, h: 0 }];
  const right = Math.max(...all.map((r) => r.x + r.w));
  const top = Math.min(...all.map((r) => r.y));
  const pos = new Map<string, { x: number; y: number }>();
  const rectOf = (id: string): Rect | undefined => {
    const p = pos.get(id);
    const r = layout.rects.get(id);
    if (!r) return undefined;
    return p ? { ...r, ...p } : fresh.has(id) ? undefined : r;
  };
  let loose = 0;
  for (const id of newIds) {
    const size = layout.rects.get(id) ?? { x: 0, y: 0, w: 200, h: 120 };
    // voisins déjà placés : amont (ils alimentent l'équipement) et aval
    const ups: Rect[] = [];
    const downs: Rect[] = [];
    for (const c of project.connections) {
      if (sig(c.signalType).family === 'power') continue;
      if (c.to.deviceId === id) { const r = rectOf(c.from.deviceId); if (r) ups.push(r); }
      if (c.from.deviceId === id) { const r = rectOf(c.to.deviceId); if (r) downs.push(r); }
    }
    let x: number, y: number;
    if (ups.length) {
      x = Math.max(...ups.map((r) => r.x + r.w)) + gapX;
      y = ups.reduce((s, r) => s + r.y, 0) / ups.length;
    } else if (downs.length) {
      x = Math.min(...downs.map((r) => r.x)) - gapX - size.w;
      y = downs.reduce((s, r) => s + r.y, 0) / downs.length;
    } else {
      x = right + gapX;
      y = top + loose;
      loose += size.h + gapY;
    }
    // descend / monte jusqu'à une place libre
    const step = Math.max(24, Math.round(size.h / 2));
    let best = { x, y };
    for (let k = 0; k < 400; k++) {
      const dy = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step;
      const cand = { x, y: y + dy, w: size.w, h: size.h };
      if (!occupied.some((r) => overlaps(cand, r, gapY))) { best = { x, y: y + dy }; break; }
    }
    best = { x: Math.round(best.x / 2) * 2, y: Math.round(best.y / 2) * 2 };
    pos.set(id, best);
    occupied.push({ ...best, w: size.w, h: size.h });
  }
  return {
    ...project,
    devices: project.devices.map((d) => (pos.has(d.id) ? (view === 'patch' ? { ...d, patchPos: pos.get(d.id)! } : { ...d, flowPos: pos.get(d.id)! }) : d)),
  };
}

/** Ajoute des équipements et des liaisons au projet existant, sans rien déplacer ni supprimer. */
export function addToProject(base: Project, spec: AddSpec, catalog: CatalogItem[], display: DisplayOptions): AddReport {
  const cat = new Map(catalog.map((c) => [c.id, c]));
  const warnings: string[] = [];
  const keys = new Map<string, DeviceInstance>();
  let project: Project = { ...base, devices: [...base.devices], connections: [...base.connections], sources: [...(base.sources ?? [])] };
  const newIds: string[] = [];
  for (const d of spec.devices ?? []) {
    const c = cat.get(d.catalogId);
    if (!c) { warnings.push(`Référence catalogue inconnue : ${d.catalogId} (${d.key})`); continue; }
    if (keys.has(d.key)) { warnings.push(`Clé en double ignorée : ${d.key}`); continue; }
    const inst = instantiate(c, d.name || c.model, d.zone || c.defaultLocation);
    if (d.notes) inst.notes = d.notes;
    keys.set(d.key, inst);
    project.devices.push(inst);
    newIds.push(inst.id);
  }
  const resolve = (ref: string): DeviceInstance | undefined => {
    if (keys.has(ref)) return keys.get(ref);
    const byId = project.devices.find((d) => d.id === ref);
    if (byId) return byId;
    const byName = project.devices.filter((d) => d.name.toLowerCase() === ref.toLowerCase());
    if (byName.length > 1) warnings.push(`Nom ambigu « ${ref} » : utiliser l'identifiant de l'équipement`);
    return byName.length === 1 ? byName[0] : undefined;
  };
  const made: AddReport['connections'] = [];
  for (const c of spec.connections ?? []) {
    const A = resolve(c.from);
    const B = resolve(c.to);
    if (!A || !B) { warnings.push(`Liaison ignorée : ${c.from} → ${c.to} (équipement inconnu)`); continue; }
    const pick = pickPorts(project, A, B, c);
    if (typeof pick === 'string') { warnings.push(pick); continue; }
    const cx = makeConnection(project, { deviceId: A.id, portId: pick.pa.id }, { deviceId: B.id, portId: pick.pb.id });
    if (!cx) { warnings.push(`Liaison impossible : ${A.name} → ${B.name}`); continue; }
    if (c.notes) cx.notes = c.notes;
    project.connections.push(cx);
    made.push({ ref: cx.ref, from: `${A.name} · ${pick.pa.label}`, to: `${B.name} · ${pick.pb.label}`, signal: sig(cx.signalType).short });
  }
  if (newIds.length) {
    project = placeNew(project, newIds, 'patch', display);
    project = placeNew(project, newIds, 'flow', display);
  }
  project.sources = generateSources(project);
  for (const id of newIds) project = placeDevice(project, id);

  const devs = devMap(project);
  const racks = new Map((project.racks ?? []).map((r) => [r.id, r.name]));
  const alerts = made
    .map((m) => project.connections.find((c) => c.ref === m.ref)!)
    .filter((c) => c && effectiveStatus(c, devs) === 'alert')
    .map((c) => `${c.ref} : ${devs.get(c.from.deviceId)?.name} → ${devs.get(c.to.deviceId)?.name} (signaux incompatibles)`);
  const added = [...keys].map(([key, d]) => {
    const fin = devs.get(d.id)!;
    return { key, id: d.id, name: fin.name, zone: fin.zone, ...(fin.rack ? { rack: `${racks.get(fin.rack.rackId)} · U${fin.rack.u}` } : {}) };
  });
  return { project, added, connections: made, warnings, alerts };
}

/** Résumé du projet ouvert, pour que Claude choisisse zones et liaisons. */
export function projectSummary(p: Project) {
  const used = portUsage(p);
  const freePorts = (d: DeviceInstance) => {
    const m = new Map<string, number>();
    for (const port of d.ports) {
      if (port.signalType === 'power' || used.has(`${d.id}:${port.id}`)) continue;
      const k = `${port.direction === 'in' ? 'entrée' : port.direction === 'out' ? 'sortie' : 'bidir'} ${sig(port.signalType).short}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m].map(([k, n]) => `${n}× ${k}`).join(', ');
  };
  const devs = devMap(p);
  return {
    id: p.id,
    name: p.name,
    client: p.client,
    zones: [...new Set(p.devices.map((d) => d.zone))],
    racks: (p.racks ?? []).map((r) => r.name),
    devices: p.devices.map((d) => ({ id: d.id, name: d.name, catalogId: d.catalogId, model: `${d.brand} ${d.model}`, zone: d.zone, freePorts: freePorts(d) })),
    connections: p.connections.map((c) => ({ ref: c.ref, from: devs.get(c.from.deviceId)?.name, to: devs.get(c.to.deviceId)?.name, signal: sig(c.signalType).short })),
  };
}
