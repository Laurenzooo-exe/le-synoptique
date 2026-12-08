// Page d'accueil : projets, modèles, accès aux modules, version.
import { useMemo, useRef } from 'react';
import type { Project, ViewId } from '../types';
import { addProject, deleteProject, selectProject, setPrefs, useApp } from '../store/store';
import { buildSampleProjects } from '../data/sampleProjects';
import { renderViewSvg } from '../export/render';
import { LIGHT } from '../views/theme';
import { download, slug } from '../lib/model';
import { racksOf } from '../lib/rack';
import { APP_VERSION, IS_DESKTOP } from '../lib/updates';
import { Icon } from './ui';

export type ModuleTarget = { view: ViewId; modal?: 'patch' | 'catalog' };

const MODULES: { id: string; title: string; text: string; icon: string; target: ModuleTarget; color: string }[] = [
  { id: 'flow', title: 'Synoptique', text: 'Schéma visuel & flux, Patch E/S, câblage automatique', icon: 'flow', target: { view: 'flow' }, color: 'text-sky-500 bg-sky-500/10' },
  { id: 'rack', title: 'Baies', text: 'Élévation des baies 19″, faces avant / arrière, accessoires', icon: 'rack', target: { view: 'rack' }, color: 'text-violet-500 bg-violet-500/10' },
  { id: 'patch', title: 'Patch & Nomenclature', text: 'Sources, liaisons, câbles et repérage', icon: 'table', target: { view: 'flow', modal: 'patch' }, color: 'text-emerald-500 bg-emerald-500/10' },
  { id: 'catalog', title: 'Catalogue matériel', text: 'Équipements broadcast / AV et leurs ports', icon: 'box', target: { view: 'flow', modal: 'catalog' }, color: 'text-amber-500 bg-amber-500/10' },
];

