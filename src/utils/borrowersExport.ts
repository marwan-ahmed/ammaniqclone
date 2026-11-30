import { Borrower, InstallmentContract } from '@/types/finance';
import {
  CompanyReportProfile,
  escapeReportHtml,
  normalizeCompanyReportProfile
} from '@/utils/printReportHeader';
import { formatNumber } from '@/utils/formatters';
import { getBorrowerDueSummary, getBorrowerStatusDisplay } from '@/utils/installmentDates';
import { GuarantorDirectoryRow, ScheduleDirectoryRow } from '@/utils/guarantorsDirectory';

export interface ExportMaskOptions {
  maskSensitive?: boolean;
  filterSummary?: string;
}

export const EXPORT_MASK_STR = '••••••••';

export const formatExportText = (val: string | number | undefined | null, masked?: boolean): string =>
  masked ? EXPORT_MASK_STR : String(val ?? '-').trim() || '-';

export const formatExportMoney = (val: number, masked?: boolean): string =>
  masked ? `${EXPORT_MASK_STR} د.ع` : `${formatNumber(val || 0)} د.ع`;

export const BORROWERS_EXPORT_HEADERS = [
  'ت', 'اسم الزبون', 'الهاتف', 'العنوان', 'المعرّف',
  'الكفلاء', 'إجمالي التمويل', 'المسدد', 'الذمة المتبقية', 'الحالة'
];

export const GUARANTORS_EXPORT_HEADERS = [
  'ت', 'اسم الكفيل', 'هاتف الكفيل', 'رقم الهوية', 'الدائرة',
  'رقم الكتاب وتاريخه', 'الزبون المكفول', 'الذمة المكفولة', 'حالة المكفول'
];

export const SCHEDULES_EXPORT_HEADERS = [
  'ت', 'رقم العقد', 'القسط', 'اسم الزبون', 'المادة',
  'المستثمر الممول', 'تاريخ الاستحقاق', 'مبلغ القسط', 'الحالة'
];

const escapeCsvCell = (val: string | number): string =>
  `"${String(val ?? '').replace(/"/g, '""')}"`;

function buildCsvDocument(
  bannerLines: string[],
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const lines = [
    ...bannerLines.map(escapeCsvCell),
    '',
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(','))
  ];
  return '\uFEFF' + lines.join('\n');
}

