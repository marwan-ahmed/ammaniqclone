import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Borrower, InstallmentContract } from '../types/finance';
import { CompanyReportProfile } from '../utils/printReportHeader';
import {
  BorrowerDirectoryFilterState,
  buildWhatsAppUrl,
  extractBorrowerFilterOptions,
  filterAndSortBorrowers,
  paginateItems,
  summarizeFilteredBorrowers
} from '../utils/borrowersDirectory';
import {
  ScheduleDirectoryRow,
  filterAndSortGuarantors,
  sortScheduleRows
} from '../utils/guarantorsDirectory';
import {
  BORROWERS_EXPORT_HEADERS,
  buildBorrowersCsv,
  buildBorrowersExcelHtml,
  buildGuarantorsCsv,
  buildSchedulesCsv,
  mapBorrowerExportRows
} from '../utils/borrowersExport';
import {
  buildBorrowersPrintBodyHtml,
  buildGuarantorsPrintBodyHtml,
  buildSchedulesPrintBodyHtml,
  buildSingleBorrowerProfilePrintBodyHtml
} from '../utils/borrowersExportPrint';
import { calculateInstallmentDueStatus } from '../utils/installmentDates';

const CUSTOM_PROFILE: CompanyReportProfile = {
  companyName: 'شركة دجلة للتجارة والتقسيط',
  companyAddress: 'سامراء - حي الضباط',
  companyPhone: '07707955669',
  companyActivity: 'تجارة وتقسيط الأجهزة',
  managerName: 'أحمد إياد'
};

const REF_DATE = new Date('2026-06-15T12:00:00Z');

const sampleBorrowers: Borrower[] = [
  {
    id: 'b-1',
    name: 'علي حسن',
    phone: '07701112233',
    address: 'سامراء - حي المعلمين',
    city: 'سامراء',
    nationalId: '199011223344',
    jobTitle: 'موظف تربية',
    monthlyIncomeIQD: 900000,
    introducedBy: 'مروان',
    guarantors: [
      {
        name: 'سعيد كريم',
        phone: '07709998877',
        nationalId: '198511112222',
        department: 'تربية صلاح الدين',
        letterNumber: '123',
        letterDate: '2026-01-10'
      }
    ],
    totalFinancedIQD: 3000000,
    totalRepaidIQD: 1000000,
    remainingDebtIQD: 2000000,
    status: 'ACTIVE',
    createdAt: '2026-01-15'
  },
  {
    id: 'b-2',
    name: 'بشير محمد',
    phone: '07802223344',
    address: 'تكريت - القادسية',
    city: 'تكريت',
    nationalId: '199222334455',
    jobTitle: 'كاسب',
    monthlyIncomeIQD: 750000,
    introducedBy: 'خالد',
    guarantors: [],
    totalFinancedIQD: 5000000,
    totalRepaidIQD: 500000,
    remainingDebtIQD: 4500000,
    status: 'ACTIVE',
    createdAt: '2026-03-01'
  },
  {
    id: 'b-3',
    name: 'يوسف طارق',
    phone: '07713334455',
    address: 'سامراء - حي الجامعة',
    city: 'سامراء',
    nationalId: '198833445566',
    jobTitle: 'مهندس',
    monthlyIncomeIQD: 1500000,
    introducedBy: 'مروان',
    guarantors: [
      {
        name: 'أحمد صالح',
        phone: '07715556677',
        nationalId: '198044556677',
        department: 'صحة صلاح الدين',
        letterNumber: '456',
        letterDate: '2025-11-01'
      }
    ],
    totalFinancedIQD: 2000000,
    totalRepaidIQD: 2000000,
    remainingDebtIQD: 0,
    status: 'SETTLED',
    createdAt: '2025-11-10'
  }
];

