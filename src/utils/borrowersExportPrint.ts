import { Borrower, InstallmentContract } from '@/types/finance';
import {
  CompanyReportProfile,
  escapeReportHtml,
  generateReportKpisHtml,
  generateReportPrintFooterHtml,
  generateReportPrintHeaderHtml,
  normalizeCompanyReportProfile,
  openPrintReportWindow
} from '@/utils/printReportHeader';
import { getBorrowerStatusDisplay } from '@/utils/installmentDates';
import { GuarantorDirectoryRow, ScheduleDirectoryRow } from '@/utils/guarantorsDirectory';
import {
  BORROWERS_EXPORT_HEADERS,
  ExportMaskOptions,
  formatExportMoney,
  formatExportText,
  GUARANTORS_EXPORT_HEADERS,
  mapBorrowerExportRows,
  mapGuarantorExportRows,
  mapScheduleExportRows,
  SCHEDULES_EXPORT_HEADERS
} from '@/utils/borrowersExport';

function buildHtmlTable(
  headers: string[],
  rows: Array<Array<string | number>>,
  emptyMsg: string,
  nowrapCols?: Set<number>
): string {
  const ths = headers.map((h) => `<th>${escapeReportHtml(h)}</th>`).join('');
  const tbody = rows.length === 0
    ? `<tr><td colspan="${headers.length}" class="text-center">${escapeReportHtml(emptyMsg)}</td></tr>`
    : rows
        .map(
          (r) =>
            `<tr>${r
              .map((c, idx) => `<td${nowrapCols?.has(idx) ? ' class="nowrap"' : ''}>${escapeReportHtml(c)}</td>`)
              .join('')}</tr>`
        )
        .join('');
  return `<table><thead><tr>${ths}</tr></thead><tbody>${tbody}</tbody></table>`;
}

