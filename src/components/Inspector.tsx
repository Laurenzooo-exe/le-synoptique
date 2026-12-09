import type { Annotation, Connection, DeviceInstance, Project, Role, Selection, SignalTypeId, ViewId } from '../types';
import { updateProject } from '../store/store';
import { MEDIUMS, ROLES, SIGNALS, STATUS_LABEL, sig } from '../data/signals';
import { compatIssue, devMap, effectiveStatus, findPort, nextRef, uid } from '../lib/model';
import { Icon, SignalDot } from './ui';

export function Inspector({ project, selection, setSelection, onClose, view }: { project: Project; selection: Selection; setSelection: (s: Selection) => void; onClose: () => void; view?: ViewId }) {
  if (!selection) return null;
  let body: JSX.Element | null = null;
  let title = '';
  if (selection.kind === 'device') {
    const d = project.devices.find((x) => x.id === selection.id);
    if (!d) return null;
    title = 'Équipement';
    body = <DeviceInspector d={d} project={project} setSelection={setSelection} />;
  } else if (selection.kind === 'conn') {
    const c = project.connections.find((x) => x.id === selection.id);
    if (!c) return null;
    title = 'Liaison';
    body = <ConnInspector c={c} project={project} setSelection={setSelection} view={view} />;
  } else {
    const a = project.annotations.find((x) => x.id === selection.id);
    if (!a) return null;
    title = a.kind === 'zone' ? 'Zone' : 'Annotation';
    body = <AnnInspector a={a} setSelection={setSelection} />;
  }
  return (
    <div className="panel pointer-events-auto flex max-h-full w-[300px] flex-col overflow-hidden">
      <div className="flex items-center border-b border-slate-200 px-3 py-2 dark:border-slate-700">
        <span className="flex-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</span>
        <button className="icon-btn h-7 w-7" onClick={onClose}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3 scroll-thin">{body}</div>
    </div>
  );
}

