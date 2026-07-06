// Actions individuelles sur un contact : Appeler / Envoyer email / Envoyer
// contrat / Relancer. Ouvre un lien mailto:/tel: de façon fiable même dans un
// contexte de widget embarqué (iframe Grist) — un <a> cliqué par programmation
// est plus largement supporté que window.location.href dans ces contextes.

import { contacts } from '../state.js';
import { sanitize, formatAmount, fillTemplate } from '../utils/format.js';
import { getContactsForCompte, getContractsForCompte, getCompteById, getEquipeMemberName } from '../data/relations.js';
import { logActivity } from '../data/load.js';
import { showToast, t, closeModal, getEmailTemplates, getWebhookUrl } from '../app.js';

export function openExternalLink(url) {
  var link = document.createElement('a');
  link.href = url;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function triggerContactAction(compteId, actionType) {
  var compteContacts = getContactsForCompte(compteId);
  if (compteContacts.length === 0) {
    showToast(t('noContact'), 'error');
    return;
  }
  if (compteContacts.length === 1) {
    executeContactAction(compteId, compteContacts[0].id, actionType);
    return;
  }
  openChooseContactModal(compteId, actionType, compteContacts);
}

function openChooseContactModal(compteId, actionType, compteContacts) {
  var modalContainer = document.getElementById('modal-container');
  var html = '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">';
  html += '<div class="modal modal-small">';
  html += '<div class="modal-header"><h2>' + t('chooseContact') + '</h2><button class="modal-close" onclick="closeModal()">✕</button></div>';
  html += '<div class="modal-body"><div class="sub-list">';
  compteContacts.forEach(function(c) {
    html += '<div class="sub-item contact-choice-item" onclick="closeModal(); executeContactAction(' + compteId + ', ' + c.id + ', \'' + actionType + '\')">';
    html += '<div class="sub-item-main"><strong>' + sanitize(c.Name) + '</strong>';
    if (c.Is_Primary) html += ' <span class="badge-primary">Principal</span>';
    html += '<div class="sub-item-detail">' + [c.Role, c.Email, c.Phone].filter(Boolean).map(sanitize).join(' · ') + '</div></div>';
    html += '</div>';
  });
  html += '</div></div></div></div>';
  modalContainer.innerHTML = html;
  modalContainer.classList.remove('hidden');
}

export function executeContactAction(compteId, contactId, actionType) {
  var compte = getCompteById(compteId);
  var contact = contacts.find(function(c) { return c.id === contactId; });
  if (!compte || !contact) return;

  if (actionType === 'call') {
    if (!contact.Phone) { showToast(t('noPhone'), 'error'); return; }
    openExternalLink('tel:' + contact.Phone.replace(/\s+/g, ''));
    logActivity('action_call', compteId, compte.Name, contact.Name);
    showToast(t('actionLogged'), 'success');
    return;
  }

  if (!contact.Email) { showToast(t('noEmail'), 'error'); return; }

  var templateKey = actionType === 'contract' ? 'contrat' : (actionType === 'relance' ? 'relance' : (actionType === 'prospection' ? 'prospection' : 'generique'));
  var template = getEmailTemplates()[templateKey];
  var vars = {
    contact: contact.Name || '',
    compte: compte.Name || '',
    responsable: getEquipeMemberName(compte.Responsible) || '',
    montant: formatAmount(compte.Amount)
  };
  var subject = fillTemplate(template.subject, vars);
  var body = fillTemplate(template.body, vars);

  // Trouver le fichier contrat attaché (priorité : signé > en_cours, puis plus récent)
  var contractFile = null;
  if (actionType === 'contract') {
    var compteContracts = getContractsForCompte(compteId).filter(function(c) { return c.Fichier_Nom && c.Fichier_Data; });
    if (compteContracts.length > 0) {
      contractFile = compteContracts.find(function(c) { return c.Status === 'signe'; }) || compteContracts[compteContracts.length - 1];
    }
  }

  var mailtoUrl = 'mailto:' + encodeURIComponent(contact.Email) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  openExternalLink(mailtoUrl);

  // Télécharger le fichier automatiquement si présent (mailto ne peut pas attacher de fichiers)
  if (contractFile) {
    var link = document.createElement('a');
    link.href = 'data:' + (contractFile.Fichier_Type || 'application/octet-stream') + ';base64,' + contractFile.Fichier_Data;
    link.download = contractFile.Fichier_Nom;
    link.click();
    showToast(
      '📎 Fichier téléchargé : ' + contractFile.Fichier_Nom + ' — pensez à l\'attacher dans votre messagerie',
      'info', 6000
    );
  }

  var actionLabel = actionType === 'contract' ? 'action_send_contract' : (actionType === 'relance' ? 'action_relance' : (actionType === 'prospection' ? 'action_prospection' : 'action_email'));
  logActivity(actionLabel, compteId, compte.Name, contact.Name);
  if (!contractFile) showToast(t('actionLogged'), 'success');

  // Webhook optionnel (envoi automatisé via service externe — voir Paramètres)
  var webhookUrl = getWebhookUrl();
  if (webhookUrl) {
    var webhookPayload = {
      type: actionLabel,
      compte: compte.Name,
      contact: contact.Name,
      email: contact.Email,
      subject: subject,
      body: body
    };
    if (contractFile) {
      webhookPayload.attachment_name = contractFile.Fichier_Nom;
      webhookPayload.attachment_type = contractFile.Fichier_Type;
      webhookPayload.attachment_data = contractFile.Fichier_Data;
    }
    fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(webhookPayload)
    }).catch(function(e) { console.log('[CRM] Webhook call failed:', e.message); });
  }
}
