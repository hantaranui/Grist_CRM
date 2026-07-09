// Création des tables CRM au premier chargement + migrations pour les
// documents créés avant l'introduction de certaines colonnes/fonctionnalités.

import {
  COMPTES_TABLE, CONTACTS_TABLE, CONTRATS_TABLE, COMMENTAIRES_TABLE, TACHES_TABLE, EQUIPE_TABLE,
  PARAMETRES_TABLE, JOURNAL_TABLE
} from '../config/tables.js';
import { getDepartementFromZip } from '../utils/geo.js';
import { showToast, t } from '../app.js';

// Synchronise la liste de choix (widgetOptions.choices) d'une colonne Grist de type Choice,
// pour que les valeurs personnalisées (types de comptes, étapes du pipeline) apparaissent
// dans le menu déroulant natif de Grist, et pas seulement comme texte libre.
export async function syncChoiceColumnOptions(tableName, columnName, items) {
  try {
    var choices = items.map(function(it) { return it.key; });
    var choiceOptions = {};
    items.forEach(function(it) {
      choiceOptions[it.key] = { fillColor: it.color || '#CCCCCC', textColor: '#271A79' };
    });
    await grist.docApi.applyUserActions([
      ['ModifyColumn', tableName, columnName, { widgetOptions: JSON.stringify({ choices: choices, choiceOptions: choiceOptions }) }]
    ]);
  } catch (e) {
    console.error('[CRM] Échec synchronisation des choix pour ' + tableName + '.' + columnName + ' :', e.message);
  }
}

