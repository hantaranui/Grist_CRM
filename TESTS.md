# Tests

Ce document recense les tests du widget CRM : comment les lancer, ce qu'ils couvrent, et
l'historique des bugs corrigés avec leur scénario de non-régression associé.

## Comment lancer les tests

```bash
npm test
```

34 tests existants (fonctions utilitaires pures) + 15 tests d'intégration ajoutés (voir
ci-dessous), soit 49 tests au total, répartis sur 9 fichiers.

## Deux niveaux de test

Ce widget dépend entièrement de l'API `grist.docApi`, qui n'existe que dans une vraie
iframe Grist connectée à un document. Un E2E automatisé "de bout en bout" en navigateur
réel n'est donc pas possible sans un document Grist et des identifiants dédiés. On
distingue donc deux niveaux :

### 1. Tests d'intégration automatisés (`npm test`)

- **Vitest + jsdom** (`vitest.config.js`), avec un environnement DOM minimal
  (`test/setup.js`) et un **faux `window.grist`** en mémoire (`test/mock-grist.js`).
- Le mock simule `fetchTable`, `applyUserActions` (AddTable, AddColumn, RemoveColumn,
  ModifyColumn, AddRecord, BulkAddRecord, UpdateRecord, RemoveRecord) et `listTables`,
  sans navigateur ni vrai document Grist.
- Ça permet de tester le vrai code métier (créer un compte, consentement RGPD, mapping
  de table, migrations de schéma, export CSV) de façon rapide et reproductible.
- Convention : les tests vivent à côté du fichier testé (`src/crud/comptes.test.js`),
  comme les tests existants sur `src/utils/`.

### 2. Checklist de test manuel (dans un vrai document Grist)

Pour tout ce que le mock ne peut pas simuler fidèlement : rendu visuel réel, glisser-déposer
Kanban, comportement natif des colonnes Grist (Choice, Ref), migrations destructives sur un
vrai document. Voir la section [Checklist manuelle](#checklist-de-test-manuel) en bas de ce
fichier.

---

## Historique des bugs et fonctionnalités testés

### Consentement RGPD non persisté

- **Contexte** : la case "Consentement contact obtenu" dans l'onglet Contacts d'une fiche
  avait l'air de fonctionner (cochée visuellement) mais la valeur ne survivait jamais à un
  rechargement du widget.
- **Cause racine** : `setContactConsent()` (`src/crud/contacts.js`) écrivait directement sur
  des noms de colonnes Grist codés en dur (`RGPD_Consent`, `RGPD_Consent_Date`) — qui sont en
  réalité les noms des **champs internes JS**, pas les colonnes Grist réelles
  (`RGPD_Consentement`, `RGPD_Date_Consentement`, cf. `column-mapping.js`). La lecture
  (`src/data/load.js`) utilisait bien le mapping ; seule l'écriture le contournait.
- **Correction** : `setContactConsent()` utilise désormais `setField(record, 'contacts',
  'consent', ...)` / `setField(record, 'contacts', 'consentDate', ...)`, comme le reste du
  code. Ajout au passage d'un toast d'erreur en cas d'échec de sauvegarde (absent avant), et
  correction d'une fuite d'URL blob dans l'export de données contact (`URL.revokeObjectURL`
  manquant).
- **Scénario de test** : `src/crud/contacts.test.js` — coche puis décoche le consentement
  sur un contact seedé dans le mock Grist, vérifie que `RGPD_Consentement` /
  `RGPD_Date_Consentement` sont bien écrits, et que les anciens noms erronés
  (`RGPD_Consent`/`RGPD_Consent_Date`) ne sont jamais recréés (régression).
- **Résultat** : ✅ 3 tests passent.

### Mapping de table jamais relu (`GUIDE_MAPPING.md`)

- **Contexte** : `GUIDE_MAPPING.md` documente un scénario où l'utilisateur remappe le widget
  sur ses propres tables Grist existantes (ex. `compte_name` → table `Clients` au lieu de
  `CRM_Comptes`), via la colonne `Nom_Table` de `CRM_Configuration`.
- **Cause racine** : `loadColumnMapping()` (`src/config/column-mapping.js`) ne lisait que
  `Nom_Colonne` — jamais `Nom_Table`. Les tables (`COMPTES_TABLE`, `CONTACTS_TABLE`, etc.)
  restaient donc figées sur leurs valeurs par défaut, quoi que l'utilisateur configure.
- **Correction** : `loadColumnMapping()` lit aussi `Nom_Table` et appelle la nouvelle
  fonction `applyTableMapping()` (`src/config/tables.js`), qui réaffecte les variables de
  table exportées.
- **Scénario de test** : `src/config/column-mapping.test.js` — remappe `compte_name`/
  `compte_type` vers une table `Clients`, vérifie que `COMPTES_TABLE` devient `'Clients'` et
  que `getColumnName('comptes', 'name')` renvoie la bonne colonne ; vérifie aussi qu'un
  remap partiel (une seule entité) laisse les autres tables intactes, et que l'absence de
  remap garde les valeurs par défaut.
