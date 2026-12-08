// Serveur MCP « Synoptique » : permet à Claude de concevoir des dossiers techniques dans l'app Synoptique.
// Il réutilise le code de l'app (catalogue, règles de câblage, placement, baies) : les projets créés sont
// identiques à ceux faits à la main. Communication avec l'app Mac via sa passerelle locale (127.0.0.1 + jeton),
// ou, si l'app est fermée, écriture d'un fichier projet à importer depuis l'accueil.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { readFileSync, mkdirSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { CatalogItem, DisplayOptions, Project } from '../src/types';
import { DEFAULT_CATALOG } from '../src/data/broadcastCatalog';
import { SIGNALS } from '../src/data/signals';
import { buildProjectFromSpec, catalogSummary, type ProjectSpec } from '../src/lib/projectSpec';
import { FORM_FACTORS, VISUAL_TYPE_IDS, validateCatalogItem, type CatalogItemInput } from '../src/lib/catalogItem';
import { auditEquipment } from '../src/lib/audit';

declare const __PLUGIN_VERSION__: string;

const DISPLAY: DisplayOptions = {
  showLabels: true,
  showFreePorts: true,
  showPortLabels: true,
  density: 'normal',
  rackFace: 'front',
  crossingStyle: 'hop',
  showGrid: true,
  snap: true,
};

const EXPORT_DIR = process.env.SYNOPTIQUE_EXPORT_DIR && !process.env.SYNOPTIQUE_EXPORT_DIR.includes('${') ? process.env.SYNOPTIQUE_EXPORT_DIR : join(homedir(), 'Documents', 'Synoptique');
const BRIDGE_FILES = [
  process.env.SYNOPTIQUE_BRIDGE_FILE,
  join(homedir(), 'Library', 'Application Support', 'Synoptique', 'bridge.json'),
  join(homedir(), 'Library', 'Application Support', 'le-synoptique', 'bridge.json'),
  join(homedir(), '.config', 'Synoptique', 'bridge.json'),
  join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Synoptique', 'bridge.json'),
].filter(Boolean) as string[];

// ───────── passerelle vers l'app
interface BridgeInfo {
  port: number;
  token: string;
  version?: string;
}

function bridgeInfo(): BridgeInfo | null {
  for (const f of BRIDGE_FILES) {
    if (!existsSync(f)) continue;
    try {
      const j = JSON.parse(readFileSync(f, 'utf8')) as BridgeInfo;
      if (j.port && j.token) return j;
    } catch {
      /* fichier illisible : on essaie le suivant */
    }
  }
  return null;
}

const OLD_APP = "L'app Synoptique ouverte est trop ancienne pour cette fonction : installez la mise à jour 1.0.4 ou plus (bandeau « Installer et redémarrer » dans l'app), puis réessayez.";
const isOld = (m: string) => /Méthode inconnue/.test(m);
const appError = (m: string) => (m === 'APP_CLOSED' ? "L'app Synoptique est fermée : l'ouvrir sur le projet voulu, puis réessayer." : isOld(m) ? OLD_APP : m);

