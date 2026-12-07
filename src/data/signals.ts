import type { Role, SignalTypeId } from '../types';

export interface SignalDef {
  id: SignalTypeId;
  label: string;
  short: string;
  color: string;
  family: 'video' | 'audio' | 'network' | 'speaker' | 'control' | 'power' | 'sync';
  prefix: string;
  medium: string;
  compat: string; // groupe de compatibilité
  cable: string; // type de câble par défaut
  maxLen?: number; // longueur max recommandée (m)
}

export const SIGNALS: SignalDef[] = [
  { id: 'sdi', label: 'SDI (3G/12G)', short: 'SDI', color: '#2563eb', family: 'video', prefix: 'VID', medium: 'Câble SDI', compat: 'sdi', cable: 'Coax 75Ω 12G (type 1694A)', maxLen: 70 },
  { id: 'hdmi', label: 'HDMI', short: 'HDMI', color: '#7c3aed', family: 'video', prefix: 'VID', medium: 'Câble HDMI', compat: 'hdmi', cable: 'HDMI 2.0 haute vitesse', maxLen: 10 },
  { id: 'dp', label: 'DisplayPort / USB-C Alt', short: 'DP', color: '#9333ea', family: 'video', prefix: 'VID', medium: 'Câble DisplayPort', compat: 'hdmi', cable: 'DisplayPort 1.4', maxLen: 5 },
  { id: 'hdbaset', label: 'HDBaseT', short: 'HDBT', color: '#a855f7', family: 'video', prefix: 'VID', medium: 'Câble Cat6A HDBaseT', compat: 'hdbaset', cable: 'Cat6A S/FTP (HDBaseT)', maxLen: 100 },
  { id: 'fiber', label: 'Fibre caméra (SMPTE)', short: 'FIB', color: '#0891b2', family: 'video', prefix: 'VID', medium: 'Fibre optique', compat: 'fiber', cable: 'Fibre hybride SMPTE 311' },
  { id: 'ref', label: 'Synchro / Genlock', short: 'REF', color: '#64748b', family: 'sync', prefix: 'SYN', medium: 'Câble coax (Ref)', compat: 'ref', cable: 'Coax 75Ω', maxLen: 300 },
  { id: 'ndi', label: 'NDI', short: 'NDI', color: '#059669', family: 'network', prefix: 'NET', medium: 'Réseau NDI', compat: 'ip', cable: 'Cat6A S/FTP', maxLen: 100 },
  { id: 'dante', label: 'Dante / AES67', short: 'DANTE', color: '#0d9488', family: 'network', prefix: 'NET', medium: 'Réseau Dante', compat: 'ip', cable: 'Cat6A S/FTP', maxLen: 100 },
  { id: 'qlan', label: 'Q-LAN', short: 'QLAN', color: '#14b8a6', family: 'network', prefix: 'NET', medium: 'Réseau Q-LAN', compat: 'ip', cable: 'Cat6A S/FTP', maxLen: 100 },
  { id: 'ethernet', label: 'Ethernet / IP', short: 'ETH', color: '#16a34a', family: 'network', prefix: 'NET', medium: 'Câble Ethernet Cat6', compat: 'ip', cable: 'Cat6A S/FTP', maxLen: 100 },
  { id: 'analog', label: 'Audio analogique', short: 'AUD', color: '#ea580c', family: 'audio', prefix: 'AUD', medium: 'Câble audio symétrique', compat: 'analog', cable: 'Audio symétrique 2x0,22 mm²' },
  { id: 'aes', label: 'AES/EBU', short: 'AES', color: '#d97706', family: 'audio', prefix: 'AUD', medium: 'Câble AES/EBU 110Ω', compat: 'aes', cable: 'AES/EBU 110Ω', maxLen: 100 },
  { id: 'madi', label: 'MADI', short: 'MADI', color: '#b45309', family: 'audio', prefix: 'AUD', medium: 'Coax / Fibre MADI', compat: 'madi', cable: 'Coax 75Ω (MADI)', maxLen: 100 },
  { id: 'rf', label: 'HF / Sans-fil', short: 'HF', color: '#f59e0b', family: 'audio', prefix: 'RF', medium: 'HF / Sans-fil', compat: 'rf', cable: 'Coax 50Ω faibles pertes' },
  { id: 'speaker', label: 'Ligne HP', short: 'HP', color: '#dc2626', family: 'speaker', prefix: 'SPK', medium: 'Ligne HP', compat: 'speaker', cable: 'HP 2x2,5 mm²' },
  { id: 'confbus', label: 'Bus conférence', short: 'CONF', color: '#be185d', family: 'audio', prefix: 'CONF', medium: 'Bus conférence', compat: 'confbus', cable: 'Câble bus DCS 6000' },
  { id: 'intercom', label: 'Intercom', short: 'COM', color: '#db2777', family: 'audio', prefix: 'COM', medium: 'Câble XLR intercom', compat: 'intercom', cable: 'Audio XLR3 (intercom)' },
  { id: 'serial', label: 'Contrôle série (RS-232/422)', short: 'RS', color: '#475569', family: 'control', prefix: 'CTRL', medium: 'Bus série/IP', compat: 'serial', cable: 'Multipaire blindé', maxLen: 15 },
  { id: 'gpio', label: 'GPIO / Tally', short: 'GPIO', color: '#57534e', family: 'control', prefix: 'CTRL', medium: 'Câble multi-conducteur', compat: 'gpio', cable: 'Multiconducteur' },
  { id: 'usb', label: 'USB', short: 'USB', color: '#0284c7', family: 'control', prefix: 'USB', medium: 'Câble USB', compat: 'usb', cable: 'USB 3.0', maxLen: 5 },
  { id: 'power', label: 'Alimentation', short: 'PWR', color: '#1f2937', family: 'power', prefix: 'PWR', medium: 'Cordon secteur', compat: 'power', cable: 'Secteur 3G1,5 mm²' },
];

