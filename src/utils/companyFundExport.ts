import {
  CompanyReportProfile,
  escapeReportHtml,
  generateReportKpisHtml,
  generateReportPrintFooterHtml,
  generateReportPrintHeaderHtml,
} from '@/utils/printReportHeader';
import {
  CompanyFundLedgerRow,
  CompanyRemainingDebtsResult,
} from '@/utils/companyFundLedger';

const formatIQD = (amount: number): string => {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const formatPrintIQD = (amount: number, sign: '+' | '-' | '' = ''): string =>
  `<span dir="ltr" style="unicode-bidi: isolate;">${sign}${formatIQD(amount)}</span> د.ع`;

const TX_TYPE_LABELS: Record<string, string> = {
  DEPOSIT: 'إيداع وتغذية',
  WITHDRAWAL: 'سحب نقدي',
  PAYMENT_RECEIVED: 'ربح قسط تقسيط',
  REVENUE: 'إيراد إداري',
  EXPENSE: 'مصروف تشغيلي',
  PURCHASE_INVENTORY: 'شراء بضاعة',
};

export interface CompanyFundMetricsForExport {
  currentBalance: number;
  totalDeposited: number;
  totalWithdrawn: number;
  netProfits: number;
  companyRemainingDebts: number;
}

export function buildCompanyLedgerPrintBodyHtml(
  rows: CompanyFundLedgerRow[],
  metrics: CompanyFundMetricsForExport,
  profile: CompanyReportProfile,
  walletName: string
): string {
  const totalInflow = rows.reduce((s, r) => s + (r.isIncoming ? r.effectiveAmount : 0), 0);
  const totalOutflow = rows.reduce((s, r) => s + (!r.isIncoming ? r.effectiveAmount : 0), 0);

  const rowsHtml =
    rows.length === 0
      ? `<tr><td colspan="7" class="text-center" style="padding: 20px; color: #64748b;">لا توجد حركات مالية مطابقة للفلاتر الحالية</td></tr>`
      : rows
          .map((row, idx) => {
            const cleanRef = (row.tx.referenceNo || '—').replace(/-NEON-/gi, '-');
            const cleanDesc = (row.tx.description || '—')
              .replace(/\s*في\s*Neon\s*DB/gi, '')
              .replace(/Neon\s*DB/gi, 'النظام');
            return `
              <tr>
                <td class="text-center nowrap" style="color: #64748b; font-weight: 700;">${idx + 1}</td>
                <td class="text-center nowrap font-mono">${escapeReportHtml(cleanRef)}</td>
                <td class="text-center nowrap font-mono">${escapeReportHtml(row.tx.date || '—')}</td>
                <td class="nowrap">${escapeReportHtml(TX_TYPE_LABELS[row.tx.type] || row.tx.type)}</td>
                <td>${escapeReportHtml(cleanDesc)}</td>
                <td class="text-center nowrap font-mono" style="color: ${row.isIncoming ? '#047857' : '#b45309'};">
                  ${formatPrintIQD(row.effectiveAmount, row.isIncoming ? '+' : '-')}
                </td>
                <td class="text-center nowrap font-mono" style="color: #0f172a;">
                  ${formatPrintIQD(row.runningBalanceAfter)}
                </td>
              </tr>
            `;
          })
          .join('');

  return `
    ${generateReportPrintHeaderHtml({
      title: 'كشف حساب صندوق الشركة الرئيسي (الخزينة المركزية)',
      subtitle: walletName,
      profile,
      metaItems: [
        { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
        { label: 'عدد القيود', value: String(rows.length) },
        { label: 'السيولة الحالية', value: `${formatIQD(metrics.currentBalance)} د.ع` },
      ],
    })}
    ${generateReportKpisHtml([
      { title: 'السيولة النقدية الحالية', value: `${formatIQD(metrics.currentBalance)} د.ع`, color: 'emerald' },
      { title: 'صافي أرباح وإيرادات الشركة', value: `${formatIQD(metrics.netProfits)} د.ع`, color: 'blue' },
      { title: 'إجمالي المسحوبات', value: `${formatIQD(metrics.totalWithdrawn)} د.ع`, color: 'amber' },
      { title: 'ذمم قيد السداد للشركة', value: `${formatIQD(metrics.companyRemainingDebts)} د.ع`, color: 'purple' },
    ])}
    <table>
      <thead>
        <tr>
          <th class="text-center" style="width: 34px;">ت</th>
          <th class="text-center" style="width: 72px;">المرجع</th>
          <th class="text-center" style="width: 84px;">التاريخ</th>
          <th style="width: 110px;">نوع المعاملة</th>
          <th>البيان والتفاصيل</th>
          <th class="text-center" style="width: 120px;">المبلغ (د.ع)</th>
          <th class="text-center" style="width: 120px;">الرصيد اللحظي (د.ع)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      ${
        rows.length > 0
          ? `<tfoot>
              <tr style="background-color: #f1f5f9; font-weight: 700; border-top: 2px solid #94a3b8;">
                <td colspan="5" style="padding: 7px 8px;">الإجمالي للقيود المعروضة (${rows.length} قيد)</td>
                <td class="text-center nowrap font-mono" style="color: #047857;">+${formatIQD(totalInflow)} / -${formatIQD(totalOutflow)}</td>
                <td class="text-center nowrap font-mono" style="color: #0f172a;">${formatPrintIQD(metrics.currentBalance)}</td>
              </tr>
            </tfoot>`
          : ''
      }
    </table>
    ${generateReportPrintFooterHtml({ profile, signatures: ['توقيع المحاسب المالي', 'الادارة : احمد اياد ابراهيم'] })}
  `;
}

export function buildCompanyRemainingDebtsPrintBodyHtml(
  result: CompanyRemainingDebtsResult,
  profile: CompanyReportProfile,
  walletName: string
): string {
  const rowsHtml =
    result.rows.length === 0
      ? `<tr><td colspan="7" class="text-center" style="padding: 20px; color: #64748b;">لا توجد ذمم متبقية للشركة في ذمة الزبائن حالياً</td></tr>`
      : result.rows
          .map((row, idx) => {
            const subInfo = [`${row.contractsCount} ${row.contractsCount > 1 ? 'عقود' : 'عقد'}`, row.itemsSummary]
              .filter(Boolean)
              .join(' • ');
            return `
              <tr>
                <td class="text-center nowrap" style="color: #64748b; font-weight: 700;">${idx + 1}</td>
                <td>
                  <div style="font-weight: 700; color: #0f172a;">${escapeReportHtml(row.borrowerName)}</div>
                  <div style="font-size: 7.5pt; color: #64748b;">${escapeReportHtml(subInfo)}</div>
                </td>
                <td class="nowrap">${escapeReportHtml(row.investorNames)}</td>
                <td class="text-center nowrap font-mono">${formatPrintIQD(row.totalAmountIQD)}</td>
                <td class="text-center nowrap font-mono" style="color: #0369a1;">${formatPrintIQD(row.paidAmountIQD)}</td>
                <td class="text-center nowrap font-mono" style="color: #b45309;">${formatPrintIQD(row.remainingAmountIQD)}</td>
                <td class="text-center nowrap font-mono" style="color: #6d28d9;">
                  <div>${formatPrintIQD(row.companyRemainingShareIQD)}</div>
                  ${
                    row.referrerProfitIQD > 0
                      ? `<div style="font-size: 7pt; font-family: 'Segoe UI', Tahoma, sans-serif; color: #64748b;">صافي: ${formatIQD(row.companyNetProfitIQD)} | محيل: ${formatIQD(row.referrerProfitIQD)}</div>`
                      : ''
                  }
                </td>
              </tr>
            `;
          })
          .join('');

  return `
    ${generateReportPrintHeaderHtml({
      title: 'كشف الذمم المتبقية للشركة في ذمة الزبائن',
      subtitle: `${walletName} • كافة العقود القائمة`,
      profile,
      metaItems: [
        { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
        { label: 'عدد الزبائن', value: String(result.totals.borrowersCount) },
      ],
    })}
    ${generateReportKpisHtml([
      { title: 'عدد الزبائن المدينين', value: `${result.totals.borrowersCount} زبون`, color: 'blue' },
      { title: 'إجمالي العقود', value: `${formatIQD(result.totals.totalAmountIQD)} د.ع`, color: 'slate' },
      { title: 'إجمالي المتبقي بذمة الزبائن', value: `${formatIQD(result.totals.remainingAmountIQD)} د.ع`, color: 'amber' },
      { title: 'إجمالي المتبقي للشركة', value: `${formatIQD(result.totals.companyRemainingShareIQD)} د.ع`, color: 'purple' },
    ])}
    <table>
      <thead>
        <tr>
          <th class="text-center" style="width: 34px;">ت</th>
          <th>اسم الزبون</th>
          <th>المستثمر المموّل</th>
          <th class="text-center">المبلغ الكلي (د.ع)</th>
          <th class="text-center">المسدد (د.ع)</th>
          <th class="text-center">المتبقي الكلي (د.ع)</th>
          <th class="text-center">المتبقي للشركة (د.ع)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot>
        <tr style="background-color: #f1f5f9; font-weight: 700; border-top: 2px solid #94a3b8;">
          <td colspan="3" style="padding: 7px 8px;">الإجمالي الكلي (${result.totals.borrowersCount} زبون • ${result.totals.contractsCount} عقد)</td>
          <td class="text-center nowrap font-mono">${formatPrintIQD(result.totals.totalAmountIQD)}</td>
          <td class="text-center nowrap font-mono" style="color: #0369a1;">${formatPrintIQD(result.totals.paidAmountIQD)}</td>
          <td class="text-center nowrap font-mono" style="color: #b45309;">${formatPrintIQD(result.totals.remainingAmountIQD)}</td>
          <td class="text-center nowrap font-mono" style="color: #6d28d9; font-size: 10pt;">${formatPrintIQD(result.totals.companyRemainingShareIQD)}</td>
        </tr>
      </tfoot>
    </table>
    ${generateReportPrintFooterHtml({ profile, signatures: ['توقيع المحاسب المالي', 'الادارة : احمد اياد ابراهيم'] })}
  `;
}

const wrapExcelDocument = (title: string, profile: CompanyReportProfile, headersHtml: string, rowsHtml: string): string => `
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
  <head>
    <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
    <style>
      body { font-family: 'Segoe UI', Tahoma, sans-serif; direction: rtl; }
      table { border-collapse: collapse; width: 100%; }
      th { background-color: #0f172a; color: #ffffff; border: 1px solid #334155; padding: 9px; font-weight: bold; }
      td { border: 1px solid #cbd5e1; padding: 7px; text-align: right; }
      tr:nth-child(even) { background-color: #f8fafc; }
      .header-box { background-color: #1e293b; color: #ffffff; padding: 14px; text-align: center; margin-bottom: 12px; }
      .number { font-weight: bold; direction: ltr; text-align: left; }
    </style>
  </head>
  <body>
    <div class="header-box">
      <h2>${escapeReportHtml(profile.companyName)}${profile.companyAddress ? ` - ${escapeReportHtml(profile.companyAddress)}` : ''}</h2>
      <h3>${escapeReportHtml(title)}</h3>
      <p>تاريخ التصدير: ${new Date().toLocaleDateString('en-GB')}</p>
    </div>
    <table><thead>${headersHtml}</thead><tbody>${rowsHtml}</tbody></table>
  </body>
  </html>
`;

export function buildCompanyLedgerExcelHtml(rows: CompanyFundLedgerRow[], profile: CompanyReportProfile): string {
  const headersHtml = `<tr><th>ت</th><th>رقم السند</th><th>التاريخ</th><th>نوع المعاملة</th><th>البيان والتفاصيل</th><th>وارد / تغذية (د.ع)</th><th>صادر / صرف (د.ع)</th><th>الرصيد اللحظي (د.ع)</th></tr>`;
  const rowsHtml = rows
    .map((row, idx) => {
      const cleanRef = (row.tx.referenceNo || '—').replace(/-NEON-/gi, '-');
      const cleanDesc = (row.tx.description || '—').replace(/\s*في\s*Neon\s*DB/gi, '').replace(/Neon\s*DB/gi, 'النظام');
      return `<tr><td>${idx + 1}</td><td>${escapeReportHtml(cleanRef)}</td><td>${escapeReportHtml(row.tx.date || '—')}</td><td>${escapeReportHtml(TX_TYPE_LABELS[row.tx.type] || row.tx.type)}</td><td>${escapeReportHtml(cleanDesc)}</td><td class="number" style="color: #047857;">${row.isIncoming ? `${formatIQD(row.effectiveAmount)} د.ع` : '—'}</td><td class="number" style="color: #b45309;">${!row.isIncoming ? `${formatIQD(row.effectiveAmount)} د.ع` : '—'}</td><td class="number">${formatIQD(row.runningBalanceAfter)} د.ع</td></tr>`;
    })
    .join('');

  return wrapExcelDocument('سجل حركات صندوق الشركة الرئيسي (الخزينة المركزية)', profile, headersHtml, rowsHtml);
}

export function buildCompanyRemainingDebtsExcelHtml(
  result: CompanyRemainingDebtsResult,
  profile: CompanyReportProfile
): string {
  const headersHtml = `<tr><th>ت</th><th>اسم الزبون</th><th>المستثمر المموّل</th><th>عدد العقود</th><th>المبلغ الكلي (د.ع)</th><th>المسدد (د.ع)</th><th>المتبقي الكلي (د.ع)</th><th>المتبقي للشركة (د.ع)</th></tr>`;
  const rowsHtml =
    result.rows
      .map(
        (row, idx) =>
          `<tr><td>${idx + 1}</td><td>${escapeReportHtml(row.borrowerName)}</td><td>${escapeReportHtml(row.investorNames)}</td><td>${row.contractsCount}</td><td class="number">${formatIQD(row.totalAmountIQD)} د.ع</td><td class="number" style="color: #0369a1;">${formatIQD(row.paidAmountIQD)} د.ع</td><td class="number" style="color: #b45309;">${formatIQD(row.remainingAmountIQD)} د.ع</td><td class="number" style="color: #6d28d9;">${formatIQD(row.companyRemainingShareIQD)} د.ع</td></tr>`
      )
      .join('') +
    `<tr style="background-color: #f1f5f9; font-weight: bold;"><td colspan="3">الإجمالي الكلي (${result.totals.borrowersCount} زبون)</td><td>${result.totals.contractsCount}</td><td class="number">${formatIQD(result.totals.totalAmountIQD)} د.ع</td><td class="number" style="color: #0369a1;">${formatIQD(result.totals.paidAmountIQD)} د.ع</td><td class="number" style="color: #b45309;">${formatIQD(result.totals.remainingAmountIQD)} د.ع</td><td class="number" style="color: #6d28d9;">${formatIQD(result.totals.companyRemainingShareIQD)} د.ع</td></tr>`;

  return wrapExcelDocument('كشف الذمم المتبقية للشركة في ذمة الزبائن', profile, headersHtml, rowsHtml);
}
