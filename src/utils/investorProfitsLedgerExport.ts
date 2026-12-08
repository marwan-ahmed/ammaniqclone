import {
  CompanyReportProfile,
  escapeReportHtml,
  generateReportKpisHtml,
  generateReportPrintFooterHtml,
  generateReportPrintHeaderHtml,
  generateReportPrintStyles,
} from '@/utils/printReportHeader';
import { InvestorProfitsBreakdown } from '@/utils/investorProfits';
import { InvestorProfitLedgerRow } from '@/utils/investorProfitsLedger';

const formatIQD = (amount: number): string => {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = num < 0 ? '-' : '';
  return `${sign}${Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
};

const formatSignedPrintIQD = (amount: number, sign: '+' | '-' | '' = ''): string => {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const resolvedSign = sign || (num < 0 ? '-' : '');
  const formattedAbs = Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `<span dir="ltr" style="unicode-bidi: isolate;">${resolvedSign}${formattedAbs}</span> د.ع`;
};

export function buildInvestorProfitsLedgerPrintHtml(params: {
  investorName: string;
  investorSharePercent?: number;
  rows: InvestorProfitLedgerRow[];
  breakdown: InvestorProfitsBreakdown;
  profile: CompanyReportProfile;
  filterLabel?: string;
}): string {
  const { investorName, investorSharePercent, rows, breakdown, profile, filterLabel } = params;

  const totalInInView = rows.reduce((s, r) => s + (r.direction === 'IN' ? r.amountIQD : 0), 0);
  const totalOutInView = rows.reduce((s, r) => s + (r.direction === 'OUT' ? r.amountIQD : 0), 0);
  const netInView = totalInInView - totalOutInView;

  const bodyRows =
    rows.length === 0
      ? `<tr><td colspan="7" class="text-center" style="padding: 20px; color: #64748b;">لا توجد حركات أرباح مطابقة للفلاتر الحالية</td></tr>`
      : rows
          .map((row, idx) => {
            const color = row.direction === 'IN' ? '#047857' : '#b45309';
            const sign = row.direction === 'IN' ? '+' : '-';
            const installmentMeta =
              row.category === 'INSTALLMENT_PROFIT' && row.grossInstallmentAmountIQD
                ? `<div style="font-size: 7.2pt; color: #64748b; margin-top: 2px;">إجمالي القسط: ${formatIQD(row.grossInstallmentAmountIQD)} | أصل: ${formatIQD(row.principalReturnedIQD || 0)} | شركة: ${formatIQD(row.companyShareIQD || 0)}</div>`
                : '';
            const borrowerLine = row.borrowerName
              ? `<div style="font-weight: 700; color: #0f172a;">الزبون: ${escapeReportHtml(row.borrowerName)}</div>`
              : '';

            return `
              <tr>
                <td class="text-center nowrap" style="color: #64748b; font-weight: 700;">${idx + 1}</td>
                <td class="text-center nowrap font-mono">${escapeReportHtml(row.date || '—')}${row.timeLabel ? `<div style="font-size: 7pt; color: #64748b;">${escapeReportHtml(row.timeLabel)}</div>` : ''}</td>
                <td class="text-center nowrap font-mono" style="font-weight: 700;">#${escapeReportHtml(row.referenceNo)}</td>
                <td class="nowrap" style="font-weight: 700; color: ${color};">${escapeReportHtml(row.categoryLabel)}</td>
                <td>
                  ${borrowerLine}
                  <div style="color: #334155;">${escapeReportHtml(row.description)}</div>
                  ${installmentMeta}
                </td>
                <td class="text-center nowrap font-mono" style="font-weight: 800; color: ${color};">
                  ${formatSignedPrintIQD(row.amountIQD, sign)}
                </td>
                <td class="text-center nowrap font-mono" style="font-weight: 800; color: ${row.runningBalanceAfterIQD < 0 ? '#be123c' : '#0f172a'};">
                  ${formatSignedPrintIQD(row.runningBalanceAfterIQD)}
                </td>
              </tr>
            `;
          })
          .join('');

  const footerRow =
    rows.length > 0
      ? `
        <tfoot>
          <tr style="background-color: #f1f5f9; font-weight: 800; border-top: 2px solid #94a3b8;">
            <td colspan="5" style="padding: 8px; color: #0f172a;">
              الإجمالي للقيود المعروضة (${rows.length} حركة) • وارد: ${formatIQD(totalInInView)} د.ع | مسحوب: ${formatIQD(totalOutInView)} د.ع
            </td>
            <td class="text-center nowrap font-mono" style="padding: 8px; color: ${netInView >= 0 ? '#047857' : '#b45309'};">
              ${formatSignedPrintIQD(Math.abs(netInView), netInView >= 0 ? '+' : '-')}
            </td>
            <td class="text-center nowrap font-mono" style="padding: 8px; color: ${breakdown.netProfitsBalanceIQD < 0 ? '#be123c' : '#0f172a'};">
              ${formatSignedPrintIQD(breakdown.netProfitsBalanceIQD)}
            </td>
          </tr>
        </tfoot>
      `
      : '';

  const headerHtml = generateReportPrintHeaderHtml({
    title: 'كشف الأرباح المستحصلة التفصيلي للمستثمر',
    subtitle: filterLabel
      ? `المستثمر: ${investorName}${investorSharePercent !== undefined ? ` (حصة %${investorSharePercent})` : ''} • ${filterLabel}`
      : `المستثمر: ${investorName}${investorSharePercent !== undefined ? ` (حصة الأرباح %${investorSharePercent})` : ''}`,
    profile,
    metaItems: [
      { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
      { label: 'عدد الحركات', value: String(rows.length) },
      { label: breakdown.overdrawnProfitsIQD > 0 ? 'صافي رصيد الأرباح (سحب مسبق)' : 'صافي الأرباح المتبقية', value: `${formatIQD(breakdown.netProfitsBalanceIQD)} د.ع` },
    ],
  });

  const kpisHtml = generateReportKpisHtml([
    { title: 'إجمالي أرباح الأقساط', value: `${formatIQD(breakdown.grossDirectProfitsIQD)} د.ع`, color: 'emerald' },
    { title: 'عمولات الإحالة المكتسبة', value: `${formatIQD(breakdown.grossReferralCommissionsIQD)} د.ع`, color: 'purple' },
    { title: 'إجمالي الأرباح المسحوبة', value: `${formatIQD(breakdown.withdrawnProfitsIQD)} د.ع`, color: 'amber' },
    { title: breakdown.overdrawnProfitsIQD > 0 ? 'صافي رصيد الأرباح (سحب مسبق)' : 'صافي الأرباح المتبقية', value: `${formatIQD(breakdown.netProfitsBalanceIQD)} د.ع`, color: breakdown.overdrawnProfitsIQD > 0 ? 'amber' : 'blue' },
  ]);

  const footerHtml = generateReportPrintFooterHtml({ profile });

  return `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8" />
      <title>كشف الأرباح المستحصلة - ${escapeReportHtml(investorName)}</title>
      <style>${generateReportPrintStyles()}</style>
    </head>
    <body>
      ${headerHtml}
      ${kpisHtml}
      <table class="ledger-table">
        <thead>
          <tr>
            <th class="text-center" style="width: 34px;">ت</th>
            <th class="text-center">التاريخ</th>
            <th class="text-center">الوصل/السند</th>
            <th>نوع الحركة</th>
            <th>الزبون والتفاصيل الكاملة</th>
            <th class="text-center">مبلغ الربح / السحب</th>
            <th class="text-center">الرصيد التراكمي</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
        ${footerRow}
      </table>
      ${footerHtml}
      <script>window.onload = function() { window.print(); };</script>
    </body>
    </html>
  `;
}

export function buildInvestorProfitsLedgerExcelHtml(params: {
  investorName: string;
  rows: InvestorProfitLedgerRow[];
  breakdown: InvestorProfitsBreakdown;
  profile: CompanyReportProfile;
}): string {
  const { investorName, rows, breakdown, profile } = params;

  const headersHtml = `
    <tr>
      <th>ت</th>
      <th>التاريخ</th>
      <th>الوقت</th>
      <th>رقم الوصل/السند</th>
      <th>نوع الحركة</th>
      <th>الزبون</th>
      <th>البيان والتفاصيل</th>
      <th>إجمالي القسط (د.ع)</th>
      <th>المبلغ (+ وارد / - سحب)</th>
      <th>الرصيد التراكمي للأرباح (د.ع)</th>
    </tr>
  `;

  const bodyHtml =
    rows
      .map(
        (r, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeReportHtml(r.date || '—')}</td>
            <td>${escapeReportHtml(r.timeLabel || '—')}</td>
            <td>${escapeReportHtml(r.referenceNo)}</td>
            <td>${escapeReportHtml(r.categoryLabel)}</td>
            <td>${escapeReportHtml(r.borrowerName || '—')}</td>
            <td>${escapeReportHtml(r.description)}</td>
            <td class="number">${r.grossInstallmentAmountIQD ? `${formatIQD(r.grossInstallmentAmountIQD)} د.ع` : '—'}</td>
            <td class="number" style="color: ${r.direction === 'IN' ? '#047857' : '#b45309'};">${r.direction === 'IN' ? '+' : '-'}${formatIQD(r.amountIQD)} د.ع</td>
            <td class="number">${formatIQD(r.runningBalanceAfterIQD)} د.ع</td>
          </tr>
        `
      )
      .join('') +
    `
      <tr style="background-color: #f1f5f9; font-weight: bold;">
        <td colspan="7">الملخص النهائي — إجمالي المحقق: ${formatIQD(breakdown.grossProfitsEarnedIQD)} د.ع | المسحوب: ${formatIQD(breakdown.withdrawnProfitsIQD)} د.ع</td>
        <td>—</td>
        <td class="number" style="color: ${breakdown.netProfitsBalanceIQD < 0 ? '#be123c' : '#047857'};">${formatIQD(breakdown.netProfitsBalanceIQD)} د.ع</td>
        <td class="number" style="color: ${breakdown.netProfitsBalanceIQD < 0 ? '#be123c' : '#0f172a'};">${formatIQD(breakdown.netProfitsBalanceIQD)} د.ع</td>
      </tr>
    `;

  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" dir="rtl" lang="ar">
    <head>
      <meta charset="UTF-8" />
      <style>
        body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; direction: rtl; }
        table { border-collapse: collapse; width: 100%; }
        th { background-color: #0f172a; color: #ffffff; padding: 10px; border: 1px solid #334155; font-size: 13px; text-align: right; }
        td { padding: 8px; border: 1px solid #cbd5e1; font-size: 12px; text-align: right; }
        .header-box { background-color: #1e293b; color: #ffffff; padding: 14px; text-align: center; margin-bottom: 12px; }
        .number { font-weight: bold; direction: ltr; text-align: left; }
      </style>
    </head>
    <body>
      <div class="header-box">
        <h2>${escapeReportHtml(profile.companyName)}${profile.companyAddress ? ` - ${escapeReportHtml(profile.companyAddress)}` : ''}</h2>
        <h3>كشف الأرباح المستحصلة التفصيلي — المستثمر: ${escapeReportHtml(investorName)}</h3>
        <p>تاريخ التصدير: ${new Date().toLocaleDateString('en-GB')}</p>
      </div>
      <table><thead>${headersHtml}</thead><tbody>${bodyHtml}</tbody></table>
    </body>
    </html>
  `;
}
