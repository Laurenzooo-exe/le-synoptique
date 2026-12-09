// ─────────────────────────────────────────────────────────────
//  Modèle de données partagé par toutes les vues
// ─────────────────────────────────────────────────────────────

export type SignalTypeId =
  | 'sdi'
  | 'hdmi'
  | 'dp'
  | 'hdbaset'
  | 'fiber'
  | 'ref'
  | 'ndi'
  | 'dante'
  | 'qlan'
  | 'ethernet'
  | 'analog'
  | 'aes'
  | 'madi'
  | 'rf'
  | 'speaker'
  | 'confbus'
  | 'intercom'
  | 'serial'
  | 'gpio'
  | 'usb'
  | 'power';

export type PortDirection = 'in' | 'out' | 'bidir';

export interface PortDef {
  id: string;
  label: string;
  direction: PortDirection;
  signalType: SignalTypeId;
  connector: string;
  notes?: string;
}

export type VisualType =
  | 'video-mixer'
  | 'control-surface'
  | 'camera'
  | 'camera-studio'
  | 'ptz'
  | 'cam-controller'
  | 'ccu'
  | 'audio-console'
  | 'stagebox'
  | 'dsp'
  | 'microphone'
  | 'ceiling-mic'
  | 'wireless'
  | 'conference'
  | 'amplifier'
  | 'speaker'
  | 'display'
  | 'projector'
  | 'presentation'
  | 'recorder'
  | 'codec'
  | 'switch'
  | 'router'
  | 'converter'
  | 'matrix'
  | 'control'
  | 'touchpanel'
  | 'intercom'
  | 'sync'
  | 'power'
  | 'monitor'
  | 'computer'
  | 'streaming'
  | 'generic';

export type Role = 'source' | 'transport' | 'processing' | 'distribution';

export interface CatalogItem {
  id: string;
  brand: string;
  model: string;
  category: string;
  subcategory: string;
  formFactor: string;
  uHeight: number;
  defaultLocation: string;
  visualType: VisualType;
  description: string;
  ports: PortDef[];
  /** Fiche ajoutée par le plugin Claude : document technique d'origine (URL ou nom du fichier fourni) */
  source?: string;
  addedBy?: string;
  addedAt?: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface DeviceInstance {
  id: string;
  catalogId: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  visualType: VisualType;
  role: Role;
  zone: string;
  notes: string;
  ports: PortDef[];
  /** Hauteur en U (0 = non rackable) et format, copiés du catalogue */
  uHeight?: number;
  formFactor?: string;
  /** Position dans une baie : U du bas de l'équipement (1 = bas de baie) */
  rack?: { rackId: string; u: number } | null;
  /** Consommation électrique (W) et poids (kg) saisis ; sinon estimés */
  powerW?: number;
  weightKg?: number;
  patchPos: Point;
  flowPos: Point;
}

export type ConnStatus = 'ok' | 'check' | 'alert';

export interface Endpoint {
  deviceId: string;
  portId: string;
}

export interface Connection {
  id: string;
  ref: string;
  autoRef: boolean;
  from: Endpoint;
  to: Endpoint;
  signalType: SignalTypeId;
  medium: string;
  zone: string;
  status: ConnStatus;
  notes: string;
  /** Type de câble à fabriquer (ex. « Coax 75Ω 12G ») */
  cableType?: string;
  /** Longueur en mètres */
  length?: number;
  /** Tracé modifié à la main, par vue : points intermédiaires (hors points de port) */
  route?: { flow?: Point[]; patch?: Point[] };
}

export interface Rack {
  id: string;
  name: string;
  units: number;
  zone: string;
  /** Profondeur utile en mm (information) */
  depth?: number;
  notes?: string;
}

export type RackFace = 'front' | 'rear';

export type RackItemKind = 'patch' | 'blank' | 'cable' | 'pdu' | 'shelf' | 'vent' | 'drawer';

/** Accessoire de baie (n'apparaît pas dans les schémas de câblage) */
export interface RackItem {
  id: string;
  kind: RackItemKind;
  label: string;
  rackId: string;
  /** U du bas de l'accessoire */
  u: number;
  units: number;
  face: RackFace;
  /** Nombre de ports (panneau de brassage) ou de prises (PDU) */
  ports?: number;
  powerW?: number;
  weightKg?: number;
}

export interface SourceEntry {
  id: string;
  code: string;
  name: string;
  deviceId: string;
  portId: string;
  signalType: SignalTypeId;
  zone: string;
  status: string;
  notes: string;
}

export type ViewId = 'patch' | 'flow' | 'rack';

export interface Annotation {
  id: string;
  kind: 'zone' | 'note';
  view: ViewId;
  text: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Project {
  id: string;
  name: string;
  client: string;
  location: string;
  author: string;
  version: string;
  date: string;
  devices: DeviceInstance[];
  connections: Connection[];
  sources: SourceEntry[];
  annotations: Annotation[];
  racks?: Rack[];
  rackItems?: RackItem[];
  /** Société / bureau d'études (cartouche) */
  company?: string;
  /** Cartouche propre au projet (sinon modèle par défaut) */
  cartouche?: Cartouche;
  /** Tableau des indices de révision */
  revisions?: Revision[];
}

// ───────── Cartouche des exports PDF
export type CartoucheBind = 'name' | 'client' | 'location' | 'author' | 'company' | 'version' | 'date' | 'page' | 'sheet' | 'custom';

export interface CartoucheField {
  id: string;
  label: string;
  bind: CartoucheBind;
  /** Texte saisi quand bind = 'custom' */
  value?: string;
  /** Largeur en mm */
  width: number;
  bold?: boolean;
}

export interface CartoucheImage {
  src: string;
  w: number;
  h: number;
}

export interface Cartouche {
  /** band = bandeau pleine largeur ; block = bloc en bas à droite (style plan) */
  layout: 'band' | 'block';
  /** Hauteur du bandeau en mm */
  height: number;
  accent: string;
  showLegend: boolean;
  showRevisions: boolean;
  maxRevisions: number;
  logo?: CartoucheImage;
  clientLogo?: CartoucheImage;
  fields: CartoucheField[];
}

export interface CartoucheTemplate {
  id: string;
  name: string;
  cartouche: Cartouche;
}

export interface Revision {
  id: string;
  index: string;
  date: string;
  description: string;
  author: string;
}

export type Selection =
  | { kind: 'device'; id: string }
  | { kind: 'conn'; id: string }
  | { kind: 'annotation'; id: string }
  | { kind: 'rackitem'; id: string }
  | null;

export type Density = 'compact' | 'normal' | 'airy';

export interface DisplayOptions {
  showLabels: boolean;
  showFreePorts: boolean;
  showPortLabels: boolean;
  crossingStyle: 'hop' | 'gap';
  /** Densité du schéma : espacement des câbles, des ports et des appareils */
  density: Density;
  /** Module Baies : face affichée */
  rackFace: RackFace;
  showGrid: boolean;
  snap: boolean;
}
