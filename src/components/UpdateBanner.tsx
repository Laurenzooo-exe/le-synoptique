import { useState } from 'react';
import { flushSave } from '../store/store';
import { useUpdateAvailable, type UpdateProgress } from '../lib/updates';

const PHASE: Record<UpdateProgress['phase'], string> = { download: 'Téléchargement', verify: 'Vérification', install: 'Installation — redémarrage…' };

/** Bandeau de mise à jour. App Mac : installation automatique en un clic (projets conservés). */
export function UpdateBanner() {
  const next = useUpdateAvailable();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!next || dismissed === next.id) return null;

  const openPage = () => {
    if (!next.url) return;
    if (window.synoptiqueUpdater) window.synoptiqueUpdater.openPage(next.url);
    else window.open(next.url, '_blank');
  };

  const run = async () => {
    flushSave();
    if (next.kind === 'reload') return window.location.reload();
    if (next.kind === 'download' || !window.synoptiqueUpdater) return openPage();
    setError(null);
    setProgress({ phase: 'download', percent: 0 });
    const r = await window.synoptiqueUpdater.install(setProgress);
    if (r?.error) {
      setProgress(null);
      setError(r.error);
    }
  };

  const busy = !!progress && !error;
  const label = next.kind === 'reload' ? 'Mettre à jour' : next.kind === 'install' ? 'Installer et redémarrer' : 'Télécharger';
  return (
    <div className="fixed bottom-4 right-4 z-50 w-[380px] rounded-lg border border-sky-300 bg-white px-4 py-3 text-sm shadow-lg dark:border-sky-700 dark:bg-slate-800">
      <div className="font-semibold text-slate-800 dark:text-slate-100">{next.version ? `Synoptique ${next.version} est disponible` : 'Une nouvelle version de Synoptique est disponible'}</div>
      {next.archChange && <div className="mt-0.5 text-[12px] text-slate-500">La version Apple Silicon sera installée à la place de la version Intel.</div>}
      {next.kind === 'download' && next.reason && <div className="mt-0.5 text-[12px] text-amber-600">{next.reason}</div>}
      {busy ? (
        <div className="mt-2">
          <div className="text-[12px] text-slate-600 dark:text-slate-300">
            {PHASE[progress!.phase]}
            {progress!.phase === 'download' && progress!.percent != null && progress!.percent >= 0 ? ` — ${progress!.percent} %` : ''}
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${progress!.phase === 'download' ? Math.max(3, progress!.percent ?? 0) : 100}%` }} />
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-3">
          <button className="rounded-md bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-700" onClick={run}>
            {label}
          </button>
          <button className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-100" onClick={() => setDismissed(next.id)}>
            Plus tard
          </button>
        </div>
      )}
      {error && (
        <div className="mt-2 text-[12px] text-red-600">
          {error}{' '}
          {next.url && (
            <button className="underline" onClick={openPage}>
              Télécharger manuellement
            </button>
          )}
        </div>
      )}
    </div>
  );
}
