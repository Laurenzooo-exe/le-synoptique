// Détection de mise à jour.
//  - Web : compare le build chargé au version.json publié → rechargement.
//  - Bureau (DMG) : compare la version de l'app à la dernière release GitHub → téléchargement.
import { useEffect, useState } from 'react';

declare const __BUILD_ID__: string;
declare const __BUILD_DATE__: string;
declare const __APP_VERSION__: string;
declare const __DESKTOP__: boolean;
declare const __UPDATE_REPO__: string;

export const BUILD_ID = __BUILD_ID__;
export const BUILD_DATE = __BUILD_DATE__;
export const APP_VERSION = __APP_VERSION__;
export const IS_DESKTOP = __DESKTOP__;

const CHECK_EVERY = 5 * 60 * 1000;
const CHECK_EVERY_DESKTOP = 6 * 60 * 60 * 1000;

export interface UpdateInfo {
  id: string;
  /** Web : recharger la page. Bureau : installer automatiquement, sinon ouvrir la page de téléchargement. */
  kind: 'reload' | 'download' | 'install';
  version?: string;
  url?: string;
  /** Raison pour laquelle l'installation automatique est impossible */
  reason?: string;
  /** Passage de la version Intel à la version Apple Silicon */
  archChange?: boolean;
}

export interface UpdateProgress {
  phase: 'download' | 'verify' | 'install';
  percent?: number;
}

interface DesktopCheck {
  error?: string;
  version: string;
  newer: boolean;
  url: string;
  archChange: boolean;
  asset: { name: string } | null;
  selfInstall: { ok: boolean; reason?: string };
}

declare global {
  interface Window {
    synoptiqueUpdater?: {
      check(): Promise<DesktopCheck>;
      install(onProgress: (p: UpdateProgress) => void): Promise<{ ok?: boolean; error?: string }>;
      openPage(url: string): Promise<void>;
    };
  }
}

/** Compare deux versions « x.y.z » ; > 0 si a est plus récente que b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

async function checkWeb(): Promise<UpdateInfo | null> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = (await r.json()) as { id?: string; version?: string };
    return j.id && j.id !== BUILD_ID ? { id: j.id, kind: 'reload', version: j.version } : null;
  } catch {
    return null;
  }
}

async function checkDesktop(): Promise<UpdateInfo | null> {
  const up = window.synoptiqueUpdater;
  if (up) {
    const r = await up.check().catch(() => null);
    if (!r || r.error || !r.newer) return null;
    const auto = r.selfInstall.ok && !!r.asset;
    return { id: r.version, kind: auto ? 'install' : 'download', version: r.version, url: r.url, archChange: r.archChange, reason: auto ? undefined : r.selfInstall.reason };
  }
  if (!__UPDATE_REPO__) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${__UPDATE_REPO__}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const j = (await r.json()) as { tag_name?: string; html_url?: string };
    if (!j.tag_name || compareVersions(j.tag_name, APP_VERSION) <= 0) return null;
    return { id: j.tag_name, kind: 'download', version: j.tag_name.replace(/^v/i, ''), url: j.html_url };
  } catch {
    return null;
  }
}

/** Renvoie la mise à jour disponible (null sinon). */
export function useUpdateAvailable(): UpdateInfo | null {
  const [next, setNext] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) return; // rien à comparer en développement
    let alive = true;
    const check = async () => {
      const u = await (IS_DESKTOP ? checkDesktop() : checkWeb());
      if (alive && u) setNext(u);
    };
    check();
    const t = window.setInterval(check, IS_DESKTOP ? CHECK_EVERY_DESKTOP : CHECK_EVERY);
    const onVis = () => !IS_DESKTOP && document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return next;
}
