import {
  isJournalIncomeType,
} from '../../../domain/policies/JournalExportFilterPolicy.js';
import { journalEntryTypeLabel } from '../../../presentation/JournalExportViewModel.js';
import { TimeManager } from '../../../../../shared/time/TimeManager.js';
import { formatEuro } from '../../../presentation/formatMoney.js';

/** Browser infrastructure — renders journal export PDF via jsPDF, fetched only when a PDF is asked for. */
export class BrowserJournalPdfExporter {
  /**
   * @param {object} params
   * @param {Array<object>} params.entries
   * @param {Array<object>} params.yearlySummary
   * @returns {Promise<Blob>}
   */
  async export({ entries, yearlySummary }) {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('Journal des Écritures Comptables', 14, 20);

    doc.setFontSize(10);
    doc.text(`Exporté le: ${new Date().toLocaleString('fr-FR')}`, 14, 30);

    let yPosition = 40;
    const pageHeight = doc.internal.pageSize.height;
    const margin = 14;
    const lineHeight = 7;

    doc.setFontSize(14);
    doc.text('Résumé par Année', margin, yPosition);
    yPosition += 10;

    doc.setFontSize(10);
    yearlySummary.forEach((yearData) => {
      if (yPosition > pageHeight - 30) {
        doc.addPage();
        yPosition = margin;
      }

      const yearDisplay = yearData.year === 0 ? '0 JC' : `${yearData.year} ap JC`;
      doc.setFont(undefined, 'bold');
      doc.text(`Année ${yearDisplay}`, margin, yPosition);
      yPosition += lineHeight;

      doc.setFont(undefined, 'normal');
      doc.text(`Revenus: ${formatEuro(yearData.income.total)}`, margin + 5, yPosition);
      yPosition += lineHeight;
      doc.text(`Dépenses: ${formatEuro(yearData.expenses.total)}`, margin + 5, yPosition);
      yPosition += lineHeight;

      const netFlowColor = yearData.netFlow >= 0 ? [0, 128, 0] : [255, 0, 0];
      doc.setTextColor(...netFlowColor);
      doc.text(`Solde: ${yearData.netFlow >= 0 ? '+' : ''}${formatEuro(yearData.netFlow)}`, margin + 5, yPosition);
      doc.setTextColor(0, 0, 0);
      yPosition += lineHeight + 3;
    });

    yPosition += 5;
    doc.setFontSize(14);
    doc.text('Détail des Écritures', margin, yPosition);
    yPosition += 10;

    doc.setFontSize(8);
    const entriesToExport = entries;
    const maxEntries = Math.min(entriesToExport.length, 100);

    for (let i = 0; i < maxEntries; i += 1) {
      const entry = entriesToExport[i];

      if (yPosition > pageHeight - 20) {
        doc.addPage();
        yPosition = margin;
      }

      const date = TimeManager.formatGameDate(entry.turn);
      const typeLabel = journalEntryTypeLabel(entry);
      const amountText = isJournalIncomeType(entry) ? `+${formatEuro(entry.amount)}` : `-${formatEuro(entry.amount)}`;

      doc.text(`${date} - ${typeLabel}: ${amountText}`, margin, yPosition);
      yPosition += lineHeight;
      doc.text(`  ${entry.description}`, margin + 5, yPosition);
      yPosition += lineHeight + 2;
    }

    if (entriesToExport.length > maxEntries) {
      doc.text(`... et ${entriesToExport.length - maxEntries} autres entrées`, margin, yPosition);
    }

    return doc.output('blob');
  }
}
