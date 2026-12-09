import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Annotation, CatalogItem, Project, Selection, SignalTypeId, ViewId, Density } from './types';
import { currentProject, redo, undo, updateProject, useApp } from './store/store';
import { DiagramCanvas, type CanvasApi } from './views/DiagramCanvas';
import type { HoverTarget } from './views/Diagrams';
import { DARK, LIGHT } from './views/theme';
import { TopBar, type ExportKind } from './components/TopBar';
import { BottomToolbar, Legend } from './components/Toolbar';
import { Inspector } from './components/Inspector';
import { AddDeviceDialog } from './components/AddDeviceDialog';
import { PatchNomenclature } from './components/PatchNomenclature';
import { CatalogEditor } from './components/CatalogEditor';
import { ExportPdfDialog } from './components/ExportPdfDialog';
import { Icon, Toast } from './components/ui';
import { UpdateBanner } from './components/UpdateBanner';
import { HomePage, type ModuleTarget } from './components/HomePage';
import { RackDetails, RackSidebar } from './components/RackModule';
import { autoRack, placeDevice } from './lib/rack';
import { installBridge, NOTICE_EVENT, OPEN_EVENT } from './lib/bridge';
import { autoLayout } from './lib/layout';
import { rackUnits, download, effectiveStatus, devMap, findPort, instantiate, signalChain, slug, toCsv, uid } from './lib/model';
import { renderViewSvg, svgToPng } from './export/render';
import { sig, STATUS_LABEL } from './data/signals';

const LS_VIEW = 'synoptique.view.v1';

/** Remet en automatique les tracés manuels des vues données (après un ré-agencement des blocs). */
function clearRoutes(p: Project, views: ('patch' | 'flow')[]): Project {
  if (!p.connections.some((c) => c.route)) return p;
  return {
    ...p,
    connections: p.connections.map((c) => {
      if (!c.route) return c;
      const route = { ...c.route };
      for (const v of views) delete route[v];
      return { ...c, route: route.flow || route.patch ? route : undefined };
    }),
  };
}

