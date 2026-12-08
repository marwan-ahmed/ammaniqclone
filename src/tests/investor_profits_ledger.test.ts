import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeInvestorProfitsBreakdown } from '@/utils/investorProfits';
import {
  buildInvestorProfitLedgerRows,
  filterAndSortInvestorProfitLedger,
  summarizeInvestorProfitLedgerCounts,
} from '@/utils/investorProfitsLedger';
import {
  buildInvestorProfitsLedgerExcelHtml,
  buildInvestorProfitsLedgerPrintHtml,
} from '@/utils/investorProfitsLedgerExport';
import { DEFAULT_COMPANY_REPORT_PROFILE } from '@/utils/printReportHeader';
import { LedgerTransaction } from '@/types/finance';

test('Investor Collected Profits Detailed Ledger (كشف الأرباح المستحصلة) Suite', async (t) => {
  await t.test('1. Builds exact chronological running balance reconciling 100% with computeInvestorProfitsBreakdown', () => {
    const investorId = 'inv-marwan';
    const walletId = 'w-marwan';

    const txs: LedgerTransaction[] = [
      // Installment profit from Noor: 1,500,000 installment -> 250,000 investor profit, 250,000 company profit, 1,000,000 principal
      {
        id: 'tx-pay-1',
        referenceNo: '1',
        date: '2026-12-01',
        timestamp: '2026-12-01T09:00:00.000Z',
        type: 'PAYMENT_RECEIVED',
        investorId,
        borrowerId: 'b-noor',
        borrowerName: 'نور',
        fromWalletId: 'b-noor',
        fromWalletName: 'نور',
        toWalletId: walletId,
        toWalletName: 'صندوق مروان',
        amountIQD: 1500000,
        investorProfitShareIQD: 250000,
        companyProfitShareIQD: 250000,
        description: 'سداد قسط عقد #111',
      },
      // Profit withdrawal #1: -100,000
      {
        id: 'tx-w-1',
        referenceNo: '1',
        date: '2026-12-02',
        timestamp: '2026-12-02T10:00:00.000Z',
        type: 'PROFIT_DISTRIBUTION',
        investorId,
        fromWalletId: walletId,
        fromWalletName: 'صندوق مروان',
        toWalletId: 'ext',
        toWalletName: 'نقداً',
        amountIQD: 100000,
        description: 'سحب أرباح دفعة أولى',
      },
      // Profit withdrawal #2: -75,000
      {
        id: 'tx-w-2',
        referenceNo: '2',
        date: '2026-12-03',
        timestamp: '2026-12-03T11:00:00.000Z',
        type: 'PROFIT_DISTRIBUTION',
        investorId,
        fromWalletId: walletId,
        fromWalletName: 'صندوق مروان',
        toWalletId: 'ext',
        toWalletName: 'نقداً',
        amountIQD: 75000,
        description: 'سحب أرباح دفعة ثانية',
      },
      // Referral commission earned: +20,000
      {
        id: 'tx-ref-1',
        referenceNo: '1',
        date: '2026-12-04',
        timestamp: '2026-12-04T08:00:00.000Z',
        type: 'REFERRAL_COMMISSION',
        investorId,
        fromWalletId: 'w-company',
        fromWalletName: 'صندوق الشركة',
        toWalletId: walletId,
        toWalletName: 'صندوق مروان',
        amountIQD: 20000,
        investorProfitShareIQD: 20000,
        description: 'عمولة إحالة مستحقة',
      },
      // Capital withdrawal (MUST be excluded from profits ledger)
      {
        id: 'tx-cap-w',
        referenceNo: '3',
        date: '2026-12-04',
        type: 'EXPENSE',
        investorId,
        fromWalletId: walletId,
        fromWalletName: 'صندوق مروان',
        toWalletId: 'ext',
        toWalletName: 'نقداً',
        amountIQD: 2000000,
        description: 'سحب رأس مال',
      },
    ];

    const rows = buildInvestorProfitLedgerRows({
      investorId,
      walletId,
      contracts: [],
      transactions: txs,
    });

    const breakdown = computeInvestorProfitsBreakdown({
      investorId,
      walletId,
      contracts: [],
      transactions: txs,
    });

    // Only 4 profit-related rows (capital withdrawal excluded)
    assert.strictEqual(rows.length, 4);
    assert.strictEqual(rows[0].runningBalanceAfterIQD, 250000);
    assert.strictEqual(rows[0].principalReturnedIQD, 1000000);
    assert.strictEqual(rows[0].companyShareIQD, 250000);
    assert.strictEqual(rows[1].runningBalanceAfterIQD, 150000);
    assert.strictEqual(rows[2].runningBalanceAfterIQD, 75000);
    assert.strictEqual(rows[3].runningBalanceAfterIQD, 95000);

    // Final running balance MUST match remainingProfitsIQD to the exact dinar!
    assert.strictEqual(rows[rows.length - 1].runningBalanceAfterIQD, breakdown.remainingProfitsIQD);
    assert.strictEqual(breakdown.remainingProfitsIQD, 95000);

    const counts = summarizeInvestorProfitLedgerCounts(rows);
    assert.deepStrictEqual(counts, {
      ALL: 4,
      INSTALLMENT_PROFIT: 1,
      REFERRAL_COMMISSION: 1,
      PROFIT_WITHDRAWAL: 2,
    });
  });

  await t.test('2. Filters by category, date range, search and sorts cleanly + exports safe HTML', () => {
    const txs: LedgerTransaction[] = [
      {
        id: 'p1',
        referenceNo: '10',
        date: '2026-12-01',
        type: 'PAYMENT_RECEIVED',
        investorId: 'inv-1',
        borrowerName: 'نور <script>x</script>',
        fromWalletId: 'b1',
        fromWalletName: 'نور',
        toWalletId: 'w1',
        toWalletName: 'محفظة',
        amountIQD: 1500000,
        investorProfitShareIQD: 250000,
        companyProfitShareIQD: 250000,
        description: 'قسط 1',
      },
      {
        id: 'w1',
        referenceNo: '2',
        date: '2026-12-05',
        type: 'PROFIT_DISTRIBUTION',
        investorId: 'inv-1',
        fromWalletId: 'w1',
        fromWalletName: 'محفظة',
        toWalletId: 'ext',
        toWalletName: 'نقداً',
        amountIQD: 175000,
        description: 'سحب أرباح',
      },
    ];

    const rows = buildInvestorProfitLedgerRows({
      investorId: 'inv-1',
      walletId: 'w1',
      contracts: [],
      transactions: txs,
    });

    const onlyWithdrawals = filterAndSortInvestorProfitLedger(rows, { category: 'PROFIT_WITHDRAWAL' });
    assert.strictEqual(onlyWithdrawals.length, 1);
    assert.strictEqual(onlyWithdrawals[0].id, 'w1');

    const dateFiltered = filterAndSortInvestorProfitLedger(rows, {
      startDate: '2026-12-02',
      endDate: '2026-12-05',
    });
    assert.strictEqual(dateFiltered.length, 1);
    assert.strictEqual(dateFiltered[0].id, 'w1');

    const sortedAmtDesc = filterAndSortInvestorProfitLedger(rows, { sortBy: 'AMOUNT_DESC' });
    assert.strictEqual(sortedAmtDesc[0].id, 'p1');

    const breakdown = computeInvestorProfitsBreakdown({
      investorId: 'inv-1',
      walletId: 'w1',
      contracts: [],
      transactions: txs,
    });

    const printHtml = buildInvestorProfitsLedgerPrintHtml({
      investorName: 'مروان',
      investorSharePercent: 50,
      rows,
      breakdown,
      profile: DEFAULT_COMPANY_REPORT_PROFILE,
    });
    assert.ok(printHtml.includes('كشف الأرباح المستحصلة التفصيلي للمستثمر'));
    assert.ok(printHtml.includes('75.000'));
    assert.ok(!printHtml.includes('<script>x</script>'));
    assert.ok(printHtml.includes('&lt;script&gt;x&lt;/script&gt;'));

    const excelHtml = buildInvestorProfitsLedgerExcelHtml({
      investorName: 'مروان',
      rows,
      breakdown,
      profile: DEFAULT_COMPANY_REPORT_PROFILE,
    });
    assert.ok(excelHtml.includes('كشف الأرباح المستحصلة التفصيلي'));
    assert.ok(!excelHtml.includes('<script>x</script>'));
  });

  await t.test('3. Verifies interactive Profits card & Profits sub-tab wiring in portfolio components', () => {
    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/InvestorPortfolioHeader.tsx'),
      'utf-8'
    );
    assert.ok(headerSrc.includes("onSelectSubTab('PROFITS')"), 'Profits KPI card must open PROFITS sub-tab');
    assert.ok(headerSrc.includes('عرض الكشف ←'), 'Profits KPI card must show action cue');

    const tabsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/InvestorPortfolioTabs.tsx'),
      'utf-8'
    );
    assert.ok(tabsSrc.includes("switchTab('PROFITS')"), 'Portfolio tabs must include PROFITS tab button');
    assert.ok(tabsSrc.includes('<InvestorPortfolioProfitsLedger'), 'Portfolio tabs must render InvestorPortfolioProfitsLedger');
    assert.ok(tabsSrc.includes('طباعة كشف الأرباح (A4)'), 'Profits tab must support A4 print');
    assert.ok(tabsSrc.includes('تصدير Excel'), 'Profits tab must support Excel export');
  });

  await t.test('4. Handles advance/overdrawn profit withdrawals without clamping running balance to 0', () => {
    const investorId = 'inv-omar';
    const walletId = 'w-omar';
    const txs: LedgerTransaction[] = [
      // Advance profit withdrawal before first installment arrives
      {
        id: 'tx-w-early',
        referenceNo: '1',
        date: '2025-12-16',
        type: 'PROFIT_DISTRIBUTION',
        investorId,
        fromWalletId: walletId,
        fromWalletName: 'صندوق السيد عمر',
        toWalletId: 'ext',
        toWalletName: 'نقداً',
        amountIQD: 1000000,
        description: 'سحب أرباح مسبق',
      },
      // First installment profit arrives 4 days later
      {
        id: 'tx-p-1',
        referenceNo: '1',
        date: '2025-12-20',
        type: 'PAYMENT_RECEIVED',
        investorId,
        borrowerId: 'b1',
        borrowerName: 'زبون',
        fromWalletId: 'b1',
        fromWalletName: 'زبون',
        toWalletId: walletId,
        toWalletName: 'صندوق السيد عمر',
        amountIQD: 8000000,
        investorProfitShareIQD: 906250,
        companyProfitShareIQD: 906250,
        description: 'سداد قسط 1',
      },
      // Second advance withdrawal
      {
        id: 'tx-w-2',
        referenceNo: '2',
        date: '2026-01-16',
        type: 'PROFIT_DISTRIBUTION',
        investorId,
        fromWalletId: walletId,
        fromWalletName: 'صندوق السيد عمر',
        toWalletId: 'ext',
        toWalletName: 'نقداً',
        amountIQD: 1000000,
        description: 'سحب أرباح ثاني',
      },
      // Second installment profit
      {
        id: 'tx-p-2',
        referenceNo: '2',
        date: '2026-01-20',
        type: 'PAYMENT_RECEIVED',
        investorId,
        borrowerId: 'b1',
        borrowerName: 'زبون',
        fromWalletId: 'b1',
        fromWalletName: 'زبون',
        toWalletId: walletId,
        toWalletName: 'صندوق السيد عمر',
        amountIQD: 8000000,
        investorProfitShareIQD: 557403,
        companyProfitShareIQD: 557403,
        description: 'سداد قسط 2',
      },
    ];

    const breakdown = computeInvestorProfitsBreakdown({
      investorId,
      walletId,
      contracts: [],
      transactions: txs,
    });
    const rows = buildInvestorProfitLedgerRows({
      investorId,
      walletId,
      contracts: [],
      transactions: txs,
    });

    assert.strictEqual(breakdown.grossProfitsEarnedIQD, 1463653);
    assert.strictEqual(breakdown.withdrawnProfitsIQD, 2000000);
    assert.strictEqual(breakdown.remainingProfitsIQD, 0);
    assert.strictEqual(breakdown.netProfitsBalanceIQD, -536347);
    assert.strictEqual(breakdown.overdrawnProfitsIQD, 536347);

    // Chronological running balances must never erase negative advance debt
    assert.strictEqual(rows[0].runningBalanceAfterIQD, -1000000);
    assert.strictEqual(rows[1].runningBalanceAfterIQD, -93750);
    assert.strictEqual(rows[2].runningBalanceAfterIQD, -1093750);
    assert.strictEqual(rows[3].runningBalanceAfterIQD, -536347);

    // Final row MUST reconcile 100% with netProfitsBalanceIQD
    assert.strictEqual(rows[rows.length - 1].runningBalanceAfterIQD, breakdown.netProfitsBalanceIQD);
  });
});
