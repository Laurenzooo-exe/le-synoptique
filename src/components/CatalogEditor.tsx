// Éditeur de catalogue matériel intégré (localStorage + import/export JSON)
import { useMemo, useRef, useState } from 'react';
import type { CatalogItem, PortDef, PortDirection, VisualType } from '../types';
import { resetCatalog, setCatalog, updateProject, useApp } from '../store/store';
import { SIGNALS, sig } from '../data/signals';
import { download, slug } from '../lib/model';
import { DeviceIcon, VISUAL_TYPES } from '../views/icons';
import { LIGHT } from '../views/theme';
import { Icon, Modal, SignalDot } from './ui';

const CONNECTORS = ['BNC 75Ω', 'HDMI', 'DisplayPort', 'RJ45 Ethernet', 'RJ45 etherCON', 'SFP (LC)', 'LC duplex', 'XLR-3F', 'XLR-3M', 'XLR/TRS Combo', 'Phoenix 3-pin', 'Phoenix 2-pin', 'TRS 3.5mm', 'TRS 6.35mm', 'RCA', 'USB-A', 'USB-B', 'USB-C', 'RS-232 DB9', 'DB15', 'DB25', 'IEC C13', 'IEC C19', 'DC jack', 'XLR-4 DC', 'Bornier HP', 'speakON NL4', 'Antenne', 'BNC 50Ω', 'LEMO 3K.93C', 'opticalCON', 'Hirose 10-pin'];

