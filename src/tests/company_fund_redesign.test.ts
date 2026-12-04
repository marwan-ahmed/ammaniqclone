import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCompanyLedgerRows,
  buildCompanyRemainingDebtRows,
  filterAndSortCompanyLedgerRows,
  paginateList,
} from '../utils/companyFundLedger';
import {
  buildCompanyLedgerExcelHtml,
  buildCompanyLedgerPrintBodyHtml,
  buildCompanyRemainingDebtsExcelHtml,
  buildCompanyRemainingDebtsPrintBodyHtml,
} from '../utils/companyFundExport';
import { InstallmentContract, InstallmentScheduleItem, LedgerTransaction } from '../types/finance';
import { DEFAULT_COMPANY_REPORT_PROFILE } from '../utils/printReportHeader';

const makeSched = (overrides: Partial<InstallmentScheduleItem>): InstallmentScheduleItem => ({
  id: overrides.id || 's-1',
  contractId: overrides.contractId || 'c-1',
  installmentNumber: overrides.installmentNumber ?? 1,
  dueDate: overrides.dueDate || '2026-10-01',
  amountIQD: overrides.amountIQD ?? 500000,
  principalAmountIQD: overrides.principalAmountIQD ?? 350000,
  profitAmountIQD: overrides.profitAmountIQD ?? 150000,
  investorProfitShareIQD: overrides.investorProfitShareIQD ?? 90000,
  companyProfitShareIQD: overrides.companyProfitShareIQD ?? 60000,
  referrerProfitShareIQD: overrides.referrerProfitShareIQD ?? 0,
  status: overrides.status || 'PENDING',
});

const makeTx = (overrides: Partial<LedgerTransaction>): LedgerTransaction => ({
  id: overrides.id || 'tx-1',
  referenceNo: overrides.referenceNo || '1',
  date: overrides.date || '2026-11-21',
  type: overrides.type || 'PAYMENT_RECEIVED',
  amountIQD: overrides.amountIQD ?? 0,
  description: overrides.description || 'سداد قسط',
  fromWalletId: overrides.fromWalletId || '',
  toWalletId: overrides.toWalletId || '',
  fromWalletName: overrides.fromWalletName || '',
  toWalletName: overrides.toWalletName || '',
  borrowerName: overrides.borrowerName,
  investorName: overrides.investorName,
  companyProfitShareIQD: overrides.companyProfitShareIQD,
});

const makeContract = (overrides: Partial<InstallmentContract>): InstallmentContract => ({
  id: overrides.id || 'c-1',
  contractNumber: overrides.contractNumber || 'CNT-1',
  borrowerId: overrides.borrowerId || 'b-1',
  borrowerName: overrides.borrowerName || 'زبون 1',
  investorId: overrides.investorId ?? 'inv-1',
  investorName: overrides.investorName || 'الاستاذ زهير',
  inventoryItemId: overrides.inventoryItemId || 'item-1',
  inventoryItemName: overrides.inventoryItemName || 'بضاعة 1',
  itemCostPriceIQD: overrides.itemCostPriceIQD ?? 1000000,
  totalSalePriceIQD: overrides.totalSalePriceIQD ?? 1300000,
  profitMarginIQD: overrides.profitMarginIQD ?? 300000,
  downPaymentIQD: overrides.downPaymentIQD ?? 100000,
  financedAmountIQD: overrides.financedAmountIQD ?? 1200000,
  monthlyInstallmentIQD: overrides.monthlyInstallmentIQD ?? 100000,
  monthsCount: overrides.monthsCount ?? 12,
  startDate: overrides.startDate || '2026-08-01',
  endDate: overrides.endDate || '2027-08-01',
  status: overrides.status || 'ACTIVE',
  schedules: overrides.schedules || [],
});

