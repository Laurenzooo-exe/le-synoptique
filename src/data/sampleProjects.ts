// Projets d'exemple livrés au premier démarrage
import type { CatalogItem, DeviceInstance, DisplayOptions, Project } from '../types';
import { generateSources, instantiate, makeConnection, uid } from '../lib/model';
import { autoLayout } from '../lib/layout';
import { autoRack } from '../lib/rack';

type DevSpec = [key: string, catalogId: string, name: string, zone: string];
type ConnSpec = [from: string, fromPort: string, to: string, toPort: string];

function build(
  catalog: CatalogItem[],
  meta: Pick<Project, 'name' | 'client' | 'location' | 'author'>,
  devs: DevSpec[],
  conns: ConnSpec[],
  opts: DisplayOptions,
): Project {
  const cat = new Map(catalog.map((c) => [c.id, c]));
  const keys = new Map<string, DeviceInstance>();
  let project: Project = {
    id: uid('prj'),
    ...meta,
    version: 'A',
    date: new Date().toISOString().slice(0, 10),
    devices: [],
    connections: [],
    sources: [],
    annotations: [],
  };
  for (const [key, cid, name, zone] of devs) {
    const c = cat.get(cid);
    if (!c) {
      console.warn('[sample] catalogue introuvable', cid);
      continue;
    }
    const d = instantiate(c, name, zone);
    keys.set(key, d);
    project.devices.push(d);
  }
  for (const [a, pa, b, pb] of conns) {
    const A = keys.get(a);
    const B = keys.get(b);
    if (!A || !B) continue;
    const cx = makeConnection(project, { deviceId: A.id, portId: pa }, { deviceId: B.id, portId: pb });
    if (!cx) {
      console.warn('[sample] port introuvable', a, pa, b, pb);
      continue;
    }
    project.connections.push(cx);
  }
  project = autoLayout(project, 'patch', opts);
  project = autoLayout(project, 'flow', opts);
  project.sources = generateSources(project);
  project = autoRack(project);
  return project;
}

