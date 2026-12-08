// Côté interface : répond aux demandes du plugin Claude transmises par l'app Mac (electron/bridge.cjs).
// Le plugin peut lire le catalogue et les projets, AJOUTER un projet, une fiche au catalogue,
// ou des équipements au projet ouvert ; il ne peut ni modifier ni supprimer l'existant.
import type { Project } from '../types';
import { addProject, currentProject, selectProject, setCatalog, store, updateProject } from '../store/store';
import { validateCatalogItem, type CatalogItemInput } from './catalogItem';
import { addToProject, projectSummary, type AddSpec } from './projectSpec';
import { APP_VERSION } from './updates';

declare global {
  interface Window {
    synoptiqueBridge?: { onRequest(handler: (method: string, params: Record<string, unknown>) => unknown): void };
  }
}

export const OPEN_EVENT = 'synoptique:open-project';
/** Notification affichée dans l'app (toast) ; reveal = afficher l'éditeur sur le projet modifié */
export const NOTICE_EVENT = 'synoptique:notice';
const notice = (message: string, reveal = false) => window.dispatchEvent(new CustomEvent(NOTICE_EVENT, { detail: { message, reveal } }));

function validProject(p: unknown): p is Project {
  const x = p as Project;
  return !!x && typeof x.name === 'string' && Array.isArray(x.devices) && Array.isArray(x.connections);
}

export function installBridge() {
  const bridge = window.synoptiqueBridge;
  if (!bridge) return false;
  bridge.onRequest((method, params) => {
    const s = store.get();
    switch (method) {
      case 'ping':
      case 'focus':
        return { app: 'Synoptique', version: APP_VERSION, projects: s.projects.length, catalogItems: s.catalog.length };
      case 'get_catalog':
        return s.catalog;
      case 'list_projects':
        return s.projects.map((p) => ({ id: p.id, name: p.name, client: p.client, date: p.date, devices: p.devices.length, connections: p.connections.length, racks: p.racks?.length ?? 0 }));
      case 'import_project': {
        const p = params.project;
        if (!validProject(p)) throw new Error('Projet invalide');
        addProject({ ...p, sources: p.sources ?? [], annotations: p.annotations ?? [] });
        const created = store.get().projects[store.get().projects.length - 1];
        window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id: created.id, by: 'Claude' } }));
        return { id: created.id, name: created.name };
      }
      case 'open_project': {
        const id = String(params.id ?? '');
        if (!s.projects.some((p) => p.id === id)) throw new Error('Projet introuvable');
        selectProject(id);
        window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id } }));
        return { ok: true };
      }
      case 'add_catalog_item': {
        const { item, warnings } = validateCatalogItem(params.item as CatalogItemInput, s.catalog);
        setCatalog([...s.catalog, item]);
        notice(`Claude a ajouté au catalogue : ${item.brand} ${item.model}`);
        return { id: item.id, item, warnings };
      }
      case 'get_current_project': {
        const p = currentProject();
        if (!p) throw new Error('Aucun projet ouvert');
        return projectSummary(p);
      }
      case 'add_to_project': {
        const p = currentProject();
        if (!p) throw new Error('Aucun projet ouvert');
        if (params.projectId && params.projectId !== p.id) throw new Error(`Le projet ouvert a changé (${p.name}) : relire get_current_project`);
        const report = addToProject(p, params as unknown as AddSpec, s.catalog, s.prefs.display);
        if (!report.added.length && !report.connections.length) return { ...report, project: undefined };
        updateProject(() => report.project); // une seule étape d'historique : Ctrl+Z annule tout l'ajout
        notice(`Claude a ajouté ${report.added.length} équipement(s) et ${report.connections.length} liaison(s) — Ctrl+Z pour annuler`, true);
        const { project: _p, ...rest } = report;
        return { projectId: p.id, projectName: p.name, ...rest };
      }
      default:
        throw new Error(`Méthode inconnue : ${method}`);
    }
  });
  return true;
}
