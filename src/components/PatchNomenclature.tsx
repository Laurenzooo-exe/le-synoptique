// Fenêtre « Patch & Nomenclature » : sources, transmissions/liaisons, classification
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { Connection, ConnStatus, DeviceInstance, Project, Role, SignalTypeId, SourceEntry } from '../types';
import { updateProject } from '../store/store';
import { MEDIUMS, ROLES, ROLE_LABEL, SIGNALS, STATUS_LABEL, sig } from '../data/signals';
import { compatIssue, devMap, download, effectiveStatus, findPort, generateSources, makeConnection, nextRef, portUsage, reindexConnections, reindexSources, slug, toCsv, uid } from '../lib/model';
import { Dropdown, Icon, MenuItem, Modal, SignalDot } from './ui';

type Tab = 'sources' | 'conns' | 'devices';

export function PatchNomenclature({ project, onClose, toast, onLocate }: { project: Project; onClose: () => void; toast: (m: string) => void; onLocate: (kind: 'device' | 'conn', id: string) => void }) {
  const [tab, setTab] = useState<Tab>('conns');
  const [q, setQ] = useState('');
  const [sigFilter, setSigFilter] = useState<Set<SignalTypeId>>(new Set());
  const [groupConn, setGroupConn] = useState('signal');
  const [groupSrc, setGroupSrc] = useState('none');
  const [groupDev, setGroupDev] = useState('role');
  const devs = useMemo(() => devMap(project), [project]);
  const alerts = project.connections.filter((c) => effectiveStatus(c, devs) === 'alert').length;
  const checks = project.connections.filter((c) => effectiveStatus(c, devs) === 'check').length;
  const usedSignals = [...new Set([...project.connections.map((c) => c.signalType), ...project.sources.map((s) => s.signalType)])];

  const toggleSig = (s: SignalTypeId) =>
    setSigFilter((prev) => {
      const n = new Set(prev);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    });

  const match = (text: string) =>
    q
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .every((w) => text.toLowerCase().includes(w));

  const stats = (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <Stat label="Équipements" value={project.devices.length} />
      <Stat label="Sources" value={project.sources.length} />
      <Stat label="Liaisons" value={project.connections.length} />
      <Stat label="À vérifier" value={checks} tone={checks ? 'amber' : undefined} />
      <Stat label="Alertes" value={alerts} tone={alerts ? 'red' : undefined} />
    </div>
  );

  return (
    <Modal title="Patch & Nomenclature" subtitle={`${project.name} — sources, transmissions et liaisons synchronisées avec les deux vues`} onClose={onClose} size="full" actions={<div className="hidden xl:block">{stats}</div>}>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-700">
          <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button className={`tab ${tab === 'sources' ? 'active' : ''}`} onClick={() => setTab('sources')}>
              1 · Sources <span className="text-slate-400">({project.sources.length})</span>
            </button>
            <button className={`tab ${tab === 'conns' ? 'active' : ''}`} onClick={() => setTab('conns')}>
              2 · Transmissions & Liaisons <span className="text-slate-400">({project.connections.length})</span>
            </button>
            <button className={`tab ${tab === 'devices' ? 'active' : ''}`} onClick={() => setTab('devices')}>
              3 · Classification équipements <span className="text-slate-400">({project.devices.length})</span>
            </button>
          </div>
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Icon name="search" size={15} className="absolute left-2.5 top-2 text-slate-400" />
            <input className="input pl-8" placeholder="Recherche rapide…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex items-center gap-1.5 text-[12px] text-slate-500">
            Regrouper par
            {tab === 'conns' && (
              <select className="input h-8 w-auto" value={groupConn} onChange={(e) => setGroupConn(e.target.value)}>
                <option value="none">Aucun</option>
                <option value="signal">Type de signal</option>
                <option value="medium">Mode / support de transmission</option>
                <option value="zone">Zone / chemin</option>
                <option value="device">Équipement source</option>
                <option value="dest">Équipement destination</option>
                <option value="role">Rôle (source)</option>
                <option value="status">État</option>
              </select>
            )}
            {tab === 'sources' && (
              <select className="input h-8 w-auto" value={groupSrc} onChange={(e) => setGroupSrc(e.target.value)}>
                <option value="none">Aucun</option>
                <option value="signal">Type de signal</option>
                <option value="zone">Zone / lieu</option>
                <option value="device">Équipement</option>
                <option value="status">Statut</option>
              </select>
            )}
            {tab === 'devices' && (
              <select className="input h-8 w-auto" value={groupDev} onChange={(e) => setGroupDev(e.target.value)}>
                <option value="none">Aucun</option>
                <option value="role">Rôle (Source / Transport / Traitement / Diffusion)</option>
                <option value="zone">Zone / lieu</option>
                <option value="category">Catégorie</option>
                <option value="brand">Marque</option>
              </select>
            )}
          </label>
        </div>
        {tab !== 'devices' && usedSignals.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-4 py-2 dark:border-slate-700">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Filtrer</span>
            {SIGNALS.filter((s) => usedSignals.includes(s.id)).map((s) => {
              const on = sigFilter.has(s.id);
              return (
                <button key={s.id} onClick={() => toggleSig(s.id)} className={`chip ${on ? 'border-transparent text-white' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`} style={on ? { background: s.color } : undefined}>
                  {!on && <SignalDot color={s.color} size={7} />}
                  {s.label}
                </button>
              );
            })}
            {sigFilter.size > 0 && (
              <button className="chip border-transparent text-sky-600" onClick={() => setSigFilter(new Set())}>
                Réinitialiser
              </button>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto scroll-thin">
          {tab === 'sources' && <SourcesTab project={project} devs={devs} match={match} sigFilter={sigFilter} group={groupSrc} toast={toast} onLocate={onLocate} />}
          {tab === 'conns' && <ConnsTab project={project} devs={devs} match={match} sigFilter={sigFilter} group={groupConn} toast={toast} onLocate={onLocate} />}
          {tab === 'devices' && <DevicesTab project={project} match={match} group={groupDev} onLocate={onLocate} />}
        </div>
      </div>
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'red' | 'amber' }) {
  const c = tone === 'red' ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' : tone === 'amber' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  return (
    <span className={`rounded-md px-2 py-1 ${c}`}>
      {label} <b className="tabular-nums">{value}</b>
    </span>
  );
}

function groupBy<T>(rows: T[], key: (r: T) => string, enabled: boolean): [string, T[]][] {
  if (!enabled) return [['', rows]];
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r) || '—';
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }));
}