function Thumbnail({ project }: { project: Project }) {
  const display = useApp((s) => s.prefs.display);
  const src = useMemo(() => {
    if (!project.devices.length) return null;
    try {
      const r = renderViewSvg(project, 'flow', { ...display, showPortLabels: false, showLabels: false }, LIGHT);
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(r.svg)}`;
    } catch {
      return null;
    }
  }, [project, display]);
  return (
    <div className="flex h-36 items-center justify-center overflow-hidden rounded-t-xl border-b border-slate-200 bg-[#f6f8fb] dark:border-slate-800">
      {src ? <img src={src} alt="" className="h-full w-full object-contain p-2" draggable={false} /> : <span className="text-[12px] text-slate-400">Synoptique vide</span>}
    </div>
  );
}

export function HomePage({ onOpen, toast }: { onOpen: (t: ModuleTarget) => void; toast: (m: string) => void }) {
  const projects = useApp((s) => s.projects);
  const currentId = useApp((s) => s.currentId);
  const catalog = useApp((s) => s.catalog);
  const prefs = useApp((s) => s.prefs);
  const fileRef = useRef<HTMLInputElement>(null);
  const templates = useMemo(() => buildSampleProjects(catalog, prefs.display), [catalog, prefs.display]);

  const open = (id: string, t: ModuleTarget = { view: 'flow' }) => {
    selectProject(id);
    onOpen(t);
  };

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Project;
      if (!Array.isArray(data.devices) || !Array.isArray(data.connections)) throw new Error('format');
      addProject({ ...data, sources: data.sources ?? [], annotations: data.annotations ?? [] });
      toast(`Projet « ${data.name} » importé`);
      onOpen({ view: 'flow' });
    } catch {
      toast('Fichier JSON de projet invalide');
    }
  };

  const sorted = [...projects].sort((a, b) => (a.id === currentId ? -1 : b.id === currentId ? 1 : 0));

  return (
    <div className="h-full overflow-auto scroll-thin bg-slate-50 dark:bg-[#0b1019]">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-[#0e141e]/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-6">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 dark:bg-sky-500/15">
            <svg width="18" height="18" viewBox="0 0 32 32">
              <path d="M5 8h8v16H5zM19 8h8v6h-8zM19 18h8v6h-8z" fill="#38bdf8" />
              <path d="M13 12h3v-2h3M13 20h3v2h3" stroke="#38bdf8" strokeWidth="1.6" fill="none" />
            </svg>
          </div>
          <div className="flex-1">
            <div className="text-[14px] font-bold leading-tight">Le Synoptique</div>
            <div className="text-[11px] text-slate-500">Broadcast · Live · Intégration</div>
          </div>
          <span className="text-[11.5px] text-slate-400">
            v{APP_VERSION}
            {IS_DESKTOP ? ' · macOS' : ''}
          </span>
          <button className="icon-btn" onClick={() => setPrefs({ dark: !prefs.dark })} title={prefs.dark ? 'Thème clair' : 'Thème sombre'}>
            <Icon name={prefs.dark ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 pb-16 pt-8">
        {/* démarrer */}
        <h1 className="text-2xl font-bold tracking-tight">Bienvenue</h1>
        <p className="mt-1 text-sm text-slate-500">Créez ou ouvrez un synoptique audiovisuel : schéma de flux, patch, baies et dossier technique PDF.</p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button className="panel flex items-center gap-3 p-4 text-left hover:ring-2 hover:ring-sky-500/30" onClick={() => (addProject(), onOpen({ view: 'flow' }))}>
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-600 text-white">
              <Icon name="plus" />
            </span>
            <span>
              <span className="block text-[13.5px] font-semibold">Nouveau projet</span>
              <span className="block text-[12px] text-slate-500">Synoptique vierge</span>
            </span>
          </button>
          {templates.map((t) => (
            <button
              key={t.name}
              className="panel flex items-center gap-3 p-4 text-left hover:ring-2 hover:ring-sky-500/30"
              onClick={() => {
                addProject({ ...t, name: `${t.name} (modèle)` });
                onOpen({ view: 'flow' });
                toast(`Projet créé depuis le modèle « ${t.name} »`);
              }}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
                <Icon name="copy" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-semibold">Modèle : {t.name}</span>
                <span className="block text-[12px] text-slate-500">
                  {t.devices.length} équipements · {t.connections.length} liaisons
                </span>
              </span>
            </button>
          ))}
          <button className="panel flex items-center gap-3 p-4 text-left hover:ring-2 hover:ring-sky-500/30" onClick={() => fileRef.current?.click()}>
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
              <Icon name="upload" />
            </span>
            <span>
              <span className="block text-[13.5px] font-semibold">Importer</span>
              <span className="block text-[12px] text-slate-500">Projet JSON</span>
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              if (e.target.files?.[0]) importJson(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </div>

        {/* modules */}
        <h2 className="mt-10 text-[12px] font-semibold uppercase tracking-wider text-slate-400">Modules — projet en cours</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map((m) => (
            <button key={m.id} className="panel p-4 text-left hover:ring-2 hover:ring-sky-500/30" onClick={() => onOpen(m.target)}>
              <span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg ${m.color}`}>
                <Icon name={m.icon} size={20} />
              </span>
              <span className="block text-[14px] font-semibold">{m.title}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">{m.text}</span>
            </button>
          ))}
        </div>

        {/* projets */}
        <h2 className="mt-10 text-[12px] font-semibold uppercase tracking-wider text-slate-400">Mes projets ({projects.length})</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((p) => {
            const racks = racksOf(p);
            return (
              <div key={p.id} className={`panel group flex flex-col overflow-hidden ${p.id === currentId ? 'ring-2 ring-sky-500/40' : ''}`}>
                <button onClick={() => open(p.id)} title="Ouvrir le synoptique">
                  <Thumbnail project={p} />
                </button>
                <div className="flex flex-1 flex-col p-3.5">
                  <div className="flex items-start gap-2">
                    <button className="min-w-0 flex-1 text-left" onClick={() => open(p.id)}>
                      <div className="truncate text-[14px] font-semibold">{p.name}</div>
                      <div className="truncate text-[12px] text-slate-500">{[p.client, p.location].filter(Boolean).join(' · ') || 'Sans client'}</div>
                    </button>
                    {p.id === currentId && <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-600 dark:text-sky-400">En cours</span>}
                  </div>
                  <div className="mt-2 text-[11.5px] text-slate-400">
                    {p.devices.length} équipements · {p.connections.length} liaisons · {racks.length} baie{racks.length > 1 ? 's' : ''} · rév. {p.version || '—'} · {p.date}
                  </div>
                  <div className="mt-3 flex items-center gap-1.5">
                    <button className="btn btn-primary h-8 flex-1" onClick={() => open(p.id)}>
                      <Icon name="flow" size={14} /> Synoptique
                    </button>
                    <button className="btn h-8 flex-1" onClick={() => open(p.id, { view: 'rack' })}>
                      <Icon name="rack" size={14} /> Baies
                    </button>
                    <button className="icon-btn" title="Dupliquer" onClick={() => addProject({ ...JSON.parse(JSON.stringify(p)), name: `${p.name} (copie)` })}>
                      <Icon name="copy" size={15} />
                    </button>
                    <button className="icon-btn" title="Exporter en JSON" onClick={() => download(`${slug(p.name) || 'synoptique'}.json`, JSON.stringify(p, null, 2), 'application/json')}>
                      <Icon name="download" size={15} />
                    </button>
                    <button
                      className="icon-btn text-red-500"
                      title="Supprimer"
                      onClick={() => {
                        if (confirm(`Supprimer définitivement le projet « ${p.name} » ? Pensez à l'exporter en JSON avant.`)) deleteProject(p.id);
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p className="mt-10 text-center text-[11.5px] text-slate-400">
          Les projets sont enregistrés sur cet appareil{IS_DESKTOP ? '' : ', dans ce navigateur'}. Exportez-les en JSON pour les sauvegarder ou les partager.
        </p>
      </div>
    </div>
  );
}