async function callApp<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const b = bridgeInfo();
  if (!b) throw new Error('APP_CLOSED');
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${b.port}/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b.token}` },
      body: JSON.stringify({ method, params }),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new Error('APP_CLOSED');
  }
  const j = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || j.error) throw new Error(j.error || `Erreur ${res.status}`);
  return j.result as T;
}

async function appOnline(): Promise<{ version: string; projects: number } | null> {
  try {
    return await callApp('ping');
  } catch {
    return null;
  }
}

// Fiches ajoutées pendant que l'app était fermée : gardées dans un fichier puis envoyées à l'app dès qu'elle répond.
const PENDING_FILE = join(EXPORT_DIR, 'catalogue-en-attente.json');
function pendingItems(): CatalogItem[] {
  try {
    const j = JSON.parse(readFileSync(PENDING_FILE, 'utf8'));
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}
function savePending(items: CatalogItem[]) {
  if (!items.length) {
    if (existsSync(PENDING_FILE)) unlinkSync(PENDING_FILE);
    return;
  }
  mkdirSync(EXPORT_DIR, { recursive: true });
  writeFileSync(PENDING_FILE, JSON.stringify(items, null, 2));
}
/** Envoie à l'app les fiches en attente ; renvoie celles qui ont été synchronisées. */
async function syncPending(): Promise<string[]> {
  const pending = pendingItems();
  if (!pending.length) return [];
  const left: CatalogItem[] = [];
  const done: string[] = [];
  for (const it of pending) {
    try {
      await callApp('add_catalog_item', { item: it });
      done.push(`${it.brand} ${it.model}`);
    } catch (e) {
      const m = (e as Error).message;
      if (m === 'APP_CLOSED' || isOld(m)) return done; // on réessaiera plus tard (fichier inchangé pour les restantes)
      if (/Déjà au catalogue/.test(m)) done.push(`${it.brand} ${it.model} (déjà présent)`);
      else left.push(it);
    }
  }
  savePending(left);
  return done;
}

/** Catalogue de l'utilisateur (personnalisé dans l'app) si l'app est ouverte, sinon catalogue par défaut + fiches en attente. */
async function catalog(): Promise<{ items: CatalogItem[]; source: 'app' | 'défaut'; synced?: string[] }> {
  try {
    const synced = await syncPending();
    const items = await callApp<CatalogItem[]>('get_catalog');
    if (Array.isArray(items) && items.length) return { items, source: 'app', ...(synced.length ? { synced } : {}) };
  } catch {
    /* app fermée */
  }
  const pending = pendingItems();
  return { items: [...DEFAULT_CATALOG, ...pending.filter((p) => !DEFAULT_CATALOG.some((c) => c.id === p.id))], source: 'défaut' };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function search(items: CatalogItem[], query: string, category?: string, limit = 15) {
  const words = norm(query).split(' ').filter(Boolean);
  const cat = category ? norm(category) : '';
  return items
    .map((c) => {
      const hay = norm(`${c.id} ${c.brand} ${c.model} ${c.category} ${c.subcategory} ${c.visualType} ${c.description}`);
      const strong = norm(`${c.brand} ${c.model} ${c.id}`);
      let score = 0;
      for (const w of words) {
        if (strong.includes(w)) score += 3;
        else if (hay.includes(w)) score += 1;
        else score -= 2;
      }
      if (cat && !norm(`${c.category} ${c.subcategory}`).includes(cat)) score -= 100;
      return { c, score };
    })
    .filter((x) => (words.length ? x.score > 0 : x.score > -100))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => catalogSummary(x.c));
}

const text = (o: unknown) => ({ content: [{ type: 'text' as const, text: typeof o === 'string' ? o : JSON.stringify(o, null, 2) }] });
const slug = (s: string) => norm(s).replace(/ /g, '-').slice(0, 60) || 'projet';

// ───────── serveur
const INSTRUCTIONS = `Synoptique conçoit des dossiers techniques audiovisuels (broadcast, live, intégration) : synoptique de flux, patch E/S, nomenclature des sources et des liaisons, élévation des baies.

A. Concevoir un nouveau projet :
1. Demander le nom du projet, le client / lieu, puis la liste du matériel (et les zones : plateau, régie, salle…).
2. Retrouver chaque équipement dans le catalogue avec search_catalog. Ne jamais inventer de référence : si un modèle est absent, proposer l'équivalent le plus proche, ou proposer de l'ajouter au catalogue (voir B).
3. Appeler audit_equipment et présenter clairement le matériel critique manquant et les recommandations, avec les références proposées.
4. Présenter le récapitulatif final (équipements, zones, liaisons principales) et ATTENDRE la confirmation explicite de l'utilisateur.
5. Seulement après confirmation : create_project, avec les liaisons logiques (sources → mélangeur → enregistreurs / diffusion, audio, réseau, synchro). Rendre compte des avertissements et des alertes renvoyés.

B. Ajouter un nouvel équipement (chaîne en deux temps, deux confirmations) :
1. Obtenir la fiche technique : soit l'utilisateur la fournit (PDF, texte, lien) et on l'analyse ; soit on cherche soi-même sur internet un document FIABLE (site du constructeur ou fiche technique officielle en priorité ; éviter revendeurs et forums) et on donne le lien.
2. Vérifier avec search_catalog que l'équipement n'existe pas déjà.
3. Présenter la fiche proposée : marque, modèle, catégorie, format / hauteur en U, type visuel, liste des ports (sens, signal, connecteur), alimentation, et la source. Signaler ce qui est incertain. ATTENDRE la confirmation.
4. Après confirmation : add_catalog_item (avec la source). L'équipement rejoint le catalogue de l'app.
5. Puis, pour le placer dans le schéma en cours : get_current_project, proposer la zone, le nom et les liaisons avec les équipements existants (ports libres), ATTENDRE la confirmation, puis add_to_project. Rien n'est déplacé ni supprimé ; l'utilisateur peut annuler avec Ctrl+Z.
Si le projet ouvert n'est pas le bon, demander à l'utilisateur de l'ouvrir dans l'app (ou utiliser list_projects).

