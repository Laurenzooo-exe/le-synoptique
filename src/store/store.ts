// Store global minimaliste : projets + catalogue + historique (undo/redo) + persistance localStorage
import { useSyncExternalStore } from 'react';
import type { CartoucheTemplate, CatalogItem, DisplayOptions, Project } from '../types';
import { CATALOG_VERSION, DEFAULT_CATALOG } from '../data/broadcastCatalog';
import { buildSampleProjects } from '../data/sampleProjects';
import { uid } from '../lib/model';
import { autoLayout } from '../lib/layout';

const LS_PROJECTS = 'synoptique.projects.v1';
const LS_CURRENT = 'synoptique.current.v1';
const LS_CATALOG = 'synoptique.catalog.v1';
const LS_PREFS = 'synoptique.prefs.v1';

export const DEFAULT_DISPLAY: DisplayOptions = {
  showLabels: true,
  showFreePorts: true,
  showPortLabels: true,
  density: 'normal',
  rackFace: 'front',
  crossingStyle: 'hop',
  showGrid: true,
  snap: true,
};

export interface Prefs {
  dark: boolean;
  display: DisplayOptions;
  /** Modèles de cartouche enregistrés et modèle utilisé par défaut */
  cartoucheTemplates?: CartoucheTemplate[];
  defaultCartoucheId?: string;
}

export interface AppState {
  projects: Project[];
  currentId: string;
  catalog: CatalogItem[];
  catalogCustomized: boolean;
  past: Project[];
  future: Project[];
  prefs: Prefs;
}

function load<T>(key: string): T | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function init(): AppState {
  const savedCat = load<{ version: number; items: CatalogItem[] }>(LS_CATALOG);
  const catalog = savedCat?.items?.length ? savedCat.items : DEFAULT_CATALOG;
  const savedPrefs = load<Prefs>(LS_PREFS);
  const prefs = { dark: false, display: DEFAULT_DISPLAY, ...(savedPrefs ?? {}) };
  prefs.display = { ...DEFAULT_DISPLAY, ...prefs.display };
  let projects = load<Project[]>(LS_PROJECTS) ?? [];
  // Anciens projets : hauteur en U et format repris du catalogue (module Baies)
  const byCat = new Map(catalog.map((c) => [c.id, c]));
  projects = projects.map((p) => ({
    ...p,
    devices: p.devices.map((d) => {
      if (d.formFactor !== undefined) return d;
      const c = byCat.get(d.catalogId);
      return c ? { ...d, uHeight: c.uHeight, formFactor: c.formFactor, rack: d.rack ?? null } : d;
    }),
  }));
  // Passage à la densité « Normal » (plus aérée) : les projets enregistrés avant sont réorganisés une fois.
  if (savedPrefs && !savedPrefs.display?.density && projects.length) {
    projects = projects.map((p) => autoLayout(autoLayout(p, 'patch', prefs.display), 'flow', prefs.display));
  }
  if (!projects.length) projects = buildSampleProjects(catalog, prefs.display);
  const cur = load<string>(LS_CURRENT);
  return {
    projects,
    currentId: projects.find((p) => p.id === cur)?.id ?? projects[0].id,
    catalog,
    catalogCustomized: !!savedCat,
    past: [],
    future: [],
    prefs,
  };
}

let state: AppState = init();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function saveNow() {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    localStorage.setItem(LS_PROJECTS, JSON.stringify(state.projects));
    localStorage.setItem(LS_CURRENT, JSON.stringify(state.currentId));
    localStorage.setItem(LS_PREFS, JSON.stringify(state.prefs));
    if (state.catalogCustomized) localStorage.setItem(LS_CATALOG, JSON.stringify({ version: CATALOG_VERSION, items: state.catalog }));
    else localStorage.removeItem(LS_CATALOG);
  } catch (e) {
    console.warn('Sauvegarde impossible', e);
  }
}

function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 300);
}

/** Écrit immédiatement la sauvegarde en attente (avant un rechargement de page). */
export function flushSave() {
  if (saveTimer !== undefined) saveNow();
}
window.addEventListener('beforeunload', flushSave);

function set(next: Partial<AppState>) {
  state = { ...state, ...next };
  persist();
  listeners.forEach((l) => l());
}

export const store = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(state));
}

export const currentProject = (s: AppState = state) => s.projects.find((p) => p.id === s.currentId) ?? s.projects[0];

// ───────── Actions projet
const HISTORY_MAX = 80;

/** Modifie le projet courant. history=false pour les mises à jour continues (glisser). */
export function updateProject(fn: (p: Project) => Project, opts: { history?: boolean } = {}) {
  const cur = currentProject();
  const next = fn(cur);
  if (next === cur) return;
  const history = opts.history ?? true;
  set({
    projects: state.projects.map((p) => (p.id === cur.id ? next : p)),
    past: history ? [...state.past.slice(-HISTORY_MAX), cur] : state.past,
    future: history ? [] : state.future,
  });
}

/** Mémorise un point d'annulation (début d'un glisser). */
export function checkpoint() {
  const cur = currentProject();
  set({ past: [...state.past.slice(-HISTORY_MAX), cur], future: [] });
}

export function undo() {
  const prev = state.past[state.past.length - 1];
  if (!prev) return;
  const cur = currentProject();
  set({
    projects: state.projects.map((p) => (p.id === cur.id ? prev : p)),
    past: state.past.slice(0, -1),
    future: [cur, ...state.future],
  });
}

export function redo() {
  const nxt = state.future[0];
  if (!nxt) return;
  const cur = currentProject();
  set({
    projects: state.projects.map((p) => (p.id === cur.id ? nxt : p)),
    past: [...state.past, cur],
    future: state.future.slice(1),
  });
}

export function selectProject(id: string) {
  set({ currentId: id, past: [], future: [] });
}

export function addProject(p?: Partial<Project>) {
  const proj: Project = {
    id: uid('prj'),
    name: 'Nouveau synoptique',
    client: '',
    location: '',
    author: '',
    version: 'A',
    date: new Date().toISOString().slice(0, 10),
    devices: [],
    connections: [],
    sources: [],
    annotations: [],
    ...p,
  };
  proj.id = uid('prj');
  set({ projects: [...state.projects, proj], currentId: proj.id, past: [], future: [] });
}

export function duplicateProject() {
  const cur = currentProject();
  addProject({ ...JSON.parse(JSON.stringify(cur)), name: `${cur.name} (copie)` });
}

export function deleteProject(id: string) {
  const rest = state.projects.filter((p) => p.id !== id);
  if (!rest.length) {
    const fresh = buildSampleProjects(state.catalog, state.prefs.display);
    set({ projects: fresh, currentId: fresh[0].id, past: [], future: [] });
    return;
  }
  set({ projects: rest, currentId: state.currentId === id ? rest[0].id : state.currentId, past: [], future: [] });
}

export function resetExamples() {
  const fresh = buildSampleProjects(state.catalog, state.prefs.display);
  set({ projects: [...state.projects, ...fresh], currentId: fresh[0].id, past: [], future: [] });
}

// ───────── Catalogue
export function setCatalog(items: CatalogItem[]) {
  set({ catalog: items, catalogCustomized: true });
}

export function resetCatalog() {
  set({ catalog: DEFAULT_CATALOG, catalogCustomized: false });
}

// ───────── Préférences
export function setPrefs(p: Partial<Prefs>) {
  set({ prefs: { ...state.prefs, ...p } });
}

export function setDisplay(d: Partial<DisplayOptions>) {
  set({ prefs: { ...state.prefs, display: { ...state.prefs.display, ...d } } });
}