describe('CompanyFundView Redesign — Ledger, Debts, Pagination & Exports', () => {
  it('sorts same-day vouchers by numeric referenceNo and computes accurate running balance', () => {
    const txs: LedgerTransaction[] = [
      makeTx({ id: 'a', referenceNo: '22', date: '2026-11-21', companyProfitShareIQD: 200000, amountIQD: 1750000 }),
      makeTx({ id: 'b', referenceNo: '20', date: '2026-11-21', companyProfitShareIQD: 116667, amountIQD: 1750000 }),
      makeTx({ id: 'c', referenceNo: '21', date: '2026-11-21', companyProfitShareIQD: 144154, amountIQD: 2162300 }),
      makeTx({
        id: 'd',
        referenceNo: 'W-1',
        date: '2026-11-22',
        type: 'WITHDRAWAL',
        fromWalletId: 'company-s',
        amountIQD: 100000,
      }),
    ];

    const rows = buildCompanyLedgerRows(txs, 'company-s');
    assert.deepEqual(
      rows.map((r) => r.tx.referenceNo),
      ['20', '21', '22', 'W-1']
    );
    assert.equal(rows[0].runningBalanceAfter, 116667);
    assert.equal(rows[1].runningBalanceAfter, 260821);
    assert.equal(rows[2].runningBalanceAfter, 460821);
    assert.equal(rows[3].isIncoming, false);
    assert.equal(rows[3].runningBalanceAfter, 360821);
  });

  it('filters by PROFIT_AND_REVENUE, date window, search query, and sorts properly', () => {
    const txs: LedgerTransaction[] = [
      makeTx({ id: '1', referenceNo: '1', date: '2026-11-01', type: 'DEPOSIT', toWalletId: 'company-s', amountIQD: 5000000, description: 'تغذية رأس مال' }),
      makeTx({ id: '2', referenceNo: '2', date: '2026-11-29', type: 'PAYMENT_RECEIVED', companyProfitShareIQD: 150000, borrowerName: 'علي حسين' }),
      makeTx({ id: '3', referenceNo: '3', date: '2026-12-03', type: 'REVENUE', toWalletId: 'company-s', amountIQD: 250000, description: 'إيراد إداري' }),
      makeTx({ id: '4', referenceNo: '4', date: '2026-12-03', type: 'WITHDRAWAL', fromWalletId: 'company-s', amountIQD: 100000, description: 'سحب نقدي' }),
    ];

    const baseRows = buildCompanyLedgerRows(txs, 'company-s');
    const now = new Date('2026-12-03T12:00:00Z');

    const profitsAndRevenues = filterAndSortCompanyLedgerRows(baseRows, {
      txTypeFilter: 'PROFIT_AND_REVENUE',
      dateFilter: 'WEEK',
      sortMode: 'AMOUNT_DESC',
      now,
    });
    assert.deepEqual(
      profitsAndRevenues.map((r) => r.tx.id),
      ['3', '2']
    );

    const todayOnly = filterAndSortCompanyLedgerRows(baseRows, {
      txTypeFilter: 'ALL',
      dateFilter: 'TODAY',
      searchQuery: 'سحب',
      sortMode: 'NEWEST',
      now,
    });
    assert.equal(todayOnly.length, 1);
    assert.equal(todayOnly[0].tx.id, '4');
  });

  it('paginates lists with default size 25 and clamps boundary pages safely', () => {
    const items = Array.from({ length: 62 }, (_, i) => i + 1);
    const page1 = paginateList(items, 1, 25);
    assert.equal(page1.totalPages, 3);
    assert.equal(page1.items.length, 25);
    assert.equal(page1.startIndex, 0);
    assert.equal(page1.endIndex, 25);

    const page3 = paginateList(items, 99, 25);
    assert.equal(page3.currentPage, 3);
    assert.equal(page3.items.length, 12);
    assert.equal(page3.startIndex, 50);
    assert.equal(page3.endIndex, 62);

    const empty = paginateList([], 2, 25);
    assert.equal(empty.currentPage, 1);
    assert.equal(empty.totalPages, 1);
    assert.equal(empty.items.length, 0);
  });

  it('builds company remaining debt rows across investor-funded and 100% company-funded contracts', () => {
    const contracts: InstallmentContract[] = [
      makeContract({
        id: 'c1',
        borrowerId: 'b1',
        borrowerName: 'أحمد علي',
        investorId: 'inv-1',
        investorName: 'الأستاذ زهير',
        totalSalePriceIQD: 2000000,
        downPaymentIQD: 200000,
        schedules: [
          makeSched({ id: 's1', contractId: 'c1', amountIQD: 600000, principalAmountIQD: 400000, profitAmountIQD: 200000, investorProfitShareIQD: 120000, companyProfitShareIQD: 60000, referrerProfitShareIQD: 20000, status: 'PAID' }),
          makeSched({ id: 's2', contractId: 'c1', installmentNumber: 2, amountIQD: 1200000, principalAmountIQD: 800000, profitAmountIQD: 400000, investorProfitShareIQD: 240000, companyProfitShareIQD: 120000, referrerProfitShareIQD: 40000 }),
        ],
      }),
      makeContract({
        id: 'c2',
        borrowerId: 'b2',
        borrowerName: 'سعد كريم',
        investorId: 'company-s',
        investorName: 'صندوق الشركة',
        totalSalePriceIQD: 1500000,
        downPaymentIQD: 500000,
        schedules: [
          makeSched({ id: 's3', contractId: 'c2', amountIQD: 1000000, principalAmountIQD: 700000, profitAmountIQD: 300000, investorProfitShareIQD: 0, companyProfitShareIQD: 300000 }),
        ],
      }),
      makeContract({
        id: 'c3',
        borrowerId: 'b3',
        borrowerName: 'مسدد بالكامل',
        status: 'COMPLETED',
        schedules: [makeSched({ id: 's4', contractId: 'c3', status: 'PAID' })],
      }),
    ];

    const res = buildCompanyRemainingDebtRows(contracts, {
      companyWalletId: 'company-s',
      knownInvestorIds: ['inv-1'],
      sortMode: 'AMOUNT_DESC',
    });

    assert.equal(res.rows.length, 2);
    assert.equal(res.rows[0].borrowerId, 'b2');
    assert.equal(res.rows[0].companyRemainingShareIQD, 1000000);
    assert.equal(res.rows[1].borrowerId, 'b1');
    assert.equal(res.rows[1].companyNetProfitIQD, 120000);
    assert.equal(res.rows[1].referrerProfitIQD, 40000);
    assert.equal(res.rows[1].companyRemainingShareIQD, 160000);
    assert.equal(res.totals.companyRemainingShareIQD, 1160000);
    assert.equal(res.totals.borrowersCount, 2);
  });

  it('generates XSS-safe A4 print and Excel HTML for both ledger and remaining debts', () => {
    const txs = [
      makeTx({
        id: 'xss-1',
        referenceNo: '<b>10</b>',
        date: '2026-11-21',
        companyProfitShareIQD: 73158,
        description: '<script>alert(1)</script> سداد قسط',
      }),
    ];
    const rows = buildCompanyLedgerRows(txs, 'company-s');
    const metrics = {
      currentBalance: 3682331,
      totalDeposited: 0,
      totalWithdrawn: 0,
      netProfits: 3682331,
      companyRemainingDebts: 10964541,
    };

    const printLedger = buildCompanyLedgerPrintBodyHtml(rows, metrics, DEFAULT_COMPANY_REPORT_PROFILE, 'صندوق أمان');
    assert.ok(printLedger.includes('كشف حساب صندوق الشركة الرئيسي'));
    assert.ok(printLedger.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!printLedger.includes('<script>alert(1)</script>'));

    const excelLedger = buildCompanyLedgerExcelHtml(rows, DEFAULT_COMPANY_REPORT_PROFILE);
    assert.ok(excelLedger.includes('urn:schemas-microsoft-com:office:excel'));
    assert.ok(excelLedger.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const debtsRes = buildCompanyRemainingDebtRows(
      [
        makeContract({
          borrowerName: '<img src=x onerror=alert(1)>',
          schedules: [makeSched({ id: 's-x' })],
        }),
      ],
      { companyWalletId: 'company-s', knownInvestorIds: ['inv-1'] }
    );

    const printDebts = buildCompanyRemainingDebtsPrintBodyHtml(debtsRes, DEFAULT_COMPANY_REPORT_PROFILE, 'صندوق أمان');
    assert.ok(printDebts.includes('كشف الذمم المتبقية للشركة'));
    assert.ok(printDebts.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(!printDebts.includes('<img src=x onerror=alert(1)>'));

    const excelDebts = buildCompanyRemainingDebtsExcelHtml(debtsRes, DEFAULT_COMPANY_REPORT_PROFILE);
    assert.ok(excelDebts.includes('كشف الذمم المتبقية للشركة'));
    assert.ok(excelDebts.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  it('verifies CompanyFundView integrates default pageSize=25, pagination, remaining debts, Excel & A4 landscape print', () => {
    const viewSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/views/CompanyFundView.tsx'),
      'utf8'
    );
    assert.ok(viewSource.includes('useState<number>(25)'));
    assert.ok(viewSource.includes('CompanyFundPaginationBar'));
    assert.ok(viewSource.includes('CompanyRemainingDebtsTable'));
    assert.ok(viewSource.includes('handleExportExcel'));
    assert.ok(viewSource.includes("orientation: 'landscape'"));
    assert.ok(viewSource.includes('size="sm"'));
  });
});
