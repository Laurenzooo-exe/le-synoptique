// Validation et normalisation d'une fiche catalogue proposée par le plugin Claude
// (fiche technique fournie par l'utilisateur ou trouvée sur internet).
import type { CatalogItem, PortDef, PortDirection, SignalTypeId, VisualType } from '../types';
import { SIGNAL_MAP } from '../data/signals';
import { slug } from './model';

/** Liste des types visuels, sans dépendance à React (identique à l'union VisualType). */
export const VISUAL_TYPE_IDS = [
  'video-mixer', 'control-surface', 'camera', 'camera-studio', 'ptz', 'cam-controller', 'ccu', 'audio-console', 'stagebox', 'dsp',
  'microphone', 'ceiling-mic', 'wireless', 'conference', 'amplifier', 'speaker', 'display', 'projector', 'presentation', 'recorder',
  'codec', 'switch', 'router', 'converter', 'matrix', 'control', 'touchpanel', 'intercom', 'sync', 'power', 'monitor', 'computer',
  'streaming', 'generic',
] as const satisfies readonly VisualType[];
// contrôle à la compilation : tous les VisualType sont listés
type _Missing = Exclude<VisualType, (typeof VISUAL_TYPE_IDS)[number]>;
const _exhaustive: _Missing extends never ? true : false = true;
void _exhaustive;

export const FORM_FACTORS = ['Rack 19"', 'Boîtier compact', 'Pupitre', 'Bureau', 'Table', 'Caméra', 'PTZ', 'Micro', 'Plafonnier', 'Enceinte', 'Mural', 'Écran', 'Vidéoprojecteur', 'Barre', 'PC', 'Portable'];

const DIRS: PortDirection[] = ['in', 'out', 'bidir'];

export interface CatalogItemInput {
  id?: string;
  brand: string;
  model: string;
  category: string;
  subcategory?: string;
  formFactor?: string;
  uHeight?: number;
  defaultLocation?: string;
  visualType: string;
  description?: string;
  ports: { id?: string; label: string; direction: string; signalType: string; connector?: string; notes?: string }[];
  source?: string;
}

export interface ValidatedItem {
  item: CatalogItem;
  warnings: string[];
}

/** Vérifie et complète une fiche. Lève une erreur lisible si elle est inutilisable. */
export function validateCatalogItem(input: CatalogItemInput, existing: CatalogItem[]): ValidatedItem {
  const warnings: string[] = [];
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const brand = str(input.brand);
  const model = str(input.model);
  if (!brand || !model) throw new Error('Marque et modèle obligatoires');
  const dup = existing.find((c) => c.brand.toLowerCase() === brand.toLowerCase() && c.model.toLowerCase() === model.toLowerCase());
  if (dup) throw new Error(`Déjà au catalogue : ${dup.brand} ${dup.model} (${dup.id})`);

  let visualType = str(input.visualType) as VisualType;
  if (!(VISUAL_TYPE_IDS as readonly string[]).includes(visualType)) {
    warnings.push(`Type visuel « ${input.visualType} » inconnu : « generic » utilisé`);
    visualType = 'generic';
  }
  if (!Array.isArray(input.ports) || !input.ports.length) throw new Error('La fiche doit décrire au moins un port');

  const ids = new Set<string>();
  const ports: PortDef[] = [];
  input.ports.forEach((p, i) => {
    const label = str(p.label) || `Port ${i + 1}`;
    const direction = str(p.direction) as PortDirection;
    if (!DIRS.includes(direction)) throw new Error(`Port « ${label} » : sens « ${p.direction} » invalide (in, out ou bidir)`);
    const signalType = str(p.signalType) as SignalTypeId;
    if (!SIGNAL_MAP[signalType]) throw new Error(`Port « ${label} » : signal « ${p.signalType} » inconnu (${Object.keys(SIGNAL_MAP).join(', ')})`);
    let id = slug(str(p.id) || `${label}-${direction}`) || `p-${i + 1}`;
    if (ids.has(id)) {
      let n = 2;
      while (ids.has(`${id}-${n}`)) n++;
      id = `${id}-${n}`;
    }
    ids.add(id);
    const port: PortDef = { id, label, direction, signalType, connector: str(p.connector) || SIGNAL_MAP[signalType].cable || '' };
    if (str(p.notes)) port.notes = str(p.notes);
    ports.push(port);
  });
  if (!ports.some((p) => p.signalType === 'power')) warnings.push("Aucune alimentation décrite : à compléter si l'appareil est alimenté sur secteur");

  const formFactor = str(input.formFactor) || 'Boîtier compact';
  const isRack = /rack/i.test(formFactor);
  let uHeight = Number.isFinite(input.uHeight) ? Math.max(0, Math.round(input.uHeight!)) : isRack ? 1 : 0;
  if (isRack && !uHeight) {
    uHeight = 1;
    warnings.push('Format rack sans hauteur : 1U par défaut');
  }
  if (!isRack) uHeight = 0;

  const taken = new Set(existing.map((c) => c.id));
  let id = slug(str(input.id) || `${brand}-${model}`) || 'item';
  if (taken.has(id)) {
    let n = 2;
    while (taken.has(`${id}-${n}`)) n++;
    id = `${id}-${n}`;
  }
  const item: CatalogItem = {
    id,
    brand,
    model,
    category: str(input.category) || 'Divers',
    subcategory: str(input.subcategory),
    formFactor,
    uHeight,
    defaultLocation: str(input.defaultLocation) || 'Régie',
    visualType,
    description: str(input.description),
    ports,
    addedBy: 'Claude',
    addedAt: new Date().toISOString().slice(0, 10),
  };
  if (str(input.source)) item.source = str(input.source);
  else warnings.push('Aucune source indiquée pour la fiche');
  return { item, warnings };
}
