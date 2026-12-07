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
}

export interface Rack {
  id: string;
  name: string;
  units: number;
  zone: string;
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
}

export type Selection =
  | { kind: 'device'; id: string }
  | { kind: 'conn'; id: string }
  | { kind: 'annotation'; id: string }
  | null;

export interface DisplayOptions {
  showLabels: boolean;
  showFreePorts: boolean;
  showPortLabels: boolean;
  crossingStyle: 'hop' | 'gap';
  showGrid: boolean;
  snap: boolean;
}
