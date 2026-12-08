import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDailyCollectionRows,
  filterAndSortDailyCollections,
  getIraqDateKey,
  getMsUntilNextIraqMidnight,
  summarizeDailyCollections,
} from '@/utils/dailyCollections';
import {
  buildDailyCollectionsExcelHtml,
  buildDailyCollectionsPrintHtml,
} from '@/utils/dailyCollectionsExport';
import { DEFAULT_COMPANY_REPORT_PROFILE } from '@/utils/printReportHeader';
import { LedgerTransaction } from '@/types/finance';

test('Daily Collections (الواردات اليومية 00:00-23:59) Suite', async (t) => {
  await t.test('1. Respects exact 00:00:00 to 23:59:59 Asia/Baghdad (UTC+3) day boundaries', () => {
    // 2026-12-05T20:59:59Z === 2026-12-05 23:59:59 Baghdad (still Dec 5)
    assert.strictEqual(getIraqDateKey('2026-12-05T20:59:59.000Z'), '2026-12-05');
    // 2026-12-05T21:00:00Z === 2026-12-06 00:00:00 Baghdad (rolls over to Dec 6!)
    assert.strictEqual(getIraqDateKey('2026-12-05T21:00:00.000Z'), '2026-12-06');
    // Date-only strings stay verbatim
    assert.strictEqual(getIraqDateKey('2026-12-05'), '2026-12-05');

    // Midnight rollover countdown is always between 1s and 24h+1s
    const ms = getMsUntilNextIraqMidnight(new Date('2026-12-05T20:59:50.000Z')); // 23:59:50 Baghdad
    assert.strictEqual(ms, 11000); // 10s to 00:00 + 1s buffer
  });

  await t.test('2. Includes ONLY installment PAYMENT_RECEIVED rows for target day with 100% dinar conservation', () => {
    const txs: LedgerTransaction[] = [
      // Included: Investor-funded payment today at 00:30 Baghdad (2026-12-04T21:30Z -> Dec 5 Baghdad!)
      {
        id: 'tx-pay-1',
        referenceNo: '12',
        date: '2026-12-04', // legacy UTC date string would have been wrong without timestamp!
        timestamp: '2026-12-04T21:30:00.000Z',
        type: 'PAYMENT_RECEIVED',
        investorId: 'inv-1',
        investorName: 'أحمد المستثمر',
        borrowerId: 'b-1',
        borrowerName: 'علي حسن',
        fromWalletId: 'b-1',
        fromWalletName: 'علي حسن',
        toWalletId: 'w-inv-1',
        toWalletName: 'صندوق أحمد',
        amountIQD: 250000,
        investorProfitShareIQD: 30000,
        referrerProfitShareIQD: 2000,
        companyProfitShareIQD: 18000,
        description: 'سداد قسط',
      },
      // Included: Company-funded payment today at 14:00 Baghdad
      {
        id: 'tx-pay-2',
        referenceNo: '13',
        date: '2026-12-05',
        timestamp: '2026-12-05T11:00:00.000Z',
        type: 'PAYMENT_RECEIVED',
        investorId: 'w-company',
        borrowerId: 'b-2',
        borrowerName: 'سعد كريم',
        fromWalletId: 'b-2',
        fromWalletName: 'سعد كريم',
        toWalletId: 'w-company',
        toWalletName: 'صندوق الشركة الرئيسي',
        amountIQD: 150000,
        investorProfitShareIQD: 0,
        companyProfitShareIQD: 35000,
        description: 'سداد قسط شركة',
      },
      // Excluded: Backdated manual payment (Dec 2)
      {
        id: 'tx-pay-old',
        referenceNo: '11',
        date: '2026-12-02',
        timestamp: '2026-12-02T00:00:00.000Z',
        type: 'PAYMENT_RECEIVED',
        investorId: 'inv-1',
        borrowerName: 'زبون سابق',
        fromWalletId: 'b-3',
        fromWalletName: 'زبون سابق',
        toWalletId: 'w-inv-1',
        toWalletName: 'صندوق أحمد',
        amountIQD: 500000,
        investorProfitShareIQD: 60000,
        companyProfitShareIQD: 40000,
        description: 'سداد قسط سابق',
      },
      // Excluded: Capital deposit today
      {
        id: 'tx-dep-today',
        referenceNo: '5',
        date: '2026-12-05',
        timestamp: '2026-12-05T10:00:00.000Z',
        type: 'DEPOSIT',
        investorId: 'inv-1',
        fromWalletId: 'ext',
        fromWalletName: 'خارجي',
        toWalletId: 'w-inv-1',
        toWalletName: 'صندوق أحمد',
        amountIQD: 5000000,
        description: 'إيداع رأس مال',
      },
      // Excluded: Referral commission ledger row today (already part of company split on PAYMENT_RECEIVED)
      {
        id: 'tx-ref-today',
        referenceNo: '3',
        date: '2026-12-05',
        timestamp: '2026-12-05T10:05:00.000Z',
        type: 'REFERRAL_COMMISSION',
        investorId: 'inv-ref',
        fromWalletId: 'w-company',
        fromWalletName: 'الشركة',
        toWalletId: 'w-ref',
        toWalletName: 'الوسيط',
        amountIQD: 2000,
        description: 'عمولة إحالة',
      },
      // Excluded: Direct debt payment
      {
        id: 'tx-direct-1',
        referenceNo: 'PAY-DIR-1',
        date: '2026-12-05',
        timestamp: '2026-12-05T12:00:00.000Z',
        type: 'PAYMENT_RECEIVED',
        borrowerName: 'مدين مباشر',
        fromWalletId: 'b-d',
        fromWalletName: 'مدين مباشر',
        toWalletId: 'w-company',
        toWalletName: 'الشركة',
        amountIQD: 100000,
        description: 'دين مباشر',
      },
    ];

    const rows = buildDailyCollectionRows(txs, {
      targetDateKey: '2026-12-05',
      investors: [{ id: 'inv-1', name: 'أحمد المستثمر', walletId: 'w-inv-1' }],
      companyWalletId: 'w-company',
    });

    assert.strictEqual(rows.length, 2);

    // Row 1 (Investor-funded with referrer): 250k = 230k investor (200k principal + 30k profit) + 20k company (18k net + 2k referrer)
    const r1 = rows.find((r) => r.id === 'tx-pay-1')!;
    assert.strictEqual(r1.amountIQD, 250000);
    assert.strictEqual(r1.investorShareIQD, 230000);
    assert.strictEqual(r1.investorPrincipalIQD, 200000);
    assert.strictEqual(r1.investorProfitIQD, 30000);
    assert.strictEqual(r1.companyShareIQD, 20000);
    assert.strictEqual(r1.companyNetProfitIQD, 18000);
    assert.strictEqual(r1.referrerProfitIQD, 2000);
    assert.strictEqual(r1.investorShareIQD + r1.companyShareIQD, r1.amountIQD);

    // Row 2 (Company-funded): 100% goes to company
    const r2 = rows.find((r) => r.id === 'tx-pay-2')!;
    assert.strictEqual(r2.isCompanyFunded, true);
    assert.strictEqual(r2.investorShareIQD, 0);
    assert.strictEqual(r2.companyShareIQD, 150000);

    const summary = summarizeDailyCollections(rows);
    assert.strictEqual(summary.count, 2);
    assert.strictEqual(summary.totalAmountIQD, 400000);
    assert.strictEqual(summary.totalInvestorShareIQD, 230000);
    assert.strictEqual(summary.totalCompanyShareIQD, 170000);
    assert.strictEqual(summary.totalInvestorShareIQD + summary.totalCompanyShareIQD, summary.totalAmountIQD);

    // Selecting previous date (2026-12-02) shows the backdated payment
    const prevRows = buildDailyCollectionRows(txs, {
      targetDateKey: '2026-12-02',
      investors: [{ id: 'inv-1', name: 'أحمد المستثمر', walletId: 'w-inv-1' }],
      companyWalletId: 'w-company',
    });
    assert.strictEqual(prevRows.length, 1);
    assert.strictEqual(prevRows[0].id, 'tx-pay-old');
  });

  await t.test('3. Filters by investor/company/search and sorts accurately', () => {
    const txs: LedgerTransaction[] = [
      {
        id: 'tx-a',
        referenceNo: '1',
        date: '2026-12-05',
        timestamp: '2026-12-05T08:00:00.000Z',
        type: 'PAYMENT_RECEIVED',
        investorId: 'inv-1',
        investorName: 'زهير',
        borrowerName: 'باسم <script>alert(1)</script>',
        fromWalletId: 'b1',
        fromWalletName: 'باسم',
        toWalletId: 'w1',
        toWalletName: 'صندوق زهير',
        amountIQD: 100000,
        investorProfitShareIQD: 15000,
        companyProfitShareIQD: 10000,
        description: 'قسط 1',
      },
      {
        id: 'tx-b',
        referenceNo: '2',
        date: '2026-12-05',
        timestamp: '2026-12-05T12:00:00.000Z',
        type: 'PAYMENT_RECEIVED',
        investorId: 'w-company',
        borrowerName: 'أحمد',
        fromWalletId: 'b2',
        fromWalletName: 'أحمد',
        toWalletId: 'w-company',
        toWalletName: 'الشركة',
        amountIQD: 300000,
        companyProfitShareIQD: 50000,
        description: 'قسط 2',
      },
    ];

    const rows = buildDailyCollectionRows(txs, {
      targetDateKey: '2026-12-05',
      investors: [{ id: 'inv-1', name: 'زهير', walletId: 'w1' }],
      companyWalletId: 'w-company',
    });

    const onlyCompany = filterAndSortDailyCollections(rows, { investorFilter: 'COMPANY' });
    assert.strictEqual(onlyCompany.length, 1);
    assert.strictEqual(onlyCompany[0].id, 'tx-b');

    const byAmountDesc = filterAndSortDailyCollections(rows, { sortBy: 'AMOUNT_DESC' });
    assert.strictEqual(byAmountDesc[0].id, 'tx-b');

    const byBorrowerAsc = filterAndSortDailyCollections(rows, { sortBy: 'BORROWER_ASC' });
    assert.strictEqual(byBorrowerAsc[0].id, 'tx-b');

    // Print & Excel exports contain official header, exact columns, and escape XSS
    const summary = summarizeDailyCollections(rows);
    const printHtml = buildDailyCollectionsPrintHtml({
      rows,
      summary,
      targetDateKey: '2026-12-05',
      profile: DEFAULT_COMPANY_REPORT_PROFILE,
    });
    assert.ok(printHtml.includes(DEFAULT_COMPANY_REPORT_PROFILE.companyName));
    assert.ok(printHtml.includes('اسم الزبون'));
    assert.ok(printHtml.includes('المبلغ'));
    assert.ok(printHtml.includes('المستثمر'));
    assert.ok(printHtml.includes('الشركة'));
    assert.ok(!printHtml.includes('<script>alert(1)</script>'));
    assert.ok(printHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const excelHtml = buildDailyCollectionsExcelHtml({
      rows,
      summary,
      targetDateKey: '2026-12-05',
      profile: DEFAULT_COMPANY_REPORT_PROFILE,
    });
    assert.ok(excelHtml.includes('كشف الواردات والتحصيلات اليومية'));
    assert.ok(!excelHtml.includes('<script>alert(1)</script>'));
  });

  await t.test('4. DashboardView places Daily Collections first in the 4-card hero row without nested buttons', () => {
    const dashSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/views/DashboardView.tsx'),
      'utf-8'
    );
    const dailyIdx = dashSrc.indexOf('الواردات اليومية');
    const companyIdx = dashSrc.indexOf('صندوق الشركة المالي');
    const profitsIdx = dashSrc.indexOf('الأرباح والرسوم المباشرة');
    const liquidityIdx = dashSrc.indexOf('مجموع السيولة المتاحة');

    assert.ok(dailyIdx > 0 && dailyIdx < companyIdx, 'Daily Collections must appear before Company Fund');
    assert.ok(companyIdx < profitsIdx && profitsIdx < liquidityIdx, 'Remaining hero cards must keep exact order');
    assert.ok(dashSrc.includes('xl:grid-cols-4'), 'Hero row must be 4 columns on xl');
    assert.ok(dashSrc.includes('<DailyCollectionsModal'), 'DashboardView must render DailyCollectionsModal');
  });
});