- **Résultat** : ✅ 3 tests passent.

### Colonne Prochaine_Action en Texte libre au lieu de Choix unique

- **Contexte** : le champ "Prochaine action" est un menu déroulant dans le widget, mais la
  colonne Grist sous-jacente était de type `Text` — donc en texte libre si on l'ouvrait
  directement dans la grille Grist.
- **Correction** : colonne créée en type `Choice` pour les nouveaux documents
  (`src/data/schema.js`), migration `ModifyColumn` pour les documents existants, et
  synchronisation de la liste de choix (actions prospect + client fusionnées) au chargement
  et à chaque modification des actions dans Paramètres.
- **Scénario de test** : `src/data/schema.test.js` — vérifie que `ensureTables()` crée bien
  `Prochaine_Action` en type `Choice` sur un document neuf.
- **Résultat** : ✅ couvert (voir aussi les tests de migration email ci-dessous, même
  fichier).

### Retrait des fonctionnalités email et appel

- **Contexte** : demande client — le widget ne doit plus envoyer d'email ni déclencher
  d'appel depuis l'interface (suppression des boutons Appeler/Envoyer email/Envoyer
  contrat/Relancer, des modèles d'email, du webhook n8n, de la sélection multiple en vue
  Liste, et des colonnes `Email_Status`/`Email_Sujet`/`Email_Corps`/`Email_Destinataire`).
- **Scénario de test / non-régression** :
  - `src/crud/comptes.test.js` — vérifie qu'un compte nouvellement créé n'a plus de champ
    `Email_Status`.
  - `src/data/schema.test.js` — sur un document **existant créé avant le retrait**
    (colonnes email présentes), vérifie que la migration de nettoyage supprime bien les 4
    colonnes de `CRM_Comptes` (sans toucher aux autres données du compte), et supprime les
    réglages `webhook_url`/`email_templates` de `CRM_Parametres` tout en conservant les
    autres réglages (ex. `kanban_statuses`).
- **Résultat** : ✅ couvert par 4 tests dans `schema.test.js` + 1 dans `comptes.test.js`.
- **Non couvert par les tests automatisés** : l'absence des boutons dans l'interface
  (DOM généré par les vues) — à vérifier manuellement, voir checklist ci-dessous.

### Export CSV

- **Contexte** : seul canal d'export restant depuis le retrait de l'export PDF.
- **Scénario de test** : `src/io/export.test.js` — génère un CSV à partir d'un compte
  seedé dans l'état en mémoire, capture le `Blob` réellement produit (interception de
  `URL.createObjectURL`), et vérifie l'en-tête, une ligne de données, et l'échappement
  correct des virgules et retours à la ligne dans les champs.
- **Résultat** : ✅ 2 tests passent.
- **Limite connue non testée** : le format généré n'échappe pas les valeurs commençant par
  `=`, `+`, `-` ou `@` (risque d'injection CSV/formule à l'ouverture dans Excel) — signalé
  dans la revue de code du 2026-07-07, pas encore corrigé.

---

## Checklist de test manuel

À exécuter dans un vrai document Grist (`http://localhost:8092/index.html` en widget
personnalisé), après chaque changement structurel important.

- [ ] **Création de compte** : créer un prospect et un client depuis les deux boutons dédiés,
      vérifier l'ouverture de la fiche en mode édition.
- [ ] **Kanban** : glisser une fiche vers l'étape "Contrat signé" → passe bien en type
      client ; vers "Perdu" → les relances s'arrêtent (plus de badge de relance).
- [ ] **RGPD** : cocher le consentement d'un contact, **recharger le widget**, vérifier que
      la case est toujours cochée avec sa date.
- [ ] **Mapping de table** : sur un document de test, configurer `CRM_Configuration` pour
      pointer `compte_name` vers une table existante différente, recharger, vérifier que le
      widget lit/écrit bien dans cette table (et pas dans `CRM_Comptes`).
- [ ] **Prochaine action** : ouvrir la colonne `Prochaine_Action` directement dans la grille
      Grist (hors widget) et vérifier qu'elle propose un menu déroulant (Choix), pas du texte
      libre.
- [ ] **Absence email/appel** : parcourir la fiche compte, la vue Liste et Paramètres —
      vérifier qu'aucun bouton Appeler/Email/Webhook/Modèles n'est visible nulle part.
- [ ] **Migration destructive** : sur une **copie** d'un document créé avant le retrait des
      emails (avec des colonnes `Email_Status` etc. déjà peuplées), charger le widget et
      vérifier dans la grille Grist que ces colonnes ont bien disparu — irréversible, donc à
      tester uniquement sur une copie, jamais sur le document de production directement.
- [ ] **Import/Export CSV** : exporter, réimporter le même fichier, vérifier qu'aucune ligne
      n'est perdue ni dupliquée.
