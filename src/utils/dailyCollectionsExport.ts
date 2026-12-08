import {
  CompanyReportProfile,
  escapeReportHtml,
  generateReportKpisHtml,
  generateReportPrintFooterHtml,
  generateReportPrintHeaderHtml,
  generateReportPrintStyles,
} from '@/utils/printReportHeader';
import { DailyCollectionRow, DailyCollectionSummary } from '@/utils/dailyCollections';

const formatIQD = (amount: number): string => {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const formatPrintIQD = (amount: number): string =>
  `<span dir="ltr" style="unicode-bidi: isolate;">${formatIQD(amount)}</span> د.ع`;

export function buildDailyCollectionsPrintHtml(params: {
  rows: DailyCollectionRow[];
  summary: DailyCollectionSummary;
  targetDateKey: string;
  profile: CompanyReportProfile;
  filterLabel?: string;
}): string {
  const { rows, summary, targetDateKey, profile, filterLabel } = params;

  const bodyRows =
    rows.length === 0
      ? `<tr><td colspan="5" class="text-center" style="padding: 20px; color: #64748b;">لا توجد تحصيلات أقساط مسجلة في هذا التاريخ</td></tr>`
      : rows
          .map((row, idx) => {
            const subTime = row.timeLabel
              ? ` • ${escapeReportHtml(row.timeLabel)}`
              : '';
            const investorSub = row.isCompanyFunded
              ? `<div style="font-size: 7.5pt; color: #64748b; margin-top: 2px;">تمويل مباشر من صندوق الشركة</div>`
              : `<div style="font-size: 7.5pt; color: #047857; margin-top: 2px; font-weight: 700;">${formatPrintIQD(row.investorShareIQD)}</div>
                 <div style="font-size: 7pt; color: #64748b;">أصل: ${formatIQD(row.investorPrincipalIQD)} + ربح: ${formatIQD(row.investorProfitIQD)}</div>`;
            const companySub =
              row.referrerProfitIQD > 0
                ? `<div style="font-size: 7pt; color: #64748b; margin-top: 2px;">صافي: ${formatIQD(row.companyNetProfitIQD)} | محيل: ${formatIQD(row.referrerProfitIQD)}</div>`
                : '';

            return `
              <tr>
                <td class="text-center nowrap" style="color: #64748b; font-weight: 700;">${idx + 1}</td>
                <td>
                  <div style="font-weight: 700; color: #0f172a;">${escapeReportHtml(row.borrowerName)}</div>
                  <div style="font-size: 7.5pt; color: #64748b; margin-top: 2px;">وصل #${escapeReportHtml(row.referenceNo)}${subTime}</div>
                </td>
                <td class="text-center nowrap font-mono" style="font-weight: 800; color: #0f172a;">
                  ${formatPrintIQD(row.amountIQD)}
                </td>
                <td>
                  <div style="font-weight: 700; color: #1e293b;">${escapeReportHtml(row.investorName)}</div>
                  ${investorSub}
                </td>
                <td class="text-center nowrap font-mono" style="font-weight: 800; color: #0f766e;">
                  <div>${formatPrintIQD(row.companyShareIQD)}</div>
                  ${companySub}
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
            <td colspan="2" style="padding: 8px; color: #0f172a;">الإجمالي الكلي (${summary.count} عملية تحصيل)</td>
            <td class="text-center nowrap font-mono" style="padding: 8px; color: #0f172a;">${formatPrintIQD(summary.totalAmountIQD)}</td>
            <td class="nowrap font-mono" style="padding: 8px; color: #047857;">
              <div>${formatPrintIQD(summary.totalInvestorShareIQD)}</div>
              <div style="font-size: 7pt; color: #475569; font-weight: 600;">أصل: ${formatIQD(summary.totalInvestorPrincipalIQD)} + ربح: ${formatIQD(summary.totalInvestorProfitIQD)}</div>
            </td>
            <td class="text-center nowrap font-mono" style="padding: 8px; color: #0f766e;">${formatPrintIQD(summary.totalCompanyShareIQD)}</td>
          </tr>
        </tfoot>
      `
      : '';

  const headerHtml = generateReportPrintHeaderHtml({
    title: 'كشف الواردات والتحصيلات اليومية (تحصيلات الأقساط)',
    subtitle: filterLabel
      ? `تاريخ الجرد: ${targetDateKey} (00:00 – 23:59) • ${filterLabel}`
      : `تاريخ الجرد: ${targetDateKey} (من الساعة 00:00 ولغاية 23:59 بتوقيت العراق)`,
    profile,
    metaItems: [
      { label: 'يوم الجرد', value: targetDateKey },
      { label: 'النطاق الزمني', value: '00:00 – 23:59' },
      { label: 'عدد الوصولات', value: String(summary.count) },
    ],
  });

  const kpisHtml = generateReportKpisHtml([
    { title: 'المبلغ الكلي المستلم اليوم', value: `${formatIQD(summary.totalAmountIQD)} د.ع`, color: 'emerald' },
    { title: 'حصة المستثمرين (أصل + ربح)', value: `${formatIQD(summary.totalInvestorShareIQD)} د.ع`, color: 'blue' },
    { title: 'حصة الشركة المستحصلة', value: `${formatIQD(summary.totalCompanyShareIQD)} د.ع`, color: 'purple' },
    { title: 'عدد عمليات التحصيل', value: `${summary.count} وصل`, color: 'slate' },
  ]);

  const footerHtml = generateReportPrintFooterHtml({ profile });

  return `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8" />
      <title>كشف الواردات اليومية - ${escapeReportHtml(targetDateKey)}</title>
      <style>${generateReportPrintStyles()}</style>
    </head>
    <body>
      ${headerHtml}
      ${kpisHtml}
      <table class="ledger-table">
        <thead>
          <tr>
            <th class="text-center" style="width: 36px;">ت</th>
            <th>اسم الزبون</th>
            <th class="text-center">المبلغ (د.ع)</th>
            <th>المستثمر</th>
            <th class="text-center">الشركة (د.ع)</th>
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

export function buildDailyCollectionsExcelHtml(params: {
  rows: DailyCollectionRow[];
  summary: DailyCollectionSummary;
  targetDateKey: string;
  profile: CompanyReportProfile;
}): string {
  const { rows, summary, targetDateKey, profile } = params;

  const headersHtml = `
    <tr>
      <th>ت</th>
      <th>اسم الزبون</th>
      <th>رقم الوصل</th>
      <th>الوقت</th>
      <th>المبلغ الكلي (د.ع)</th>
      <th>اسم المستثمر</th>
      <th>حصة المستثمر (د.ع)</th>
      <th>أصل المستثمر (د.ع)</th>
      <th>ربح المستثمر (د.ع)</th>
      <th>حصة الشركة (د.ع)</th>
    </tr>
  `;

  const bodyHtml =
    rows
      .map(
        (row, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeReportHtml(row.borrowerName)}</td>
            <td>${escapeReportHtml(row.referenceNo)}</td>
            <td>${escapeReportHtml(row.timeLabel || '—')}</td>
            <td class="number">${formatIQD(row.amountIQD)} د.ع</td>
            <td>${escapeReportHtml(row.investorName)}</td>
            <td class="number" style="color: #047857;">${formatIQD(row.investorShareIQD)} د.ع</td>
            <td class="number">${formatIQD(row.investorPrincipalIQD)} د.ع</td>
            <td class="number">${formatIQD(row.investorProfitIQD)} د.ع</td>
            <td class="number" style="color: #0f766e;">${formatIQD(row.companyShareIQD)} د.ع</td>
          </tr>
        `
      )
      .join('') +
    `
      <tr style="background-color: #f1f5f9; font-weight: bold;">
        <td colspan="4">الإجمالي (${summary.count} عملية)</td>
        <td class="number">${formatIQD(summary.totalAmountIQD)} د.ع</td>
        <td>—</td>
        <td class="number" style="color: #047857;">${formatIQD(summary.totalInvestorShareIQD)} د.ع</td>
        <td class="number">${formatIQD(summary.totalInvestorPrincipalIQD)} د.ع</td>
        <td class="number">${formatIQD(summary.totalInvestorProfitIQD)} د.ع</td>
        <td class="number" style="color: #0f766e;">${formatIQD(summary.totalCompanyShareIQD)} د.ع</td>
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
        <h3>كشف الواردات والتحصيلات اليومية (${escapeReportHtml(targetDateKey)} • 00:00 – 23:59)</h3>
        <p>تاريخ التصدير: ${new Date().toLocaleDateString('en-GB')}</p>
      </div>
      <table><thead>${headersHtml}</thead><tbody>${bodyHtml}</tbody></table>
    </body>
    </html>
  `;
}
