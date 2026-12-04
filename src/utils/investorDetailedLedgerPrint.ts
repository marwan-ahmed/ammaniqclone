import { InstallmentContract, LedgerTransaction, Wallet } from '@/types/finance';
import { escapeReportHtml, ReportKpiCard } from '@/utils/printReportHeader';
import {
  DetailedLedgerPeriodSummary,
  DetailedLedgerShareViewMode,
  resolveTransactionShareSplit,
} from '@/utils/investorDetailedLedgerSplit';
import { resolveTransactionVoucherNo } from '@/utils/receiptNumbering';

const formatIQD = (amount: number): string => {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const formatSignedPrintIQD = (amount: number, sign: '+' | '-' | ''): string =>
  `<span dir="ltr" style="unicode-bidi: isolate;">${sign}${formatIQD(amount)}</span> د.ع`;

const resolveTxTypeLabel = (tx: LedgerTransaction): string => {
  if (tx.type === 'DEPOSIT') return 'إيداع رأس مال';
  if (tx.type === 'PURCHASE_INVENTORY') return 'شراء مواد بالمخزن';
  if (tx.type === 'ISSUE_INSTALLMENT') return 'تمويل زبون (عقد تقسيط)';
  if (tx.type === 'PAYMENT_RECEIVED') return 'سداد قسط واستلام أرباح';
  if (tx.type === 'REFERRAL_COMMISSION') return 'عمولة إحالة واستقطاب';
  if (
    tx.type === 'PROFIT_DISTRIBUTION' ||
    tx.type === 'INVESTOR_WITHDRAWAL' ||
    tx.type === 'WITHDRAWAL'
  ) {
    return 'سحب أرباح / نقدي';
  }
  if (tx.type === 'EXPENSE') return 'مصروف';
  return tx.type;
};

const isIncomingTx = (tx: LedgerTransaction, effectiveWallet?: Wallet | null): boolean =>
  Boolean(
    (effectiveWallet && tx.toWalletId === effectiveWallet.id) ||
      tx.type === 'DEPOSIT' ||
      tx.type === 'PAYMENT_RECEIVED' ||
      tx.type === 'REFERRAL_COMMISSION'
  );

export function getDetailedLedgerTitleForMode(
  shareViewMode: DetailedLedgerShareViewMode
): string {
  if (shareViewMode === 'INVESTOR_ONLY') {
    return 'الكشف المالي التفصيلي (حصة المستثمر فقط)';
  }
  if (shareViewMode === 'COMPANY_ONLY') {
    return 'الكشف المالي التفصيلي (حصة الشركة فقط)';
  }
  return 'الكشف المالي التفصيلي (حصة المستثمر وحصة الشركة منفصلة)';
}

export function buildDetailedLedgerReportKpis(
  summary: DetailedLedgerPeriodSummary,
  txCount: number,
  shareViewMode: DetailedLedgerShareViewMode
): ReportKpiCard[] {
  if (shareViewMode === 'COMPANY_ONLY') {
    return [
      { title: 'عدد القيود بالكشف', value: String(txCount), color: 'blue' },
      { title: 'حصة الشركة المحصّلة', value: `${formatIQD(summary.periodCompanyInstallments)} د.ع`, color: 'purple' },
      { title: 'صافي أرباح الشركة المحصّلة', value: `${formatIQD(summary.periodCompanyNetInstallments)} د.ع`, color: 'emerald' },
      { title: 'إجمالي الأقساط المرجعية', value: `${formatIQD(summary.periodGrossInstallments)} د.ع`, color: 'slate' },
    ];
  }

  if (shareViewMode === 'INVESTOR_ONLY') {
    return [
      { title: 'عدد القيود بالكشف', value: String(txCount), color: 'blue' },
      { title: 'إجمالي الإيداعات', value: `${formatIQD(summary.periodDeposits)} د.ع`, color: 'emerald' },
      { title: 'تحصيلات المستثمر الفعلية', value: `${formatIQD(summary.periodInvestorInstallments)} د.ع`, color: 'purple' },
      { title: 'المسحوبات والمشتريات', value: `${formatIQD(summary.periodWithdrawals + summary.periodPurchases)} د.ع`, color: 'amber' },
    ];
  }

  return [
    { title: 'إجمالي الإيداعات', value: `${formatIQD(summary.periodDeposits)} د.ع`, color: 'emerald' },
    { title: 'تحصيلات المستثمر الفعلية', value: `${formatIQD(summary.periodInvestorInstallments)} د.ع`, color: 'blue' },
    { title: 'حصة الشركة المحصّلة', value: `${formatIQD(summary.periodCompanyInstallments)} د.ع`, color: 'purple' },
    { title: 'المسحوبات والمشتريات', value: `${formatIQD(summary.periodWithdrawals + summary.periodPurchases)} د.ع`, color: 'amber' },
  ];
}

export interface DetailedLedgerPrintOptions {
  allTransactions: LedgerTransaction[];
  contracts: InstallmentContract[];
  effectiveWallet?: Wallet | null;
  numberingResetEpoch?: string;
  shareViewMode: DetailedLedgerShareViewMode;
}

export function buildDetailedLedgerPrintTableHtml(
  filteredTransactions: LedgerTransaction[],
  options: DetailedLedgerPrintOptions
): string {
  const { allTransactions, contracts, effectiveWallet, numberingResetEpoch, shareViewMode } =
    options;
  const showInvestorCol = shareViewMode !== 'COMPANY_ONLY';
  const showCompanyCol = shareViewMode !== 'INVESTOR_ONLY';
  const colSpanEmpty = 5 + (showInvestorCol ? 1 : 0) + (showCompanyCol ? 1 : 0);

  let totalInvestorDisplayed = 0;
  let totalCompanyDisplayed = 0;
  const isFinancingOnlyList =
    filteredTransactions.length > 0 &&
    filteredTransactions.every((t) => t.type === 'ISSUE_INSTALLMENT');

  const bodyRows =
    filteredTransactions.length > 0
      ? filteredTransactions
          .map((tx, idx) => {
            const split = resolveTransactionShareSplit(tx, contracts);
            const incoming = isIncomingTx(tx, effectiveWallet);
            const isFinancing = tx.type === 'ISSUE_INSTALLMENT';
            const investorSign: '+' | '-' | '' = isFinancing ? '' : incoming ? '+' : '-';
            const investorColor = isFinancing
              ? '#0369a1'
              : incoming
              ? '#047857'
              : '#dc2626';

            const includeInTotals = isFinancingOnlyList || !isFinancing;
            if (showInvestorCol && includeInTotals) {
              totalInvestorDisplayed +=
                investorSign === '-' ? -split.investorAmountIQD : split.investorAmountIQD;
            }
            if (showCompanyCol && includeInTotals && split.companyAmountIQD > 0) {
              totalCompanyDisplayed += split.companyAmountIQD;
            }

            const refLine =
              split.hasSplit && split.referenceLabel
                ? `<div style="font-size: 7.5pt; color: #64748b; margin-top: 2px;">${escapeReportHtml(split.referenceLabel)}: <span dir="ltr" style="unicode-bidi: isolate;">${formatIQD(split.grossAmountIQD)}</span> د.ع</div>`
                : '';

            const investorSubLine = split.hasSplit
              ? `<div style="font-size: 7.2pt; font-family: 'Segoe UI', Tahoma, sans-serif; font-weight: 600; color: #64748b; margin-top: 1px;">أصل: ${formatIQD(split.investorPrincipalIQD)} + ربح: ${formatIQD(split.investorProfitIQD)}</div>`
              : '';

            const companySubLine =
              split.referrerProfitIQD > 0
                ? `<div style="font-size: 7.2pt; font-family: 'Segoe UI', Tahoma, sans-serif; font-weight: 600; color: #64748b; margin-top: 1px;">صافي: ${formatIQD(split.companyNetProfitIQD)} | محيل: ${formatIQD(split.referrerProfitIQD)}</div>`
                : '';

            const investorCell = showInvestorCol
              ? `<td class="debt-amount-cell" style="color: ${investorColor};">
                  <div>${formatSignedPrintIQD(split.investorAmountIQD, investorSign)}</div>
                  ${investorSubLine}
                </td>`
              : '';

            const companyCell = showCompanyCol
              ? `<td class="debt-amount-cell" style="color: ${split.companyAmountIQD > 0 ? '#6d28d9' : '#94a3b8'};">
                  ${
                    split.companyAmountIQD > 0
                      ? `<div>${formatSignedPrintIQD(split.companyAmountIQD, isFinancing ? '' : '+')}</div>${companySubLine}`
                      : '—'
                  }
                </td>`
              : '';

            return `
              <tr>
                <td class="text-center nowrap" style="color: #64748b; font-weight: bold;">${idx + 1}</td>
                <td class="mono-cell">${escapeReportHtml(tx.date)}</td>
                <td class="mono-cell" style="font-weight: bold; color: #0f172a;">${escapeReportHtml(resolveTransactionVoucherNo(tx, allTransactions, numberingResetEpoch))}</td>
                <td class="nowrap" style="font-weight: 600; color: #1e293b;">${escapeReportHtml(resolveTxTypeLabel(tx))}</td>
                <td style="color: #334155; line-height: 1.4;">
                  <div>${escapeReportHtml(tx.description || '—')}</div>
                  ${refLine}
                </td>
                ${investorCell}
                ${companyCell}
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="${colSpanEmpty}" style="text-align: center; padding: 20px; color: #64748b;">لا توجد أي قيود مسجلة خلال الفترة الزمنية المحددة</td></tr>`;

  const footerRow =
    filteredTransactions.length > 0
      ? `
        <tfoot>
          <tr style="background-color: #f1f5f9; font-weight: bold; border-top: 2px solid #94a3b8;">
            <td colspan="5" style="padding: 7px 8px; text-align: right; color: #0f172a;">
              الإجمالي للقيود المعروضة (${filteredTransactions.length} قيد)
            </td>
            ${
              showInvestorCol
                ? `<td class="debt-amount-cell" style="padding: 7px 8px; color: ${totalInvestorDisplayed >= 0 ? '#047857' : '#dc2626'};">${formatSignedPrintIQD(Math.abs(totalInvestorDisplayed), totalInvestorDisplayed >= 0 ? '+' : '-')}</td>`
                : ''
            }
            ${
              showCompanyCol
                ? `<td class="debt-amount-cell" style="padding: 7px 8px; color: #6d28d9;">${formatSignedPrintIQD(totalCompanyDisplayed, '+')}</td>`
                : ''
            }
          </tr>
        </tfoot>
      `
      : '';

  return `
    <table class="ledger-table">
      <thead>
        <tr>
          <th class="text-center" style="width: 34px;">ت</th>
          <th class="text-center">التاريخ</th>
          <th class="text-center">رقم السند/الوصل</th>
          <th>نوع الحركة</th>
          <th>البيان والتفاصيل المحاسبية</th>
          ${showInvestorCol ? '<th class="text-center">حصة المستثمر (د.ع)</th>' : ''}
          ${showCompanyCol ? '<th class="text-center">حصة الشركة (د.ع)</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
      ${footerRow}
    </table>
  `;
}

export function buildDetailedLedgerExcelParts(
  filteredTransactions: LedgerTransaction[],
  options: DetailedLedgerPrintOptions
): { headersHtml: string; rowsHtml: string } {
  const { allTransactions, contracts, effectiveWallet, numberingResetEpoch, shareViewMode } =
    options;
  const showInvestorCol = shareViewMode !== 'COMPANY_ONLY';
  const showCompanyCol = shareViewMode !== 'INVESTOR_ONLY';

  const headersHtml = `
    <tr>
      <th>ت</th>
      <th>التاريخ</th>
      <th>رقم السند</th>
      <th>نوع الحركة</th>
      <th>البيان والتفاصيل المحاسبية</th>
      ${showInvestorCol ? '<th>حصة المستثمر (د.ع)</th>' : ''}
      ${showCompanyCol ? '<th>حصة الشركة (د.ع)</th>' : ''}
      <th>المرجع الكلي للزبون (د.ع)</th>
    </tr>
  `;

  const rowsHtml = filteredTransactions
    .map((tx, idx) => {
      const split = resolveTransactionShareSplit(tx, contracts);
      const incoming = isIncomingTx(tx, effectiveWallet);
      const isFinancing = tx.type === 'ISSUE_INSTALLMENT';
      const invSign = isFinancing ? '' : incoming ? '+' : '-';

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeReportHtml(tx.date)}</td>
          <td>${escapeReportHtml(resolveTransactionVoucherNo(tx, allTransactions, numberingResetEpoch))}</td>
          <td>${escapeReportHtml(resolveTxTypeLabel(tx))}</td>
          <td>${escapeReportHtml(tx.description || '—')}</td>
          ${
            showInvestorCol
              ? `<td class="number" style="color: ${isFinancing ? '#0369a1' : incoming ? '#059669' : '#dc2626'};">${invSign}${formatIQD(split.investorAmountIQD)} د.ع</td>`
              : ''
          }
          ${
            showCompanyCol
              ? `<td class="number" style="color: #7c3aed;">${split.companyAmountIQD > 0 ? `${formatIQD(split.companyAmountIQD)} د.ع` : '—'}</td>`
              : ''
          }
          <td class="number" style="color: #64748b;">${split.hasSplit ? `${formatIQD(split.grossAmountIQD)} د.ع` : '—'}</td>
        </tr>
      `;
    })
    .join('');

  return { headersHtml, rowsHtml };
}
