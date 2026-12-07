import { useMemo, useState } from 'react';
import type { CatalogItem } from '../types';
import { useApp } from '../store/store';
import { Icon, Modal } from './ui';
import { DeviceIcon } from '../views/icons';
import { LIGHT } from '../views/theme';
import { defaultRole } from '../lib/model';

export function AddDeviceDialog({ onClose, onPick }: { onClose: () => void; onPick: (c: CatalogItem) => void }) {
  const catalog = useApp((s) => s.catalog);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Toutes');
  const cats = useMemo(() => ['Toutes', ...[...new Set(catalog.map((c) => c.category))].sort()], [catalog]);
  const list = catalog.filter((c) => {
    if (cat !== 'Toutes' && c.category !== cat) return false;
    const s = `${c.brand} ${c.model} ${c.category} ${c.subcategory} ${c.description}`.toLowerCase();
    return q
      .toLowerCase()
      .split(/\s+/)
      .every((w) => s.includes(w));
  });
  return (
    <Modal title="Ajouter un équipement" subtitle={`${catalog.length} références dans le catalogue — cliquez pour ajouter au synoptique`} onClose={onClose} size="xl">
      <div className="flex h-[70vh] min-h-0">
        <div className="w-52 shrink-0 overflow-auto border-r border-slate-200 p-2 scroll-thin dark:border-slate-700">
          {cats.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-[13px] ${cat === c ? 'bg-sky-50 font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
              {c}
              <span className="float-right text-[11px] text-slate-400">{c === 'Toutes' ? catalog.length : catalog.filter((x) => x.category === c).length}</span>
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-slate-200 p-3 dark:border-slate-700">
            <div className="relative">
              <Icon name="search" size={15} className="absolute left-2.5 top-2 text-slate-400" />
              <input autoFocus className="input pl-8" placeholder="Rechercher : marque, modèle, ex. « JVC PTZ », « Dante », « TC1 »…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="grid flex-1 auto-rows-min grid-cols-1 gap-2 overflow-auto p-3 scroll-thin sm:grid-cols-2 xl:grid-cols-3">
            {list.map((c) => (
              <button key={c.id} onClick={() => onPick(c)} className="group flex gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-sky-400 hover:shadow-md dark:border-slate-700 dark:hover:border-sky-500">
                <svg width="44" height="44" className="shrink-0 rounded-lg bg-slate-50 dark:bg-slate-800">
                  <DeviceIcon type={c.visualType} x={6} y={6} size={32} color={LIGHT.role[defaultRole(c)]} />
                </svg>
                <div className="min-w-0">
                  <div className="truncate text-[11px] text-slate-500">
                    {c.brand} · {c.category}
                  </div>
                  <div className="truncate font-semibold">{c.model}</div>
                  <div className="line-clamp-2 text-[11.5px] leading-snug text-slate-500">{c.description}</div>
                  <div className="mt-1 text-[10.5px] font-medium text-slate-400">
                    {c.ports.length} ports · {c.formFactor}
                    {c.uHeight ? ` · ${c.uHeight}U` : ''}
                  </div>
                </div>
              </button>
            ))}
            {!list.length && <div className="col-span-full py-12 text-center text-sm text-slate-400">Aucun équipement ne correspond. Ajoutez-le via l'éditeur de catalogue.</div>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