const sampleContracts: InstallmentContract[] = [
  {
    id: 'c-1',
    contractNumber: 'CNT-1',
    invoiceNumber: '1',
    borrowerId: 'b-1',
    borrowerName: 'علي حسن',
    investorId: 'inv-1',
    investorName: 'المستثمر زيد',
    inventoryItemId: 'item-1',
    inventoryItemName: 'سبلت 2 طن',
    itemCostPriceIQD: 2000000,
    totalSalePriceIQD: 3000000,
    profitMarginIQD: 1000000,
    downPaymentIQD: 0,
    financedAmountIQD: 3000000,
    monthlyInstallmentIQD: 500000,
    monthsCount: 6,
    startDate: '2026-01-15',
    endDate: '2026-07-15',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-1',
        contractId: 'c-1',
        installmentNumber: 1,
        dueDate: '2026-05-01',
        amountIQD: 500000,
        principalAmountIQD: 350000,
        profitAmountIQD: 150000,
        investorProfitShareIQD: 90000,
        companyProfitShareIQD: 60000,
        status: 'PENDING'
      }
    ]
  },
  {
    id: 'c-2',
    contractNumber: 'CNT-2',
    invoiceNumber: '2',
    borrowerId: 'b-2',
    borrowerName: 'بشير محمد',
    investorId: 'company-s',
    investorName: 'صندوق الشركة',
    inventoryItemId: 'item-2',
    inventoryItemName: 'ثلاجة',
    itemCostPriceIQD: 4000000,
    totalSalePriceIQD: 5000000,
    profitMarginIQD: 1000000,
    downPaymentIQD: 500000,
    financedAmountIQD: 4500000,
    monthlyInstallmentIQD: 750000,
    monthsCount: 6,
    startDate: '2026-03-01',
    endDate: '2026-09-01',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-2',
        contractId: 'c-2',
        installmentNumber: 1,
        dueDate: '2026-06-15',
        amountIQD: 750000,
        principalAmountIQD: 600000,
        profitAmountIQD: 150000,
        investorProfitShareIQD: 0,
        companyProfitShareIQD: 150000,
        status: 'PENDING'
      }
    ]
  }
];

const DEFAULT_FILTERS: BorrowerDirectoryFilterState = {
  searchQuery: '',
  statusFilter: 'ALL',
  complianceFilter: 'ALL',
  guarantorFilter: 'ALL',
  cityFilter: 'ALL',
  introducerFilter: 'ALL',
  investorFilter: 'ALL',
  sortBy: 'DEFAULT'
};

