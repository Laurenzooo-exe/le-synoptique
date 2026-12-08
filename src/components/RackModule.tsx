// Module Baies : panneau de gauche (baies, équipements à placer, accessoires) et de droite (sélection + bilan).
import type { DeviceInstance, Project, Rack, RackItem, Selection } from '../types';
import { setDisplay, updateProject, useApp } from '../store/store';
import { rackUnits, uid } from '../lib/model';
import { RACK_ITEM_TYPES, addRackItem, autoRack, devicePower, deviceWeight, findFreeU, placeDevice, rackItemsOf, rackTotals, racksOf } from '../lib/rack';
import { Icon } from './ui';

const SIZES = [6, 9, 12, 15, 18, 22, 24, 27, 32, 36, 42, 45, 47, 48];

const upRack = (id: string, patch: Partial<Rack>) => updateProject((p) => ({ ...p, racks: racksOf(p).map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
const upItem = (id: string, patch: Partial<RackItem>) => updateProject((p) => ({ ...p, rackItems: rackItemsOf(p).map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
const upDev = (id: string, patch: Partial<DeviceInstance>) => updateProject((p) => ({ ...p, devices: p.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="border-b border-slate-200 px-3 py-3 dark:border-slate-800">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

export function RackSidebar({
  project,
  activeRack,
  setActiveRack,
  setSelection,
  toast,
  onExportPdf,
}: {
  project: Project;
  activeRack: string | null;
  setActiveRack: (id: string | null) => void;
  setSelection: (s: Selection) => void;
  toast: (m: string) => void;
  onExportPdf: () => void;
}) {
  const face = useApp((s) => s.prefs.display.rackFace ?? 'front');
  const racks = racksOf(project);
  const active = racks.find((r) => r.id === activeRack) ?? racks[0] ?? null;
  const unplaced = project.devices.filter((d) => rackUnits(d) > 0 && !(d.rack && racks.some((r) => r.id === d.rack!.rackId)));
  const notRackable = project.devices.filter((d) => rackUnits(d) === 0).length;

  const addRack = () => {
    const r: Rack = { id: uid('rack'), name: `Baie ${racks.length + 1}`, units: 42, zone: '', depth: 800 };
    updateProject((p) => ({ ...p, racks: [...racksOf(p), r] }));
    setActiveRack(r.id);
  };

  const removeRack = (r: Rack) => {
    const n = project.devices.filter((d) => d.rack?.rackId === r.id).length + rackItemsOf(project).filter((i) => i.rackId === r.id).length;
    if (!confirm(`Supprimer « ${r.name} » ?${n ? ` Ses ${n} éléments repasseront dans « À placer » (les accessoires sont supprimés).` : ''}`)) return;
    updateProject((p) => ({
      ...p,
      racks: racksOf(p).filter((x) => x.id !== r.id),
      rackItems: rackItemsOf(p).filter((i) => i.rackId !== r.id),
      devices: p.devices.map((d) => (d.rack?.rackId === r.id ? { ...d, rack: null } : d)),
    }));
    if (activeRack === r.id) setActiveRack(null);
  };

  const place = (d: DeviceInstance) => {
    updateProject((p) => placeDevice(p, d.id, active?.id));
    setSelection({ kind: 'device', id: d.id });
  };

  const addItem = (t: (typeof RACK_ITEM_TYPES)[number]) => {
    if (!active) return toast('Créez d’abord une baie');
    const r = addRackItem(project, active.id, t, face);
    if (!r.id) return toast(`Plus de place libre (${t.units}U) sur la face ${face === 'front' ? 'avant' : 'arrière'} de « ${active.name} »`);
    updateProject(() => r.project);
    setSelection({ kind: 'rackitem', id: r.id });
  };

  return (
    <aside className="flex w-[290px] shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0e141e]">
      <div className="min-h-0 flex-1 overflow-auto scroll-thin">
        <Section title="Face affichée">
          <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(['front', 'rear'] as const).map((f) => (
              <button key={f} className={`tab flex-1 ${face === f ? 'active' : ''}`} onClick={() => setDisplay({ rackFace: f })}>
                {f === 'front' ? 'Face avant' : 'Face arrière'}
              </button>
            ))}
          </div>
        </Section>

        <Section
          title={`Baies (${racks.length})`}
          right={
            <button className="btn h-7 px-2 text-[12px]" onClick={addRack}>
              <Icon name="plus" size={13} /> Baie
            </button>
          }
        >
          {racks.length === 0 && <p className="text-[12px] text-slate-500">Aucune baie. Ajoutez-en une ou rangez automatiquement les équipements.</p>}
          <div className="space-y-2">
            {racks.map((r) => {
              const isActive = active?.id === r.id;
              return (
                <div key={r.id} className={`rounded-lg border p-2 ${isActive ? 'border-sky-400 bg-sky-50/60 dark:border-sky-600 dark:bg-sky-500/5' : 'border-slate-200 dark:border-slate-700'}`} onClick={() => setActiveRack(r.id)}>
                  <div className="flex items-center gap-1.5">
                    <input className="input h-7 flex-1 font-semibold" value={r.name} onChange={(e) => upRack(r.id, { name: e.target.value })} />
                    <button className="icon-btn h-7 w-7 text-red-500" title="Supprimer la baie" onClick={(e) => (e.stopPropagation(), removeRack(r))}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                  {isActive && (
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      <label className="block">
                        <span className="label">Hauteur</span>
                        <select className="input h-7" value={r.units} onChange={(e) => upRack(r.id, { units: Number(e.target.value) })}>
                          {[...new Set([...SIZES, r.units])]
                            .sort((a, b) => a - b)
                            .map((s) => (
                              <option key={s} value={s}>
                                {s}U
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="label">Prof. (mm)</span>
                        <input className="input h-7" type="number" min={300} step={50} value={r.depth ?? ''} placeholder="800" onChange={(e) => upRack(r.id, { depth: e.target.value ? Number(e.target.value) : undefined })} />
                      </label>
                      <label className="block">
                        <span className="label">Zone</span>
                        <input className="input h-7" value={r.zone} onChange={(e) => upRack(r.id, { zone: e.target.value })} />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <button
            className="btn mt-2 h-8 w-full"
            onClick={() => {
              if (racks.length && !confirm('Ranger automatiquement tous les équipements ? Les positions actuelles seront recalculées (Ctrl+Z pour annuler).')) return;
              updateProject((p) => autoRack(p));
              toast('Équipements rangés par zone et par famille');
            }}
          >
            <Icon name="route" size={14} /> Ranger automatiquement
          </button>
        </Section>

        <Section title={`À placer (${unplaced.length})`}>
          {unplaced.length === 0 ? (
            <p className="text-[12px] text-slate-500">Tous les équipements rackables sont en baie.{notRackable ? ` ${notRackable} équipements non rackables (caméras, écrans…) restent hors baie.` : ''}</p>
          ) : (
            <div className="space-y-1">
              {unplaced.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <span className="w-8 shrink-0 rounded bg-slate-100 py-0.5 text-center text-[10.5px] font-bold text-slate-500 dark:bg-slate-800">{rackUnits(d)}U</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium">{d.name}</span>
                    <span className="block truncate text-[11px] text-slate-400">{d.zone || '—'}</span>
                  </span>
                  <button className="btn h-7 px-2 text-[12px]" title={active ? `Placer dans « ${active.name} »` : 'Placer (une baie sera créée)'} onClick={() => place(d)}>
                    Placer
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Accessoires">
          <p className="mb-2 text-[11.5px] text-slate-500">
            Ajoutés {active ? `dans « ${active.name} »` : 'dans la baie active'}, face {face === 'front' ? 'avant' : 'arrière'}, au premier U libre.
          </p>
          <div className="grid grid-cols-1 gap-1">
            {RACK_ITEM_TYPES.map((t) => (
              <button key={t.label} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1.5 text-left text-[12.5px] hover:border-sky-400 dark:border-slate-700" onClick={() => addItem(t)}>
                <span className="w-8 shrink-0 rounded bg-slate-100 py-0.5 text-center text-[10.5px] font-bold text-slate-500 dark:bg-slate-800">{t.units}U</span>
                <span className="flex-1 truncate">{t.label}</span>
                <Icon name="plus" size={13} className="text-slate-400" />
              </button>
            ))}
          </div>
        </Section>
      </div>
      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <button className="btn btn-primary h-9 w-full" onClick={onExportPdf}>
          <Icon name="file" size={15} /> Exporter les baies en PDF
        </button>
      </div>
    </aside>
  );
}

function NumField({ label, value, placeholder, onChange, step = 1 }: { label: string; value: number | undefined; placeholder?: string; onChange: (v: number | undefined) => void; step?: number }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input h-8" type="number" min={0} step={step} value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
    </label>
  );
}

export function RackDetails({ project, selection, setSelection, activeRack }: { project: Project; selection: Selection; setSelection: (s: Selection) => void; activeRack: string | null }) {
  const racks = racksOf(project);
  const dev = selection?.kind === 'device' ? project.devices.find((d) => d.id === selection.id) : undefined;
  const item = selection?.kind === 'rackitem' ? rackItemsOf(project).find((i) => i.id === selection.id) : undefined;
  const totals = racks.map((r) => rackTotals(project, r));
  const all = totals.reduce((s, t) => ({ powerW: s.powerW + t.powerW, weightKg: s.weightKg + t.weightKg, btu: s.btu + t.btu }), { powerW: 0, weightKg: 0, btu: 0 });

  const moveTo = (rackId: string, u: number) => {
    if (dev) upDev(dev.id, { rack: { rackId, u } });
    if (item) upItem(item.id, { rackId, u });
  };

  return (
    <aside className="flex w-[300px] shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0e141e]">
      <div className="min-h-0 flex-1 overflow-auto scroll-thin">
        {dev && (
          <Section title="Équipement">
            <div className="space-y-2">
              <div>
                <div className="text-[14px] font-semibold">{dev.name}</div>
                <div className="text-[11.5px] text-slate-500">
                  {dev.brand} {dev.model} · {rackUnits(dev)}U · {dev.formFactor || '—'}
                </div>
              </div>
              {dev.rack ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="label">Baie</span>
                    <select className="input h-8" value={dev.rack.rackId} onChange={(e) => {
                      const r = racks.find((x) => x.id === e.target.value)!;
                      moveTo(r.id, findFreeU(project, r, rackUnits(dev), dev.id) ?? 1);
                    }}>
                      {racks.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <NumField label="U du bas" value={dev.rack.u} onChange={(v) => v && moveTo(dev.rack!.rackId, Math.round(v))} />
                </div>
              ) : (
                <p className="text-[12px] text-slate-500">{rackUnits(dev) ? 'Non placé en baie.' : 'Équipement non rackable.'}</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <NumField label="Puissance (W)" value={dev.powerW} placeholder={`≈ ${devicePower(dev).value}`} onChange={(v) => upDev(dev.id, { powerW: v })} />
                <NumField label="Poids (kg)" step={0.1} value={dev.weightKg} placeholder={`≈ ${deviceWeight(dev).value}`} onChange={(v) => upDev(dev.id, { weightKg: v })} />
              </div>
              {dev.rack && (
                <button className="btn h-8 w-full" onClick={() => upDev(dev.id, { rack: null })}>
                  Retirer de la baie
                </button>
              )}
            </div>
          </Section>
        )}

        {item && (
          <Section title="Accessoire">
            <div className="space-y-2">
              <label className="block">
                <span className="label">Libellé</span>
                <input className="input h-8" value={item.label} onChange={(e) => upItem(item.id, { label: e.target.value })} />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <NumField label="Hauteur (U)" value={item.units} onChange={(v) => v && upItem(item.id, { units: Math.max(1, Math.round(v)) })} />
                <NumField label="U du bas" value={item.u} onChange={(v) => v && upItem(item.id, { u: Math.round(v) })} />
                {(item.kind === 'patch' || item.kind === 'pdu') && <NumField label={item.kind === 'pdu' ? 'Prises' : 'Ports'} value={item.ports} onChange={(v) => upItem(item.id, { ports: v })} />}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="label">Baie</span>
                  <select className="input h-8" value={item.rackId} onChange={(e) => upItem(item.id, { rackId: e.target.value })}>
                    {racks.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="label">Face</span>
                  <select className="input h-8" value={item.face} onChange={(e) => upItem(item.id, { face: e.target.value as RackItem['face'] })}>
                    <option value="front">Avant</option>
                    <option value="rear">Arrière</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumField label="Puissance (W)" value={item.powerW} placeholder="0" onChange={(v) => upItem(item.id, { powerW: v })} />
                <NumField label="Poids (kg)" step={0.1} value={item.weightKg} onChange={(v) => upItem(item.id, { weightKg: v })} />
              </div>
              <button
                className="btn btn-danger h-8 w-full"
                onClick={() => {
                  updateProject((p) => ({ ...p, rackItems: rackItemsOf(p).filter((i) => i.id !== item.id) }));
                  setSelection(null);
                }}
              >
                <Icon name="trash" size={14} /> Supprimer l’accessoire
              </button>
            </div>
          </Section>
        )}

        {!dev && !item && (
          <Section title="Sélection">
            <p className="text-[12px] text-slate-500">Cliquez sur un équipement ou un accessoire pour le modifier ; glissez-le pour le déplacer d’un U à l’autre ou vers une autre baie.</p>
          </Section>
        )}

        <Section title="Bilan des baies">
          {totals.length === 0 && <p className="text-[12px] text-slate-500">Aucune baie.</p>}
          <div className="space-y-2.5">
            {totals.map((t) => {
              const pct = Math.round((t.usedU / t.rack.units) * 100);
              return (
                <div key={t.rack.id} className={`rounded-lg border p-2.5 ${t.rack.id === activeRack ? 'border-sky-400 dark:border-sky-600' : 'border-slate-200 dark:border-slate-700'}`}>
                  <div className="flex items-baseline gap-2">
                    <span className="flex-1 truncate text-[13px] font-semibold">{t.rack.name}</span>
                    <span className="text-[11px] text-slate-500">{t.rack.units}U</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={`h-full ${pct > 90 ? 'bg-red-500' : pct > 75 ? 'bg-amber-500' : 'bg-sky-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                    <span>
                      {t.usedU}U occupés ({pct} %)
                    </span>
                    <span>{t.freeU}U libres</span>
                    <span>
                      {t.estimated ? '≈ ' : ''}
                      {t.powerW} W
                    </span>
                    <span>{t.btu} BTU/h</span>
                    <span>
                      {t.estimated ? '≈ ' : ''}
                      {t.weightKg} kg
                    </span>
                    <span>
                      {t.devices} éq. · {t.items} acc.
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {totals.length > 1 && (
            <div className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-[11.5px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              <b>Total :</b> {all.powerW} W · {all.btu} BTU/h · {Math.round(all.weightKg * 10) / 10} kg
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-400">« ≈ » : valeurs estimées d’après la catégorie et la hauteur. Saisissez les valeurs constructeur dans chaque équipement pour un bilan exact.</p>
        </Section>
      </div>
    </aside>
  );
}