function Th({ children, w }: { children?: ReactNode; w?: string }) {
  return (
    <th className={`sticky top-0 z-10 border-b border-slate-200 bg-slate-50 px-2 py-2 text-left text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 ${w ?? ''}`}>
      {children}
    </th>
  );
}

function GroupRow({ label, count, cols, color }: { label: string; count: number; cols: number; color?: string }) {
  return (
    <tr>
      <td colSpan={cols} className="border-b border-slate-200 bg-slate-100/70 px-3 py-1.5 text-[12px] font-semibold dark:border-slate-700 dark:bg-slate-800/60">
        <span className="inline-flex items-center gap-2">
          {color && <SignalDot color={color} />}
          {label}
          <span className="font-normal text-slate-400">({count})</span>
        </span>
      </td>
    </tr>
  );
}

const Td = ({ children, className = '' }: { children?: ReactNode; className?: string }) => <td className={`border-b border-slate-100 px-1 py-0.5 align-middle dark:border-slate-800 ${className}`}>{children}</td>;

// ═══════════════════════ SOURCES
function SourcesTab({
  project,
  devs,
  match,
  sigFilter,
  group,
  toast,
  onLocate,
}: {
  project: Project;
  devs: Map<string, DeviceInstance>;
  match: (s: string) => boolean;
  sigFilter: Set<SignalTypeId>;
  group: string;
  toast: (m: string) => void;
  onLocate: (k: 'device' | 'conn', id: string) => void;
}) {
  const up = (id: string, patch: Partial<SourceEntry>) => updateProject((p) => ({ ...p, sources: p.sources.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const rows = [...project.sources]
    .filter((s) => !sigFilter.size || sigFilter.has(s.signalType))
    .filter((s) => {
      const d = devs.get(s.deviceId);
      return match(`${s.code} ${s.name} ${d?.name} ${d?.model} ${s.zone} ${s.notes} ${sig(s.signalType).label} ${s.status}`);
    })
    .sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true }));
  const keyOf = (s: SourceEntry) =>
    group === 'signal' ? sig(s.signalType).label : group === 'zone' ? s.zone : group === 'device' ? devs.get(s.deviceId)?.name ?? '' : group === 'status' ? s.status : '';
  const groups = groupBy(rows, keyOf, group !== 'none');

  const exportCsv = () => {
    const data = [['Code', 'Nom', 'Équipement', 'Modèle', 'Port', 'Connecteur', 'Signal', 'Zone', 'Statut', 'Notes']];
    for (const s of rows) {
      const d = devs.get(s.deviceId);
      const p = findPort(d, s.portId);
      data.push([s.code, s.name, d?.name ?? '', d?.model ?? '', p?.label ?? '', p?.connector ?? '', sig(s.signalType).label, s.zone, s.status, s.notes]);
    }
    download(`${slug(project.name)}-nomenclature-sources.csv`, toCsv(data), 'text/csv;charset=utf-8');
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <button
          className="btn"
          onClick={() => {
            const before = project.sources.length;
            updateProject((p) => ({ ...p, sources: generateSources(p) }));
            toast('Sources générées depuis les équipements de rôle « Source »');
            void before;
          }}
        >
          <Icon name="refresh" size={14} /> Générer depuis le synoptique
        </button>
        <button
          className="btn"
          onClick={() => {
            const d = project.devices.find((x) => x.role === 'source') ?? project.devices[0];
            if (!d) return toast('Ajoutez d\'abord un équipement');
            const p = d.ports.find((x) => x.direction !== 'in') ?? d.ports[0];
            updateProject((pr) => ({
              ...pr,
              sources: [...pr.sources, { id: uid('src'), code: `SRC-${String(pr.sources.length + 1).padStart(2, '0')}`, name: d.name, deviceId: d.id, portId: p?.id ?? '', signalType: p?.signalType ?? 'sdi', zone: d.zone, status: 'OK', notes: '' }],
            }));
          }}
        >
          <Icon name="plus" size={14} /> Ajouter une source
        </button>
        <Dropdown
          button={() => (
            <button className="btn">
              <Icon name="layers" size={14} /> Réindexer les codes <Icon name="chevron" size={13} />
            </button>
          )}
        >
          {(close) => (
            <div>
              <MenuItem onClick={() => (close(), updateProject((p) => ({ ...p, sources: reindexSources(p, 'typed') })))} hint="CAM-1, MIC-HF-1…">
                Par type d'équipement
              </MenuItem>
              <MenuItem onClick={() => (close(), updateProject((p) => ({ ...p, sources: reindexSources(p, 'generic') })))} hint="SRC-01, SRC-02…">
                Numérotation générique
              </MenuItem>
            </div>
          )}
        </Dropdown>
        <div className="flex-1" />
        <button className="btn" onClick={exportCsv}>
          <Icon name="download" size={14} /> Export CSV
        </button>
      </div>
      <table className="w-full min-w-[1100px] border-collapse text-[12.5px]">
        <thead>
          <tr>
            <Th w="w-28">Code source</Th>
            <Th w="w-44">Nom</Th>
            <Th w="w-52">Équipement</Th>
            <Th w="w-44">Port d'origine</Th>
            <Th w="w-40">Type de signal</Th>
            <Th w="w-32">Zone / lieu</Th>
            <Th w="w-28">Statut</Th>
            <Th>Notes techniques</Th>
            <Th w="w-16" />
          </tr>
        </thead>
        <tbody>
          {groups.map(([g, list]) => (
            <Fragment key={g}>
              {g && <GroupRow label={g} count={list.length} cols={9} color={group === 'signal' ? sig(list[0].signalType).color : undefined} />}
              {list.map((s) => {
                const d = devs.get(s.deviceId);
                return (
                  <tr key={s.id} className="hover:bg-sky-50/40 dark:hover:bg-sky-500/5">
                    <Td>
                      <input className="cell-input font-bold" value={s.code} onChange={(e) => up(s.id, { code: e.target.value })} />
                    </Td>
                    <Td>
                      <input className="cell-input" value={s.name} onChange={(e) => up(s.id, { name: e.target.value })} />
                    </Td>
                    <Td>
                      <select
                        className="cell-input"
                        value={s.deviceId}
                        onChange={(e) => {
                          const nd = devs.get(e.target.value);
                          const p = nd?.ports.find((x) => x.direction !== 'in');
                          up(s.id, { deviceId: e.target.value, portId: p?.id ?? '', signalType: p?.signalType ?? s.signalType, zone: nd?.zone ?? s.zone });
                        }}
                      >
                        {project.devices.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name} — {x.model}
                          </option>
                        ))}
                      </select>
                    </Td>
                    <Td>
                      <select
                        className="cell-input"
                        value={s.portId}
                        onChange={(e) => {
                          const p = findPort(d, e.target.value);
                          up(s.id, { portId: e.target.value, ...(p ? { signalType: p.signalType } : {}) });
                        }}
                      >
                        {(d?.ports ?? [])
                          .filter((p) => p.direction !== 'in')
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label} · {p.connector}
                            </option>
                          ))}
                      </select>
                    </Td>
                    <Td>
                      <SignalSelect value={s.signalType} onChange={(v) => up(s.id, { signalType: v })} />
                    </Td>
                    <Td>
                      <input className="cell-input" value={s.zone} onChange={(e) => up(s.id, { zone: e.target.value })} />
                    </Td>
                    <Td>
                      <input className="cell-input" list="src-status" value={s.status} onChange={(e) => up(s.id, { status: e.target.value })} />
                    </Td>
                    <Td>
                      <input className="cell-input" placeholder="format, résolution, fréquence, canal…" value={s.notes} onChange={(e) => up(s.id, { notes: e.target.value })} />
                    </Td>
                    <Td className="whitespace-nowrap text-right">
                      <button className="icon-btn h-7 w-7" title="Localiser sur le synoptique" onClick={() => onLocate('device', s.deviceId)}>
                        <Icon name="search" size={14} />
                      </button>
                      <button className="icon-btn h-7 w-7 hover:text-red-600" title="Supprimer" onClick={() => updateProject((p) => ({ ...p, sources: p.sources.filter((x) => x.id !== s.id) }))}>
                        <Icon name="trash" size={14} />
                      </button>
                    </Td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
      <datalist id="src-status">
        {['OK', 'À vérifier', 'En attente', 'Réservé', 'HS'].map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {!rows.length && <Empty text="Aucune source. Utilisez « Générer depuis le synoptique » ou ajoutez-en une." />}
    </div>
  );
}

function SignalSelect({ value, onChange }: { value: SignalTypeId; onChange: (v: SignalTypeId) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <SignalDot color={sig(value).color} />
      <select className="cell-input" value={value} onChange={(e) => onChange(e.target.value as SignalTypeId)}>
        {SIGNALS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="py-16 text-center text-sm text-slate-400">{text}</div>;
}

// ═══════════════════════ TRANSMISSIONS & LIAISONS
function ConnsTab({
  project,
  devs,
  match,
  sigFilter,
  group,
  toast,
  onLocate,
}: {
  project: Project;
  devs: Map<string, DeviceInstance>;
  match: (s: string) => boolean;
  sigFilter: Set<SignalTypeId>;
  group: string;
  toast: (m: string) => void;
  onLocate: (k: 'device' | 'conn', id: string) => void;
}) {
  const used = useMemo(() => portUsage(project), [project]);
  const up = (id: string, patch: Partial<Connection>) => updateProject((p) => ({ ...p, connections: p.connections.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const rows = project.connections
    .filter((c) => !sigFilter.size || sigFilter.has(c.signalType))
    .filter((c) => {
      const A = devs.get(c.from.deviceId);
      const B = devs.get(c.to.deviceId);
      const pa = findPort(A, c.from.portId);
      const pb = findPort(B, c.to.portId);
      return match(`${c.ref} ${A?.name} ${A?.model} ${pa?.label} ${B?.name} ${B?.model} ${pb?.label} ${c.medium} ${sig(c.signalType).label} ${c.zone} ${c.notes} ${STATUS_LABEL[effectiveStatus(c, devs)]}`);
    })
    .sort((a, b) => a.ref.localeCompare(b.ref, 'fr', { numeric: true }));
  const keyOf = (c: Connection) => {
    switch (group) {
      case 'signal':
        return sig(c.signalType).label;
      case 'medium':
        return c.medium;
      case 'zone':
        return c.zone;
      case 'device':
        return devs.get(c.from.deviceId)?.name ?? '';
      case 'dest':
        return devs.get(c.to.deviceId)?.name ?? '';
      case 'role': {
        const d = devs.get(c.from.deviceId);
        return d ? `${ROLES.findIndex((r) => r.id === d.role) + 1}. ${ROLE_LABEL[d.role]}` : '';
      }
      case 'status':
        return STATUS_LABEL[effectiveStatus(c, devs)];
      default:
        return '';
    }
  };
  const groups = groupBy(rows, keyOf, group !== 'none');

  // formulaire d'ajout
  const [nf, setNf] = useState({ a: '', pa: '', b: '', pb: '' });
  const A = devs.get(nf.a);
  const B = devs.get(nf.b);
  const addConn = () => {
    if (!nf.a || !nf.pa || !nf.b || !nf.pb) return toast('Choisissez source, port OUT, destination et port IN');
    if (used.has(`${nf.a}:${nf.pa}`) || used.has(`${nf.b}:${nf.pb}`)) return toast('Un des ports est déjà raccordé');
    const cx = makeConnection(project, { deviceId: nf.a, portId: nf.pa }, { deviceId: nf.b, portId: nf.pb });
    if (!cx) return;
    updateProject((p) => ({ ...p, connections: [...p.connections, cx] }));
    toast(`Liaison ${cx.ref} ajoutée`);
    setNf({ a: nf.a, pa: '', b: nf.b, pb: '' });
  };

  const exportCsv = () => {
    const data: string[][] = [['Réf.', 'Équipement source', 'Modèle source', 'Port OUT', 'Connecteur OUT', 'Équipement destination', 'Modèle destination', 'Port IN', 'Connecteur IN', 'Support', 'Signal', 'Zone / Chemin', 'État', 'Notes']];
    for (const c of rows) {
      const A2 = devs.get(c.from.deviceId);
      const B2 = devs.get(c.to.deviceId);
      const pa = findPort(A2, c.from.portId);
      const pb = findPort(B2, c.to.portId);
      data.push([c.ref, A2?.name ?? '', A2?.model ?? '', pa?.label ?? '', pa?.connector ?? '', B2?.name ?? '', B2?.model ?? '', pb?.label ?? '', pb?.connector ?? '', c.medium, sig(c.signalType).label, c.zone, STATUS_LABEL[effectiveStatus(c, devs)], c.notes]);
    }
    download(`${slug(project.name)}-patchlist.csv`, toCsv(data), 'text/csv;charset=utf-8');
  };

  const portOpts = (d: DeviceInstance | undefined, dir: 'out' | 'in', current?: string) =>
    (d?.ports ?? [])
      .filter((p) => p.direction !== (dir === 'out' ? 'in' : 'out'))
      .map((p) => {
        const busy = used.has(`${d!.id}:${p.id}`) && p.id !== current;
        return (
          <option key={p.id} value={p.id}>
            {busy ? '● ' : ''}
            {p.label} · {p.connector} ({sig(p.signalType).short})
          </option>
        );
      });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-slate-300 p-1.5 dark:border-slate-700">
          <span className="px-1 text-[11px] font-semibold uppercase text-slate-400">Nouvelle liaison</span>
          <select className="input h-7 w-40" value={nf.a} onChange={(e) => setNf({ ...nf, a: e.target.value, pa: '' })}>
            <option value="">Source…</option>
            {project.devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select className="input h-7 w-40" value={nf.pa} onChange={(e) => setNf({ ...nf, pa: e.target.value })} disabled={!A}>
            <option value="">Port OUT…</option>
            {portOpts(A, 'out')}
          </select>
          <span className="text-slate-400">→</span>
          <select className="input h-7 w-40" value={nf.b} onChange={(e) => setNf({ ...nf, b: e.target.value, pb: '' })}>
            <option value="">Destination…</option>
            {project.devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select className="input h-7 w-40" value={nf.pb} onChange={(e) => setNf({ ...nf, pb: e.target.value })} disabled={!B}>
            <option value="">Port IN…</option>
            {portOpts(B, 'in')}
          </select>
          <button className="btn btn-primary h-7" onClick={addConn}>
            <Icon name="plus" size={14} /> Ajouter
          </button>
        </div>
        <div className="flex-1" />
        <Dropdown
          align="right"
          button={() => (
            <button className="btn">
              <Icon name="layers" size={14} /> Réindexer <Icon name="chevron" size={13} />
            </button>
          )}
        >
          {(close) => (
            <div>
              <MenuItem
                onClick={() => {
                  close();
                  updateProject((p) => ({ ...p, connections: reindexConnections(p, true) }));
                  toast('Références automatiques renumérotées');
                }}
                hint="garde les réfs manuelles"
              >
                Réfs automatiques uniquement
              </MenuItem>
              <MenuItem
                onClick={() => {
                  close();
                  updateProject((p) => ({ ...p, connections: reindexConnections({ ...p, connections: p.connections.map((c) => ({ ...c, autoRef: true })) }, false) }));
                  toast('Toutes les références renumérotées');
                }}
                hint="VID-001, AUD-001…"
              >
                Toutes les références
              </MenuItem>
            </div>
          )}
        </Dropdown>
        <button className="btn" onClick={exportCsv}>
          <Icon name="download" size={14} /> Export CSV
        </button>
      </div>
      <table className="w-full min-w-[1400px] border-collapse text-[12.5px]">
        <thead>
          <tr>
            <Th w="w-28">Réf. câble</Th>
            <Th w="w-40">Source (équipement)</Th>
            <Th w="w-40">Port OUT</Th>
            <Th w="w-6" />
            <Th w="w-40">Destination (équipement)</Th>
            <Th w="w-40">Port IN</Th>
            <Th w="w-40">Mode / support</Th>
            <Th w="w-36">Type de signal</Th>
            <Th w="w-36">Zone / chemin</Th>
            <Th w="w-36">État</Th>
            <Th>Notes</Th>
            <Th w="w-16" />
          </tr>
        </thead>
        <tbody>
          {groups.map(([g, list]) => (
            <Fragment key={g}>
              {g && <GroupRow label={g} count={list.length} cols={12} color={group === 'signal' ? sig(list[0].signalType).color : undefined} />}
              {list.map((c) => {
                const A2 = devs.get(c.from.deviceId);
                const B2 = devs.get(c.to.deviceId);
                const st = effectiveStatus(c, devs);
                const issue = compatIssue(c, devs);
                const setPort = (side: 'from' | 'to', deviceId: string, portId: string) => {
                  const dev = devs.get(deviceId);
                  const port = findPort(dev, portId);
                  const patch: Partial<Connection> = { [side]: { deviceId, portId } } as Partial<Connection>;
                  if (side === 'from' && port && port.signalType !== c.signalType) {
                    patch.signalType = port.signalType;
                    patch.medium = sig(port.signalType).medium;
                    if (c.autoRef) patch.ref = nextRef(project.connections.filter((x) => x.id !== c.id), port.signalType);
                  }
                  up(c.id, patch);
                };
                const firstPort = (d: DeviceInstance | undefined, dir: 'out' | 'in') => d?.ports.find((p) => p.direction !== (dir === 'out' ? 'in' : 'out') && !used.has(`${d.id}:${p.id}`))?.id ?? d?.ports[0]?.id ?? '';
                return (
                  <tr key={c.id} className="hover:bg-sky-50/40 dark:hover:bg-sky-500/5">
                    <Td>
                      <div className="flex items-center gap-1.5 pl-1">
                        <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: sig(c.signalType).color }} />
                        <input className="cell-input font-bold" style={{ color: sig(c.signalType).color }} value={c.ref} onChange={(e) => up(c.id, { ref: e.target.value, autoRef: false })} title={c.autoRef ? 'Référence automatique' : 'Référence manuelle'} />
                      </div>
                    </Td>
                    <Td>
                      <select className="cell-input font-medium" value={c.from.deviceId} onChange={(e) => setPort('from', e.target.value, firstPort(devs.get(e.target.value), 'out'))}>
                        {project.devices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </Td>
                    <Td>
                      <select className="cell-input" value={c.from.portId} onChange={(e) => setPort('from', c.from.deviceId, e.target.value)}>
                        {portOpts(A2, 'out', c.from.portId)}
                      </select>
                    </Td>
                    <Td className="text-center text-slate-400">→</Td>
                    <Td>
                      <select className="cell-input font-medium" value={c.to.deviceId} onChange={(e) => setPort('to', e.target.value, firstPort(devs.get(e.target.value), 'in'))}>
                        {project.devices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </Td>
                    <Td>
                      <select className="cell-input" value={c.to.portId} onChange={(e) => setPort('to', c.to.deviceId, e.target.value)}>
                        {portOpts(B2, 'in', c.to.portId)}
                      </select>
                    </Td>
                    <Td>
                      <input className="cell-input" list="pn-mediums" value={c.medium} onChange={(e) => up(c.id, { medium: e.target.value })} />
                    </Td>
                    <Td>
                      <SignalSelect
                        value={c.signalType}
                        onChange={(v) => up(c.id, { signalType: v, medium: sig(v).medium, ...(c.autoRef ? { ref: nextRef(project.connections.filter((x) => x.id !== c.id), v) } : {}) })}
                      />
                    </Td>
                    <Td>
                      <input className="cell-input" value={c.zone} onChange={(e) => up(c.id, { zone: e.target.value })} />
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1" title={issue ?? undefined}>
                        <StatusDot s={st} />
                        <select className="cell-input" value={issue ? 'alert' : c.status} onChange={(e) => up(c.id, { status: e.target.value as ConnStatus })}>
                          {Object.entries(STATUS_LABEL).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                      {issue && <div className="pl-4 text-[10.5px] leading-tight text-red-600 dark:text-red-400">{issue}</div>}
                    </Td>
                    <Td>
                      <input className="cell-input" value={c.notes} onChange={(e) => up(c.id, { notes: e.target.value })} />
                    </Td>
                    <Td className="whitespace-nowrap text-right">
                      <button className="icon-btn h-7 w-7" title="Localiser sur le synoptique" onClick={() => onLocate('conn', c.id)}>
                        <Icon name="search" size={14} />
                      </button>
                      <button className="icon-btn h-7 w-7 hover:text-red-600" title="Supprimer" onClick={() => updateProject((p) => ({ ...p, connections: p.connections.filter((x) => x.id !== c.id) }))}>
                        <Icon name="trash" size={14} />
                      </button>
                    </Td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
      <datalist id="pn-mediums">
        {MEDIUMS.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      {!rows.length && <Empty text="Aucune liaison ne correspond." />}
    </div>
  );
}

function StatusDot({ s }: { s: ConnStatus }) {
  const c = s === 'alert' ? '#ef4444' : s === 'check' ? '#f59e0b' : '#22c55e';
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: c }} />;
}

// ═══════════════════════ CLASSIFICATION ÉQUIPEMENTS
function DevicesTab({ project, match, group, onLocate }: { project: Project; match: (s: string) => boolean; group: string; onLocate: (k: 'device' | 'conn', id: string) => void }) {
  const up = (id: string, patch: Partial<DeviceInstance>) => updateProject((p) => ({ ...p, devices: p.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
  const count = (id: string) => project.connections.filter((c) => c.from.deviceId === id || c.to.deviceId === id).length;
  const rows = project.devices.filter((d) => match(`${d.name} ${d.brand} ${d.model} ${d.category} ${d.zone} ${ROLE_LABEL[d.role]} ${d.notes}`)).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
  const keyOf = (d: DeviceInstance) =>
    group === 'role' ? `${ROLES.findIndex((r) => r.id === d.role) + 1}. ${ROLE_LABEL[d.role]}` : group === 'zone' ? d.zone : group === 'category' ? d.category : group === 'brand' ? d.brand : '';
  const groups = groupBy(rows, keyOf, group !== 'none');
  const exportCsv = () => {
    const data = [['Instance', 'Marque', 'Modèle', 'Catégorie', 'Rôle', 'Zone', 'Ports utilisés', 'Ports total', 'Notes']];
    for (const d of rows) data.push([d.name, d.brand, d.model, d.category, ROLE_LABEL[d.role], d.zone, String(count(d.id)), String(d.ports.length), d.notes]);
    download(`${slug(project.name)}-materiel.csv`, toCsv(data), 'text/csv;charset=utf-8');
  };
  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-2.5">
        <span className="text-[12px] text-slate-500">Le rôle détermine la colonne de l'équipement lors de l'auto-routage (sources à gauche → diffusion à droite).</span>
        <div className="flex-1" />
        <button className="btn" onClick={exportCsv}>
          <Icon name="download" size={14} /> Export CSV
        </button>
      </div>
      <table className="w-full min-w-[1000px] border-collapse text-[12.5px]">
        <thead>
          <tr>
            <Th w="w-52">Nom d'instance</Th>
            <Th w="w-48">Modèle</Th>
            <Th w="w-56">Marque · Catégorie</Th>
            <Th w="w-36">Rôle</Th>
            <Th w="w-40">Zone / lieu</Th>
            <Th w="w-24">Connexions</Th>
            <Th>Notes</Th>
            <Th w="w-10" />
          </tr>
        </thead>
        <tbody>
          {groups.map(([g, list]) => (
            <Fragment key={g}>
              {g && <GroupRow label={g} count={list.length} cols={8} />}
              {list.map((d) => (
                <tr key={d.id} className="hover:bg-sky-50/40 dark:hover:bg-sky-500/5">
                  <Td>
                    <input className="cell-input font-semibold" value={d.name} onChange={(e) => up(d.id, { name: e.target.value })} />
                  </Td>
                  <Td className="px-2 font-medium">{d.model}</Td>
                  <Td className="px-2 text-slate-500">
                    {d.brand} · {d.category}
                  </Td>
                  <Td>
                    <select className="cell-input" value={d.role} onChange={(e) => up(d.id, { role: e.target.value as Role })}>
                      {ROLES.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </Td>
                  <Td>
                    <input className="cell-input" value={d.zone} onChange={(e) => up(d.id, { zone: e.target.value })} />
                  </Td>
                  <Td className="px-2 tabular-nums text-slate-500">
                    {count(d.id)} / {d.ports.length}
                  </Td>
                  <Td>
                    <input className="cell-input" value={d.notes} onChange={(e) => up(d.id, { notes: e.target.value })} />
                  </Td>
                  <Td>
                    <button className="icon-btn h-7 w-7" title="Localiser" onClick={() => onLocate('device', d.id)}>
                      <Icon name="search" size={14} />
                    </button>
                  </Td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
