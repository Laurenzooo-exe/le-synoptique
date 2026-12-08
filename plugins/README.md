# Plugin Claude « Synoptique »

Ce plugin permet de concevoir des dossiers techniques audiovisuels avec Claude. Claude crée les projets directement dans l'app **Synoptique**.

## Ce que fait Claude

1. Il te demande le projet (nom, client, lieu, type d'exploitation) puis la **liste du matériel**.
2. Il retrouve chaque équipement dans le catalogue Synoptique. Si l'app est ouverte, c'est ton catalogue personnalisé.
3. Il **contrôle le matériel** et signale ce qui manque :
   - **critique** : synchro/genlock, monitoring, enregistreur, intercom, pupitre PTZ, switch AV, onduleur, convertisseurs, CCU, amplis…
   - **recommandé** : secours, PDU, accès Internet…
4. Il présente le récapitulatif et **attend ta confirmation**.
5. Il crée un **nouveau projet** dans l'app : synoptique de flux, patch E/S, nomenclature des sources et des liaisons (VID-001, AUD-001, NET-001…) et baies rangées automatiquement.

Tu exportes ensuite toi-même le PDF depuis l'app (Exporter → PDF).

## Ajouter un nouvel équipement

Demande par exemple « ajoute le Blackmagic Web Presenter 4K » ou donne directement la fiche technique (PDF, texte ou lien).

1. Claude analyse la fiche que tu lui donnes. Sinon, il cherche sur internet une source fiable (site du constructeur) et te donne le lien.
2. Il te présente la fiche : format, hauteur en U, ports, connecteurs, alimentation. Il **attend ta confirmation**, puis l'ajoute à ton **catalogue**. La source est notée dans l'éditeur de catalogue.
3. Il lit le **projet ouvert dans l'app**, puis te propose la zone et les liaisons avec le matériel existant. Après ta confirmation, il ajoute l'équipement au **schéma en cours** :
   - l'équipement apparaît dans le synoptique, le patch, la nomenclature et les baies ;
   - il est placé près des équipements reliés ;
   - rien n'est déplacé ni supprimé.

   **Ctrl+Z** annule l'ajout.

Il faut l'app Mac 1.0.4 ou plus. Si l'app est fermée, la fiche est mise en attente dans `catalogue-en-attente.json` et rejoint le catalogue à la prochaine ouverture.

Claude ne modifie ni ne supprime jamais un équipement, une liaison ou un projet existants.

## Installation

### App Claude (Claude Desktop)

Ouvre le fichier `Synoptique-Claude-x.y.z.mcpb`. Tu le trouves dans les Releases GitHub, ou dans `release/` après `npm run build:plugin`. Claude propose alors d'installer l'extension.

Dans les réglages de l'extension, tu peux choisir le dossier où sont enregistrés les projets quand l'app Synoptique est fermée. Par défaut, c'est `~/Documents/Synoptique`.

### Claude Code

Ajoute la marketplace du dépôt :

```
/plugin marketplace add Laurenzooo-exe/le-synoptique
```

Puis installe le plugin :

```
/plugin install synoptique@synoptique
```

## Connexion avec l'app

- **App Mac ouverte** (version 1.0.2 ou plus) : le projet s'ouvre directement dans l'app.
  - Le lien passe par une passerelle locale, joignable uniquement depuis ce Mac (127.0.0.1).
  - Elle est protégée par un jeton enregistré dans `~/Library/Application Support/Synoptique/bridge.json`, que seul ton compte peut lire.
  - Elle refuse les demandes venant des pages web.
- **App fermée** : Claude enregistre un fichier `*.synoptique.json`. Pour l'ouvrir dans Synoptique (app ou version web) : **Accueil → Importer**.

## Pour les développeurs

- `mcp/server.ts` : le serveur MCP. Il réutilise le code de l'app :
  - `src/lib/projectSpec.ts` : construction du projet et ajout au projet ouvert (`addToProject`) ;
  - `src/lib/catalogItem.ts` : validation des fiches ajoutées par Claude ;
  - `src/lib/audit.ts` : contrôle du matériel ;
  - `src/lib/layout.ts` et `src/lib/rack.ts`.
- Pour reconstruire le serveur et l'extension `.mcpb` :

  ```bash
  npm run build:plugin
  ```

  Le serveur généré est enregistré dans `plugins/synoptique/server/` (Claude Code) et dans `plugins/synoptique-desktop/server/` (app Claude).
- Côté app :
  - `electron/bridge.cjs` : la passerelle ;
  - `electron/preload.cjs` ;
  - `src/lib/bridge.ts` : les réponses de l'interface.
