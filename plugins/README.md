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

Tu exportes ensuite toi-même le PDF depuis l'app (Exporter → PDF). Claude ne modifie ni ne supprime jamais un projet existant.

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
  - `src/lib/projectSpec.ts` : construction du projet ;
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
