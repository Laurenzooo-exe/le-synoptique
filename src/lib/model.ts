import type { CatalogItem, Connection, ConnStatus, DeviceInstance, PortDef, Project, Role, SignalTypeId, SourceEntry, VisualType } from '../types';
import { compatible, sig } from '../data/signals';

export const uid = (p = 'id') => `${p}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

const ROLE_BY_VISUAL: Partial<Record<VisualType, Role>> = {
  camera: 'source',
  'camera-studio': 'source',
  ptz: 'source',
  microphone: 'source',
  'ceiling-mic': 'source',
  computer: 'source',
  presentation: 'source',
  'cam-controller': 'source',
  'control-surface': 'source',
  touchpanel: 'source',
  sync: 'source',
  switch: 'transport',
  router: 'transport',
  converter: 'transport',
  ccu: 'transport',
  stagebox: 'transport',
  wireless: 'source',
  'video-mixer': 'processing',
  'audio-console': 'processing',
  dsp: 'processing',
  matrix: 'processing',
  control: 'processing',
  conference: 'processing',
  intercom: 'processing',
  codec: 'processing',
  amplifier: 'distribution',
  speaker: 'distribution',
  display: 'distribution',
  projector: 'distribution',
  monitor: 'distribution',
  recorder: 'distribution',
  streaming: 'distribution',
  power: 'transport',
};

export function defaultRole(c: Pick<CatalogItem, 'visualType' | 'subcategory'>): Role {
  if (c.visualType === 'wireless' && /récepteur/i.test(c.subcategory)) return 'transport';
  if (c.visualType === 'recorder' && /lecteur/i.test(c.subcategory)) return 'source';
  return ROLE_BY_VISUAL[c.visualType] ?? 'processing';
}

export function instantiate(c: CatalogItem, name?: string, zone?: string): DeviceInstance {
  return {
    id: uid('dev'),
    catalogId: c.id,
    name: name ?? c.model,
    brand: c.brand,
    model: c.model,
    category: c.category,
    visualType: c.visualType,
    role: defaultRole(c),
    zone: zone ?? c.defaultLocation,
    notes: '',
    ports: c.ports.map((p) => ({ ...p })),
    uHeight: c.uHeight,
    formFactor: c.formFactor,
    rack: null,
    patchPos: { x: 0, y: 0 },
    flowPos: { x: 0, y: 0 },
  };
}

export function devMap(p: Project): Map<string, DeviceInstance> {
  return new Map(p.devices.map((d) => [d.id, d]));
}

export function findPort(d: DeviceInstance | undefined, portId: string): PortDef | undefined {
  return d?.ports.find((p) => p.id === portId);
}

/** Longueur au-delà de la limite recommandée pour le type de signal. */
export function lengthIssue(c: Connection): string | null {
  const max = sig(c.signalType).maxLen;
  if (!max || !c.length || c.length <= max) return null;
  return `Longueur ${c.length} m > ${max} m conseillés (${sig(c.signalType).short}) : prévoir extendeur / fibre`;
}

/** État effectif : une incompatibilité de signal force l'alerte, une longueur excessive « À vérifier ». */
export function effectiveStatus(c: Connection, devs: Map<string, DeviceInstance>): ConnStatus {
  const a = findPort(devs.get(c.from.deviceId), c.from.portId);
  const b = findPort(devs.get(c.to.deviceId), c.to.portId);
  if (!a || !b) return 'alert';
  if (!compatible(a.signalType, b.signalType)) return 'alert';
  if (a.direction === 'in' || b.direction === 'out') return 'alert';
  if (c.status === 'ok' && lengthIssue(c)) return 'check';
  return c.status;
}

export function compatIssue(c: Connection, devs: Map<string, DeviceInstance>): string | null {
  const a = findPort(devs.get(c.from.deviceId), c.from.portId);
  const b = findPort(devs.get(c.to.deviceId), c.to.portId);
  if (!a || !b) return 'Port introuvable';
  if (!compatible(a.signalType, b.signalType)) return `${sig(a.signalType).short} → ${sig(b.signalType).short} : convertisseur requis`;
  if (a.direction === 'in') return 'La source est un port d\'entrée';
  if (b.direction === 'out') return 'La destination est un port de sortie';
  return lengthIssue(c);
}

export function nextRef(conns: Connection[], signalType: SignalTypeId): string {
  const prefix = sig(signalType).prefix;
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const c of conns) {
    const m = re.exec(c.ref);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

export function makeConnection(
  project: Project,
  from: { deviceId: string; portId: string },
  to: { deviceId: string; portId: string },
): Connection | null {
  const devs = devMap(project);
  const pa = findPort(devs.get(from.deviceId), from.portId);
  const pb = findPort(devs.get(to.deviceId), to.portId);
  if (!pa || !pb) return null;
  const signalType = pa.signalType;
  const zoneA = devs.get(from.deviceId)!.zone;
  const zoneB = devs.get(to.deviceId)!.zone;
  return {
    id: uid('cx'),
    ref: nextRef(project.connections, signalType),
    autoRef: true,
    from,
    to,
    signalType,
    medium: sig(signalType).medium,
    zone: zoneA === zoneB ? zoneA : `${zoneA} → ${zoneB}`,
    status: 'ok',
    notes: '',
    cableType: sig(signalType).cable,
  };
}

/** Type de câble effectif (valeur saisie ou défaut du signal). */
export const cableOf = (c: Connection) => c.cableType || sig(c.signalType).cable;

/** Hauteur en U d'un équipement rackable (0 sinon). */
export function rackUnits(d: DeviceInstance): number {
  if (!d.formFactor || !/rack/i.test(d.formFactor)) return 0;
  return Math.max(0, d.uHeight ?? 0);
}

export function portUsage(project: Project): Map<string, string> {
  // clé deviceId:portId → connection id
  const m = new Map<string, string>();
  for (const c of project.connections) {
    m.set(`${c.from.deviceId}:${c.from.portId}`, c.id);
    m.set(`${c.to.deviceId}:${c.to.portId}`, c.id);
  }
  return m;
}

/** Réindexation des références câbles : ordre de flux (rôle puis position), par préfixe. */
export function reindexConnections(project: Project, onlyAuto: boolean): Connection[] {
  const devs = devMap(project);
  const roleOrder: Record<Role, number> = { source: 0, transport: 1, processing: 2, distribution: 3 };
  const sorted = [...project.connections].sort((a, b) => {
    const pa = sig(a.signalType).prefix.localeCompare(sig(b.signalType).prefix);
    if (pa) return pa;
    const da = devs.get(a.from.deviceId);
    const db = devs.get(b.from.deviceId);
    const ra = (da ? roleOrder[da.role] : 9) - (db ? roleOrder[db.role] : 9);
    if (ra) return ra;
    const ya = (da?.flowPos.x ?? 0) - (db?.flowPos.x ?? 0) || (da?.flowPos.y ?? 0) - (db?.flowPos.y ?? 0);
    if (ya) return ya;
    const ia = da?.ports.findIndex((p) => p.id === a.from.portId) ?? 0;
    const ib = db?.ports.findIndex((p) => p.id === b.from.portId) ?? 0;
    return ia - ib;
  });
  const counters: Record<string, number> = {};
  const keep = new Set<string>();
  if (onlyAuto) project.connections.filter((c) => !c.autoRef).forEach((c) => keep.add(c.ref));
  const newRefs = new Map<string, string>();
  for (const c of sorted) {
    if (onlyAuto && !c.autoRef) continue;
    const prefix = sig(c.signalType).prefix;
    let ref: string;
    do {
      counters[prefix] = (counters[prefix] ?? 0) + 1;
      ref = `${prefix}-${String(counters[prefix]).padStart(3, '0')}`;
    } while (keep.has(ref));
    newRefs.set(c.id, ref);
  }
  return project.connections.map((c) => (newRefs.has(c.id) ? { ...c, ref: newRefs.get(c.id)! } : c));
}

const SOURCE_PREFIX: Partial<Record<VisualType, string>> = {
  camera: 'CAM',
  'camera-studio': 'CAM',
  ptz: 'PTZ',
  microphone: 'MIC',
  'ceiling-mic': 'MIC-PLF',
  wireless: 'MIC-HF',
  computer: 'PC',
  presentation: 'PRES',
  recorder: 'LECT',
  codec: 'VISIO',
  conference: 'CONF',
  sync: 'SYNC',
};

export function sourcePrefix(vt: VisualType): string {
  return SOURCE_PREFIX[vt] ?? 'SRC';
}

export function reindexSources(project: Project, scheme: 'generic' | 'typed'): SourceEntry[] {
  const devs = devMap(project);
  const sorted = [...project.sources].sort((a, b) => {
    const da = devs.get(a.deviceId);
    const db = devs.get(b.deviceId);
    return (da?.flowPos.y ?? 0) - (db?.flowPos.y ?? 0) || (da?.flowPos.x ?? 0) - (db?.flowPos.x ?? 0);
  });
  const counters: Record<string, number> = {};
  const codes = new Map<string, string>();
  for (const s of sorted) {
    if (scheme === 'generic') {
      counters.SRC = (counters.SRC ?? 0) + 1;
      codes.set(s.id, `SRC-${String(counters.SRC).padStart(2, '0')}`);
    } else {
      const d = devs.get(s.deviceId);
      const pre = d ? sourcePrefix(d.visualType) : 'SRC';
      counters[pre] = (counters[pre] ?? 0) + 1;
      codes.set(s.id, `${pre}-${counters[pre]}`);
    }
  }
  return project.sources.map((s) => ({ ...s, code: codes.get(s.id) ?? s.code }));
}

/** Crée les entrées de nomenclature manquantes pour chaque équipement de rôle « Source ». */
export function generateSources(project: Project): SourceEntry[] {
  const existing = new Set(project.sources.map((s) => `${s.deviceId}:${s.portId}`));
  const existingDev = new Set(project.sources.map((s) => s.deviceId));
  const out: SourceEntry[] = [...project.sources];
  const counters: Record<string, number> = {};
  for (const s of project.sources) {
    const m = /^(.*)-(\d+)$/.exec(s.code);
    if (m) counters[m[1]] = Math.max(counters[m[1]] ?? 0, parseInt(m[2], 10));
  }
  const used = portUsage(project);
  for (const d of project.devices) {
    if (d.role !== 'source' || existingDev.has(d.id)) continue;
    if (['cam-controller', 'control-surface', 'touchpanel'].includes(d.visualType)) continue;
    const outs = d.ports.filter((p) => p.direction !== 'in' && p.signalType !== 'power');
    const connected = outs.filter((p) => used.has(`${d.id}:${p.id}`));
    const pick = (connected.length ? connected : outs).slice(0, 1);
    for (const p of pick) {
      if (existing.has(`${d.id}:${p.id}`)) continue;
      const pre = sourcePrefix(d.visualType);
      counters[pre] = (counters[pre] ?? 0) + 1;
      out.push({
        id: uid('src'),
        code: `${pre}-${counters[pre]}`,
        name: d.name,
        deviceId: d.id,
        portId: p.id,
        signalType: p.signalType,
        zone: d.zone,
        status: 'OK',
        notes: p.notes ?? '',
      });
    }
  }
  return out;
}

/** Chaîne de signal : propagation amont + aval par famille de signal. */
export function signalChain(project: Project, start: { kind: 'conn' | 'device'; id: string }): { conns: Set<string>; devices: Set<string> } {
  const conns = new Set<string>();
  const devices = new Set<string>();
  const byFrom = new Map<string, Connection[]>();
  const byTo = new Map<string, Connection[]>();
  for (const c of project.connections) {
    if (!byFrom.has(c.from.deviceId)) byFrom.set(c.from.deviceId, []);
    if (!byTo.has(c.to.deviceId)) byTo.set(c.to.deviceId, []);
    byFrom.get(c.from.deviceId)!.push(c);
    byTo.get(c.to.deviceId)!.push(c);
  }
  const fam = (c: Connection) => sig(c.signalType).family;
  const walk = (devId: string, family: string | null, dir: 'down' | 'up', depth: number) => {
    if (depth > 12) return;
    const list = (dir === 'down' ? byFrom : byTo).get(devId) ?? [];
    for (const c of list) {
      if (family && fam(c) !== family) continue;
      if (fam(c) === 'power') continue;
      if (conns.has(c.id)) continue;
      conns.add(c.id);
      const next = dir === 'down' ? c.to.deviceId : c.from.deviceId;
      devices.add(next);
      walk(next, family ?? fam(c), dir, depth + 1);
    }
  };
  if (start.kind === 'conn') {
    const c = project.connections.find((x) => x.id === start.id);
    if (!c) return { conns, devices };
    conns.add(c.id);
    devices.add(c.from.deviceId);
    devices.add(c.to.deviceId);
    walk(c.to.deviceId, fam(c), 'down', 0);
    walk(c.from.deviceId, fam(c), 'up', 0);
  } else {
    devices.add(start.id);
    for (const c of byFrom.get(start.id) ?? []) {
      if (fam(c) === 'power') continue;
      conns.add(c.id);
      devices.add(c.to.deviceId);
      walk(c.to.deviceId, fam(c), 'down', 0);
    }
    for (const c of byTo.get(start.id) ?? []) {
      if (fam(c) === 'power') continue;
      conns.add(c.id);
      devices.add(c.from.deviceId);
      walk(c.from.deviceId, fam(c), 'up', 0);
    }
  }
  return { conns, devices };
}

export function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  return '﻿' + rows.map((r) => r.map(csvEscape).join(';')).join('\r\n');
}

export function download(filename: string, data: BlobPart, mime: string) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function slug(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}