function buildExcelHtmlDocument(options: {
  sheetName: string;
  reportTitle: string;
  profile: CompanyReportProfile;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): string {
  const p = normalizeCompanyReportProfile(options.profile);
  const contactLine = [
    p.companyAddress,
    p.companyPhone ? `الهاتف: ${p.companyPhone}` : '',
    p.companyActivity
  ]
    .filter(Boolean)
    .join(' | ');

  const headCells = options.headers.map((h) => `<th>${escapeReportHtml(h)}</th>`).join('');
  const bodyRows = options.rows
    .map((r) => `<tr>${r.map((cell) => `<td>${escapeReportHtml(cell)}</td>`).join('')}</tr>`)
    .join('');

  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="content-type" content="text/html; charset=UTF-8"/>
      <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${escapeReportHtml(options.sheetName)}</x:Name><x:WorksheetOptions><x:DisplayRightToLeft/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
      <style>
        body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; direction: rtl; }
        .header { background: #1e1b4b; color: #ffffff; padding: 14px; text-align: center; margin-bottom: 12px; }
        table { border-collapse: collapse; width: 100%; }
        th { background: #312e81; color: #ffffff; border: 1px solid #cbd5e1; padding: 8px; font-size: 12px; }
        td { border: 1px solid #cbd5e1; padding: 7px; text-align: right; font-size: 11px; }
        tr:nth-child(even) { background: #f8fafc; }
      </style>
    </head>
    <body>
      <div class="header">
        <h2 style="margin:0;">${escapeReportHtml(p.companyName)}</h2>
        ${contactLine ? `<p style="margin:4px 0 0;font-size:11px;">${escapeReportHtml(contactLine)}</p>` : ''}
        <h3 style="margin:6px 0 0;">${escapeReportHtml(options.reportTitle)}</h3>
        ${options.subtitle ? `<p style="margin:4px 0 0;font-size:11px;">${escapeReportHtml(options.subtitle)}</p>` : ''}
      </div>
      <table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table>
    </body>
    </html>
  `;
}

export function mapBorrowerExportRows(
  borrowers: Borrower[],
  contracts: InstallmentContract[],
  masked?: boolean
): Array<Array<string | number>> {
  return borrowers.map((b, idx) => {
    const statusLabel = getBorrowerStatusDisplay(b).label;
    const due = getBorrowerDueSummary(b.id, contracts);
    const guarantorsText = b.guarantors.length > 0
      ? b.guarantors.map((g) => `${formatExportText(g.name, masked)} (${formatExportText(g.phone, masked)})`).join(' ، ')
      : 'بدون كفيل';

    return [
      idx + 1,
      formatExportText(b.name, masked),
      formatExportText(b.phone, masked),
      b.address || '-',
      b.introducedBy || '-',
      guarantorsText,
      formatExportMoney(b.totalFinancedIQD, masked),
      formatExportMoney(b.totalRepaidIQD, masked),
      formatExportMoney(b.remainingDebtIQD, masked),
      due.overallStatus === 'OVERDUE' ? `${statusLabel} (${due.summaryBadge.label})` : statusLabel
    ];
  });
}

export function mapGuarantorExportRows(
  guarantors: GuarantorDirectoryRow[],
  masked?: boolean
): Array<Array<string | number>> {
  return guarantors.map((g, idx) => [
    idx + 1,
    formatExportText(g.name, masked),
    formatExportText(g.phone, masked),
    formatExportText(g.nationalId, masked),
    g.department || '-',
    [g.letterNumber, g.letterDate].filter(Boolean).join(' / ') || '-',
    formatExportText(g.borrowerName, masked),
    formatExportMoney(g.remainingDebtIQD, masked),
    g.isSettled ? 'مسدد' : 'ذمة قائمة'
  ]);
}

export function mapScheduleExportRows(
  schedules: ScheduleDirectoryRow[],
  masked?: boolean
): Array<Array<string | number>> {
  return schedules.map((s, idx) => [
    idx + 1,
    s.contractNumber,
    `#${s.installmentNumber}`,
    formatExportText(s.borrowerName, masked),
    s.inventoryItemName || '-',
    s.investorName || '-',
    s.dueDate || '-',
    formatExportMoney(s.amountIQD, masked),
    s.dueInfo.label
  ]);
}

export function buildBorrowersCsv(
  borrowers: Borrower[],
  contracts: InstallmentContract[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  const p = normalizeCompanyReportProfile(profile);
  return buildCsvDocument(
    [`${p.companyName} - سجل الزبائن`, opts?.filterSummary || `إجمالي الزبائن: ${borrowers.length}`],
    BORROWERS_EXPORT_HEADERS,
    mapBorrowerExportRows(borrowers, contracts, opts?.maskSensitive)
  );
}

export function buildBorrowersExcelHtml(
  borrowers: Borrower[],
  contracts: InstallmentContract[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  return buildExcelHtmlDocument({
    sheetName: 'سجل الزبائن',
    reportTitle: 'قائمة وسجل الزبائن والذمم المالية',
    profile: normalizeCompanyReportProfile(profile),
    subtitle: opts?.filterSummary || `عدد السجلات: ${borrowers.length}`,
    headers: BORROWERS_EXPORT_HEADERS,
    rows: mapBorrowerExportRows(borrowers, contracts, opts?.maskSensitive)
  });
}

export function buildGuarantorsCsv(
  guarantors: GuarantorDirectoryRow[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  const p = normalizeCompanyReportProfile(profile);
  return buildCsvDocument(
    [`${p.companyName} - سجل الكفلاء الضامنين`, opts?.filterSummary || `عدد الكفلاء: ${guarantors.length}`],
    GUARANTORS_EXPORT_HEADERS,
    mapGuarantorExportRows(guarantors, opts?.maskSensitive)
  );
}

export function buildGuarantorsExcelHtml(
  guarantors: GuarantorDirectoryRow[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  return buildExcelHtmlDocument({
    sheetName: 'سجل الكفلاء',
    reportTitle: 'سجل الكفلاء الضامنين والكتب الرسمية',
    profile: normalizeCompanyReportProfile(profile),
    subtitle: opts?.filterSummary || `عدد الكفلاء: ${guarantors.length}`,
    headers: GUARANTORS_EXPORT_HEADERS,
    rows: mapGuarantorExportRows(guarantors, opts?.maskSensitive)
  });
}

export function buildSchedulesCsv(
  schedules: ScheduleDirectoryRow[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  const p = normalizeCompanyReportProfile(profile);
  return buildCsvDocument(
    [`${p.companyName} - جدول استحقاقات الأقساط`, opts?.filterSummary || `عدد الأقساط: ${schedules.length}`],
    SCHEDULES_EXPORT_HEADERS,
    mapScheduleExportRows(schedules, opts?.maskSensitive)
  );
}

export function buildSchedulesExcelHtml(
  schedules: ScheduleDirectoryRow[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  return buildExcelHtmlDocument({
    sheetName: 'جدول الأقساط',
    reportTitle: 'كشف استحقاقات الأقساط والمتابعة',
    profile: normalizeCompanyReportProfile(profile),
    subtitle: opts?.filterSummary || `عدد الأقساط: ${schedules.length}`,
    headers: SCHEDULES_EXPORT_HEADERS,
    rows: mapScheduleExportRows(schedules, opts?.maskSensitive)
  });
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