export const SIGNAL_MAP: Record<string, SignalDef> = Object.fromEntries(SIGNALS.map((s) => [s.id, s]));

export function sig(id: string): SignalDef {
  return SIGNAL_MAP[id] ?? SIGNALS[9];
}

export const MEDIUMS = [
  'Câble SDI',
  'Câble HDMI',
  'Câble DisplayPort',
  'Câble Cat6A HDBaseT',
  'Fibre optique',
  'Câble coax (Ref)',
  'Réseau NDI',
  'Réseau Dante',
  'Réseau Q-LAN',
  'Câble Ethernet Cat6',
  'Câble audio symétrique',
  'Câble AES/EBU 110Ω',
  'Coax / Fibre MADI',
  'HF / Sans-fil',
  'Ligne HP',
  'Bus conférence',
  'Câble XLR intercom',
  'Bus série/IP',
  'Câble multi-conducteur',
  'Câble USB',
  'Cordon secteur',
];

/** Deux types de signaux sont compatibles s'ils partagent un groupe de compatibilité. */
export function compatible(a: SignalTypeId, b: SignalTypeId): boolean {
  const ca = sig(a).compat;
  const cb = sig(b).compat;
  if (ca === cb) return true;
  const pairs = [
    ['hdmi', 'hdbaset'],
  ];
  return pairs.some(([x, y]) => (ca === x && cb === y) || (ca === y && cb === x));
}

export const ROLES: { id: Role; label: string; color: string }[] = [
  { id: 'source', label: 'Source', color: '#2563eb' },
  { id: 'transport', label: 'Transport', color: '#059669' },
  { id: 'processing', label: 'Traitement', color: '#7c3aed' },
  { id: 'distribution', label: 'Diffusion', color: '#dc2626' },
];

export const ROLE_LABEL: Record<Role, string> = {
  source: 'Source',
  transport: 'Transport',
  processing: 'Traitement',
  distribution: 'Diffusion',
};

export const STATUS_LABEL = { ok: 'OK', check: 'À vérifier', alert: 'Alerte compatibilité' } as const;