export async function ensureTables() {
  try {
    var existingTables = await grist.docApi.listTables();

    // --- CRM_Equipe (membres de l'équipe — pour Responsable et Assigné à) ---
    if (existingTables.indexOf(EQUIPE_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', EQUIPE_TABLE, [
          { id: 'Nom', type: 'Text' },
          { id: 'Email', type: 'Text' },
          { id: 'Role', type: 'Choice', widgetOptions: JSON.stringify({ choices: [] }) }
        ]]
      ]);
    }

    // --- CRM_Comptes (table principale : clients / prospects / anciens clients) ---
    if (existingTables.indexOf(COMPTES_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', COMPTES_TABLE, [
          { id: 'Nom', type: 'Text' },
          { id: 'Type', type: 'Choice', widgetOptions: JSON.stringify({ choices: ['client', 'prospect', 'ancien'], choiceOptions: {
            client: { fillColor: '#42B6C8', textColor: '#271A79' },
            prospect: { fillColor: '#B9FFB7', textColor: '#271A79' },
            ancien: { fillColor: '#EEFFEE', textColor: '#271A79' }
          } }) },
          { id: 'Statut', type: 'Choice', widgetOptions: JSON.stringify({ choices: ['premier_contact', 'negociation', 'signature', 'signe'] }) },
          { id: 'Priorite', type: 'Choice', widgetOptions: JSON.stringify({ choices: ['high', 'medium', 'low'] }) },
          { id: 'Responsable', type: 'Ref:' + EQUIPE_TABLE },
          { id: 'Montant', type: 'Numeric' },
          { id: 'Prochaine_Action', type: 'Choice', widgetOptions: JSON.stringify({ choices: [] }) },
          { id: 'Date_Prochaine_Action', type: 'Date' },
          { id: 'Date_Relance', type: 'Date' },
          { id: 'Categorie', type: 'Choice', widgetOptions: JSON.stringify({ choices: [] }) },
          { id: 'Tag', type: 'Choice', widgetOptions: JSON.stringify({ choices: [] }) },
          { id: 'Description', type: 'Text' },
          { id: 'Site_Web', type: 'Text' },
          { id: 'Adresse_Rue', type: 'Text' },
          { id: 'Adresse_Code_Postal', type: 'Text' },
          { id: 'Adresse_Ville', type: 'Text' },
          { id: 'Adresse_Lat', type: 'Numeric' },
          { id: 'Adresse_Lng', type: 'Numeric' },
          { id: 'Departement', type: 'Text' },
          { id: 'Cree_Le', type: 'Date' },
          { id: 'Client_Depuis', type: 'Date' }
        ]]
      ]);
    }

    // --- CRM_Contacts (1-N : interlocuteurs d'un compte) ---
    if (existingTables.indexOf(CONTACTS_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', CONTACTS_TABLE, [
          { id: 'Compte_Id', type: 'Ref:' + COMPTES_TABLE },
          { id: 'Nom', type: 'Text' },
          { id: 'Email', type: 'Text' },
          { id: 'Telephone', type: 'Text' },
          { id: 'Fonction', type: 'Text' },
          { id: 'Principal', type: 'Bool' },
          { id: 'RGPD_Consentement', type: 'Bool' },
          { id: 'RGPD_Date_Consentement', type: 'Date' }
        ]]
      ]);
    }

    // --- CRM_Contrats (1-N : contrats liés à un compte, avec pièce jointe) ---
    if (existingTables.indexOf(CONTRATS_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', CONTRATS_TABLE, [
          { id: 'Compte_Id', type: 'Ref:' + COMPTES_TABLE },
          { id: 'Intitule', type: 'Text' },
          { id: 'Montant', type: 'Numeric' },
          { id: 'Statut', type: 'Choice', widgetOptions: JSON.stringify({ choices: ['en_cours', 'signe', 'termine', 'annule'] }) },
          { id: 'Date_Debut', type: 'Date' },
          { id: 'Date_Fin', type: 'Date' },
          { id: 'Fichier_Nom', type: 'Text' },
          { id: 'Fichier_Type', type: 'Text' },
          { id: 'Fichier_Data', type: 'Text' }
        ]]
      ]);
    }

    // --- CRM_Commentaires (fil d'historique / notes horodatées par compte) ---
    if (existingTables.indexOf(COMMENTAIRES_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', COMMENTAIRES_TABLE, [
          { id: 'Compte_Id', type: 'Ref:' + COMPTES_TABLE },
          { id: 'Auteur', type: 'Text' },
          { id: 'Contenu', type: 'Text' },
          { id: 'Cree_Le', type: 'Date' }
        ]]
      ]);
    }

    // --- CRM_Taches (tâches / relances liées à un compte — propre au CRM) ---
    if (existingTables.indexOf(TACHES_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', TACHES_TABLE, [
          { id: 'Compte_Id', type: 'Ref:' + COMPTES_TABLE },
          { id: 'Titre', type: 'Text' },
          { id: 'Statut', type: 'Choice', widgetOptions: JSON.stringify({ choices: ['a_faire', 'fait'] }) },
          { id: 'Date_Echeance', type: 'Date' },
          { id: 'Assigne_A', type: 'Ref:' + EQUIPE_TABLE },
          { id: 'Cree_Le', type: 'Date' }
        ]]
      ]);
    }

    // --- CRM_Parametres (préférences widget : statuts Kanban personnalisés, etc.) ---
    if (existingTables.indexOf(PARAMETRES_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', PARAMETRES_TABLE, [
          { id: 'Cle', type: 'Text' },
          { id: 'Valeur', type: 'Text' }
        ]]
      ]);
    }

    // --- CRM_JournalActivite (traçabilité — utile aussi pour le RGPD) ---
    if (existingTables.indexOf(JOURNAL_TABLE) === -1) {
      await grist.docApi.applyUserActions([
        ['AddTable', JOURNAL_TABLE, [
          { id: 'Horodatage', type: 'Date' },
          { id: 'Email_Utilisateur', type: 'Text' },
          { id: 'Action', type: 'Text' },
          { id: 'Compte_Id', type: 'Int' },
          { id: 'Nom_Compte', type: 'Text' },
          { id: 'Details', type: 'Text' }
        ]]
      ]);
    }

    // Migration : ajouter la colonne calculée Total_Contrats sur CRM_Comptes
    // (créée après coup car la formule référence CRM_Contrats, qui doit déjà exister)
    try {
      var compteCols = Object.keys(await grist.docApi.fetchTable(COMPTES_TABLE));
      if (compteCols.indexOf('Total_Contrats') === -1) {
        await grist.docApi.applyUserActions([
          ['AddColumn', COMPTES_TABLE, 'Total_Contrats', {
            type: 'Numeric',
            isFormula: true,
            formula: 'sum([c.Montant for c in ' + CONTRATS_TABLE + '.lookupRecords(Compte_Id=$id) if c.Statut == "signe"])'
          }]
        ]);
        console.log('[CRM] Total_Contrats ajouté à ' + COMPTES_TABLE);
      }
    } catch (e) {
      console.log('[CRM] Migration Total_Contrats ignorée :', e.message);
    }

    // Migration : ajouter Site_Web et les champs d'adresse sur CRM_Comptes
    // (pour les documents créés avant l'introduction de ces champs)
    try {
      var compteColsAddr = Object.keys(await grist.docApi.fetchTable(COMPTES_TABLE));
      var addressFields = [
        ['Site_Web', 'Text'],
        ['Adresse_Rue', 'Text'],
        ['Adresse_Code_Postal', 'Text'],
        ['Adresse_Ville', 'Text']
      ];
      for (var af = 0; af < addressFields.length; af++) {
        var fieldName = addressFields[af][0];
        var fieldType = addressFields[af][1];
        if (compteColsAddr.indexOf(fieldName) === -1) {
          await grist.docApi.applyUserActions([
            ['AddColumn', COMPTES_TABLE, fieldName, { type: fieldType }]
          ]);
          console.log('[CRM] ' + fieldName + ' ajouté à ' + COMPTES_TABLE);
        }
      }
    } catch (e) {
      console.log('[CRM] Migration Site_Web/Adresse ignorée :', e.message);
    }

    // Migration : suppression de la file d'attente email (fonctionnalité retirée) sur les
    // documents créés avant sa suppression — colonnes de CRM_Comptes et réglages associés.
    try {
      var compteColsEmailCleanup = Object.keys(await grist.docApi.fetchTable(COMPTES_TABLE));
      var emailColsToRemove = ['Email_Status', 'Email_Sujet', 'Email_Corps', 'Email_Destinataire'];
      for (var ec = 0; ec < emailColsToRemove.length; ec++) {
        if (compteColsEmailCleanup.indexOf(emailColsToRemove[ec]) !== -1) {
          await grist.docApi.applyUserActions([['RemoveColumn', COMPTES_TABLE, emailColsToRemove[ec]]]);
          console.log('[CRM] ' + emailColsToRemove[ec] + ' supprimée de ' + COMPTES_TABLE);
        }
      }
    } catch (e) {
      console.error('[CRM] Nettoyage colonnes email ignoré :', e.message);
    }

    // Nettoyage des réglages obsolètes (fonctionnalités email/webhook et masquage Kanban
    // par délai, toutes deux retirées) sur les documents créés avant leur suppression.
    try {
      var paramsDataCleanup = await grist.docApi.fetchTable(PARAMETRES_TABLE);
      if (paramsDataCleanup && paramsDataCleanup.id) {
        var obsoleteSettingKeys = ['webhook_url', 'email_templates', 'kanban_hide_client_days'];
        var removeSettingActions = [];
        for (var ps = 0; ps < paramsDataCleanup.id.length; ps++) {
          if (obsoleteSettingKeys.indexOf(paramsDataCleanup.Cle[ps]) !== -1) {
            removeSettingActions.push(['RemoveRecord', PARAMETRES_TABLE, paramsDataCleanup.id[ps]]);
          }
        }
        if (removeSettingActions.length) await grist.docApi.applyUserActions(removeSettingActions);
      }
    } catch (e) {
      console.error('[CRM] Nettoyage réglages obsolètes ignoré :', e.message);
    }

    try {
      var compteColsClient = Object.keys(await grist.docApi.fetchTable(COMPTES_TABLE));
      if (compteColsClient.indexOf('Client_Depuis') === -1) {
        await grist.docApi.applyUserActions([['AddColumn', COMPTES_TABLE, 'Client_Depuis', { type: 'Date' }]]);
        console.log('[CRM] Client_Depuis ajouté à ' + COMPTES_TABLE);
      }
    } catch (e) {
      console.error('[CRM] Migration Client_Depuis ignorée :', e.message);
    }

    try {
      var compteColsGeo = Object.keys(await grist.docApi.fetchTable(COMPTES_TABLE));
      if (compteColsGeo.indexOf('Adresse_Lat') === -1) {
        await grist.docApi.applyUserActions([['AddColumn', COMPTES_TABLE, 'Adresse_Lat', { type: 'Numeric' }]]);
      }
      if (compteColsGeo.indexOf('Adresse_Lng') === -1) {
        await grist.docApi.applyUserActions([['AddColumn', COMPTES_TABLE, 'Adresse_Lng', { type: 'Numeric' }]]);
      }
      if (compteColsGeo.indexOf('Departement') === -1) {
        await grist.docApi.applyUserActions([['AddColumn', COMPTES_TABLE, 'Departement', { type: 'Text' }]]);
        // Backfill : calcule le département des fiches déjà existantes à partir de leur code postal
        var compteDataBackfill = await grist.docApi.fetchTable(COMPTES_TABLE);
        if (compteDataBackfill && compteDataBackfill.id) {
          var backfillActions = [];
          for (var bf = 0; bf < compteDataBackfill.id.length; bf++) {
            var zipBf = compteDataBackfill.Adresse_Code_Postal ? compteDataBackfill.Adresse_Code_Postal[bf] : '';
            var deptBf = getDepartementFromZip(zipBf);
            if (deptBf) backfillActions.push(['UpdateRecord', COMPTES_TABLE, compteDataBackfill.id[bf], { Departement: deptBf }]);
          }
          if (backfillActions.length) await grist.docApi.applyUserActions(backfillActions);
        }
      }
    } catch (e) {
      console.error('[CRM] Migration Departement ignorée :', e.message);
    }

    // Migration : Prochaine_Action était en Texte libre, passe en Choix unique
    // (les valeurs stockées, des clés comme 'appel_1', restent valides dans les deux cas).
    try {
      await grist.docApi.applyUserActions([
        ['ModifyColumn', COMPTES_TABLE, 'Prochaine_Action', { type: 'Choice' }]
      ]);
    } catch (e) {
      console.error('[CRM] Migration Prochaine_Action (Choix) ignorée :', e.message);
    }

    // Migration : Tag était en Texte libre, passe en Choix unique (la liste des valeurs est
    // désormais gérée dans Paramètres — cf. getTagsList() dans settings-domain.js) ; les
    // valeurs déjà stockées restent valides dans les deux cas.
    try {
      await grist.docApi.applyUserActions([
        ['ModifyColumn', COMPTES_TABLE, 'Tag', { type: 'Choice' }]
      ]);
    } catch (e) {
      console.error('[CRM] Migration Tag (Choix) ignorée :', e.message);
    }

    // Migration : la table CRM_Tags (jamais exploitée par le widget) est retirée au profit
    // de la liste de choix gérée dans Paramètres, sur la colonne Tag elle-même.
    try {
      var tablesForTagsCleanup = await grist.docApi.listTables();
      if (tablesForTagsCleanup.indexOf('CRM_Tags') !== -1) {
        await grist.docApi.applyUserActions([['RemoveTable', 'CRM_Tags']]);
        console.log('[CRM] Table CRM_Tags supprimée (remplacée par la liste de choix Tag)');
      }
    } catch (e) {
      console.error('[CRM] Suppression de CRM_Tags ignorée :', e.message);
    }

    // Migration : Categorie était en Texte libre, passe en Choix unique (la liste des valeurs
    // est désormais gérée dans Paramètres — cf. getCategoriesList() dans settings-domain.js) ;
    // les valeurs déjà stockées restent valides dans les deux cas.
    try {
      await grist.docApi.applyUserActions([
        ['ModifyColumn', COMPTES_TABLE, 'Categorie', { type: 'Choice' }]
      ]);
    } catch (e) {
      console.error('[CRM] Migration Categorie (Choix) ignorée :', e.message);
    }

    // Migration : la table CRM_Categories (jamais exploitée par le widget) est retirée au
    // profit de la liste de choix gérée dans Paramètres, sur la colonne Categorie elle-même.
    try {
      var tablesForCategoriesCleanup = await grist.docApi.listTables();
      if (tablesForCategoriesCleanup.indexOf('CRM_Categories') !== -1) {
        await grist.docApi.applyUserActions([['RemoveTable', 'CRM_Categories']]);
        console.log('[CRM] Table CRM_Categories supprimée (remplacée par la liste de choix Categorie)');
      }
    } catch (e) {
      console.error('[CRM] Suppression de CRM_Categories ignorée :', e.message);
    }

    // Migration : le système de mapping de colonnes (CRM_Configuration, remapping vers des
    // tables Grist existantes) est retiré — trop coûteux à finir proprement (éditeur de
    // mapping dans Paramètres) pour la valeur qu'il apportait. La table est supprimée si
    // présente ; le widget utilise désormais toujours ses propres tables CRM_*.
    try {
      var tablesForConfigCleanup = await grist.docApi.listTables();
      if (tablesForConfigCleanup.indexOf('CRM_Configuration') !== -1) {
        await grist.docApi.applyUserActions([['RemoveTable', 'CRM_Configuration']]);
        console.log('[CRM] Table CRM_Configuration supprimée (système de mapping retiré)');
      }
    } catch (e) {
      console.error('[CRM] Suppression de CRM_Configuration ignorée :', e.message);
    }

    // Le toast ne doit apparaître que si des tables ont réellement été créées
    // (sinon il s'affichait à chaque ouverture du widget, même sans rien créer).
    var finalTables = await grist.docApi.listTables();
    if (finalTables.length > existingTables.length) {
      showToast(t('tablesCreated'), 'success');
    }
  } catch (e) {
    console.error('[CRM] Error ensuring tables:', e);
  }
}
