import type { DisplayOptions, SignalTypeId, Density } from '../types';
import { setDisplay, useApp } from '../store/store';
import { Dropdown, Icon } from './ui';
import { SIGNALS, sig } from '../data/signals';

export function BottomToolbar({
  tool,
  setTool,
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
  onUndo,
  onRedo,
  onAddDevice,
  onAutoRoute,
  onAddZone,
  onAddNote,
  onDensity,
}: {
  tool: 'select' | 'pan';
  setTool: (t: 'select' | 'pan') => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onAddDevice: () => void;
  onAutoRoute: () => void;
  onAddZone: () => void;
  onAddNote: () => void;
  /** Densité changée : réorganiser le schéma avec le nouvel espacement */
  onDensity: (d: Density) => void;
}) {
  const canUndo = useApp((s) => s.past.length > 0);
  const canRedo = useApp((s) => s.future.length > 0);
  const display = useApp((s) => s.prefs.display);
  const Sep = () => <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" />;
  const toggle = (k: keyof DisplayOptions, label: string) => (
    <label className="flex cursor-pointer items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-[13px] hover:bg-slate-100 dark:hover:bg-slate-800">
      {label}
      <input type="checkbox" className="accent-sky-600" checked={!!display[k]} onChange={(e) => setDisplay({ [k]: e.target.checked })} />
    </label>
  );
  return (
    <div className="panel pointer-events-auto flex items-center gap-0.5 px-1.5 py-1">
      <button className={`icon-btn ${tool === 'select' ? 'active' : ''}`} onClick={() => setTool('select')} title="Sélection / déplacement (V)">
        <Icon name="pointer" />
      </button>
      <button className={`icon-btn ${tool === 'pan' ? 'active' : ''}`} onClick={() => setTool('pan')} title="Main / panoramique (H)">
        <Icon name="hand" />
      </button>
      <Sep />
      <button className="icon-btn" onClick={onZoomOut} title="Zoom arrière (-)">
        <Icon name="minus" />
      </button>
      <button className="h-9 w-12 rounded-lg text-[12px] font-semibold tabular-nums text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" onClick={onFit} title="Ajuster à l'écran (F)">
        {Math.round(zoom * 100)}%
      </button>
      <button className="icon-btn" onClick={onZoomIn} title="Zoom avant (+)">
        <Icon name="plus" />
      </button>
      <button className="icon-btn" onClick={onFit} title="Ajuster à l'écran (F)">
        <Icon name="fit" />
      </button>
      <Sep />
      <button className="icon-btn" onClick={onUndo} disabled={!canUndo} title="Annuler (Ctrl+Z)">
        <Icon name="undo" />
      </button>
      <button className="icon-btn" onClick={onRedo} disabled={!canRedo} title="Rétablir (Ctrl+Maj+Z)">
        <Icon name="redo" />
      </button>
      <Sep />
      <button className="btn btn-primary mx-0.5 h-9" onClick={onAddDevice} title="Ajouter un équipement (A)">
        <Icon name="plus" size={16} />
        <span className="hidden sm:inline">Équipement</span>
      </button>
      <button className="btn mx-0.5 h-9" onClick={onAutoRoute} title="Réorganiser les blocs gauche→droite et recalculer un câblage propre">
        <Icon name="route" size={16} />
        <span className="hidden md:inline">Auto-router proprement</span>
      </button>
      <button className="icon-btn" onClick={onAddZone} title="Ajouter une zone">
        <Icon name="zone" />
      </button>
      <button className="icon-btn" onClick={onAddNote} title="Ajouter une annotation">
        <Icon name="note" />
      </button>
      <Dropdown
        align="right"
        className="bottom-full mb-2 w-64"
        button={(open) => (
          <button className={`icon-btn ${open ? 'active' : ''}`} title="Options d'affichage">
            <Icon name="settings" />
          </button>
        )}
      >
        {() => (
          <div>
            <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Affichage</div>
            {toggle('showLabels', 'Étiquettes de câbles')}
            {toggle('showFreePorts', 'Ports libres (vue Patch)')}
            {toggle('showPortLabels', 'Noms des ports E/S (vue Flux)')}
            {toggle('showGrid', 'Grille')}
            {toggle('snap', 'Magnétisme 8 px')}
            <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Densité (espacement des liaisons)</div>
            <div className="flex gap-1 px-2.5 pb-1.5">
              {(
                [
                  ['compact', 'Compact'],
                  ['normal', 'Normal'],
                  ['airy', 'Aéré'],
                ] as const
              ).map(([d, label]) => (
                <button
                  key={d}
                  className={`btn h-7 flex-1 ${(display.density ?? 'normal') === d ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setDisplay({ density: d });
                    onDensity(d);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Croisements</div>
            <div className="flex gap-1 px-2.5 pb-1.5">
              {(['hop', 'gap'] as const).map((c) => (
                <button key={c} className={`btn h-7 flex-1 ${display.crossingStyle === c ? 'btn-primary' : ''}`} onClick={() => setDisplay({ crossingStyle: c })}>
                  {c === 'hop' ? 'Pont / arche' : 'Coupure'}
                </button>
              ))}
            </div>
          </div>
        )}
      </Dropdown>
    </div>
  );
}

export function Legend({
  used,
  hidden,
  toggle,
  setEmph,
  showAll,
}: {
  used: SignalTypeId[];
  hidden: Set<SignalTypeId>;
  toggle: (s: SignalTypeId) => void;
  setEmph: (s: SignalTypeId | null) => void;
  showAll: () => void;
}) {
  const list = SIGNALS.filter((s) => used.includes(s.id));
  return (
    <div className="panel pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto px-2.5 py-1.5 scroll-thin">
      <span className="mr-1 shrink-0 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Légende</span>
      {list.map((s) => {
        const off = hidden.has(s.id);
        return (
          <button
            key={s.id}
            className={`chip shrink-0 ${off ? 'border-slate-200 text-slate-400 line-through dark:border-slate-700' : 'border-transparent bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
            onClick={() => toggle(s.id)}
            onPointerEnter={() => !off && setEmph(s.id)}
            onPointerLeave={() => setEmph(null)}
            title={`${off ? 'Afficher' : 'Masquer'} les flux ${s.label} — survol pour mettre en valeur`}
          >
            <span className="inline-block h-[3px] w-4 rounded-full" style={{ background: off ? '#cbd5e1' : sig(s.id).color }} />
            {s.short}
          </button>
        );
      })}
      {hidden.size > 0 && (
        <button className="chip shrink-0 border-sky-300 text-sky-700 dark:border-sky-700 dark:text-sky-300" onClick={showAll}>
          Tout afficher
        </button>
      )}
    </div>
  );
}
