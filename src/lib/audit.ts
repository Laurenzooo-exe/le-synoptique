// Contrôle de cohérence d'une liste de matériel : signale le matériel broadcast critique manquant.
import type { CatalogItem, SignalTypeId } from '../types';

export interface AuditFinding {
  level: 'critique' | 'recommandé';
  title: string;
  reason: string;
  /** Références catalogue proposées */
  suggestions: string[];
}

type Item = CatalogItem & { qty: number };

const has = (it: CatalogItem, sigs: SignalTypeId[], dir?: 'in' | 'out') => it.ports.some((p) => sigs.includes(p.signalType) && (!dir || p.direction === dir || p.direction === 'bidir'));

/** Propose les références du catalogue d'une catégorie / d'un type visuel donné. */
function pick(catalog: CatalogItem[], test: (c: CatalogItem) => boolean, max = 3): string[] {
  return catalog.filter(test).slice(0, max).map((c) => c.id);
}

export function auditEquipment(list: { catalogId: string; quantity?: number }[], catalog: CatalogItem[]): { findings: AuditFinding[]; unknown: string[] } {
  const cat = new Map(catalog.map((c) => [c.id, c]));
  const unknown: string[] = [];
  const items: Item[] = [];
  for (const l of list) {
    const c = cat.get(l.catalogId);
    if (!c) unknown.push(l.catalogId);
    else items.push({ ...c, qty: Math.max(1, l.quantity ?? 1) });
  }
  const count = (f: (c: Item) => boolean) => items.filter(f).reduce((s, c) => s + c.qty, 0);
  const vt = (...t: string[]) => (c: CatalogItem) => t.includes(c.visualType);
  const findings: AuditFinding[] = [];
  const add = (level: AuditFinding['level'], title: string, reason: string, suggestions: string[]) => findings.push({ level, title, reason, suggestions });

  const cameras = count(vt('camera', 'camera-studio'));
  const ptz = count(vt('ptz'));
  const sdiCams = count((c) => (c.visualType === 'camera' || c.visualType === 'camera-studio' || c.visualType === 'ptz' || c.visualType === 'ccu') && has(c, ['sdi'], 'out'));
  const mixers = items.filter(vt('video-mixer'));
  const sdiMixer = mixers.some((m) => has(m, ['sdi'], 'in'));
  const hdmiInMixer = mixers.some((m) => has(m, ['hdmi'], 'in'));
  const hdmiOnlySources = count((c) => (c.visualType === 'computer' || c.visualType === 'presentation' || c.visualType === 'camera') && has(c, ['hdmi'], 'out') && !has(c, ['sdi'], 'out'));
  const sdiOnlyDisplays = count((c) => (c.visualType === 'display' || c.visualType === 'projector') && !has(c, ['sdi'], 'in'));
  const ipAv = count((c) => has(c, ['ndi', 'dante', 'qlan']));
  const ipControl = count((c) => has(c, ['ethernet']));
  const rackables = count((c) => /rack/i.test(c.formFactor) && c.uHeight > 0);

  // ── Vidéo
  if (sdiCams + mixers.length >= 3 && sdiMixer && !count(vt('sync')))
    add('critique', 'Générateur de synchro (genlock)', `${sdiCams} source(s) SDI et un mélangeur SDI : sans référence commune (Black Burst / Tri-Level), les commutations décrochent.`, pick(catalog, vt('sync')));
  if ((cameras || ptz) && !mixers.length && !count(vt('recorder', 'streaming')))
    add('critique', 'Mélangeur vidéo', 'Des caméras sont prévues mais aucun mélangeur ni enregistreur pour les exploiter.', pick(catalog, vt('video-mixer')));
  if (mixers.length && !count(vt('monitor')) && !count(vt('display')))
    add('critique', 'Monitoring / multiviewer', 'Le réalisateur doit voir les sources, le PVW et le PGM.', pick(catalog, vt('monitor')));
  if (mixers.length && !count(vt('recorder')))
    add('critique', 'Enregistreur PGM', 'Aucun enregistrement du programme : pas de secours en cas de coupure du direct.', pick(catalog, (c) => c.visualType === 'recorder' && has(c, ['sdi', 'hdmi'], 'in')));
  if (mixers.length && count(vt('recorder')) === 1 && (cameras >= 3 || ptz >= 3))
    add('recommandé', 'Second enregistreur (secours / ISO)', 'Un seul enregistreur : prévoir un secours ou des enregistrements ISO.', pick(catalog, (c) => c.visualType === 'recorder' && has(c, ['sdi'], 'in'), 1));
  if (hdmiOnlySources && sdiMixer && !hdmiInMixer && !count((c) => c.visualType === 'converter' && has(c, ['hdmi'], 'in') && has(c, ['sdi'], 'out')))
    add('critique', 'Convertisseur HDMI → SDI', `${hdmiOnlySources} source(s) HDMI pour un mélangeur sans entrée HDMI.`, pick(catalog, (c) => c.visualType === 'converter' && has(c, ['hdmi'], 'in') && has(c, ['sdi'], 'out')));
  if (sdiOnlyDisplays && sdiMixer && !count((c) => c.visualType === 'converter' && has(c, ['sdi'], 'in') && has(c, ['hdmi'], 'out')))
    add('recommandé', 'Convertisseur SDI → HDMI', 'Écrans / projecteurs sans entrée SDI alimentés par une chaîne SDI.', pick(catalog, (c) => c.visualType === 'converter' && has(c, ['sdi'], 'in') && has(c, ['hdmi'], 'out')));
  if (count((c) => c.id === 'sony-hxc-fb80') && !count(vt('ccu')))
    add('critique', 'Voie caméra (CCU)', 'Caméra studio fibre sans CCU : ni signal ni alimentation côté régie.', pick(catalog, vt('ccu')));

  // ── Caméras et coordination
  if (ptz && !count(vt('cam-controller')))
    add('critique', 'Pupitre de contrôle PTZ', `${ptz} caméra(s) PTZ sans pupitre : pilotage au logiciel uniquement.`, pick(catalog, vt('cam-controller')));
  if (cameras >= 2 && !count(vt('intercom')))
    add('critique', 'Intercom', `${cameras} cadreurs à coordonner avec la réalisation.`, pick(catalog, vt('intercom')));

  // ── Audio
  const audioSources = count(vt('microphone', 'ceiling-mic', 'wireless'));
  if (audioSources && !count(vt('audio-console', 'dsp')) && !mixers.some((m) => has(m, ['analog', 'aes', 'dante'], 'in')))
    add('critique', 'Console / DSP audio', 'Des micros sont prévus mais aucune console ni DSP pour les mixer.', [...pick(catalog, vt('audio-console'), 2), ...pick(catalog, vt('dsp'), 1)]);
  const tx = count((c) => c.visualType === 'wireless' && /émetteur/i.test(c.subcategory));
  const rx = count((c) => c.visualType === 'wireless' && /récepteur/i.test(c.subcategory));
  if (tx && !rx) add('critique', 'Récepteur HF', 'Émetteurs HF sans récepteur.', pick(catalog, (c) => c.visualType === 'wireless' && /récepteur/i.test(c.subcategory)));
  if (rx && !tx) add('recommandé', 'Émetteurs HF', 'Récepteurs HF sans émetteur (micro main / ceinture) dans la liste.', pick(catalog, (c) => c.visualType === 'wireless' && /émetteur/i.test(c.subcategory)));
  const passive = count((c) => c.visualType === 'speaker' && has(c, ['speaker'], 'in') && !has(c, ['analog', 'aes', 'dante'], 'in'));
  if (passive && !count(vt('amplifier')))
    add('critique', 'Amplificateur', `${passive} enceinte(s) passive(s) sans amplificateur.`, pick(catalog, vt('amplifier')));
  if (count(vt('conference')) && !count((c) => c.visualType === 'conference' && /unité centrale/i.test(c.subcategory)))
    add('critique', 'Unité centrale de conférence', 'Postes de conférence sans unité centrale.', pick(catalog, (c) => /unité centrale/i.test(c.subcategory)));

  // ── Réseau et infrastructure
  if ((ipAv || ipControl >= 3) && !count(vt('switch')))
    add('critique', 'Switch réseau AV managé', ipAv ? 'Flux NDI / Dante / Q-LAN : un switch managé (IGMP, QoS, PoE) est indispensable.' : 'Plusieurs équipements pilotés en IP sans switch.', pick(catalog, vt('switch')));
  if (count(vt('streaming', 'codec')) && !count(vt('router')))
    add('recommandé', 'Accès Internet / routeur', 'Diffusion en ligne ou visio sans accès Internet dédié.', pick(catalog, vt('router')));
  if (rackables && !count((c) => c.visualType === 'power' && /onduleur/i.test(c.subcategory)))
    add('critique', 'Onduleur', 'Matériel en baie sans protection contre les coupures secteur.', pick(catalog, (c) => /onduleur/i.test(c.subcategory)));
  if (rackables >= 4 && !count((c) => c.visualType === 'power' && /pdu/i.test(c.subcategory)))
    add('recommandé', 'PDU en baie', 'Distribution électrique propre et pilotable dans la baie.', pick(catalog, (c) => /pdu/i.test(c.subcategory)));

  return { findings, unknown };
}
