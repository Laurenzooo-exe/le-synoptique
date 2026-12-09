// Éditeur du cartouche des exports PDF : informations, logos, cases, indices de révision et modèles.
import { useMemo, useRef, useState } from 'react';
import type { Cartouche, CartoucheBind, CartoucheField, CartoucheImage, Project, Revision } from '../types';
import { currentProject, setPrefs, updateProject, useApp } from '../store/store';
import { BIND_LABEL, cartoucheCtx, cartoucheLayout, cartoucheOf, DEFAULT_CARTOUCHE, fieldValue, FRAME, loadLogo } from '../export/cartouche';
import { sig } from '../data/signals';
import { uid } from '../lib/model';
import { Icon, Modal } from './ui';

const PT = 0.3528; // 1 pt en mm

export function CartoucheEditor({ onClose, toast }: { onClose: () => void; toast?: (m: string) => void }) {
  const p = useApp((s) => currentProject(s));
  const prefs = useApp((s) => s.prefs);
  const templates = prefs.cartoucheTemplates ?? [];
  const c = cartoucheOf(p, templates, prefs.defaultCartoucheId);
  const [sheet, setSheet] = useState<'a4' | 'a3'>('a4');
  const [tab, setTab] = useState<'infos' | 'cases' | 'style' | 'indices'>('infos');
  const notify = (m: string) => (toast ? toast(m) : undefined);

  const setC = (fn: (c: Cartouche) => Cartouche) => updateProject((x) => ({ ...x, cartouche: fn(cartoucheOf(x, templates, prefs.defaultCartoucheId)) }));
  const setP = (k: keyof Project, v: string) => updateProject((x) => ({ ...x, [k]: v }));
  const setField = (id: string, patch: Partial<CartoucheField>) => setC((c) => ({ ...c, fields: c.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
  const moveField = (id: string, d: -1 | 1) =>
    setC((c) => {
      const i = c.fields.findIndex((f) => f.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= c.fields.length) return c;
      const fields = [...c.fields];
      [fields[i], fields[j]] = [fields[j], fields[i]];
      return { ...c, fields };
    });

  const revisions = p.revisions ?? [];
  const setRevs = (fn: (r: Revision[]) => Revision[]) => updateProject((x) => ({ ...x, revisions: fn(x.revisions ?? []) }));
  const nextIndex = () => {
    const last = revisions[revisions.length - 1]?.index ?? p.version ?? '';
    if (/^[A-Y]$/i.test(last)) return String.fromCharCode(last.toUpperCase().charCodeAt(0) + (revisions.length ? 1 : 0));
    if (/^\d+$/.test(last)) return String(parseInt(last, 10) + (revisions.length ? 1 : 0));
    return revisions.length ? `${last}+` : 'A';
  };
  const addRevision = () => {
    const index = nextIndex();
    const date = new Date().toISOString().slice(0, 10);
    updateProject((x) => ({
      ...x,
      version: index,
      date,
      revisions: [...(x.revisions ?? []), { id: uid('rev'), index, date, description: x.revisions?.length ? '' : 'Première diffusion', author: x.author }],
      cartouche: { ...cartoucheOf(x, templates, prefs.defaultCartoucheId), showRevisions: true },
    }));
  };

  // ── modèles
  const [tplName, setTplName] = useState('');
  const activeTpl = templates.find((t) => JSON.stringify(t.cartouche) === JSON.stringify(c));
  const saveTemplate = () => {
    const name = tplName.trim() || `Modèle ${templates.length + 1}`;
    const existing = templates.find((t) => t.name === name);
    const list = existing ? templates.map((t) => (t.id === existing.id ? { ...t, cartouche: c } : t)) : [...templates, { id: uid('tpl'), name, cartouche: c }];
    setPrefs({ cartoucheTemplates: list });
    setTplName('');
    notify(existing ? `Modèle « ${name} » mis à jour` : `Modèle « ${name} » enregistré`);
  };
  const applyTemplate = (id: string) => {
    if (id === '__std') return setC(() => DEFAULT_CARTOUCHE);
    const t = templates.find((x) => x.id === id);
    if (t) setC(() => t.cartouche);
  };

  const pickLogo = async (k: 'logo' | 'clientLogo', file?: File) => {
    if (!file) return;
    try {
      const img: CartoucheImage = await loadLogo(file);
      setC((c) => ({ ...c, [k]: img }));
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const Tab = ({ id, label }: { id: typeof tab; label: string }) => (
    <button className={`tab flex-1 ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
      {label}
    </button>
  );

  return (
    <Modal
      title="Éditeur de cartouche"
      subtitle={`Projet « ${p.name} » — le cartouche apparaît en bas de chaque page des exports PDF`}
      onClose={onClose}
      size="full"
      footer={
        <>
          <span className="mr-auto text-[12px] text-slate-500">Modifications enregistrées au fil de l'eau · Ctrl+Z pour annuler</span>
          <button className="btn btn-primary" onClick={onClose}>
            Terminé
          </button>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col lg:flex-row">
        <div className="w-full shrink-0 space-y-4 overflow-auto border-b border-slate-200 p-5 scroll-thin dark:border-slate-700 lg:w-[440px] lg:border-b-0 lg:border-r">
          <section className="space-y-2">
            <span className="label">Modèle</span>
            <div className="flex gap-2">
              <select className="input flex-1" value={activeTpl?.id ?? (JSON.stringify(c) === JSON.stringify(DEFAULT_CARTOUCHE) ? '__std' : '')} onChange={(e) => e.target.value && applyTemplate(e.target.value)}>
                <option value="">— Personnalisé —</option>
                <option value="__std">Standard Synoptique</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {prefs.defaultCartoucheId === t.id ? ' (par défaut)' : ''}
                  </option>
                ))}
              </select>
              {activeTpl && (
                <>
                  <button className="btn" title="Utiliser ce modèle pour les nouveaux projets" disabled={prefs.defaultCartoucheId === activeTpl.id} onClick={() => setPrefs({ defaultCartoucheId: activeTpl.id })}>
                    Par défaut
                  </button>
                  <button
                    className="icon-btn"
                    title="Supprimer ce modèle"
                    onClick={() => confirm(`Supprimer le modèle « ${activeTpl.name} » ?`) && setPrefs({ cartoucheTemplates: templates.filter((t) => t.id !== activeTpl.id), defaultCartoucheId: prefs.defaultCartoucheId === activeTpl.id ? undefined : prefs.defaultCartoucheId })}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </>
              )}
            </div>
            <div className="flex gap-2">
              <input className="input flex-1" placeholder="Nom du modèle (ex. Ma société — A3)" value={tplName} onChange={(e) => setTplName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveTemplate()} />
              <button className="btn" onClick={saveTemplate}>
                Enregistrer comme modèle
              </button>
            </div>
            <p className="text-[11.5px] text-slate-500">Un modèle garde la disposition, les logos et les cases ; les informations du projet restent propres à chaque projet.</p>
          </section>

          <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <Tab id="infos" label="Informations" />
            <Tab id="cases" label="Cases" />
            <Tab id="style" label="Disposition" />
            <Tab id="indices" label="Indices" />
          </div>

          {tab === 'infos' && (
            <section className="grid grid-cols-2 gap-3">
              {(
                [
                  ['name', 'Titre du projet'],
                  ['client', 'Client'],
                  ['location', 'Site / salle'],
                  ['author', 'Auteur / technicien'],
                  ['company', 'Société'],
                  ['version', 'Indice'],
                  ['date', 'Date'],
                ] as [keyof Project, string][]
              ).map(([k, l]) => (
                <label key={k} className={k === 'name' ? 'col-span-2' : ''}>
                  <span className="label">{l}</span>
                  <input className="input" type={k === 'date' ? 'date' : 'text'} value={String(p[k] ?? '')} onChange={(e) => setP(k, e.target.value)} />
                </label>
              ))}
              <div className="col-span-2 grid grid-cols-2 gap-3 pt-1">
                {(['logo', 'clientLogo'] as const).map((k) => (
                  <LogoPicker key={k} label={k === 'logo' ? 'Logo société' : 'Logo client'} img={c[k]} onPick={(f) => pickLogo(k, f)} onClear={() => setC((c) => ({ ...c, [k]: undefined }))} />
                ))}
              </div>
            </section>
          )}

          {tab === 'cases' && (
            <section className="space-y-2">
              {c.fields.map((f, i) => (
                <div key={f.id} className="space-y-1.5 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                  <div className="flex gap-1.5">
                    <input className="input flex-1 font-semibold uppercase" value={f.label} onChange={(e) => setField(f.id, { label: e.target.value })} title="Intitulé de la case" />
                    <button className="icon-btn" disabled={i === 0} onClick={() => moveField(f.id, -1)} title="Vers la gauche">
                      <span className="text-[13px]">◀</span>
                    </button>
                    <button className="icon-btn" disabled={i === c.fields.length - 1} onClick={() => moveField(f.id, 1)} title="Vers la droite">
                      <span className="text-[13px]">▶</span>
                    </button>
                    <button className="icon-btn" onClick={() => setC((c) => ({ ...c, fields: c.fields.filter((x) => x.id !== f.id) }))} title="Supprimer la case">
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select className="input flex-1" value={f.bind} onChange={(e) => setField(f.id, { bind: e.target.value as CartoucheBind })}>
                      {(Object.keys(BIND_LABEL) as CartoucheBind[]).map((b) => (
                        <option key={b} value={b}>
                          {BIND_LABEL[b]}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-[12px] text-slate-500" title="Largeur en mm">
                      <input className="input w-16" type="number" min={6} max={200} value={f.width} onChange={(e) => setField(f.id, { width: Math.max(6, Number(e.target.value) || 6) })} />
                      mm
                    </label>
                    <label className="flex items-center gap-1 text-[12px]">
                      <input type="checkbox" className="accent-sky-600" checked={!!f.bold} onChange={(e) => setField(f.id, { bold: e.target.checked })} />
                      Gras
                    </label>
                  </div>
                  {f.bind === 'custom' && <input className="input" placeholder="Texte de la case" value={f.value ?? ''} onChange={(e) => setField(f.id, { value: e.target.value })} />}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button className="btn" onClick={() => setC((c) => ({ ...c, fields: [...c.fields, { id: uid('f'), label: 'NOUVELLE CASE', bind: 'custom', value: '', width: 30 }] }))}>
                  <Icon name="plus" size={15} /> Ajouter une case
                </button>
                {(
                  [
                    ['VÉRIFIÉ PAR', 'custom'],
                    ['N° DE PLAN', 'custom'],
                    ['PHASE', 'custom'],
                    ['SOCIÉTÉ', 'company'],
                    ['PLANCHE', 'sheet'],
                  ] as [string, CartoucheBind][]
                )
                  .filter(([l]) => !c.fields.some((f) => f.label === l))
                  .map(([l, b]) => (
                    <button key={l} className="btn text-[12px]" onClick={() => setC((c) => ({ ...c, fields: [...c.fields, { id: uid('f'), label: l, bind: b, value: '', width: b === 'sheet' ? 44 : 28 }] }))}>
                      + {l.toLowerCase()}
                    </button>
                  ))}
              </div>
            </section>
          )}

          {tab === 'style' && (
            <section className="space-y-3">
              <div>
                <span className="label">Disposition</span>
                <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                  <button className={`tab flex-1 ${c.layout === 'band' ? 'active' : ''}`} onClick={() => setC((c) => ({ ...c, layout: 'band' }))}>
                    Bandeau pleine largeur
                  </button>
                  <button className={`tab flex-1 ${c.layout === 'block' ? 'active' : ''}`} onClick={() => setC((c) => ({ ...c, layout: 'block' }))}>
                    Bloc en bas à droite
                  </button>
                </div>
              </div>
              {c.layout === 'band' && (
                <label className="block">
                  <span className="label">Hauteur du bandeau : {c.height} mm</span>
                  <input type="range" className="w-full accent-sky-600" min={14} max={45} value={c.height} onChange={(e) => setC((c) => ({ ...c, height: Number(e.target.value) }))} />
                </label>
              )}
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" className="accent-sky-600" checked={c.showLegend} onChange={(e) => setC((c) => ({ ...c, showLegend: e.target.checked }))} />
                Légende des signaux dans le cartouche
              </label>
              <label className="flex items-center gap-2 text-[13px]">
                Couleur des traits
                <input type="color" value={c.accent} onChange={(e) => setC((c) => ({ ...c, accent: e.target.value }))} className="h-7 w-10 cursor-pointer rounded border border-slate-200 dark:border-slate-700" />
              </label>
              <button className="btn" onClick={() => confirm('Revenir au cartouche standard pour ce projet ?') && updateProject((x) => ({ ...x, cartouche: undefined }))}>
                <Icon name="refresh" size={15} /> Revenir au modèle par défaut
              </button>
            </section>
          )}

          {tab === 'indices' && (
            <section className="space-y-2">
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" className="accent-sky-600" checked={c.showRevisions} onChange={(e) => setC((c) => ({ ...c, showRevisions: e.target.checked }))} />
                Afficher le tableau des indices
                <select className="input ml-auto w-auto" value={c.maxRevisions} onChange={(e) => setC((c) => ({ ...c, maxRevisions: Number(e.target.value) }))}>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} dernier{n > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </label>
              {revisions.map((r) => (
                <div key={r.id} className="grid grid-cols-[52px_120px_1fr_28px] gap-1.5">
                  <input className="input text-center font-semibold" value={r.index} onChange={(e) => setRevs((l) => l.map((x) => (x.id === r.id ? { ...x, index: e.target.value } : x)))} />
                  <input className="input" type="date" value={r.date} onChange={(e) => setRevs((l) => l.map((x) => (x.id === r.id ? { ...x, date: e.target.value } : x)))} />
                  <input className="input" placeholder="Objet de la modification" value={r.description} onChange={(e) => setRevs((l) => l.map((x) => (x.id === r.id ? { ...x, description: e.target.value } : x)))} />
                  <button className="icon-btn" title="Supprimer" onClick={() => setRevs((l) => l.filter((x) => x.id !== r.id))}>
                    <Icon name="trash" size={15} />
                  </button>
                  <input className="input col-span-3 col-start-2 text-[12px]" placeholder="Auteur" value={r.author} onChange={(e) => setRevs((l) => l.map((x) => (x.id === r.id ? { ...x, author: e.target.value } : x)))} />
                </div>
              ))}
              <button className="btn" onClick={addRevision}>
                <Icon name="plus" size={15} /> Nouvel indice ({nextIndex()})
              </button>
              <p className="text-[11.5px] text-slate-500">Un nouvel indice met aussi à jour l'indice et la date du projet.</p>
            </section>
          )}
        </div>
        <div className="flex min-h-[300px] flex-1 flex-col items-center justify-center gap-3 overflow-auto bg-slate-200 p-6 dark:bg-slate-950">
          <div className="flex rounded-lg bg-white/70 p-0.5 dark:bg-slate-800">
            {(['a4', 'a3'] as const).map((f) => (
              <button key={f} className={`tab ${sheet === f ? 'active' : ''}`} onClick={() => setSheet(f)}>
                Aperçu {f.toUpperCase()} paysage
              </button>
            ))}
          </div>
          <CartouchePreview project={p} cartouche={c} sheet={sheet} />
        </div>
      </div>
    </Modal>
  );
}

function LogoPicker({ label, img, onPick, onClear }: { label: string; img?: CartoucheImage; onPick: (f?: File) => void; onClear: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex h-16 items-center gap-2 rounded-lg border border-dashed border-slate-300 p-2 dark:border-slate-600">
        {img ? <img src={img.src} alt="" className="h-full max-w-[110px] object-contain" /> : <span className="text-[12px] text-slate-400">Aucun</span>}
        <div className="ml-auto flex flex-col gap-1">
          <button className="btn h-7 px-2 text-[12px]" onClick={() => ref.current?.click()}>
            {img ? 'Changer' : 'Choisir…'}
          </button>
          {img && (
            <button className="btn h-7 px-2 text-[12px]" onClick={onClear}>
              Retirer
            </button>
          )}
        </div>
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={(e) => (onPick(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
    </div>
  );
}

/** Aperçu fidèle (mêmes cotes que le PDF) d'une feuille paysage avec son cartouche. */
export function CartouchePreview({ project, cartouche, sheet }: { project: Project; cartouche: Cartouche; sheet: 'a4' | 'a3' }) {
  const [W, H] = sheet === 'a4' ? [297, 210] : [420, 297];
  const L = useMemo(() => cartoucheLayout(cartouche, project.revisions ?? [], W, H), [cartouche, project.revisions, W, H]);
  const ctx = cartoucheCtx(project, 1, 4, 'Schéma visuel & flux');
  const sigs = [...new Set(project.connections.map((c) => c.signalType))].map((s) => sig(s));
  const wrap = (txt: string, w: number, size: number, max: number) => {
    const per = Math.max(3, Math.floor(w / (size * PT * 0.52)));
    const words = (txt || '-').split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const wd of words) {
      if ((cur + ' ' + wd).trim().length > per && cur) {
        lines.push(cur);
        cur = wd;
      } else cur = (cur + ' ' + wd).trim();
    }
    lines.push(cur);
    return lines.slice(0, max).map((l) => (l.length > per ? l.slice(0, per - 1) + '…' : l));
  };
  const accent = /^#[0-9a-f]{6}$/i.test(cartouche.accent) ? cartouche.accent : '#0f172a';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[1100px] rounded bg-white shadow-xl" style={{ aspectRatio: `${W} / ${H}` }} fontFamily="Helvetica, Arial, sans-serif">
      <rect x={FRAME} y={FRAME} width={W - 2 * FRAME} height={H - 2 * FRAME} fill="none" stroke="#0f172a" strokeWidth={0.5} />
      <text x={12} y={16} fontSize={12 * PT} fontWeight="bold" fill="#0f172a">
        Schéma visuel & flux
      </text>
      <line x1={10} x2={W - 10} y1={19} y2={19} stroke="#cbd5e1" strokeWidth={0.2} />
      <rect x={12} y={22} width={W - 24} height={Math.max(10, H - FRAME - L.reserve - 4 - 22)} fill="#f6f7f9" />
      <text x={W / 2} y={22 + (H - FRAME - L.reserve - 26) / 2} fontSize={9} fill="#cbd5e1" textAnchor="middle">
        zone du schéma
      </text>
      <rect x={L.box.x} y={L.box.y} width={L.box.w} height={L.box.h} fill="#fff" stroke={accent} strokeWidth={0.4} />
      {L.logos.map((lg, i) => (
        <g key={i}>
          <image href={lg.img.src} x={lg.rect.x + 2} y={lg.rect.y + 2} width={lg.rect.w - 4} height={lg.rect.h - 4} preserveAspectRatio="xMidYMid meet" />
          <rect x={lg.rect.x} y={lg.rect.y} width={lg.rect.w} height={lg.rect.h} fill="none" stroke={accent} strokeWidth={0.3} />
        </g>
      ))}
      {L.legend && (
        <g>
          <text x={L.legend.x + 2.5} y={L.legend.y + 4} fontSize={5.6 * PT} fontWeight="bold" fill="#64748b">
            LÉGENDE DES SIGNAUX
          </text>
          {(() => {
            const out: JSX.Element[] = [];
            let lx = L.legend.x + 2.5;
            let ly = L.legend.y + 8.5;
            for (const s of sigs) {
              const tw = s.label.length * 6.4 * PT * 0.5 + 9;
              if (lx + tw > L.legend.x + L.legend.w - 2) {
                lx = L.legend.x + 2.5;
                ly += 4.2;
                if (ly > L.legend.y + L.legend.h - 1.5) break;
              }
              out.push(
                <g key={s.id}>
                  <line x1={lx} x2={lx + 5} y1={ly - 1} y2={ly - 1} stroke={s.color} strokeWidth={0.9} />
                  <text x={lx + 6.2} y={ly} fontSize={6.4 * PT} fill="#1e293b">
                    {s.label}
                  </text>
                </g>,
              );
              lx += tw;
            }
            return out;
          })()}
        </g>
      )}
      {L.cells.map(({ rect: r, field: f }) => {
        const size = f.bold ? (r.h >= 18 ? 9.5 : 8.4) : r.h >= 18 ? 8 : 7.4;
        const lineH = size * PT * 1.15;
        const lines = wrap(fieldValue(f, ctx), r.w - 3, size, Math.max(1, Math.floor((r.h - 4.6) / lineH)));
        return (
          <g key={f.id}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={accent} strokeWidth={0.3} />
            <text x={r.x + 1.6} y={r.y + 3.4} fontSize={5.6 * PT} fontWeight="bold" fill="#64748b">
              {f.label}
            </text>
            {lines.map((l, i) => (
              <text key={i} x={r.x + 1.6} y={r.y + 4.4 + lineH * (i + 1)} fontSize={size * PT} fontWeight={f.bold ? 'bold' : 'normal'} fill="#0f172a">
                {l}
              </text>
            ))}
          </g>
        );
      })}
      {L.revisions &&
        (() => {
          const R = L.revisions;
          const rowH = R.rect.h / (R.rows.length + 1);
          let cx = R.rect.x;
          return (
            <g>
              <rect x={R.rect.x} y={R.rect.y} width={R.rect.w} height={R.rect.h} fill="#fff" stroke={accent} strokeWidth={0.3} />
              {R.rows.map((_, i) => (
                <line key={i} x1={R.rect.x} x2={R.rect.x + R.rect.w} y1={R.rect.y + rowH * (i + 1)} y2={R.rect.y + rowH * (i + 1)} stroke={accent} strokeWidth={0.3} />
              ))}
              {R.cols.map((col) => {
                const x = cx;
                cx += col.w;
                return (
                  <g key={col.key}>
                    {x > R.rect.x && <line x1={x} x2={x} y1={R.rect.y} y2={R.rect.y + R.rect.h} stroke={accent} strokeWidth={0.3} />}
                    <text x={x + 1.4} y={R.rect.y + rowH - 1.2} fontSize={5.6 * PT} fontWeight="bold" fill="#64748b">
                      {col.label}
                    </text>
                    {R.rows.map((row, i) => (
                      <text key={row.id} x={x + 1.4} y={R.rect.y + rowH * (i + 2) - 1.2} fontSize={6.6 * PT} fill="#0f172a">
                        {wrap(String(row[col.key] ?? ''), col.w - 2.4, 6.6, 1)[0]}
                      </text>
                    ))}
                  </g>
                );
              })}
            </g>
          );
        })()}
    </svg>
  );
}
