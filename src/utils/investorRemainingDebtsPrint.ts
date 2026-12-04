import { escapeReportHtml, ReportKpiCard } from '@/utils/printReportHeader';
import {
  InvestorRemainingDebtsResult,
  RemainingDebtPerspective,
} from '@/utils/investorRemainingDebts';

const formatIQD = (amount: number): string => {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const formatPrintIQD = (amount: number): string =>
  `<span dir="ltr" style="unicode-bidi: isolate;">${formatIQD(amount)}</span> د.ع`;

export function buildRemainingDebtsReportKpis(
  result: InvestorRemainingDebtsResult,
  perspective: RemainingDebtPerspective
): ReportKpiCard[] {
  const { totals } = result;
  if (perspective === 'INVESTOR') {
    return [
      { title: 'عدد الزبائن المدينين', value: `${totals.borrowersCount} زبون`, color: 'blue' },
      { title: 'إجمالي المبلغ المتبقي', value: `${formatIQD(totals.remainingAmountIQD)} د.ع`, color: 'slate' },
      { title: 'إجمالي المتبقي للمستثمر', value: `${formatIQD(totals.investorRemainingShareIQD)} د.ع`, color: 'emerald' },
      { title: 'أصل رأس المال المتبقي', value: `${formatIQD(totals.remainingPrincipalIQD)} د.ع`, color: 'purple' },
    ];
  }

  return [
    { title: 'عدد الزبائن المدينين', value: `${totals.borrowersCount} زبون`, color: 'blue' },
    { title: 'إجمالي المبلغ الكلي', value: `${formatIQD(totals.totalAmountIQD)} د.ع`, color: 'slate' },
    { title: 'إجمالي المبلغ المتبقي', value: `${formatIQD(totals.remainingAmountIQD)} د.ع`, color: 'amber' },
    { title: 'إجمالي المتبقي للشركة', value: `${formatIQD(totals.companyRemainingShareIQD)} د.ع`, color: 'purple' },
  ];
}

export function buildRemainingDebtsPrintTableHtml(
  result: InvestorRemainingDebtsResult,
  perspective: RemainingDebtPerspective
): string {
  const isInvestor = perspective === 'INVESTOR';
  const shareHeader = isInvestor ? 'المتبقي للمستثمر (د.ع)' : 'المتبقي للشركة (د.ع)';
  const shareColor = isInvestor ? '#047857' : '#6d28d9';
  const emptyText = isInvestor
    ? 'لا توجد ديون متبقية للمستثمر في ذمة الزبائن حالياً'
    : 'لا توجد ديون متبقية للشركة في ذمة الزبائن ضمن هذه المحفظة حالياً';

  const bodyRows =
    result.rows.length > 0
      ? result.rows
          .map((row, idx) => {
            const shareValue = isInvestor
              ? row.investorRemainingShareIQD
              : row.companyRemainingShareIQD;
            const shareDetail = isInvestor
              ? `أصل: ${formatIQD(row.remainingPrincipalIQD)} + ربح: ${formatIQD(row.remainingInvestorProfitIQD)}`
              : row.referrerProfitShareIQD > 0
              ? `صافي: ${formatIQD(row.companyNetProfitShareIQD)} | محيل: ${formatIQD(row.referrerProfitShareIQD)}`
              : '';
            const subInfo = [
              `${row.contractsCount} ${row.contractsCount > 1 ? 'عقود' : 'عقد'}`,
              row.itemsSummary ? row.itemsSummary : '',
            ]
              .filter(Boolean)
              .join(' • ');

            return `
              <tr>
                <td class="text-center nowrap" style="color: #64748b; font-weight: bold;">${idx + 1}</td>
                <td>
                  <div style="font-weight: 700; color: #0f172a;">${escapeReportHtml(row.borrowerName)}</div>
                  <div style="font-size: 7.5pt; color: #64748b; margin-top: 1px;">${escapeReportHtml(subInfo)}</div>
                </td>
                <td class="debt-amount-cell" style="color: #334155;">${formatPrintIQD(row.totalAmountIQD)}</td>
                <td class="debt-amount-cell" style="color: #0369a1;">${formatPrintIQD(row.paidAmountIQD)}</td>
                <td class="debt-amount-cell" style="color: #b45309;">${formatPrintIQD(row.remainingAmountIQD)}</td>
                <td class="debt-amount-cell" style="color: ${shareColor};">
                  <div>${formatPrintIQD(shareValue)}</div>
                  ${
                    shareDetail
                      ? `<div style="font-size: 7.2pt; font-family: 'Segoe UI', Tahoma, sans-serif; font-weight: 600; color: #64748b; margin-top: 1px;">${escapeReportHtml(shareDetail)}</div>`
                      : ''
                  }
                </td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="6" style="text-align: center; padding: 20px; color: #64748b;">${escapeReportHtml(emptyText)}</td></tr>`;

  const totalShare = isInvestor
    ? result.totals.investorRemainingShareIQD
    : result.totals.companyRemainingShareIQD;

  return `
    <table class="ledger-table remaining-debts-table">
      <thead>
        <tr>
          <th class="text-center" style="width: 36px;">ت</th>
          <th>اسم الزبون</th>
          <th class="text-center">المبلغ الكلي (د.ع)</th>
          <th class="text-center">المبلغ المسدد (د.ع)</th>
          <th class="text-center">المبلغ المتبقي (د.ع)</th>
          <th class="text-center">${escapeReportHtml(shareHeader)}</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
      <tfoot>
        <tr style="background-color: #f1f5f9; font-weight: bold; border-top: 2px solid #94a3b8;">
          <td colspan="2" style="padding: 7px 8px; text-align: right; color: #0f172a;">
            الإجمالي الكلي (${result.totals.borrowersCount} زبون • ${result.totals.contractsCount} عقد)
          </td>
          <td class="debt-amount-cell" style="padding: 7px 8px; color: #334155;">${formatPrintIQD(result.totals.totalAmountIQD)}</td>
          <td class="debt-amount-cell" style="padding: 7px 8px; color: #0369a1;">${formatPrintIQD(result.totals.paidAmountIQD)}</td>
          <td class="debt-amount-cell" style="padding: 7px 8px; color: #b45309;">${formatPrintIQD(result.totals.remainingAmountIQD)}</td>
          <td class="debt-amount-cell" style="padding: 7px 8px; font-size: 10pt; color: ${shareColor};">${formatPrintIQD(totalShare)}</td>
        </tr>
      </tfoot>
    </table>
  `;
}

export function buildRemainingDebtsExcelParts(
  result: InvestorRemainingDebtsResult,
  perspective: RemainingDebtPerspective
): { headersHtml: string; rowsHtml: string } {
  const isInvestor = perspective === 'INVESTOR';
  const shareHeader = isInvestor ? 'المتبقي للمستثمر (د.ع)' : 'المتبقي للشركة (د.ع)';
  const shareColor = isInvestor ? '#059669' : '#7c3aed';
  const totalShare = isInvestor
    ? result.totals.investorRemainingShareIQD
    : result.totals.companyRemainingShareIQD;

  const headersHtml = `
    <tr>
      <th style="width: 45px; text-align: center;">ت</th>
      <th>اسم الزبون</th>
      <th style="text-align: center;">عدد العقود</th>
      <th>المبلغ الكلي (د.ع)</th>
      <th>المبلغ المسدد (د.ع)</th>
      <th>المبلغ المتبقي (د.ع)</th>
      <th>${escapeReportHtml(shareHeader)}</th>
    </tr>
  `;

  const rowsHtml =
    result.rows
      .map((row, idx) => {
        const shareValue = isInvestor
          ? row.investorRemainingShareIQD
          : row.companyRemainingShareIQD;
        return `
          <tr>
            <td style="text-align: center;">${idx + 1}</td>
            <td>${escapeReportHtml(row.borrowerName)}</td>
            <td style="text-align: center;">${row.contractsCount}</td>
            <td class="number">${formatIQD(row.totalAmountIQD)} د.ع</td>
            <td class="number" style="color: #0369a1;">${formatIQD(row.paidAmountIQD)} د.ع</td>
            <td class="number" style="color: #b45309;">${formatIQD(row.remainingAmountIQD)} د.ع</td>
            <td class="number" style="color: ${shareColor};">${formatIQD(shareValue)} د.ع</td>
          </tr>
        `;
      })
      .join('') +
    `
      <tr style="background-color: #f1f5f9; font-weight: bold;">
        <td colspan="2" style="text-align: right;">الإجمالي الكلي (${result.totals.borrowersCount} زبون)</td>
        <td style="text-align: center;">${result.totals.contractsCount}</td>
        <td class="number">${formatIQD(result.totals.totalAmountIQD)} د.ع</td>
        <td class="number" style="color: #0369a1;">${formatIQD(result.totals.paidAmountIQD)} د.ع</td>
        <td class="number" style="color: #b45309;">${formatIQD(result.totals.remainingAmountIQD)} د.ع</td>
        <td class="number" style="color: ${shareColor};">${formatIQD(totalShare)} د.ع</td>
      </tr>
    `;

  return { headersHtml, rowsHtml };
}