describe('Borrowers & Guarantors Directory, Sorting, Pagination, Print & Export', () => {
  test('extractBorrowerFilterOptions extracts unique sorted cities, introducers, investors, departments', () => {
    const opts = extractBorrowerFilterOptions(sampleBorrowers, sampleContracts);
    assert.deepStrictEqual(opts.cities, ['تكريت', 'سامراء']);
    assert.deepStrictEqual(opts.introducers, ['خالد', 'مروان']);
    assert.strictEqual(opts.investors.length, 2);
    assert.deepStrictEqual(opts.departments, ['تربية صلاح الدين', 'صحة صلاح الدين']);
  });

  test('filterAndSortBorrowers filters by compliance, guarantor presence, city, introducer, and investor', () => {
    const overdue = filterAndSortBorrowers(
      sampleBorrowers,
      sampleContracts,
      { ...DEFAULT_FILTERS, complianceFilter: 'OVERDUE' },
      { referenceDate: REF_DATE }
    );
    assert.deepStrictEqual(overdue.map((b) => b.id), ['b-1']);

    const noGuarantor = filterAndSortBorrowers(
      sampleBorrowers,
      sampleContracts,
      { ...DEFAULT_FILTERS, guarantorFilter: 'WITHOUT_GUARANTOR' },
      { referenceDate: REF_DATE }
    );
    assert.deepStrictEqual(noGuarantor.map((b) => b.id), ['b-2']);

    const byCityAndIntroducer = filterAndSortBorrowers(
      sampleBorrowers,
      sampleContracts,
      { ...DEFAULT_FILTERS, cityFilter: 'سامراء', introducerFilter: 'مروان' },
      { referenceDate: REF_DATE }
    );
    assert.deepStrictEqual(byCityAndIntroducer.map((b) => b.id), ['b-1', 'b-3']);

    const byInvestor = filterAndSortBorrowers(
      sampleBorrowers,
      sampleContracts,
      { ...DEFAULT_FILTERS, investorFilter: 'inv-1' },
      { referenceDate: REF_DATE }
    );
    assert.deepStrictEqual(byInvestor.map((b) => b.id), ['b-1']);
  });

  test('filterAndSortBorrowers supports alphabetical, debt, financed, date, and overdue-first sorting', () => {
    const debtDesc = filterAndSortBorrowers(sampleBorrowers, sampleContracts, { ...DEFAULT_FILTERS, sortBy: 'DEBT_DESC' }, { referenceDate: REF_DATE });
    assert.deepStrictEqual(debtDesc.map((b) => b.id), ['b-2', 'b-1', 'b-3']);

    const nameAsc = filterAndSortBorrowers(sampleBorrowers, sampleContracts, { ...DEFAULT_FILTERS, sortBy: 'NAME_ASC' }, { referenceDate: REF_DATE });
    assert.deepStrictEqual(nameAsc.map((b) => b.id), ['b-2', 'b-1', 'b-3']);

    const overdueFirst = filterAndSortBorrowers(sampleBorrowers, sampleContracts, { ...DEFAULT_FILTERS, sortBy: 'OVERDUE_FIRST' }, { referenceDate: REF_DATE });
    assert.strictEqual(overdueFirst[0].id, 'b-1');
    assert.strictEqual(overdueFirst[1].id, 'b-2');
  });

  test('summarizeFilteredBorrowers computes exact aggregates for filtered subset', () => {
    const subset = sampleBorrowers.slice(0, 2);
    const summary = summarizeFilteredBorrowers(subset, sampleContracts, REF_DATE);
    assert.strictEqual(summary.count, 2);
    assert.strictEqual(summary.totalFinancedIQD, 8000000);
    assert.strictEqual(summary.totalRepaidIQD, 1500000);
    assert.strictEqual(summary.totalRemainingIQD, 6500000);
    assert.strictEqual(summary.overdueCount, 1);
    assert.strictEqual(summary.withoutGuarantorCount, 1);
  });

  test('filterAndSortGuarantors filters by department and status, and sorts by debt/name', () => {
    const activeOnly = filterAndSortGuarantors(sampleBorrowers, {
      searchQuery: '',
      departmentFilter: 'ALL',
      statusFilter: 'ACTIVE',
      sortBy: 'DEBT_DESC'
    });
    assert.strictEqual(activeOnly.length, 1);
    assert.strictEqual(activeOnly[0].name, 'سعيد كريم');

    const byDept = filterAndSortGuarantors(sampleBorrowers, {
      searchQuery: '',
      departmentFilter: 'صحة صلاح الدين',
      statusFilter: 'ALL',
      sortBy: 'NAME_ASC'
    });
    assert.strictEqual(byDept.length, 1);
    assert.strictEqual(byDept[0].name, 'أحمد صالح');
  });

  test('sortScheduleRows and paginateItems work accurately including boundary pages', () => {
    const rows: ScheduleDirectoryRow[] = sampleContracts.flatMap((c) =>
      c.schedules.map((s) => ({
        ...s,
        contractNumber: c.contractNumber,
        invoiceNumber: String(c.invoiceNumber),
        borrowerName: c.borrowerName,
        borrowerId: c.borrowerId,
        investorName: c.investorName,
        inventoryItemName: c.inventoryItemName,
        dueInfo: calculateInstallmentDueStatus(s.dueDate, s.status === 'PAID', REF_DATE)
      }))
    );

    const byAmountDesc = sortScheduleRows(rows, 'AMOUNT_DESC');
    assert.strictEqual(byAmountDesc[0].amountIQD, 750000);

    const items = Array.from({ length: 60 }, (_, i) => i + 1);
    const page2 = paginateItems(items, 2, 25);
    assert.strictEqual(page2.safePage, 2);
    assert.strictEqual(page2.totalPages, 3);
    assert.strictEqual(page2.pageItems.length, 25);
    assert.strictEqual(page2.pageItems[0], 26);

    const clamped = paginateItems(items, 99, 50);
    assert.strictEqual(clamped.safePage, 2);
    assert.strictEqual(clamped.pageItems.length, 10);

    const empty = paginateItems([], 3, 25);
    assert.strictEqual(empty.safePage, 1);
    assert.strictEqual(empty.totalPages, 1);
    assert.strictEqual(empty.pageItems.length, 0);
  });

  test('buildWhatsAppUrl normalizes Iraqi phone numbers (English & Arabic digits) and rejects invalid numbers', () => {
    assert.strictEqual(buildWhatsAppUrl('07701112233'), 'https://wa.me/9647701112233');
    assert.strictEqual(buildWhatsAppUrl('٠٧٨٠٢٢٢٣٣٤٤'), 'https://wa.me/9647802223344');
    assert.strictEqual(buildWhatsAppUrl('1234'), null);
  });

  test('Print & Export builders include company profile, escape XSS, and mask sensitive fields when privacy is active', () => {
    const csv = buildBorrowersCsv(sampleBorrowers, sampleContracts, CUSTOM_PROFILE);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes('شركة دجلة للتجارة والتقسيط'));
    assert.ok(csv.includes('علي حسن'));

    const maskedCsv = buildBorrowersCsv(sampleBorrowers, sampleContracts, CUSTOM_PROFILE, { maskSensitive: true });
    assert.ok(!maskedCsv.includes('07701112233'));
    assert.ok(!maskedCsv.includes('علي حسن'));
    assert.ok(maskedCsv.includes('••••••••'));

    const xssBorrower: Borrower = { ...sampleBorrowers[0], name: '<script>alert(1)</script>' };
    const excelHtml = buildBorrowersExcelHtml([xssBorrower], sampleContracts, CUSTOM_PROFILE);
    assert.ok(!excelHtml.includes('<script>'));
    assert.ok(excelHtml.includes('&lt;script&gt;'));
    assert.ok(excelHtml.includes(CUSTOM_PROFILE.companyName));

    const printHtml = buildBorrowersPrintBodyHtml(sampleBorrowers, sampleContracts, CUSTOM_PROFILE, {
      filterSummary: 'المدينة: سامراء'
    });
    assert.ok(printHtml.includes(CUSTOM_PROFILE.companyName));
    assert.ok(printHtml.includes('المدينة: سامراء'));
    assert.ok(!BORROWERS_EXPORT_HEADERS.includes('المدينة'));
    assert.ok(!printHtml.includes('<th>المدينة</th>'));
    const mappedRows = mapBorrowerExportRows(sampleBorrowers, sampleContracts);
    assert.strictEqual(mappedRows[0].length, BORROWERS_EXPORT_HEADERS.length);
    assert.ok(printHtml.includes('الادارة: احمد اياد ابراهيم'));
    assert.ok(!printHtml.includes('مصادقة المدير التنفيذي'));
    assert.ok(printHtml.includes('class="nowrap"'));

    const borrowersViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/views/BorrowersView.tsx'),
      'utf8'
    );
    assert.ok(
      borrowersViewSrc.includes("{ orientation: 'landscape' }"),
      'BorrowersView must print borrowers list in landscape orientation'
    );

    const guarantors = filterAndSortGuarantors(sampleBorrowers, {
      searchQuery: '',
      departmentFilter: 'ALL',
      statusFilter: 'ALL',
      sortBy: 'NAME_ASC'
    });
    assert.ok(buildGuarantorsCsv(guarantors, CUSTOM_PROFILE).includes('تربية صلاح الدين'));
    assert.ok(buildGuarantorsPrintBodyHtml(guarantors, CUSTOM_PROFILE, { maskSensitive: true }).includes('••••••••'));

    const schedRows: ScheduleDirectoryRow[] = sampleContracts.flatMap((c) =>
      c.schedules.map((s) => ({
        ...s,
        contractNumber: c.contractNumber,
        invoiceNumber: String(c.invoiceNumber),
        borrowerName: c.borrowerName,
        borrowerId: c.borrowerId,
        investorName: c.investorName,
        inventoryItemName: c.inventoryItemName,
        dueInfo: calculateInstallmentDueStatus(s.dueDate, s.status === 'PAID', REF_DATE)
      }))
    );
    assert.ok(buildSchedulesCsv(schedRows, CUSTOM_PROFILE).includes('سبلت 2 طن'));
    assert.ok(buildSchedulesPrintBodyHtml(schedRows, CUSTOM_PROFILE).includes(CUSTOM_PROFILE.companyName));

    const singleProfileHtml = buildSingleBorrowerProfilePrintBodyHtml({
      borrower: sampleBorrowers[0],
      contracts: sampleContracts,
      profile: CUSTOM_PROFILE
    });
    assert.ok(singleProfileHtml.includes(CUSTOM_PROFILE.companyName));
    assert.ok(singleProfileHtml.includes('سعيد كريم'));
    assert.ok(singleProfileHtml.includes('سبلت 2 طن'));
  });
});
