// Construction d'un projet Synoptique à partir d'une description simple (utilisé par le plugin Claude).
// Le résultat est un Project identique à ceux créés dans l'app : nomenclature, références, placement, baies.
import type { CatalogItem, DeviceInstance, DisplayOptions, PortDef, Project, SignalTypeId } from '../types';
import { compatible, sig } from '../data/signals';
import { devMap, effectiveStatus, generateSources, instantiate, makeConnection, portUsage, rackUnits, uid } from './model';
import { autoLayout } from './layout';
import { autoRack } from './rack';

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
function pickPorts(project: Project, A: DeviceInstance, B: DeviceInstance, c: ConnectionSpec): { pa: PortDef; pb: PortDef } | string {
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