L'utilisateur exporte lui-même le PDF depuis l'app. Les outils n'effacent ni ne modifient jamais un équipement ou une liaison existants.`;

const server = new McpServer({ name: 'synoptique', version: typeof __PLUGIN_VERSION__ === 'string' ? __PLUGIN_VERSION__ : '1.0.0' }, { instructions: INSTRUCTIONS });

server.registerTool(
  'synoptique_status',
  {
    title: 'État de Synoptique',
    description: "Indique si l'app Synoptique (Mac) est ouverte et joignable, sa version, et où sont écrits les fichiers projet quand elle est fermée.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const on = await appOnline();
    return text(
      on
        ? { app: 'connectée', version: on.version, projets: on.projects }
        : { app: 'fermée ou injoignable', conseil: "Ouvrez l'app Synoptique sur ce Mac pour que le projet s'y ouvre directement.", dossierDeSecours: EXPORT_DIR },
    );
  },
);

server.registerTool(
  'search_catalog',
  {
    title: 'Chercher dans le catalogue',
    description:
      "Recherche des équipements dans le catalogue Synoptique (marque, modèle, catégorie, usage). Renvoie les références (id) à utiliser dans audit_equipment et create_project, avec les entrées/sorties. Utilise le catalogue personnalisé de l'utilisateur si l'app est ouverte.",
    inputSchema: {
      query: z.string().describe('Texte libre : « ATEM », « caméra PTZ NDI », « console Yamaha », « intercom »…'),
      category: z.string().optional().describe('Filtre facultatif sur la catégorie (ex. « Caméra », « Réseau », « Audio »)'),
      limit: z.number().int().min(1).max(50).optional(),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ query, category, limit }) => {
    const { items, source } = await catalog();
    const results = search(items, query, category, limit ?? 15);
    return text({ catalogue: source, résultats: results, ...(results.length ? {} : { conseil: 'Aucun résultat : élargir la recherche ou utiliser list_catalog_categories.' }) });
  },
);

server.registerTool(
  'list_catalog_categories',
  {
    title: 'Catégories du catalogue',
    description: 'Liste les catégories et sous-catégories du catalogue avec le nombre de références, et les types de signaux connus.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const { items, source } = await catalog();
    const m = new Map<string, number>();
    for (const c of items) m.set(`${c.category} / ${c.subcategory}`, (m.get(`${c.category} / ${c.subcategory}`) ?? 0) + 1);
    return text({
      catalogue: source,
      catégories: Object.fromEntries([...m].sort()),
      signaux: SIGNALS.map((s) => `${s.id} (${s.label})`),
    });
  },
);

server.registerTool(
  'audit_equipment',
  {
    title: 'Contrôler le matériel',
    description:
      "Analyse une liste de matériel et signale le matériel broadcast critique manquant (synchro, monitoring, enregistreur, intercom, pupitre PTZ, switch AV, onduleur, convertisseurs…) avec des références du catalogue à proposer. À présenter à l'utilisateur avant de créer le projet.",
    inputSchema: {
      devices: z.array(z.object({ catalogId: z.string(), quantity: z.number().int().min(1).optional() })).min(1),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ devices }) => {
    const { items } = await catalog();
    const byId = new Map(items.map((c) => [c.id, c]));
    const r = auditEquipment(devices, items);
    return text({
      bilan: r.findings.length ? `${r.findings.filter((f) => f.level === 'critique').length} manque(s) critique(s), ${r.findings.filter((f) => f.level === 'recommandé').length} recommandation(s)` : 'Aucun manque critique détecté',
      constats: r.findings.map((f) => ({ ...f, suggestions: f.suggestions.map((id) => catalogSummary(byId.get(id)!)) })),
      référencesInconnues: r.unknown,
    });
  },
);

const deviceSchema = z.object({
  key: z.string().describe('Identifiant court et unique, utilisé dans les liaisons (ex. cam1, atem, switch)'),
  catalogId: z.string().describe('Référence obtenue avec search_catalog'),
  name: z.string().optional().describe('Nom affiché (ex. « CAM 1 — Face »)'),
  zone: z.string().optional().describe('Zone / local (ex. Plateau, Régie, Baie Régie, Salle)'),
  notes: z.string().optional(),
});
const connSchema = z.object({
  from: z.string().describe('key de l’équipement source'),
  to: z.string().describe('key de l’équipement destination'),
  signal: z.enum(SIGNALS.map((s) => s.id) as [string, ...string[]]).optional().describe('Type de signal (sdi, hdmi, ndi, dante, ethernet, analog, ref, intercom, speaker…)'),
  fromPort: z.string().optional().describe('id ou libellé du port de sortie (facultatif : sinon choisi automatiquement)'),
  toPort: z.string().optional().describe("id ou libellé du port d'entrée (facultatif)"),
  notes: z.string().optional(),
});

