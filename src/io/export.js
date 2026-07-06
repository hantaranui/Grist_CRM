// Export des comptes en CSV et PDF (jsPDF, chargé globalement via vendor).

import { comptes } from '../state.js';
import { escapeCsv, capitalize, formatAmount } from '../utils/format.js';
import { formatDate } from '../utils/dates.js';
import { getEquipeMemberName, getSignedContractsTotal } from '../data/relations.js';
import { showToast, t, currentLang, getAccountTypeLabel, getStatusLabel } from '../app.js';

export function exportComptesToCsv() {
  var headers = ['Nom', 'Type', 'Statut', 'Priorité', 'Responsable', 'Montant', 'Total contrats signés', 'Prochaine action', 'Date prochaine action', 'Date de relance', 'Catégorie', 'Tag', 'Notes'];
  var rows = [headers.join(',')];
  comptes.forEach(function(c) {
    rows.push([
      escapeCsv(c.Name), escapeCsv(getAccountTypeLabel(c.Type)), escapeCsv(getStatusLabel(c.Status)), escapeCsv(t('priority' + capitalize(c.Priority))),
      escapeCsv(getEquipeMemberName(c.Responsible)), escapeCsv(c.Amount), escapeCsv(getSignedContractsTotal(c.id)),
      escapeCsv(c.Next_Action), escapeCsv(c.Next_Action_Date ? formatDate(c.Next_Action_Date) : ''),
      escapeCsv(c.Relance_Date ? formatDate(c.Relance_Date) : ''), escapeCsv(c.Category), escapeCsv(c.Tag), escapeCsv(c.Description)
    ].join(','));
  });
  var csv = '﻿' + rows.join('\n');
  var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  var link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'crm_export_' + new Date().toISOString().split('T')[0] + '.csv';
  link.click();
  showToast(t('exportCsv') + ' ✓', 'success');
}

export function exportComptesToPdf() {
  if (!window.jspdf) {
    showToast(currentLang === 'fr' ? 'Librairie PDF non chargée' : 'PDF library not loaded', 'error');
    return;
  }
  var jsPDF = window.jspdf.jsPDF;
  var doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(16);
  doc.text(currentLang === 'fr' ? 'Export CRM — Comptes' : 'CRM Export — Accounts', 40, 36);
  doc.setFontSize(9);
  doc.text((currentLang === 'fr' ? 'Généré le ' : 'Generated on ') + new Date().toLocaleDateString('fr-FR'), 40, 52);

  var headers = ['Nom', 'Type', 'Statut', 'Priorité', 'Responsable', 'Montant', 'Prochaine action', 'Relance'];
  var colWidths = [140, 70, 100, 70, 110, 80, 200, 80];
  var startX = 40;
  var y = 80;
  var rowHeight = 18;

  function drawRow(values, isHeader) {
    var x = startX;
    doc.setFontSize(8);
    doc.setFont(undefined, isHeader ? 'bold' : 'normal');
    if (isHeader) { doc.setFillColor(241, 245, 249); doc.rect(startX, y - 12, colWidths.reduce(function(a, b) { return a + b; }, 0), rowHeight, 'F'); }
    values.forEach(function(v, i) {
      doc.text(String(v || ''), x + 4, y);
      x += colWidths[i];
    });
    y += rowHeight;
  }

  drawRow(headers, true);
  comptes.forEach(function(c) {
    if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 50; drawRow(headers, true); }
    drawRow([
      c.Name, getAccountTypeLabel(c.Type), getStatusLabel(c.Status), t('priority' + capitalize(c.Priority)),
      getEquipeMemberName(c.Responsible), formatAmount(c.Amount), c.Next_Action, c.Relance_Date ? formatDate(c.Relance_Date) : ''
    ], false);
  });

  doc.save('crm_export_' + new Date().toISOString().split('T')[0] + '.pdf');
  showToast(t('exportPdf') + ' ✓', 'success');
}
