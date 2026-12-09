import { useEffect, useRef, useState } from 'react';
import type { jsPDF } from 'jspdf';
import type { Project, ViewId } from '../types';
import { useApp } from '../store/store';
import { buildPdf, type PdfOptions } from '../export/pdf';
import { slug } from '../lib/model';
import { Icon, Modal } from './ui';
import { CartoucheEditor } from './CartoucheEditor';
import { cartoucheOf } from '../export/cartouche';

export function ExportPdfDialog({ project, view, onClose }: { project: Project; view: ViewId; onClose: () => void }) {
  const display = useApp((s) => s.prefs.display);
  const [o, setO] = useState<PdfOptions>({
    format: 'a4',
    orientation: 'landscape',
    content: view === 'rack' ? 'active' : 'full',
    activeView: view,
    include: { flow: true, patch: true, racks: true, sources: true, patchlist: true, devices: true },
  });
  const prefs = useApp((s) => s.prefs);
  const cartouche = cartoucheOf(project, prefs.cartoucheTemplates, prefs.defaultCartoucheId);
  const [editCart, setEditCart] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState(0);
  const docRef = useRef<jsPDF | null>(null);
  const timer = useRef<number>();

  // aperçu régénéré (avec anti-rebond) à chaque changement d'option
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      setBusy(true);
      try {
        const doc = await buildPdf(project, o, display, cartouche);
        docRef.current = doc;
        setPages(doc.getNumberOfPages());
        const blobUrl = URL.createObjectURL(doc.output('blob'));
        setUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return blobUrl;
        });
      } catch (e) {
        console.error(e);
      } finally {
        setBusy(false);
      }
    }, 350);
    return () => window.clearTimeout(timer.current);
  }, [o, project, display, cartouche]);

  const set = <K extends keyof PdfOptions>(k: K, v: PdfOptions[K]) => setO((x) => ({ ...x, [k]: v }));
  const inc = (k: keyof PdfOptions['include'], v: boolean) => setO((x) => ({ ...x, include: { ...x.include, [k]: v } }));

  const save = () => {
    if (!docRef.current) return;
    docRef.current.save(`${slug(project.name || 'synoptique')}_ind-${slug(project.version || 'A')}_${project.date || new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const Seg = <T extends string>({ value, options, on }: { value: T; options: [T, string][]; on: (v: T) => void }) => (
    <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {options.map(([v, l]) => (
        <button key={v} className={`tab flex-1 ${value === v ? 'active' : ''}`} onClick={() => on(v)}>
          {l}
        </button>
      ))}
    </div>
  );
  const Check = ({ k, label }: { k: keyof PdfOptions['include']; label: string }) => (
    <label className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" className="accent-sky-600" checked={o.include[k]} disabled={o.content !== 'full'} onChange={(e) => inc(k, e.target.checked)} />
      {label}
    </label>
  );

  return (
    <Modal
      title="Exporter en PDF — Dossier technique"
      subtitle="Cadrage automatique complet, indépendant du zoom écran"
      onClose={onClose}
      size="full"
      footer={
        <>
          <span className="mr-auto text-[12px] text-slate-500">{busy ? 'Génération de l\'aperçu…' : `${pages} page(s) · ${o.format.toUpperCase()} ${o.orientation === 'landscape' ? 'paysage' : 'portrait'}`}</span>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn btn-primary" onClick={save} disabled={busy || !url}>
            <Icon name="download" size={15} /> Télécharger le PDF
          </button>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col lg:flex-row">
        <div className="w-full shrink-0 space-y-5 overflow-auto border-b border-slate-200 p-5 scroll-thin dark:border-slate-700 lg:w-[340px] lg:border-b-0 lg:border-r">
          <section className="space-y-2">
            <span className="label">Format & orientation</span>
            <Seg value={o.format} options={[['a4', 'A4'], ['a3', 'A3']]} on={(v) => set('format', v)} />
            <Seg value={o.orientation} options={[['landscape', 'Paysage'], ['portrait', 'Portrait']]} on={(v) => set('orientation', v)} />
          </section>
          <section className="space-y-2">
            <span className="label">Contenu</span>
            <Seg value={o.content} options={[['active', 'Vue active'], ['full', 'Dossier complet']]} on={(v) => set('content', v)} />
            {o.content === 'active' ? (
              <p className="text-[12px] text-slate-500">{view === 'rack' ? 'Baies : faces avant et arrière + bilan (U, puissance, poids).' : `Page unique : ${view === 'flow' ? 'Schéma visuel & flux' : 'Vue Patch E/S'}.`}</p>
            ) : (
              <div className="space-y-1.5 pt-1">
                <Check k="flow" label="Schéma visuel & flux" />
                <Check k="patch" label="Vue Patch E/S & blocs techniques" />
                <Check k="racks" label="Élévation des baies + bilan" />
                <Check k="sources" label="Nomenclature des sources" />
                <Check k="patchlist" label="Nomenclature transmissions / Patchlist E/S" />
                <Check k="devices" label="Liste du matériel" />
              </div>
            )}
          </section>
          <section className="space-y-2">
            <span className="label">Cartouche technique</span>
            <div className="rounded-lg border border-slate-200 p-2.5 text-[12px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
              <div className="font-semibold">{project.name}</div>
              <div>
                {[project.client, project.location].filter(Boolean).join(' — ') || 'Client non renseigné'} · indice {project.version || '-'} · {project.date || '-'}
              </div>
              <div className="text-slate-500">
                {cartouche.layout === 'band' ? 'Bandeau' : 'Bloc bas-droite'} · {cartouche.fields.length} cases{cartouche.logo || cartouche.clientLogo ? ' · logo' : ''}
                {cartouche.showRevisions && project.revisions?.length ? ' · indices' : ''}
              </div>
            </div>
            <button className="btn w-full" onClick={() => setEditCart(true)}>
              <Icon name="edit" size={15} /> Éditer le cartouche…
            </button>
          </section>
        </div>
        <div className="relative min-h-[300px] flex-1 bg-slate-200 dark:bg-slate-950">
          {url && <iframe title="Aperçu PDF" src={url + '#toolbar=0&navpanes=0&view=Fit'} className="h-full w-full" />}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-200/60 dark:bg-slate-950/60">
              <div className="rounded-lg bg-white px-4 py-2 text-sm shadow dark:bg-slate-800">Génération de l'aperçu…</div>
            </div>
          )}
        </div>
      </div>
      {editCart && <CartoucheEditor onClose={() => setEditCart(false)} />}
    </Modal>
  );
}