export function buildBorrowersPrintBodyHtml(
  borrowers: Borrower[],
  contracts: InstallmentContract[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  const p = normalizeCompanyReportProfile(profile);
  const masked = opts?.maskSensitive;
  const totalFinanced = borrowers.reduce((s, b) => s + (b.totalFinancedIQD || 0), 0);
  const totalRepaid = borrowers.reduce((s, b) => s + (b.totalRepaidIQD || 0), 0);
  const totalRemaining = borrowers.reduce((s, b) => s + (b.remainingDebtIQD || 0), 0);
  const rows = mapBorrowerExportRows(borrowers, contracts, masked);

  return `
    ${generateReportPrintHeaderHtml({
      title: 'سجل وقائمة الزبائن والذمم المالية',
      subtitle: opts?.filterSummary,
      profile: p,
      metaItems: [
        { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
        { label: 'عدد الزبائن', value: String(borrowers.length) }
      ]
    })}
    ${generateReportKpisHtml([
      { title: 'عدد الزبائن بالكشف', value: String(borrowers.length), color: 'blue' },
      { title: 'إجمالي الذمم الممنوحة', value: formatExportMoney(totalFinanced, masked), color: 'slate' },
      { title: 'إجمالي المسدد فعلياً', value: formatExportMoney(totalRepaid, masked), color: 'emerald' },
      { title: 'الذمم المتبقية', value: formatExportMoney(totalRemaining, masked), color: 'purple' }
    ])}
    ${buildHtmlTable(
      BORROWERS_EXPORT_HEADERS,
      rows,
      'لا يوجد زبائن مطابقون للفلاتر الحالية',
      new Set([0, 1, 2, 4, 6, 7, 8, 9])
    )}
    ${generateReportPrintFooterHtml({
      profile: p,
      signatures: [
        'إعداد وتدقيق الحسابات',
        'مسؤول القسم المالي',
        'الادارة: احمد اياد ابراهيم'
      ]
    })}
  `;
}

export function buildGuarantorsPrintBodyHtml(
  guarantors: GuarantorDirectoryRow[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  const p = normalizeCompanyReportProfile(profile);
  const masked = opts?.maskSensitive;
  const totalGuaranteed = guarantors.reduce((s, g) => s + (g.remainingDebtIQD || 0), 0);
  const activeCount = guarantors.filter((g) => !g.isSettled).length;
  const rows = mapGuarantorExportRows(guarantors, masked);

  return `
    ${generateReportPrintHeaderHtml({
      title: 'سجل الكفلاء الضامنين للذمم المالية',
      subtitle: opts?.filterSummary,
      profile: p,
      metaItems: [
        { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
        { label: 'عدد الكفلاء', value: String(guarantors.length) }
      ]
    })}
    ${generateReportKpisHtml([
      { title: 'إجمالي الكفلاء', value: String(guarantors.length), color: 'blue' },
      { title: 'كفالات نشطة', value: String(activeCount), color: 'amber' },
      { title: 'كفالات مسددة', value: String(guarantors.length - activeCount), color: 'emerald' },
      { title: 'إجمالي الذمم المكفولة', value: formatExportMoney(totalGuaranteed, masked), color: 'purple' }
    ])}
    ${buildHtmlTable(GUARANTORS_EXPORT_HEADERS, rows, 'لا يوجد كفلاء مطابقون للفلاتر الحالية')}
    ${generateReportPrintFooterHtml({ profile: p })}
  `;
}

export function buildSchedulesPrintBodyHtml(
  schedules: ScheduleDirectoryRow[],
  profile?: Partial<CompanyReportProfile>,
  opts?: ExportMaskOptions
): string {
  const p = normalizeCompanyReportProfile(profile);
  const masked = opts?.maskSensitive;
  const totalAmount = schedules.reduce((s, x) => s + (x.amountIQD || 0), 0);
  const paidCount = schedules.filter((x) => x.status === 'PAID').length;
  const overdueCount = schedules.filter((x) => x.dueInfo.status === 'OVERDUE').length;
  const rows = mapScheduleExportRows(schedules, masked);

  return `
    ${generateReportPrintHeaderHtml({
      title: 'كشف وجدول استحقاقات الأقساط',
      subtitle: opts?.filterSummary,
      profile: p,
      metaItems: [
        { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
        { label: 'عدد الأقساط', value: String(schedules.length) }
      ]
    })}
    ${generateReportKpisHtml([
      { title: 'عدد الأقساط', value: String(schedules.length), color: 'blue' },
      { title: 'أقساط متأخرة', value: String(overdueCount), color: 'amber' },
      { title: 'أقساط مسددة', value: String(paidCount), color: 'emerald' },
      { title: 'إجمالي مبالغ الأقساط', value: formatExportMoney(totalAmount, masked), color: 'purple' }
    ])}
    ${buildHtmlTable(SCHEDULES_EXPORT_HEADERS, rows, 'لا توجد أقساط مطابقة للفلاتر الحالية')}
    ${generateReportPrintFooterHtml({ profile: p })}
  `;
}

function buildBorrowerPersonalTable(borrower: Borrower, masked?: boolean): string {
  return `
    <div class="section-heading">أولاً: البيانات الشخصية والتواصل</div>
    <table><tbody>
      <tr>
        <th>الاسم الكامل</th><td>${escapeReportHtml(formatExportText(borrower.name, masked))}</td>
        <th>رقم الهاتف</th><td class="font-mono">${escapeReportHtml(formatExportText(borrower.phone, masked))}</td>
      </tr>
      <tr>
        <th>المدينة / العنوان</th><td>${escapeReportHtml([borrower.city, borrower.address].filter(Boolean).join(' - ') || '-')}</td>
        <th>البطاقة الوطنية</th><td class="font-mono">${escapeReportHtml(formatExportText(borrower.nationalId, masked))}</td>
      </tr>
      <tr>
        <th>الوظيفة</th><td>${escapeReportHtml(borrower.jobTitle || '-')}</td>
        <th>المعرّف (من أحضر الزبون)</th><td>${escapeReportHtml(borrower.introducedBy || '-')}</td>
      </tr>
    </tbody></table>
  `;
}

function buildBorrowerContractsTable(
  borrowerContracts: InstallmentContract[],
  getContractNo?: (c: InstallmentContract) => string,
  masked?: boolean
): string {
  const rows = borrowerContracts.map((c, idx) => {
    const paidCount = c.schedules.filter((s) => s.status === 'PAID').length;
    const paidSum = c.schedules.filter((s) => s.status === 'PAID').reduce((a, b) => a + b.amountIQD, 0) + (c.downPaymentIQD || 0);
    const remaining = Math.max(0, c.totalSalePriceIQD - paidSum);
    return [
      idx + 1,
      getContractNo ? getContractNo(c) : c.contractNumber,
      c.inventoryItemName,
      c.investorName,
      formatExportMoney(c.totalSalePriceIQD, masked),
      `${paidCount} / ${c.monthsCount}`,
      formatExportMoney(remaining, masked)
    ];
  });
  return buildHtmlTable(
    ['ت', 'رقم العقد', 'المادة', 'الممول', 'قيمة العقد', 'الأقساط المسددة', 'المتبقي'],
    rows,
    'لا توجد عقود تقسيط مسجلة لهذا الزبون'
  );
}

export function buildSingleBorrowerProfilePrintBodyHtml(options: {
  borrower: Borrower;
  contracts: InstallmentContract[];
  profile?: Partial<CompanyReportProfile>;
  getContractNo?: (c: InstallmentContract) => string;
  maskSensitive?: boolean;
}): string {
  const { borrower, contracts, maskSensitive } = options;
  const p = normalizeCompanyReportProfile(options.profile);
  const statusLabel = getBorrowerStatusDisplay(borrower).label;
  const borrowerContracts = contracts.filter((c) => c.borrowerId === borrower.id);
  const guarantorRows = borrower.guarantors.map((g, idx) => [
    idx + 1,
    formatExportText(g.name, maskSensitive),
    formatExportText(g.phone, maskSensitive),
    formatExportText(g.nationalId, maskSensitive),
    g.department || '-',
    [g.letterNumber, g.letterDate].filter(Boolean).join(' / ') || '-'
  ]);

  return `
    ${generateReportPrintHeaderHtml({
      title: `بطاقة ملف الزبون: ${formatExportText(borrower.name, maskSensitive)}`,
      subtitle: `الحالة: ${statusLabel} • تاريخ التسجيل: ${borrower.createdAt || '-'}`,
      profile: p,
      metaItems: [
        { label: 'تاريخ الطباعة', value: new Date().toLocaleDateString('en-GB') },
        { label: 'عدد العقود', value: String(borrowerContracts.length) },
        { label: 'عدد الكفلاء', value: String(borrower.guarantors.length) }
      ]
    })}
    ${generateReportKpisHtml([
      { title: 'إجمالي الذمم الممنوحة', value: formatExportMoney(borrower.totalFinancedIQD, maskSensitive), color: 'slate' },
      { title: 'المبالغ المسددة فعلياً', value: formatExportMoney(borrower.totalRepaidIQD, maskSensitive), color: 'emerald' },
      { title: 'الذمة المتبقية', value: formatExportMoney(borrower.remainingDebtIQD, maskSensitive), color: 'purple' },
      { title: 'حالة الملف', value: statusLabel, color: 'blue' }
    ])}
    ${buildBorrowerPersonalTable(borrower, maskSensitive)}
    <div class="section-heading">ثانياً: الكفلاء الضامنون (${borrower.guarantors.length})</div>
    ${buildHtmlTable(['ت', 'اسم الكفيل', 'الهاتف', 'رقم الهوية', 'الدائرة', 'كتاب التأييد'], guarantorRows, 'لا يوجد كفلاء مسجلون لهذا الزبون')}
    <div class="section-heading">ثالثاً: العقود والذمم المالية (${borrowerContracts.length})</div>
    ${buildBorrowerContractsTable(borrowerContracts, options.getContractNo, maskSensitive)}
    ${generateReportPrintFooterHtml({ profile: p })}
  `;
}

export function openBorrowersPrintWindow(
  windowTitle: string,
  bodyHtml: string,
  options?: { orientation?: 'portrait' | 'landscape' }
): void {
  openPrintReportWindow({ windowTitle, bodyHtml, orientation: options?.orientation });
}
