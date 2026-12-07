import { useState } from 'react';
import { flushSave } from '../store/store';
import { useUpdateAvailable } from '../lib/updates';

/** Bandeau discret proposant la nouvelle version (les projets sont sauvegardés avant). */
export function UpdateBanner() {
  const next = useUpdateAvailable();
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!next || dismissed === next.id) return null;
  const download = next.kind === 'download';
  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border border-sky-300 bg-white px-4 py-3 text-sm shadow-lg dark:border-sky-700 dark:bg-slate-800">
      <span className="text-slate-700 dark:text-slate-200">
        {download ? `Synoptique ${next.version} est disponible.` : 'Une nouvelle version de Synoptique est disponible.'}
      </span>
      <button
        className="rounded-md bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-700"
        onClick={() => {
          flushSave();
          if (download && next.url) window.open(next.url, '_blank');
          else window.location.reload();
        }}
      >
        {download ? 'Télécharger' : 'Mettre à jour'}
      </button>
      <button className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-100" onClick={() => setDismissed(next.id)}>
        Plus tard
      </button>
    </div>
  );
}
