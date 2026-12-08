// Côté interface : répond aux demandes du plugin Claude transmises par l'app Mac (electron/bridge.cjs).
// Le plugin peut lire le catalogue et les projets, et AJOUTER un projet ; il ne peut ni modifier ni supprimer l'existant.
import type { Project } from '../types';
import { addProject, selectProject, store } from '../store/store';
import { APP_VERSION } from './updates';

declare global {
  interface Window {
    synoptiqueBridge?: { onRequest(handler: (method: string, params: Record<string, unknown>) => unknown): void };
  }
}

export const OPEN_EVENT = 'synoptique:open-project';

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
      default:
        throw new Error(`Méthode inconnue : ${method}`);
    }
  });
  return true;
}