const upDev = (id: string, patch: Partial<DeviceInstance>) => updateProject((p) => ({ ...p, devices: p.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
const upConn = (id: string, patch: Partial<Connection>) => updateProject((p) => ({ ...p, connections: p.connections.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

function DeviceInspector({ d, project, setSelection }: { d: DeviceInstance; project: Project; setSelection: (s: Selection) => void }) {
  const conns = project.connections.filter((c) => c.from.deviceId === d.id || c.to.deviceId === d.id);
  const devs = devMap(project);
  return (
    <div className="space-y-3">
      <div>
        <div className="text-[11px] text-slate-500">
          {d.brand} · {d.category}
        </div>
        <div className="font-semibold">{d.model}</div>
      </div>
      <label className="block">
        <span className="label">Nom d'instance</span>
        <input className="input" value={d.name} onChange={(e) => upDev(d.id, { name: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Rôle</span>
          <select className="input" value={d.role} onChange={(e) => upDev(d.id, { role: e.target.value as Role })}>
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Zone / lieu</span>
          <input className="input" value={d.zone} onChange={(e) => upDev(d.id, { zone: e.target.value })} />
        </label>
      </div>
      <label className="block">
        <span className="label">Notes</span>
        <textarea className="input h-16 py-1" value={d.notes} onChange={(e) => upDev(d.id, { notes: e.target.value })} />
      </label>
      <div>
        <span className="label">Liaisons ({conns.length})</span>
        <div className="space-y-1">
          {conns.map((c) => {
            const out = c.from.deviceId === d.id;
            const peer = devs.get(out ? c.to.deviceId : c.from.deviceId);
            const port = findPort(d, out ? c.from.portId : c.to.portId);
            return (
              <button key={c.id} onClick={() => setSelection({ kind: 'conn', id: c.id })} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] hover:bg-slate-100 dark:hover:bg-slate-800">
                <SignalDot color={sig(c.signalType).color} />
                <span className="w-14 shrink-0 font-semibold">{c.ref}</span>
                <span className="truncate text-slate-500">
                  {port?.label} {out ? '→' : '←'} {peer?.name}
                </span>
              </button>
            );
          })}
          {!conns.length && <div className="text-[12px] text-slate-400">Glissez depuis un port (vue Patch) vers un autre port pour câbler.</div>}
        </div>
      </div>
      <PortList d={d} project={project} />
      <div className="flex gap-2 pt-1">
        <button
          className="btn flex-1"
          onClick={() => {
            const n = { ...d, id: uid('dev'), name: d.name + ' (2)', patchPos: { x: d.patchPos.x + 32, y: d.patchPos.y + 32 }, flowPos: { x: d.flowPos.x + 32, y: d.flowPos.y + 32 } };
            updateProject((p) => ({ ...p, devices: [...p.devices, n] }));
            setSelection({ kind: 'device', id: n.id });
          }}
        >
          <Icon name="copy" size={14} /> Dupliquer
        </button>
        <button
          className="btn btn-danger flex-1"
          onClick={() => {
            updateProject((p) => ({
              ...p,
              devices: p.devices.filter((x) => x.id !== d.id),
              connections: p.connections.filter((c) => c.from.deviceId !== d.id && c.to.deviceId !== d.id),
              sources: p.sources.filter((s) => s.deviceId !== d.id),
            }));
            setSelection(null);
          }}
        >
          <Icon name="trash" size={14} /> Supprimer
        </button>
      </div>
    </div>
  );
}

function ConnInspector({ c, project, setSelection, view }: { c: Connection; project: Project; setSelection: (s: Selection) => void; view?: ViewId }) {
  const devs = devMap(project);
  const A = devs.get(c.from.deviceId);
  const B = devs.get(c.to.deviceId);
  const pa = findPort(A, c.from.portId);
  const pb = findPort(B, c.to.portId);
  const issue = compatIssue(c, devs);
  const st = effectiveStatus(c, devs);
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 p-2.5 text-[12px] dark:border-slate-700">
        <div className="flex items-center gap-2">
          <span className="w-9 text-[10px] font-bold uppercase text-slate-400">De</span>
          <button className="truncate font-semibold hover:underline" onClick={() => A && setSelection({ kind: 'device', id: A.id })}>
            {A?.name}
          </button>
        </div>
        <div className="ml-11 text-slate-500">
          {pa?.label} · {pa?.connector}
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="w-9 text-[10px] font-bold uppercase text-slate-400">Vers</span>
          <button className="truncate font-semibold hover:underline" onClick={() => B && setSelection({ kind: 'device', id: B.id })}>
            {B?.name}
          </button>
        </div>
        <div className="ml-11 text-slate-500">
          {pb?.label} · {pb?.connector}
        </div>
      </div>
      {issue && (
        <div className="flex gap-2 rounded-lg bg-red-50 p-2 text-[12px] text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <Icon name="alert" size={15} />
          {issue}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Référence</span>
          <input className="input font-semibold" value={c.ref} onChange={(e) => upConn(c.id, { ref: e.target.value, autoRef: false })} />
        </label>
        <label className="block">
          <span className="label">Signal</span>
          <select
            className="input"
            value={c.signalType}
            onChange={(e) => {
              const s = e.target.value as SignalTypeId;
              const others = project.connections.filter((x) => x.id !== c.id);
              upConn(c.id, { signalType: s, medium: sig(s).medium, ...(c.autoRef ? { ref: nextRef(others, s) } : {}) });
            }}
          >
            {SIGNALS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="label">Support de transmission</span>
        <input className="input" list="mediums" value={c.medium} onChange={(e) => upConn(c.id, { medium: e.target.value })} />
        <datalist id="mediums">
          {MEDIUMS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Zone / chemin</span>
          <input className="input" value={c.zone} onChange={(e) => upConn(c.id, { zone: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">État</span>
          <select className="input" value={st === 'alert' && issue ? 'alert' : c.status} onChange={(e) => upConn(c.id, { status: e.target.value as Connection['status'] })}>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="label">Notes</span>
        <textarea className="input h-14 py-1" value={c.notes} onChange={(e) => upConn(c.id, { notes: e.target.value })} />
      </label>
      {(view === 'flow' || view === 'patch') && (
        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2 text-[12px] dark:bg-slate-800/60">
          <div className="flex items-center gap-1.5">
            <span className="label mb-0">Tracé</span>
            <span className={`ml-auto rounded px-1.5 py-0.5 text-[11px] font-semibold ${c.route?.[view] ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300' : 'text-slate-500'}`}>{c.route?.[view] ? 'Modifié à la main' : 'Automatique'}</span>
          </div>
          <p className="text-[11.5px] leading-snug text-slate-500">Tirez les poignées blanches pour déplacer un segment, les points bleus pour déplacer un coude. Double-clic sur la liaison : ajoute un coude ; sur un point bleu : le retire.</p>
          {c.route?.[view] && (
            <button
              className="btn w-full"
              onClick={() =>
                updateProject((p) => ({
                  ...p,
                  connections: p.connections.map((x) => {
                    if (x.id !== c.id) return x;
                    const { [view]: _drop, ...rest } = x.route ?? {};
                    return { ...x, route: Object.keys(rest).length ? rest : undefined };
                  }),
                }))
              }
            >
              <Icon name="refresh" size={14} /> Revenir au tracé automatique
            </button>
          )}
        </div>
      )}
      <button
        className="btn btn-danger w-full"
        onClick={() => {
          updateProject((p) => ({ ...p, connections: p.connections.filter((x) => x.id !== c.id) }));
          setSelection(null);
        }}
      >
        <Icon name="trash" size={14} /> Supprimer la liaison
      </button>
    </div>
  );
}

const ZONE_COLORS = ['#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#64748b', '#ec4899'];

function AnnInspector({ a, setSelection }: { a: Annotation; setSelection: (s: Selection) => void }) {
  const up = (patch: Partial<Annotation>) => updateProject((p) => ({ ...p, annotations: p.annotations.map((x) => (x.id === a.id ? { ...x, ...patch } : x)) }));
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">{a.kind === 'zone' ? 'Nom de la zone' : 'Texte'}</span>
        {a.kind === 'zone' ? <input className="input" value={a.text} onChange={(e) => up({ text: e.target.value })} /> : <textarea className="input h-24 py-1" value={a.text} onChange={(e) => up({ text: e.target.value })} />}
      </label>
      <div>
        <span className="label">Couleur</span>
        <div className="flex gap-1.5">
          {ZONE_COLORS.map((c) => (
            <button key={c} onClick={() => up({ color: c })} className={`h-6 w-6 rounded-full ring-offset-2 dark:ring-offset-slate-900 ${a.color === c ? 'ring-2 ring-sky-500' : ''}`} style={{ background: c }} />
          ))}
        </div>
      </div>
      <button
        className="btn btn-danger w-full"
        onClick={() => {
          updateProject((p) => ({ ...p, annotations: p.annotations.filter((x) => x.id !== a.id) }));
          setSelection(null);
        }}
      >
        <Icon name="trash" size={14} /> Supprimer
      </button>
    </div>
  );
}

function PortList({ d, project }: { d: DeviceInstance; project: Project }) {
  const used = new Map<string, string>();
  const devs = devMap(project);
  for (const c of project.connections) {
    if (c.from.deviceId === d.id) used.set(c.from.portId, `→ ${devs.get(c.to.deviceId)?.name ?? '?'} (${c.ref})`);
    if (c.to.deviceId === d.id) used.set(c.to.portId, `← ${devs.get(c.from.deviceId)?.name ?? '?'} (${c.ref})`);
  }
  const groups: [string, string, typeof d.ports][] = [
    ['Entrées', '#0284c7', d.ports.filter((p) => p.direction === 'in')],
    ['Sorties', '#ea580c', d.ports.filter((p) => p.direction === 'out')],
    ['Entrées / sorties (bidir.)', '#64748b', d.ports.filter((p) => p.direction === 'bidir')],
  ];
  return (
    <div>
      <span className="label">Ports E/S ({d.ports.length})</span>
      <div className="space-y-2">
        {groups
          .filter(([, , ps]) => ps.length)
          .map(([title, col, ps]) => (
            <div key={title}>
              <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-bold" style={{ color: col }}>
                {title} <span className="font-normal text-slate-400">({ps.filter((p) => used.has(p.id)).length}/{ps.length} raccordés)</span>
              </div>
              {ps.map((p) => (
                <div key={p.id} className="flex items-center gap-1.5 py-[1px] text-[11.5px]" title={used.get(p.id) ?? 'Libre'}>
                  <span className="inline-block h-2 w-2 shrink-0 rounded-full border" style={{ borderColor: sig(p.signalType).color, background: used.has(p.id) ? sig(p.signalType).color : 'transparent' }} />
                  <span className={`truncate ${used.has(p.id) ? 'font-medium' : 'text-slate-500'}`}>{p.label}</span>
                  <span className="ml-auto shrink-0 text-[10.5px] text-slate-400">{p.connector}</span>
                </div>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}
