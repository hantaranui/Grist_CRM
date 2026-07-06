// Actions groupées (sélection multiple en vue Liste) : email groupé, relance
// groupée. Marque les comptes "À envoyer" (webhook natif Grist → n8n) ou,
// en secours, ouvre un brouillon mailto en copie cachée.

import { currentUserEmail, selectedCompteIds, clearSelectedComptes } from '../state.js';
import { COMPTES_TABLE } from '../config/tables.js';
import { fillTemplate, formatAmount } from '../utils/format.js';
import { getCompteById, getPrimaryContact, getEquipeMemberName } from '../data/relations.js';
import { loadAllData, logActivity } from '../data/load.js';
import { getVal } from '../ui/dom.js';
import { openExternalLink } from './contact-actions.js';
import { showToast, t, closeModal, getEmailTemplates, getWebhookUrl, renderTableView } from '../app.js';

// Détermine, pour chaque compte sélectionné, le contact à utiliser (principal, ou premier contact).
// Les comptes sans email valide sont écartés (avec message récapitulatif).
function resolveBulkRecipients(compteIds) {
  var recipients = [];
  var skipped = [];
  compteIds.forEach(function(compteId) {
    var compte = getCompteById(compteId);
    if (!compte) return;
    var contact = getPrimaryContact(compteId);
    if (!contact || !contact.Email) {
      skipped.push(compte.Name);
      return;
    }
    recipients.push({ compte: compte, contact: contact });
  });
  return { recipients: recipients, skipped: skipped };
}

export function triggerBulkAction(actionType) {
  if (selectedCompteIds.length === 0) return;
  var resolved = resolveBulkRecipients(selectedCompteIds);

  if (resolved.recipients.length === 0) {
    showToast('Aucun contact avec email parmi la sélection.', 'error');
    return;
  }
  if (resolved.skipped.length > 0) {
    showToast('Ignoré (pas de contact/email) : ' + resolved.skipped.join(', '), 'info');
  }

  openBulkActionModal(actionType, resolved.recipients);
}

function openBulkActionModal(actionType, recipients) {
  var modalContainer = document.getElementById('modal-container');
  var actionLabelText = actionType === 'relance' ? 'Relance groupée' : 'Email groupé';
  var defaultTemplateKey = actionType === 'relance' ? 'relance' : 'generique';
  var templateLabels = { relance: 'Relance', generique: 'Email générique', prospection: 'Prospection' };

  var html = '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">';
  html += '<div class="modal modal-small">';
  html += '<div class="modal-header"><h2>' + actionLabelText + '</h2><button class="modal-close" onclick="closeModal()">✕</button></div>';
  html += '<div class="modal-body">';
  html += '<p style="margin-bottom:12px;">' + recipients.length + ' destinataire(s) : ' + recipients.map(function(r) { return r.contact.Name; }).join(', ') + '</p>';

  html += '<label class="form-field"><span>Modèle d’email</span>';
  html += '<select id="bulk-template-select">';
  ['relance', 'generique', 'prospection'].forEach(function(key) {
    html += '<option value="' + key + '"' + (key === defaultTemplateKey ? ' selected' : '') + '>' + templateLabels[key] + '</option>';
  });
  html += '</select></label>';

  html += '<div class="rgpd-notice" style="background:#EAF6F8;color:#1B5C66;margin-top:10px;">✓ En validant, ces comptes passeront en « À envoyer » avec le sujet et le corps déjà personnalisés. Configurez un webhook natif Grist (Paramètres du document → Webhooks) sur la table CRM_Comptes pour déclencher l’envoi côté n8n dès ce changement — voir le bouton d’aide ci-dessous.</div>';

  html += '<p class="settings-hint" style="margin-top:10px;">Vous pouvez aussi ouvrir un brouillon dans votre messagerie (tous les destinataires en copie cachée), sans passer par n8n. <a href="#" onclick="event.preventDefault(); confirmBulkAction(\'' + actionType + '\');">Ouvrir un brouillon</a></p>';

  html += '</div>';
  html += '<div class="modal-footer">';
  html += '<button class="btn btn-secondary" onclick="closeModal()">' + t('cancel') + '</button>';
  html += '<button class="btn btn-primary" onclick="confirmBulkQueue(\'' + actionType + '\')">Marquer « À envoyer »</button>';
  html += '</div></div></div>';

  modalContainer.innerHTML = html;
  modalContainer.classList.remove('hidden');

  // stocke temporairement les destinataires résolus pour la confirmation
  window.__pendingBulkRecipients = recipients;
}