export default function App() {
  const project = useApp((s) => currentProject(s));
  const prefs = useApp((s) => s.prefs);
  const theme = prefs.dark ? DARK : LIGHT;
  const [view, setViewState] = useState<ViewId>(() => (localStorage.getItem(LS_VIEW) as ViewId) || 'flow');
  const setView = (v: ViewId) => {
    setViewState(v);
    try {
      localStorage.setItem(LS_VIEW, v);
    } catch {
      /* ignore */
    }
  };
  // L'app s'ouvre sur la page d'accueil
  const [screen, setScreen] = useState<'home' | 'editor'>('home');
  const [activeRack, setActiveRack] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [hover, setHover] = useState<HoverTarget>(null);
  const [emph, setEmph] = useState<SignalTypeId | null>(null);
  const [hidden, setHidden] = useState<Set<SignalTypeId>>(new Set());
  const [tool, setTool] = useState<'select' | 'pan'>('select');
  const [zoom, setZoom] = useState(1);
  const [modal, setModal] = useState<null | 'add' | 'patch' | 'catalog' | 'pdf'>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const canvas = useRef<CanvasApi>(null);
  const toastTimer = useRef<number>();

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Plugin Claude : un projet créé ou demandé par Claude s'ouvre directement
  useEffect(() => {
    installBridge();
    const onOpen = (e: Event) => {
      const by = (e as CustomEvent<{ by?: string }>).detail?.by;
      setModal(null);
      setView('flow');
      setScreen('editor');
      setTimeout(() => canvas.current?.fit(), 80);
      if (by) toast('Projet créé par Claude — vérifiez le synoptique, le patch et les baies');
    };
    const onNotice = (e: Event) => {
      const { message, reveal } = (e as CustomEvent<{ message: string; reveal?: boolean }>).detail;
      if (reveal) {
        setModal(null);
        setScreen('editor');
        setTimeout(() => canvas.current?.fit(), 80);
      }
      toast(message);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener(NOTICE_EVENT, onNotice);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener(NOTICE_EVENT, onNotice);
    };
  }, [toast]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.dark);
  }, [prefs.dark]);

  useEffect(() => {
    setSelection(null);
    setHover(null);
  }, [project.id]);

  // chaîne de signal : survol d'un câble, sinon sélection
  const highlight = useMemo(() => {
    const t = hover?.kind === 'conn' ? hover : selection && (selection.kind === 'device' || selection.kind === 'conn') ? selection : null;
    if (!t) return null;
    return signalChain(project, t);
  }, [hover, selection, project]);

  const usedSignals = useMemo(() => [...new Set(project.connections.map((c) => c.signalType))], [project.connections]);

  const deleteSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'device') {
      updateProject((p) => ({
        ...p,
        devices: p.devices.filter((d) => d.id !== selection.id),
        connections: p.connections.filter((c) => c.from.deviceId !== selection.id && c.to.deviceId !== selection.id),
        sources: p.sources.filter((s) => s.deviceId !== selection.id),
      }));
    } else if (selection.kind === 'conn') {
      updateProject((p) => ({ ...p, connections: p.connections.filter((c) => c.id !== selection.id) }));
    } else if (selection.kind === 'rackitem') {
      updateProject((p) => ({ ...p, rackItems: (p.rackItems ?? []).filter((i) => i.id !== selection.id) }));
    } else {
      updateProject((p) => ({ ...p, annotations: p.annotations.filter((a) => a.id !== selection.id) }));
    }
    setSelection(null);
  }, [selection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || modal || screen === 'home') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      } else if (e.key === 'Escape') setSelection(null);
      else if (!mod && (e.key === '+' || e.key === '=')) canvas.current?.zoomIn();
      else if (!mod && e.key === '-') canvas.current?.zoomOut();
      else if (!mod && e.key.toLowerCase() === 'f') canvas.current?.fit();
      else if (!mod && e.key.toLowerCase() === 'v') setTool('select');
      else if (!mod && e.key.toLowerCase() === 'h') setTool('pan');
      else if (!mod && e.key.toLowerCase() === 'a') setModal('add');
      else if (!mod && e.key === '1') setView('patch');
      else if (!mod && e.key === '2') setView('flow');
      else if (!mod && e.key === '3') setView('rack');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelection, modal, screen]);

  const addDevice = (c: CatalogItem) => {
    const d = instantiate(c);
    const center = canvas.current?.center() ?? { x: 0, y: 0 };
    const n = project.devices.length % 6;
    const here = { x: Math.round((center.x - 120 + n * 24) / 8) * 8, y: Math.round((center.y - 80 + n * 24) / 8) * 8 };
    // position dans l'autre vue : sous la colonne des équipements de même rôle
    const otherKey = view === 'patch' ? 'flowPos' : 'patchPos';
    const same = project.devices.filter((x) => x.role === d.role);
    const ref = same.length ? same : project.devices;
    const ox = ref.length ? ref.reduce((s, x) => s + x[otherKey].x, 0) / ref.length : 0;
    const oy = ref.length ? Math.max(...ref.map((x) => x[otherKey].y)) + 320 : 0;
    d.patchPos = view === 'patch' ? here : { x: Math.round(ox), y: Math.round(oy) };
    d.flowPos = view === 'flow' ? here : { x: Math.round(ox), y: Math.round(oy) };
    // nom unique
    const base = c.model;
    const count = project.devices.filter((x) => x.catalogId === c.id).length;
    d.name = count ? `${base} ${count + 1}` : base;
    // module Baies : l'équipement rackable est placé directement dans la baie active
    updateProject((p) => {
      const next = { ...p, devices: [...p.devices, d] };
      return view === 'rack' && rackUnits(d) > 0 ? placeDevice(next, d.id, activeRack ?? undefined) : next;
    });
    setSelection({ kind: 'device', id: d.id });
    setModal(null);
    toast(`${c.brand} ${c.model} ajouté — glissez depuis un port (vue Patch) pour câbler`);
  };

  const autoRoute = () => {
    if (view === 'rack') {
      updateProject((p) => autoRack(p));
      setTimeout(() => canvas.current?.fit(), 30);
      return toast('Équipements rangés en baie par zone et par famille');
    }
    const manual = project.connections.filter((c) => c.route?.[view]).length;
    if (manual && !confirm(`${manual} liaison(s) ont un tracé modifié à la main dans cette vue.\nAuto-router replace les blocs et remet ces tracés en automatique (Ctrl+Z pour annuler).\n\nContinuer ?`)) return;
    updateProject((p) => clearRoutes(autoLayout(p, view, prefs.display), [view]));
    setTimeout(() => canvas.current?.fit(), 30);
    toast(manual ? `Blocs réalignés, ${manual} tracé(s) manuel(s) remis en automatique` : 'Blocs réalignés gauche → droite et câblage recalculé');
  };

  // Nouvelle densité : les deux schémas sont réorganisés avec le nouvel espacement (annulable).
  const applyDensity = (density: Density) => {
    const display = { ...prefs.display, density };
    updateProject((p) => clearRoutes(autoLayout(autoLayout(p, 'patch', display), 'flow', display), ['patch', 'flow']));
    setTimeout(() => canvas.current?.fit(), 30);
    toast(`Densité « ${density === 'compact' ? 'Compact' : density === 'normal' ? 'Normal' : 'Aéré'} » appliquée — Ctrl+Z pour annuler`);
  };

  const addAnnotation = (kind: Annotation['kind']) => {
    const c = canvas.current?.center() ?? { x: 0, y: 0 };
    const a: Annotation =
      kind === 'zone'
        ? { id: uid('ann'), kind, view, text: 'Nouvelle zone', color: '#0ea5e9', x: Math.round(c.x - 260), y: Math.round(c.y - 160), w: 520, h: 320 }
        : { id: uid('ann'), kind, view, text: 'Annotation\nDouble info technique…', color: '#eab308', x: Math.round(c.x - 100), y: Math.round(c.y - 30), w: 220, h: 60 };
    updateProject((p) => ({ ...p, annotations: [...p.annotations, a] }));
    setSelection({ kind: 'annotation', id: a.id });
  };

  const doExport = async (k: ExportKind) => {
    const base = slug(project.name) || 'synoptique';
    if (k === 'pdf') return setModal('pdf');
    if (k === 'json') return download(`${base}.json`, JSON.stringify(project, null, 2), 'application/json');
    if (k === 'csv') {
      const devs = devMap(project);
      const rows: string[][] = [['Réf.', 'Équipement source', 'Port OUT', 'Équipement destination', 'Port IN', 'Support', 'Signal', 'Zone / Chemin', 'État', 'Notes']];
      for (const c of [...project.connections].sort((a, b) => a.ref.localeCompare(b.ref, 'fr', { numeric: true }))) {
        const A = devs.get(c.from.deviceId);
        const B = devs.get(c.to.deviceId);
        rows.push([c.ref, A?.name ?? '', findPort(A, c.from.portId)?.label ?? '', B?.name ?? '', findPort(B, c.to.portId)?.label ?? '', c.medium, sig(c.signalType).label, c.zone, STATUS_LABEL[effectiveStatus(c, devs)], c.notes]);
      }
      return download(`${base}-patchlist.csv`, toCsv(rows), 'text/csv;charset=utf-8');
    }
    const r = renderViewSvg(project, view, prefs.display, LIGHT, hidden);
    if (k === 'svg') return download(`${base}-${view}.svg`, r.svg, 'image/svg+xml');
    const png = await svgToPng(r, 2, LIGHT.bg);
    const a = document.createElement('a');
    a.href = png.dataUrl;
    a.download = `${base}-${view}.png`;
    a.click();
  };

  const locate = (kind: 'device' | 'conn', id: string) => {
    setModal(null);
    setSelection({ kind, id });
    const devId = kind === 'device' ? id : project.connections.find((c) => c.id === id)?.from.deviceId;
    const d = project.devices.find((x) => x.id === devId);
    if (d) {
      const p = view === 'patch' ? d.patchPos : d.flowPos;
      setTimeout(() => canvas.current?.focus({ x: p.x + 120, y: p.y + 80 }), 30);
    }
  };

  const alerts = useMemo(() => {
    const devs = devMap(project);
    return project.connections.filter((c) => effectiveStatus(c, devs) === 'alert').length;
  }, [project]);

  const openModule = (t: ModuleTarget) => {
    setView(t.view);
    setModal(t.modal ?? null);
    setScreen('editor');
    setTimeout(() => canvas.current?.fit(), 60);
  };

  if (screen === 'home')
    return (
      <>
        <HomePage onOpen={openModule} toast={toast} />
        <Toast msg={toastMsg} />
        <UpdateBanner />
      </>
    );

  return (
    <div className="flex h-full flex-col">
      <TopBar
        view={view}
        setView={setView}
        onOpenPatch={() => setModal('patch')}
        onOpenCatalog={() => setModal('catalog')}
        onExport={doExport}
        onHome={() => {
          setModal(null);
          setScreen('home');
        }}
        toast={toast}
      />
      <div className="flex min-h-0 flex-1">
      {view === 'rack' && (
        <RackSidebar project={project} activeRack={activeRack} setActiveRack={setActiveRack} setSelection={setSelection} toast={toast} onExportPdf={() => setModal('pdf')} />
      )}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <DiagramCanvas
          ref={canvas}
          view={view}
          project={project}
          theme={theme}
          display={prefs.display}
          selection={selection}
          setSelection={setSelection}
          setHover={setHover}
          highlight={highlight}
          emphasizeSignal={emph}
          hidden={hidden}
          tool={tool}
          toast={toast}
          onZoom={setZoom}
          onDeviceDouble={(id) => setSelection({ kind: 'device', id })}
        />

        {/* titre de vue */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <div className="panel pointer-events-auto px-3 py-1.5">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{view === 'patch' ? 'Vue Patch E/S & blocs techniques' : view === 'flow' ? 'Schéma visuel & flux' : `Baies — face ${prefs.display.rackFace === 'rear' ? 'arrière' : 'avant'}`}</div>
            <div className="text-[12px] text-slate-600 dark:text-slate-300">
              {project.devices.length} équipements · {project.connections.length} liaisons · {project.sources.length} sources
            </div>
          </div>
          {alerts > 0 && (
            <button className="panel pointer-events-auto flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-red-600 dark:text-red-400" onClick={() => setModal('patch')}>
              <Icon name="alert" size={15} /> {alerts} alerte{alerts > 1 ? 's' : ''} compatibilité
            </button>
          )}
        </div>
        {view === 'patch' && project.devices.length > 0 && (
          <div className="pointer-events-none absolute right-3 top-3 hidden text-right text-[11.5px] text-slate-400 xl:block">Glissez d'un port à un autre pour câbler · clic sur un câble = chaîne de signal</div>
        )}

        {project.devices.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="panel pointer-events-auto max-w-sm p-6 text-center">
              <div className="mb-1 text-base font-semibold">Synoptique vide</div>
              <p className="mb-4 text-sm text-slate-500">Ajoutez des équipements depuis le catalogue broadcast / AV, puis câblez-les par glisser-déposer entre ports.</p>
              <button className="btn btn-primary" onClick={() => setModal('add')}>
                <Icon name="plus" size={15} /> Ajouter un équipement
              </button>
            </div>
          </div>
        )}

        {/* inspecteur */}
        <div className="pointer-events-none absolute bottom-28 right-3 top-3 flex flex-col justify-start">
          {view !== 'rack' && <Inspector project={project} selection={selection} setSelection={setSelection} onClose={() => setSelection(null)} view={view} />}
        </div>

        {/* bas : barre d'outils + légende */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 px-3 pb-3">
          <BottomToolbar
            tool={tool}
            setTool={setTool}
            zoom={zoom}
            onZoomIn={() => canvas.current?.zoomIn()}
            onZoomOut={() => canvas.current?.zoomOut()}
            onFit={() => canvas.current?.fit()}
            onUndo={undo}
            onRedo={redo}
            onAddDevice={() => setModal('add')}
            onAutoRoute={autoRoute}
            onAddZone={() => addAnnotation('zone')}
            onAddNote={() => addAnnotation('note')}
            onDensity={applyDensity}
          />
          {view !== 'rack' && usedSignals.length > 0 && (
            <Legend
              used={usedSignals}
              hidden={hidden}
              toggle={(s) =>
                setHidden((h) => {
                  const n = new Set(h);
                  if (n.has(s)) n.delete(s);
                  else n.add(s);
                  return n;
                })
              }
              setEmph={setEmph}
              showAll={() => setHidden(new Set())}
            />
          )}
        </div>
      </main>
      {view === 'rack' && <RackDetails project={project} selection={selection} setSelection={setSelection} activeRack={activeRack} />}
      </div>

      {modal === 'add' && <AddDeviceDialog onClose={() => setModal(null)} onPick={addDevice} />}
      {modal === 'patch' && <PatchNomenclature project={project} onClose={() => setModal(null)} toast={toast} onLocate={locate} />}
      {modal === 'catalog' && <CatalogEditor onClose={() => setModal(null)} toast={toast} />}
      {modal === 'pdf' && <ExportPdfDialog project={project} view={view} onClose={() => setModal(null)} />}
      <Toast msg={toastMsg} />
      <UpdateBanner />
    </div>
  );
}