server.registerTool(
  'create_project',
  {
    title: 'Créer le projet dans Synoptique',
    description:
      "Crée un NOUVEAU projet complet dans Synoptique (synoptique de flux, patch E/S, nomenclature des sources et des liaisons VID-/AUD-/NET-…, baies rangées automatiquement). À n'appeler qu'après confirmation explicite de l'utilisateur. Les ports sont choisis automatiquement parmi les ports libres et compatibles. Si l'app est ouverte, le projet s'y ouvre ; sinon un fichier .json est écrit pour être importé depuis l'accueil.",
    inputSchema: {
      name: z.string(),
      client: z.string().optional(),
      location: z.string().optional(),
      author: z.string().optional(),
      devices: z.array(deviceSchema).min(1),
      connections: z.array(connSchema).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  async (args) => {
    const { items, source } = await catalog();
    const report = buildProjectFromSpec(args as ProjectSpec, items, DISPLAY);
    const summary = {
      projet: report.project.name,
      équipements: report.devices,
      liaisons: report.connections,
      baies: report.racks,
      avertissements: report.warnings,
      alertesCompatibilité: report.alerts,
      équipementsNonRaccordés: report.unconnected,
      catalogue: source,
    };
    try {
      const r = await callApp<{ id: string; name: string }>('import_project', { project: report.project as Project });
      await callApp('focus').catch(() => undefined);
      return text({ ...summary, livraison: `Projet ouvert dans l'app Synoptique (« ${r.name} »). L'utilisateur peut vérifier puis exporter le PDF (Exporter → PDF).` });
    } catch (e) {
      const msg = (e as Error).message;
      mkdirSync(EXPORT_DIR, { recursive: true });
      const file = join(EXPORT_DIR, `${slug(report.project.name)}-${Date.now().toString(36)}.synoptique.json`);
      writeFileSync(file, JSON.stringify(report.project, null, 2));
      return text({
        ...summary,
        livraison: `${msg === 'APP_CLOSED' ? "App Synoptique fermée" : `App injoignable (${msg})`} : projet enregistré dans ${file}. Ouvrir Synoptique → Accueil → Importer, puis choisir ce fichier.`,
      });
    }
  },
);

const portSchema = z.object({
  id: z.string().optional().describe('Identifiant court (ex. sdi-in-1) ; généré sinon'),
  label: z.string().describe('Libellé tel que sur la face de l’appareil (ex. « SDI IN 1 », « LAN », « Secteur »)'),
  direction: z.enum(['in', 'out', 'bidir']),
  signalType: z.enum(SIGNALS.map((s) => s.id) as [string, ...string[]]).describe('Type de signal ; « power » pour l’alimentation'),
  connector: z.string().optional().describe('Connecteur (BNC 75Ω, XLR 3, RJ45, IEC C13, HDMI type A…)'),
  notes: z.string().optional(),
});

server.registerTool(
  'add_catalog_item',
  {
    title: 'Ajouter un équipement au catalogue',
    description:
      "Ajoute une nouvelle fiche au catalogue Synoptique de l'utilisateur, à partir d'une fiche technique fournie par l'utilisateur ou trouvée sur internet (source fiable : constructeur). À n'appeler qu'après avoir présenté la fiche et obtenu la confirmation explicite de l'utilisateur. N'ajoute PAS l'équipement au projet : utiliser ensuite add_to_project. Décrire tous les ports utiles, y compris l'alimentation.",
    inputSchema: {
      brand: z.string(),
      model: z.string(),
      category: z.string().describe('Catégorie (réutiliser celles de list_catalog_categories si possible)'),
      subcategory: z.string().optional(),
      formFactor: z.string().optional().describe(`Format : ${FORM_FACTORS.join(', ')}`),
      uHeight: z.number().int().min(0).max(20).optional().describe('Hauteur en U si format Rack 19"'),
      defaultLocation: z.string().optional().describe('Zone habituelle (Régie, Plateau, Salle…)'),
      visualType: z.enum(VISUAL_TYPE_IDS as unknown as [string, ...string[]]).describe('Pictogramme / rôle de l’appareil'),
      description: z.string().optional().describe('Résumé technique court'),
      ports: z.array(portSchema).min(1),
      source: z.string().describe('URL de la fiche technique utilisée, ou « fiche fournie : <nom du document> »'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  async (args) => {
    const input = args as unknown as CatalogItemInput;
    const { items } = await catalog();
    let checked;
    try {
      checked = validateCatalogItem(input, items);
    } catch (e) {
      return text({ ajouté: false, erreur: (e as Error).message });
    }
    try {
      const r = await callApp<{ id: string; warnings: string[] }>('add_catalog_item', { item: input });
      return text({ ajouté: true, catalogId: r.id, avertissements: r.warnings, suite: "Pour le placer dans le schéma en cours : get_current_project, proposer zone et liaisons, confirmation, puis add_to_project." });
    } catch (e) {
      const msg = (e as Error).message;
      if (msg !== 'APP_CLOSED' && !isOld(msg)) return text({ ajouté: false, erreur: msg });
      savePending([...pendingItems(), checked.item]);
      if (isOld(msg))
        return text({ ajouté: 'en attente', catalogId: checked.item.id, avertissements: checked.warnings, livraison: `${OLD_APP} La fiche est gardée dans ${PENDING_FILE} et sera ajoutée automatiquement après la mise à jour.` });
      return text({
        ajouté: 'en attente',
        catalogId: checked.item.id,
        avertissements: checked.warnings,
        livraison: `App Synoptique fermée : fiche gardée dans ${PENDING_FILE}. Elle sera ajoutée au catalogue de l'app dès qu'elle sera ouverte (et peut déjà servir dans create_project). Pour l'ajouter au schéma en cours, ouvrir l'app.`,
      });
    }
  },
);

server.registerTool(
  'get_current_project',
  {
    title: 'Projet ouvert dans Synoptique',
    description:
      "Décrit le projet actuellement ouvert dans l'app : zones, baies, équipements (id, nom, référence, zone, ports libres) et liaisons. À utiliser avant add_to_project pour proposer la zone et les liaisons. Nécessite l'app ouverte.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    try {
      return text(await callApp('get_current_project'));
    } catch (e) {
      return text(appError((e as Error).message));
    }
  },
);

server.registerTool(
  'add_to_project',
  {
    title: 'Ajouter au schéma en cours',
    description:
      "Ajoute des équipements du catalogue et leurs liaisons au projet OUVERT dans l'app (synoptique, patch, nomenclature, baies). Les équipements existants ne bougent pas, les nouveaux sont placés près de ceux auxquels ils sont reliés, les références de liaisons continuent la numérotation. Une seule étape d'annulation (Ctrl+Z). À n'appeler qu'après confirmation explicite de la zone et des liaisons. Nécessite l'app ouverte.",
    inputSchema: {
      projectId: z.string().describe('id renvoyé par get_current_project (sécurité : refus si un autre projet a été ouvert entre-temps)'),
      devices: z.array(deviceSchema).describe('Nouveaux équipements (peut être vide pour n’ajouter que des liaisons)'),
      connections: z
        .array(connSchema.extend({ from: z.string().describe('key d’un nouvel équipement OU id d’un équipement existant'), to: z.string().describe('key d’un nouvel équipement OU id d’un équipement existant') }))
        .optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  async (args) => {
    await syncPending().catch(() => undefined);
    try {
      const r = await callApp('add_to_project', args as unknown as Record<string, unknown>);
      return text(r);
    } catch (e) {
      return text(appError((e as Error).message));
    }
  },
);

server.registerTool(
  'list_projects',
  {
    title: 'Projets Synoptique',
    description: "Liste les projets enregistrés dans l'app Synoptique (nécessite l'app ouverte).",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    try {
      return text(await callApp('list_projects'));
    } catch (e) {
      return text((e as Error).message === 'APP_CLOSED' ? "L'app Synoptique est fermée : ouvrez-la pour lister ses projets." : (e as Error).message);
    }
  },
);

server.registerPrompt(
  'dossier_technique',
  {
    title: 'Concevoir un dossier technique',
    description: 'Démarre la conception guidée d’un projet audiovisuel dans Synoptique.',
    argsSchema: { projet: z.string().optional().describe('Nom ou description courte du projet') },
  },
  ({ projet }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: `Je veux concevoir le dossier technique ${projet ? `du projet « ${projet} »` : "d'un projet audiovisuel"} dans Synoptique. Demande-moi le matériel, contrôle ce qui manque, puis crée le projet après ma confirmation.`,
        },
      },
    ],
  }),
);

await server.connect(new StdioServerTransport());