export function CatalogEditor({ onClose, toast }: { onClose: () => void; toast: (m: string) => void }) {
  const catalog = useApp((s) => s.catalog);
  const customized = useApp((s) => s.catalogCustomized);
  const [selId, setSelId] = useState(catalog[0]?.id ?? '');
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const sel = catalog.find((c) => c.id === selId);
  const grouped = useMemo(() => {
    const m = new Map<string, CatalogItem[]>();
    for (const c of catalog) {
      if (q && !`${c.brand} ${c.model} ${c.category} ${c.subcategory}`.toLowerCase().includes(q.toLowerCase())) continue;
      if (!m.has(c.category)) m.set(c.category, []);
      m.get(c.category)!.push(c);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [catalog, q]);

  const upItem = (patch: Partial<CatalogItem>) => setCatalog(catalog.map((c) => (c.id === selId ? { ...c, ...patch } : c)));
  const upPort = (i: number, patch: Partial<PortDef>) => sel && upItem({ ports: sel.ports.map((p, k) => (k === i ? { ...p, ...patch } : p)) });

  const newItem = () => {
    const id = `custom-${Date.now().toString(36)}`;
    const it: CatalogItem = {
      id,
      brand: 'Marque',
      model: 'Nouveau modèle',
      category: 'Divers',
      subcategory: '',
      formFactor: 'Rack 19"',
      uHeight: 1,
      defaultLocation: 'Régie',
      visualType: 'generic',
      description: '',
      ports: [{ id: 'in-1', label: 'IN 1', direction: 'in', signalType: 'sdi', connector: 'BNC 75Ω' }],
    };
    setCatalog([it, ...catalog]);
    setSelId(id);
  };
  const duplicate = () => {
    if (!sel) return;
    const id = `${sel.id}-copy-${Date.now().toString(36).slice(-4)}`;
    setCatalog([...catalog, { ...JSON.parse(JSON.stringify(sel)), id, model: `${sel.model} (copie)` }]);
    setSelId(id);
  };
  const remove = () => {
    if (!sel || !confirm(`Supprimer « ${sel.brand} ${sel.model} » du catalogue ?\nLes équipements déjà placés sont conservés.`)) return;
    const rest = catalog.filter((c) => c.id !== sel.id);
    setCatalog(rest);
    setSelId(rest[0]?.id ?? '');
  };
  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      const items: CatalogItem[] = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(items) || !items.every((i) => i.id && i.model && Array.isArray(i.ports))) throw new Error();
      const replace = confirm(`${items.length} équipements trouvés.\nOK = fusionner (remplace les ID identiques)\nAnnuler = ne rien faire`);
      if (!replace) return;
      const m = new Map(catalog.map((c) => [c.id, c]));
      items.forEach((i) => m.set(i.id, i));
      setCatalog([...m.values()]);
      toast(`${items.length} équipements importés`);
    } catch {
      toast('JSON de catalogue invalide');
    }
  };
  const applyToProject = () => {
    if (!sel) return;
    let n = 0;
    updateProject((p) => {
      const devices = p.devices.map((d) => {
        if (d.catalogId !== sel.id) return d;
        n++;
        return { ...d, brand: sel.brand, model: sel.model, category: sel.category, visualType: sel.visualType, ports: sel.ports.map((x) => ({ ...x })) };
      });
      const ids = new Map(devices.map((d) => [d.id, new Set(d.ports.map((x) => x.id))]));
      const connections = p.connections.filter((c) => ids.get(c.from.deviceId)?.has(c.from.portId) && ids.get(c.to.deviceId)?.has(c.to.portId));
      return { ...p, devices, connections };
    });
    toast(n ? `${n} instance(s) mise(s) à jour dans le projet` : 'Aucune instance de ce modèle dans le projet courant');
  };

  return (
    <Modal
      title="Éditeur de catalogue matériel"
      subtitle={`${catalog.length} références · ${customized ? 'catalogue personnalisé (localStorage)' : 'dataset par défaut (src/data/broadcastCatalog.ts)'}`}
      onClose={onClose}
      size="full"
      actions={
        <div className="flex flex-wrap gap-1.5">
          <button className="btn" onClick={newItem}>
            <Icon name="plus" size={14} /> Nouveau
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={14} /> Importer JSON
          </button>
          <button className="btn" onClick={() => download('broadcastCatalog.json', JSON.stringify(catalog, null, 2), 'application/json')}>
            <Icon name="download" size={14} /> Exporter JSON
          </button>
          <button
            className="btn btn-danger"
            onClick={() => {
              if (confirm('Réinitialiser le catalogue au dataset par défaut ? Vos ajouts locaux seront perdus.')) {
                resetCatalog();
                toast('Catalogue réinitialisé');
              }
            }}
          >
            <Icon name="refresh" size={14} /> Réinitialiser
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
      }
    >
      <div className="flex h-full min-h-0">
        <div className="flex w-72 shrink-0 flex-col border-r border-slate-200 dark:border-slate-700">
          <div className="p-2.5">
            <input className="input" placeholder="Filtrer…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-1.5 pb-3 scroll-thin">
            {grouped.map(([cat, items]) => (
              <div key={cat} className="mb-1.5">
                <div className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{cat}</div>
                {items.map((c) => (
                  <button key={c.id} onClick={() => setSelId(c.id)} className={`block w-full rounded-md px-2 py-1 text-left text-[12.5px] ${c.id === selId ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                    <span className="font-semibold">{c.model}</span> <span className="text-slate-400">· {c.brand}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
        {sel ? (
          <div className="min-w-0 flex-1 overflow-auto p-5 scroll-thin">
            <div className="mb-4 flex items-start gap-4">
              <svg width="64" height="64" className="shrink-0 rounded-xl bg-slate-50 dark:bg-slate-800">
                <DeviceIcon type={sel.visualType} x={10} y={10} size={44} color={LIGHT.accent} />
              </svg>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-500">ID : {sel.id}</div>
                <div className="text-lg font-semibold">
                  {sel.brand} {sel.model}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button className="btn" onClick={duplicate}>
                    <Icon name="copy" size={14} /> Dupliquer
                  </button>
                  <button className="btn" onClick={applyToProject} title="Recopie les ports/infos de ce modèle sur ses instances du projet courant">
                    <Icon name="refresh" size={14} /> Appliquer au projet courant
                  </button>
                  <button className="btn btn-danger" onClick={remove}>
                    <Icon name="trash" size={14} /> Supprimer
                  </button>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <F label="Marque" v={sel.brand} on={(v) => upItem({ brand: v })} />
              <F label="Modèle" v={sel.model} on={(v) => upItem({ model: v })} />
              <F label="Catégorie" v={sel.category} on={(v) => upItem({ category: v })} list="cat-list" />
              <F label="Sous-catégorie" v={sel.subcategory} on={(v) => upItem({ subcategory: v })} />
              <F label="Format" v={sel.formFactor} on={(v) => upItem({ formFactor: v })} />
              <F label="Hauteur (U)" v={String(sel.uHeight)} on={(v) => upItem({ uHeight: Number(v) || 0 })} type="number" />
              <F label="Emplacement par défaut" v={sel.defaultLocation} on={(v) => upItem({ defaultLocation: v })} />
              <label>
                <span className="label">Visuel</span>
                <select className="input" value={sel.visualType} onChange={(e) => upItem({ visualType: e.target.value as VisualType })}>
                  {VISUAL_TYPES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-2 lg:col-span-4">
                <span className="label">Description</span>
                <textarea className="input h-14 py-1" value={sel.description} onChange={(e) => upItem({ description: e.target.value })} />
              </label>
              {(sel.addedBy || sel.source) && (
                <div className="col-span-2 text-[11px] text-slate-500 lg:col-span-4">
                  {sel.addedBy && <>Fiche ajoutée par {sel.addedBy}{sel.addedAt ? ` le ${sel.addedAt}` : ''}. </>}
                  {sel.source &&
                    (/^https?:\/\//.test(sel.source) ? (
                      <a className="text-sky-600 underline" href={sel.source} target="_blank" rel="noreferrer">
                        Source : {sel.source}
                      </a>
                    ) : (
                      <>Source : {sel.source}</>
                    ))}
                </div>
              )}
            </div>
            <datalist id="cat-list">
              {[...new Set(catalog.map((c) => c.category))].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <datalist id="conn-list">
              {CONNECTORS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>

            <div className="mb-2 mt-6 flex items-center">
              <h3 className="flex-1 text-sm font-semibold">Ports E/S ({sel.ports.length})</h3>
              <button
                className="btn"
                onClick={() => {
                  const n = sel.ports.length + 1;
                  upItem({ ports: [...sel.ports, { id: `port-${n}-${Date.now().toString(36).slice(-3)}`, label: `Port ${n}`, direction: 'in', signalType: 'sdi', connector: 'BNC 75Ω' }] });
                }}
              >
                <Icon name="plus" size={14} /> Ajouter un port
              </button>
            </div>
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="text-left text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="border-b border-slate-200 px-1 py-1.5 dark:border-slate-700">ID</th>
                  <th className="border-b border-slate-200 px-1 py-1.5 dark:border-slate-700">Libellé</th>
                  <th className="border-b border-slate-200 px-1 py-1.5 dark:border-slate-700">Direction</th>
                  <th className="border-b border-slate-200 px-1 py-1.5 dark:border-slate-700">Signal</th>
                  <th className="border-b border-slate-200 px-1 py-1.5 dark:border-slate-700">Connecteur</th>
                  <th className="border-b border-slate-200 px-1 py-1.5 dark:border-slate-700">Notes</th>
                  <th className="border-b border-slate-200 dark:border-slate-700" />
                </tr>
              </thead>
              <tbody>
                {sel.ports.map((p, i) => (
                  <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="w-32">
                      <input className="cell-input font-mono text-[11.5px]" value={p.id} onChange={(e) => upPort(i, { id: slug(e.target.value) || e.target.value })} />
                    </td>
                    <td>
                      <input className="cell-input" value={p.label} onChange={(e) => upPort(i, { label: e.target.value })} />
                    </td>
                    <td className="w-32">
                      <select className="cell-input" value={p.direction} onChange={(e) => upPort(i, { direction: e.target.value as PortDirection })}>
                        <option value="in">Entrée</option>
                        <option value="out">Sortie</option>
                        <option value="bidir">Bidirectionnel</option>
                      </select>
                    </td>
                    <td className="w-48">
                      <div className="flex items-center gap-1.5">
                        <SignalDot color={sig(p.signalType).color} />
                        <select className="cell-input" value={p.signalType} onChange={(e) => upPort(i, { signalType: e.target.value as PortDef['signalType'] })}>
                          {SIGNALS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="w-44">
                      <input className="cell-input" list="conn-list" value={p.connector} onChange={(e) => upPort(i, { connector: e.target.value })} />
                    </td>
                    <td>
                      <input className="cell-input" value={p.notes ?? ''} onChange={(e) => upPort(i, { notes: e.target.value })} />
                    </td>
                    <td className="w-24 whitespace-nowrap text-right">
                      <button className="icon-btn h-7 w-7" title="Monter" disabled={i === 0} onClick={() => { const ps = [...sel.ports]; [ps[i - 1], ps[i]] = [ps[i], ps[i - 1]]; upItem({ ports: ps }); }}>
                        ↑
                      </button>
                      <button className="icon-btn h-7 w-7" title="Dupliquer" onClick={() => { const ps = [...sel.ports]; ps.splice(i + 1, 0, { ...p, id: p.id + '-b', label: p.label + ' (b)' }); upItem({ ports: ps }); }}>
                        <Icon name="copy" size={13} />
                      </button>
                      <button className="icon-btn h-7 w-7 hover:text-red-600" title="Supprimer" onClick={() => upItem({ ports: sel.ports.filter((_, k) => k !== i) })}>
                        <Icon name="trash" size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-[12px] text-slate-500">
              Les modifications sont enregistrées automatiquement dans le navigateur. Pour les rendre permanentes dans le code, exportez le JSON et remplacez/complétez <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">DEFAULT_CATALOG</code> dans{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">src/data/broadcastCatalog.ts</code>.
            </p>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">Sélectionnez un équipement</div>
        )}
      </div>
    </Modal>
  );
}

function F({ label, v, on, type = 'text', list }: { label: string; v: string; on: (v: string) => void; type?: string; list?: string }) {
  return (
    <label>
      <span className="label">{label}</span>
      <input className="input" type={type} value={v} list={list} onChange={(e) => on(e.target.value)} />
    </label>
  );
}