export async function confirmBulkQueue(actionType) {
  var recipients = window.__pendingBulkRecipients || [];
  var templateKey = getVal('bulk-template-select', actionType === 'relance' ? 'relance' : 'generique');
  closeModal();
  if (recipients.length === 0) return;

  var template = getEmailTemplates()[templateKey];
  var actions = recipients.map(function(r) {
    var vars = {
      contact: r.contact.Name || '',
      compte: r.compte.Name || '',
      responsable: getEquipeMemberName(r.compte.Responsible) || '',
      montant: formatAmount(r.compte.Amount)
    };
    var subject = fillTemplate(template.subject, vars);
    var body = fillTemplate(template.body, vars);
    return ['UpdateRecord', COMPTES_TABLE, r.compte.id, {
      Email_Status: 'a_envoyer',
      Email_Sujet: subject,
      Email_Corps: body,
      Email_Destinataire: r.contact.Email
    }];
  });

  try {
    await grist.docApi.applyUserActions(actions);
  } catch (e) {
    console.error('[CRM] Bulk queue error:', e);
    showToast('Erreur lors de la mise à jour des fiches.', 'error');
    return;
  }

  showToast(recipients.length + ' compte(s) marqué(s) « À envoyer » — le webhook Grist se charge de l’envoi', 'success');

  recipients.forEach(function(r) {
    logActivity(actionType === 'relance' ? 'action_bulk_relance' : 'action_bulk_email', r.compte.id, r.compte.Name, r.contact.Name);
  });

  window.__pendingBulkRecipients = null;
  clearSelectedComptes();
  await loadAllData();
  renderTableView();
}

export function confirmBulkAction(actionType) {
  var recipients = window.__pendingBulkRecipients || [];
  closeModal();
  if (recipients.length === 0) return;

  var webhookUrl = getWebhookUrl();
  var templateKey = actionType === 'relance' ? 'relance' : 'generique';
  var template = getEmailTemplates()[templateKey];

  if (webhookUrl) {
    // Voie n8n / Power Automate : un seul POST avec la liste complète, personnalisation côté serveur
    var payloadRecipients = recipients.map(function(r) {
      var vars = {
        contact: r.contact.Name || '',
        compte: r.compte.Name || '',
        responsable: getEquipeMemberName(r.compte.Responsible) || '',
        montant: formatAmount(r.compte.Amount)
      };
      return {
        email: r.contact.Email,
        contact: r.contact.Name,
        compte: r.compte.Name,
        subject: fillTemplate(template.subject, vars),
        body: fillTemplate(template.body, vars)
      };
    });

    fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: actionType === 'relance' ? 'bulk_relance' : 'bulk_email',
        recipients: payloadRecipients
      })
    }).then(function() {
      showToast('Envoi groupé transmis à n8n (' + recipients.length + ' destinataires)', 'success');
    }).catch(function(e) {
      console.error('[CRM] Bulk webhook call failed:', e);
      showToast('Erreur lors de l’envoi au webhook.', 'error');
    });
  } else {
    // Fallback mailto groupé en Bcc : un seul message générique, destinataires invisibles entre eux
    var vars = { contact: '', compte: '', responsable: currentUserEmail || '', montant: '' };
    var subject = fillTemplate(template.subject, vars);
    var body = fillTemplate(template.body, vars);
    var bccList = recipients.map(function(r) { return r.contact.Email; }).join(',');
    var mailtoUrl = 'mailto:?bcc=' + encodeURIComponent(bccList) + '&subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    openExternalLink(mailtoUrl);
    showToast(t('actionLogged'), 'success');
  }

  recipients.forEach(function(r) {
    logActivity(actionType === 'relance' ? 'action_bulk_relance' : 'action_bulk_email', r.compte.id, r.compte.Name, r.contact.Name);
  });

  window.__pendingBulkRecipients = null;
  clearSelectedComptes();
  renderTableView();
}
