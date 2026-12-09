import { CartoucheEditor } from './CartoucheEditor';
import { useRef, useState } from 'react';
import type { Project, ViewId } from '../types';
import { addProject, currentProject, deleteProject, duplicateProject, resetExamples, selectProject, setPrefs, updateProject, useApp } from '../store/store';
import { Dropdown, Icon, MenuItem, Modal } from './ui';

export type ExportKind = 'pdf' | 'png' | 'svg' | 'json' | 'csv';

export function TopBar({
  view,
  setView,
  onOpenPatch,
  onOpenCatalog,
  onExport,
  onHome,
  toast,
}: {
  view: ViewId;
  setView: (v: ViewId) => void;
  onOpenPatch: () => void;
  onOpenCatalog: () => void;
  onExport: (k: ExportKind) => void;
  onHome: () => void;
  toast: (m: string) => void;
}) {
  const projects = useApp((s) => s.projects);
  const current = useApp((s) => currentProject(s));
  const dark = useApp((s) => s.prefs.dark);
  const [editMeta, setEditMeta] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Project;
      if (!Array.isArray(data.devices) || !Array.isArray(data.connections)) throw new Error('format');
      addProject({ ...data, sources: data.sources ?? [], annotations: data.annotations ?? [] });
      toast(`Projet « ${data.name} » importé`);
    } catch {
      toast('Fichier JSON de projet invalide');
    }
  };

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white/90 px-3 backdrop-blur dark:border-slate-800 dark:bg-[#0e141e]/90">
      <button className="flex min-w-0 items-center gap-2.5 rounded-lg text-left hover:opacity-80 lg:w-[260px]" onClick={onHome} title="Accueil">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 dark:bg-sky-500/15">
          <svg width="18" height="18" viewBox="0 0 32 32">
            <path d="M5 8h8v16H5zM19 8h8v6h-8zM19 18h8v6h-8z" fill="#38bdf8" />
            <path d="M13 12h3v-2h3M13 20h3v2h3" stroke="#38bdf8" strokeWidth="1.6" fill="none" />
          </svg>
        </div>
        <div className="hidden min-w-0 sm:block">
          <div className="text-[13.5px] font-bold leading-tight tracking-tight">Le Synoptique</div>
          <div className="text-[11px] leading-tight text-slate-500">Accueil · Broadcast · Live</div>
        </div>
      </button>

      <div className="flex flex-1 items-center justify-center gap-2">
        <Dropdown
          align="center"
          className="w-80"
          button={(open) => (
            <button className={`btn max-w-[280px] ${open ? 'ring-2 ring-sky-500/30' : ''}`} title="Sélecteur de projet / synoptique">
              <Icon name="folder" size={15} className="text-slate-400" />
              <span className="truncate font-semibold">{current.name}</span>
              <Icon name="chevron" size={14} className="text-slate-400" />
            </button>
          )}
        >
          {(close) => (
            <div>
              <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Synoptiques</div>
              <div className="max-h-64 overflow-auto scroll-thin">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      selectProject(p.id);
                      close();
                    }}
                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-slate-100 dark:hover:bg-slate-800 ${p.id === current.id ? 'font-semibold text-sky-600 dark:text-sky-400' : ''}`}
                  >
                    <span className="flex-1 truncate">{p.name}</span>
                    <span className="text-[11px] text-slate-400">{p.devices.length} éq.</span>
                  </button>
                ))}
              </div>
              <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
              <MenuItem icon="edit" onClick={() => (close(), setEditMeta(true))}>
                Propriétés du projet…
              </MenuItem>
              <MenuItem icon="plus" onClick={() => (close(), addProject())}>
                Nouveau synoptique vierge
              </MenuItem>
              <MenuItem icon="copy" onClick={() => (close(), duplicateProject())}>
                Dupliquer
              </MenuItem>
              <MenuItem icon="upload" onClick={() => (close(), fileRef.current?.click())}>
                Importer un projet JSON…
              </MenuItem>
              <MenuItem icon="refresh" onClick={() => (close(), resetExamples())}>
                Recharger les exemples
              </MenuItem>
              <MenuItem
                icon="trash"
                danger
                onClick={() => {
                  close();
                  if (confirm(`Supprimer le synoptique « ${current.name} » ?`)) deleteProject(current.id);
                }}
              >
                Supprimer ce synoptique
              </MenuItem>
            </div>
          )}
        </Dropdown>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />

        <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          <button className={`tab flex items-center gap-1.5 ${view === 'patch' ? 'active' : ''}`} onClick={() => setView('patch')} title="Vue Patch E/S & Blocs techniques">
            <Icon name="patch" size={15} />
            <span className="hidden md:inline">Patch E/S</span>
          </button>
          <button className={`tab flex items-center gap-1.5 ${view === 'flow' ? 'active' : ''}`} onClick={() => setView('flow')} title="Vue Schéma visuel & flux">
            <Icon name="flow" size={15} />
            <span className="hidden md:inline">Schéma & flux</span>
          </button>
          <button className={`tab flex items-center gap-1.5 ${view === 'rack' ? 'active' : ''}`} onClick={() => setView('rack')} title="Module Baies (élévation rack)">
            <Icon name="rack" size={15} />
            <span className="hidden md:inline">Baies</span>
          </button>
        </div>

        <button className="btn" onClick={onOpenPatch} title="Fenêtre Patch & Nomenclature">
          <Icon name="table" size={15} />
          <span className="hidden lg:inline">Patch & Nomenclature</span>
        </button>
        <button className="btn" onClick={onOpenCatalog} title="Éditeur de catalogue matériel">
          <Icon name="box" size={15} />
          <span className="hidden lg:inline">Catalogue</span>
        </button>
      </div>

      <div className="flex items-center justify-end gap-1.5 lg:w-[260px]">
        <button className="icon-btn" onClick={() => setPrefs({ dark: !dark })} title={dark ? 'Thème clair' : 'Thème sombre'}>
          <Icon name={dark ? 'sun' : 'moon'} />
        </button>
        <Dropdown
          align="right"
          button={() => (
            <button className="btn btn-primary">
              <Icon name="download" size={15} />
              Exporter
              <Icon name="chevron" size={14} />
            </button>
          )}
        >
          {(close) => (
            <div>
              <MenuItem icon="file" hint="A4/A3" onClick={() => (close(), onExport('pdf'))}>
                Exporter en PDF…
              </MenuItem>
              <MenuItem icon="download" hint="vue active" onClick={() => (close(), onExport('png'))}>
                Image PNG
              </MenuItem>
              <MenuItem icon="download" hint="vectoriel" onClick={() => (close(), onExport('svg'))}>
                Image SVG
              </MenuItem>
              <MenuItem icon="table" hint=".csv" onClick={() => (close(), onExport('csv'))}>
                Patchlist CSV
              </MenuItem>
              <MenuItem icon="file" hint="projet" onClick={() => (close(), onExport('json'))}>
                Projet JSON
              </MenuItem>
            </div>
          )}
        </Dropdown>
      </div>

      {editMeta && <ProjectMetaModal onClose={() => setEditMeta(false)} />}
    </header>
  );
}

export function ProjectMetaModal({ onClose }: { onClose: () => void }) {
  const p = useApp((s) => currentProject(s));
  const [editCart, setEditCart] = useState(false);
  const set = (k: keyof Project, v: string) => updateProject((x) => ({ ...x, [k]: v }));
  const fields: [keyof Project, string][] = [
    ['name', 'Titre du projet / synoptique'],
    ['client', 'Client / lieu'],
    ['location', 'Site / salle'],
    ['author', 'Auteur / technicien'],
    ['company', 'Société'],
    ['version', 'Version / indice'],
    ['date', 'Date'],
  ];
  return (
    <Modal
      title="Propriétés du projet"
      subtitle="Ces informations alimentent le cartouche des exports PDF"
      onClose={onClose}
      size="md"
      footer={
        <>
          <button className="btn mr-auto" onClick={() => setEditCart(true)}>
            <Icon name="edit" size={15} /> Éditer le cartouche…
          </button>
          <button className="btn btn-primary" onClick={onClose}>
            Terminé
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 p-5">
        {fields.map(([k, l]) => (
          <label key={k} className={k === 'name' ? 'col-span-2' : ''}>
            <span className="label">{l}</span>
            <input className="input" type={k === 'date' ? 'date' : 'text'} value={String(p[k] ?? '')} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
      </div>
      {editCart && <CartoucheEditor onClose={() => setEditCart(false)} />}
    </Modal>
  );
}