export function buildSampleProjects(catalog: CatalogItem[], opts: DisplayOptions): Project[] {
  const regie = build(
    catalog,
    { name: 'Régie Live TC1', client: 'Auditorium — Plateau TV', location: 'Régie A', author: 'Technicien AV' },
    [
      ['cam1', 'jvc-gy-hc550', 'CAM 1 — Face', 'Plateau'],
      ['cam2', 'jvc-gy-hc500', 'CAM 2 — Large', 'Plateau'],
      ['cam3', 'jvc-gy-hc900stu', 'CAM 3 — Studio', 'Plateau'],
      ['ptz1', 'jvc-ky-pz510', 'PTZ 1 — Salle', 'Salle'],
      ['ptz2', 'pana-aw-ue70', 'PTZ 2 — Salle', 'Salle'],
      ['rp', 'pana-aw-rp60', 'Pupitre PTZ', 'Régie'],
      ['pc', 'gen-pc-presentation', 'PC Présentation', 'Pupitre orateur'],
      ['kv', 'kiloview-n40', 'Kiloview N40 PC', 'Pupitre orateur'],
      ['sw', 'cisco-c9200l-24p', 'Switch AV Régie', 'Baie Régie'],
      ['tc1', 'vizrt-tc1', 'TriCaster TC1', 'Baie Régie'],
      ['sp', 'vizrt-tc1sp', 'Surface TC1SP', 'Régie'],
      ['mv', 'samsung-qb75c', 'Écran Multiview', 'Régie'],
      ['hd', 'bmd-hyperdeck-studio-hd-pro', 'Enregistreur PGM', 'Baie Régie'],
      ['wp', 'bmd-web-presenter-hd', 'Streaming PGM', 'Baie Régie'],
      ['proj', 'epson-eb-pu2010', 'Vidéoprojecteur Salle', 'Salle'],
      ['spg', 'tek-spg8000a', 'Synchro maître', 'Baie Régie'],
      ['hf', 'shure-qlxd-24-56', 'HF 1 — Présentateur', 'Plateau'],
      ['rx', 'shure-qlxd4', 'Récepteur HF 1', 'Baie Régie'],
      ['mxa', 'shure-mxa920', 'Micro plafond Salle', 'Salle'],
      ['tf1', 'yamaha-tf1', 'Console son', 'Régie'],
      ['core', 'qsys-core-110f', 'DSP Salle', 'Baie Régie'],
      ['amp', 'qsc-cxd43q', 'Ampli Salle', 'Baie Régie'],
      ['spk1', 'jbl-control-26ct', 'HP plafond 1', 'Salle'],
      ['spk2', 'jbl-control-26ct', 'HP plafond 2', 'Salle'],
      ['spk3', 'jbl-control-25-1', 'Retour plateau', 'Plateau'],
      ['rec', 'denon-dn500r', 'Enregistreur audio', 'Baie Régie'],
    ],
    [
      ['cam1', 'sdi-out', 'tc1', 'sdi-in-1'],
      ['cam2', 'sdi-out', 'tc1', 'sdi-in-2'],
      ['cam3', 'sdi-out', 'tc1', 'sdi-in-3'],
      ['ptz1', 'sdi-out', 'tc1', 'sdi-in-4'],
      ['ptz2', 'sdi-out', 'tc1', 'sdi-in-5'],
      ['ptz1', 'lan', 'sw', 'ge-1'],
      ['ptz2', 'lan', 'sw', 'ge-2'],
      ['rp', 'lan', 'sw', 'ge-3'],
      ['pc', 'hdmi-out', 'kv', 'hdmi-in'],
      ['kv', 'lan', 'sw', 'ge-4'],
      ['sw', 'ge-5', 'tc1', 'lan-1'],
      ['sp', 'usb', 'tc1', 'usb'],
      ['mxa', 'dante', 'sw', 'ge-6'],
      ['sw', 'ge-7', 'tf1', 'dante'],
      ['sw', 'ge-8', 'core', 'lan-a'],
      ['tc1', 'hdmi-mv-1', 'mv', 'hdmi-in-1'],
      ['tc1', 'sdi-out-1', 'hd', 'sdi-in'],
      ['tc1', 'sdi-out-2', 'wp', 'sdi-in'],
      ['tc1', 'sdi-out-3', 'proj', 'sdi-in'],
      ['spg', 'bb-1', 'tc1', 'ref-in'],
      ['spg', 'bb-2', 'cam3', 'ref-in'],
      ['hf', 'rf-out', 'rx', 'ant-a'],
      ['rx', 'xlr-out', 'tf1', 'in-1'],
      ['tf1', 'st-l', 'tc1', 'aud-in-1'],
      ['tf1', 'st-r', 'tc1', 'aud-in-2'],
      ['tf1', 'omni-1', 'core', 'in-1'],
      ['tf1', 'omni-2', 'core', 'in-2'],
      ['core', 'out-1', 'amp', 'in-1'],
      ['core', 'out-2', 'amp', 'in-2'],
      ['amp', 'out-1', 'spk1', 'spk-in'],
      ['spk1', 'spk-thru', 'spk2', 'spk-in'],
      ['amp', 'out-2', 'spk3', 'spk-in'],
      ['tf1', 'omni-3', 'rec', 'xlr-in-l'],
      ['tf1', 'omni-4', 'rec', 'xlr-in-r'],
    ],
    opts,
  );

  const b12 = build(
    catalog,
    { name: 'Salle de réunion B12', client: 'Siège — Bâtiment B', location: 'Salle B12', author: 'Intégrateur AV' },
    [
      ['mxa', 'shure-mxa920', 'Micro plafond', 'Salle B12'],
      ['ptz', 'jvc-ky-pz400n', 'Caméra PTZ', 'Salle B12'],
      ['pc', 'gen-pc-presentation', 'PC Pupitre', 'Salle B12'],
      ['cs', 'barco-clickshare-cx50', 'ClickShare CX-50', 'Salle B12'],
      ['poly', 'poly-studio-x50', 'Visio Poly X50', 'Salle B12'],
      ['qb1', 'samsung-qb75c', 'Écran principal 75"', 'Salle B12'],
      ['qb2', 'samsung-qb75c', 'Écran secondaire 75"', 'Salle B12'],
      ['sw', 'netgear-m4250-26g4f', 'Switch AV', 'Local technique'],
      ['core', 'qsys-core-110f', 'DSP Q-SYS', 'Local technique'],
      ['amp', 'crown-cdi-2-300', 'Ampli 100V', 'Local technique'],
      ['spk1', 'jbl-control-26ct', 'HP plafond 1', 'Salle B12'],
      ['spk2', 'jbl-control-26ct', 'HP plafond 2', 'Salle B12'],
      ['sat', 'gen-e435i-kitsat', 'Kit satellites', 'Salle B12'],
      ['ccu', 'dis-ccu-e', 'Unité centrale débat', 'Local technique'],
      ['jb', 'dis-jb6104', 'Boîte jonction', 'Salle B12'],
      ['pres', 'dis-dc6990p', 'Poste Président', 'Salle B12'],
      ['del1', 'dis-dm6680p', 'Poste délégué 1', 'Salle B12'],
      ['del2', 'dis-dm6680p', 'Poste délégué 2', 'Salle B12'],
      ['cp4', 'crestron-cp4n', 'Processeur contrôle', 'Local technique'],
      ['tsw', 'crestron-tsw-770', 'Écran tactile', 'Salle B12'],
    ],
    [
      ['mxa', 'dante', 'sw', 'ge-1'],
      ['sw', 'ge-2', 'core', 'lan-a'],
      ['ptz', 'lan', 'sw', 'ge-3'],
      ['ptz', 'hdmi-out', 'poly', 'hdmi-in'],
      ['pc', 'hdmi-out', 'cs', 'hdmi-in'],
      ['cs', 'hdmi-out', 'qb1', 'hdmi-in-1'],
      ['poly', 'hdmi-out-1', 'qb1', 'hdmi-in-2'],
      ['poly', 'hdmi-out-2', 'qb2', 'hdmi-in-1'],
      ['poly', 'usb', 'core', 'usb'],
      ['core', 'out-1', 'amp', 'in-a'],
      ['core', 'out-2', 'amp', 'in-b'],
      ['amp', 'out-a', 'spk1', 'spk-in'],
      ['spk1', 'spk-thru', 'spk2', 'spk-in'],
      ['amp', 'out-b', 'sat', 'spk-in'],
      ['ccu', 'bus-1', 'jb', 'bus-in'],
      ['jb', 'bus-out-1', 'pres', 'bus-in'],
      ['jb', 'bus-out-2', 'del1', 'bus-in'],
      ['del1', 'bus-out', 'del2', 'bus-in'],
      ['ccu', 'aud-out-1', 'core', 'in-1'],
      ['cp4', 'lan', 'sw', 'ge-4'],
      ['tsw', 'lan', 'sw', 'ge-5'],
      ['cp4', 'com-1', 'qb1', 'rs232'],
      ['cp4', 'com-2', 'qb2', 'rs232'],
      ['sw', 'ge-6', 'cs', 'lan-1'],
    ],
    opts,
  );
  return [regie, b12];
}
