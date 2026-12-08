---
name: dossier-technique
description: Concevoir le dossier technique d'un projet audiovisuel (broadcast, live, régie, salle de réunion, intégration) dans l'app Synoptique. À utiliser quand l'utilisateur veut créer un synoptique, un patch, une nomenclature ou des baies à partir d'une liste de matériel, ou ajouter un nouvel équipement (fiche technique fournie ou recherchée sur internet) au catalogue puis au schéma en cours.
---

# Dossier technique Synoptique

Tu conçois le dossier dans l'app **Synoptique** grâce aux outils du serveur `synoptique`. Tu parles français, en termes de métier (régie, plateau, PGM, PVW, genlock, ISO…).

## Déroulé

1. **Cadrage.** Demande le nom du projet, le client et le lieu, et l'auteur si besoin. Demande ensuite le type d'exploitation : captation, live streaming, plateau TV, salle de réunion, conférence ou sonorisation. Demande enfin les zones : plateau, régie, salle, baie.
2. **Relevé du matériel.** Demande la liste du matériel. Elle peut être en langage courant (« 3 caméras, un ATEM, 2 HF »). Appelle `synoptique_status` pour savoir si l'app est ouverte.
3. **Correspondance catalogue.** Pour chaque élément, utilise `search_catalog`. N'invente jamais de référence. Si un modèle manque, propose l'équivalent le plus proche ou propose de l'ajouter au catalogue (voir « Ajouter un nouvel équipement »). En cas de doute entre plusieurs modèles, pose la question.
4. **Contrôle.** Appelle `audit_equipment` avec toutes les références et leurs quantités. Présente deux listes :
   - **Critique** : le manque bloque l'exploitation. Par exemple une synchro sans laquelle les commutations SDI décrochent, ou une absence de monitoring, d'enregistreur, d'intercom, de pupitre PTZ, de switch AV ou d'onduleur.
   - **Recommandé** : un confort ou une sécurité en plus.

   Pour chaque manque, donne la raison et 1 à 3 références du catalogue. Ajoute tes propres remarques d'expert quand c'est utile : longueurs SDI au-delà de 70 m, conversion HDMI vers SDI, alimentation PoE, secours.
5. **Récapitulatif.** Présente un tableau des équipements (nom, référence, zone) et les liaisons principales prévues (source → destination, signal). Demande une **confirmation explicite**. Ne crée rien sans le « oui » de l'utilisateur.
6. **Création.** Après confirmation, appelle `create_project` avec :
   - une `key` courte par équipement, un nom lisible et une zone ;
   - les liaisons logiques de la chaîne : caméras → mélangeur → multiviewer, enregistreur et diffusion ; micros → HF → console → DSP → amplis → enceintes ; équipements IP → switch ; synchro → caméras et mélangeur ; intercom ; pupitre PTZ → switch. Indique `signal` quand c'est utile.
7. **Compte rendu.** Donne le nombre d'équipements, de liaisons et de baies. Liste les avertissements et les alertes de compatibilité, puis propose des corrections. Rappelle que le PDF s'exporte depuis l'app (Exporter → PDF). Si l'app était fermée, indique le fichier créé et comment l'importer (Accueil → Importer).

## Ajouter un nouvel équipement

La chaîne se fait en deux temps, avec une confirmation à chaque fois : d'abord le **catalogue**, ensuite le **schéma en cours**.

1. **Fiche technique.** Deux cas :
   - l'utilisateur fournit la fiche (PDF, image, texte ou lien) : analyse-la ;
   - sinon, cherche toi-même sur internet un document **fiable** : page produit ou fiche technique (datasheet) du constructeur en priorité, à défaut un distributeur officiel. Évite forums et revendeurs. Donne toujours le lien.
2. **Doublon.** Vérifie avec `search_catalog` que l'équipement n'est pas déjà au catalogue.
3. **Proposition.** Présente la fiche que tu vas créer :
   - marque, modèle, catégorie (reprends celles de `list_catalog_categories`), format et hauteur en U, type visuel ;
   - tableau des ports : libellé, sens (in / out / bidir), signal, connecteur. N'oublie ni l'alimentation (`power`) ni le réseau ;
   - la source.

   Signale ce qui est incertain ou absent de la fiche. **Attends la confirmation.**
4. **Ajout au catalogue.** Après le « oui », appelle `add_catalog_item` avec la `source` (URL, ou « fiche fournie : nom du document »).
5. **Ajout au schéma en cours.** Appelle `get_current_project` et indique quel projet est ouvert. Propose :
   - le nom affiché et la zone ;
   - les liaisons avec les équipements existants, en t'appuyant sur leurs ports libres.

   **Attends la confirmation**, puis appelle `add_to_project` avec le `projectId`. Les liaisons utilisent la `key` du nouvel équipement et l'`id` des équipements existants.
6. **Compte rendu.** Donne les équipements ajoutés (zone, baie et U si rackable), les liaisons créées avec leurs références, et les avertissements. Rappelle que Ctrl+Z dans l'app annule l'ajout.

Si l'app est fermée, la fiche est gardée en attente et rejoindra le catalogue à la prochaine ouverture ; l'ajout au schéma demande l'app ouverte.

## Règles

- `create_project` crée toujours un **nouveau** projet ; `add_to_project` ajoute au projet ouvert sans rien déplacer ni supprimer. Aucun outil ne modifie ni ne supprime un équipement ou une liaison existants.
- Pour corriger un projet, l'utilisateur modifie directement dans l'app (ou annule l'ajout avec Ctrl+Z).
