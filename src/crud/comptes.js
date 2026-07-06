// CRUD sur CRM_Comptes (créer, sauvegarder depuis la fiche, supprimer).

import { isOwner } from '../state.js';
import { COMPTES_TABLE, CONTACTS_TABLE, CONTRATS_TABLE, COMMENTAIRES_TABLE, TACHES_TABLE } from '../config/tables.js';
import { getColumnName, setField } from '../config/column-mapping.js';
import { toEpoch } from '../utils/dates.js';
import { getDepartementFromZip } from '../utils/geo.js';
import { getVal } from '../ui/dom.js';
import { loadAllData, logActivity } from '../data/load.js';
import {
  getCompteById, getPrimaryContact, getContactsForCompte, getContractsForCompte,
  getCommentsForCompte, getTasksForCompte
} from '../data/relations.js';
import { showToast, t, getKanbanStatuses, getStatusLabel, openEditCompteModal, showConfirmModal, closeModal, setEditModalActiveTab, clearEditModalDraft } from '../app.js';

export async function createCompte(initialType) {
  var record = {};
  setField(record, 'comptes', 'name', '');
  setField(record, 'comptes', 'type', initialType || 'prospect');
  setField(record, 'comptes', 'status', getKanbanStatuses()[0].key);
  setField(record, 'comptes', 'priority', 'medium');
  setField(record, 'comptes', 'createdAt', Math.floor(Date.now() / 1000));
  record.Email_Status = 'brouillon';

  try {
    var res = await grist.docApi.applyUserActions([['AddRecord', COMPTES_TABLE, null, record]]);
    var newId = (res && res.retValues && res.retValues[0]) || res;
    showToast(t('compteCreated'), 'success');
    logActivity('compte_created', newId, '', '');
    await loadAllData();
    setEditModalActiveTab('info');
    openEditCompteModal(newId, true);
  } catch (e) {
    console.error('[CRM] Error creating compte:', e);
    showToast('Erreur : ' + e.message, 'error');
  }
}

export async function saveCompteFromModal(compteId) {
  var nameEl = document.getElementById('compte-name');
  var name = nameEl ? nameEl.value.trim() : '';
  if (!name) { showToast('Le nom est obligatoire', 'error'); return; }

  var record = {};
  setField(record, 'comptes', 'name', name);
  setField(record, 'comptes', 'type', getVal('compte-type', 'prospect'));
  setField(record, 'comptes', 'status', getVal('compte-status', getKanbanStatuses()[0].key));
  setField(record, 'comptes', 'priority', getVal('compte-priority', 'medium'));
  setField(record, 'comptes', 'responsible', parseInt(getVal('compte-responsible', '0')) || 0);
  setField(record, 'comptes', 'amount', parseFloat(getVal('compte-amount', '0')) || 0);
  setField(record, 'comptes', 'nextAction', getVal('compte-next-action', ''));
  setField(record, 'comptes', 'nextActionDate', toEpoch(getVal('compte-next-action-date', '')));
  setField(record, 'comptes', 'relanceDate', toEpoch(getVal('compte-relance-date', '')));
  setField(record, 'comptes', 'category', getVal('compte-category', ''));
  setField(record, 'comptes', 'tag', getVal('compte-tag', ''));
  setField(record, 'comptes', 'description', getVal('compte-description', ''));
  setField(record, 'comptes', 'website', getVal('compte-website', ''));
  setField(record, 'comptes', 'addressStreet', getVal('compte-address-street', ''));
  setField(record, 'comptes', 'addressZip', getVal('compte-address-zip', ''));
  setField(record, 'comptes', 'addressCity', getVal('compte-address-city', ''));
  var addressLat = getVal('compte-address-lat', '');
  var addressLng = getVal('compte-address-lng', '');
  record.Adresse_Lat = addressLat ? parseFloat(addressLat) : null;
  record.Adresse_Lng = addressLng ? parseFloat(addressLng) : null;
  record.Departement = getDepartementFromZip(getVal('compte-address-zip', '')) || '';

  var contactName = getVal('compte-contact-name', '').trim();
  var contactEmail = getVal('compte-contact-email', '').trim();
  var contactPhone = getVal('compte-contact-phone', '').trim();

  try {
    var oldCompte = getCompteById(compteId);
    await grist.docApi.applyUserActions([['UpdateRecord', COMPTES_TABLE, compteId, record]]);

    if (contactName) {
      var existingPrimary = getPrimaryContact(compteId);
      var contactRecord = {};
      setField(contactRecord, 'contacts', 'name', contactName);
      setField(contactRecord, 'contacts', 'email', contactEmail);
      setField(contactRecord, 'contacts', 'phone', contactPhone);
      if (existingPrimary) {
        await grist.docApi.applyUserActions([['UpdateRecord', CONTACTS_TABLE, existingPrimary.id, contactRecord]]);
      } else {
        setField(contactRecord, 'contacts', 'isPrimary', true);
        contactRecord.Compte_Id = compteId;
        await grist.docApi.applyUserActions([['AddRecord', CONTACTS_TABLE, null, contactRecord]]);
      }
    }

    showToast(t('compteUpdated'), 'success');
    var changes = [];
    if (oldCompte && oldCompte.Status !== record[getColumnName('comptes', 'status')]) {
      changes.push(getStatusLabel(oldCompte.Status) + ' → ' + getStatusLabel(record[getColumnName('comptes', 'status')]));
    }
    logActivity('compte_updated', compteId, name, changes.join(', '));
    closeModal();
    clearEditModalDraft();
    await loadAllData();
  } catch (e) {
    console.error('[CRM] Error updating compte:', e);
    showToast('Erreur : ' + e.message, 'error');
  }
}

export async function deleteCompte(compteId) {
  if (!isOwner) return;
  var compte = getCompteById(compteId);
  var confirmed = await showConfirmModal(t('confirmDelete'), 'Supprimer la fiche');
  if (!confirmed) return;
  try {
    var actions = [];
    getContactsForCompte(compteId).forEach(function(c) { actions.push(['RemoveRecord', CONTACTS_TABLE, c.id]); });
    getContractsForCompte(compteId).forEach(function(c) { actions.push(['RemoveRecord', CONTRATS_TABLE, c.id]); });
    getCommentsForCompte(compteId).forEach(function(c) { actions.push(['RemoveRecord', COMMENTAIRES_TABLE, c.id]); });
    getTasksForCompte(compteId).forEach(function(t2) { actions.push(['RemoveRecord', TACHES_TABLE, t2.id]); });
    actions.push(['RemoveRecord', COMPTES_TABLE, compteId]);
    await grist.docApi.applyUserActions(actions);
    showToast(t('compteDeleted'), 'info');
    logActivity('compte_deleted', compteId, compte ? compte.Name : '', '');
    await loadAllData();
  } catch (e) {
    console.error('[CRM] Error deleting compte:', e);
    showToast('Erreur : ' + e.message, 'error');
  }
}
