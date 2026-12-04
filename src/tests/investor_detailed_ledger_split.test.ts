import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { InstallmentContract, LedgerTransaction } from '@/types/finance';
import {
  filterTransactionsByShareViewMode,
  getTransactionPrimaryAmountForMode,
  resolveTransactionShareSplit,
  summarizeDetailedLedgerPeriod,
} from '@/utils/investorDetailedLedgerSplit';
import {
  buildDetailedLedgerExcelParts,
  buildDetailedLedgerPrintTableHtml,
  buildDetailedLedgerReportKpis,
  getDetailedLedgerTitleForMode,
} from '@/utils/investorDetailedLedgerPrint';

const contracts: InstallmentContract[] = [
  {
    id: 'c-5',
    contractNumber: '5',
    borrowerId: 'b-5',
    borrowerName: 'زبون 5',
    investorId: 'inv-zuhair',
    investorName: 'الأستاذ زهير',
    inventoryItemId: 'item-5',
    inventoryItemName: 'بضاعه 21.623',
    itemCostPriceIQD: 21623000,
    profitMarginIQD: 4324600,
    totalSalePriceIQD: 25947600,
    downPaymentIQD: 0,
    financedAmountIQD: 25947600,
    monthlyInstallmentIQD: 6486900,
    monthsCount: 4,
    startDate: '2026-07-20',
    endDate: '2026-11-20',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-1',
        contractId: 'c-5',
        installmentNumber: 1,
        dueDate: '2026-08-20',
        amountIQD: 6486900,
        principalAmountIQD: 5405748,
        profitAmountIQD: 1081152,
        investorProfitShareIQD: 648690,
        companyProfitShareIQD: 432462,
        paidDate: '2026-08-20',
        status: 'PAID',
      },
      {
        id: 's-2',
        contractId: 'c-5',
        installmentNumber: 2,
        dueDate: '2026-09-20',
        amountIQD: 6486900,
        principalAmountIQD: 5405751,
        profitAmountIQD: 1081149,
        investorProfitShareIQD: 648690,
        companyProfitShareIQD: 432459,
        status: 'PENDING',
      },
      {
        id: 's-3',
        contractId: 'c-5',
        installmentNumber: 3,
        dueDate: '2026-10-20',
        amountIQD: 6486900,
        principalAmountIQD: 5405751,
        profitAmountIQD: 1081149,
        investorProfitShareIQD: 648690,
        companyProfitShareIQD: 432459,
        status: 'PENDING',
      },
      {
        id: 's-4',
        contractId: 'c-5',
        installmentNumber: 4,
        dueDate: '2026-11-20',
        amountIQD: 6486900,
        principalAmountIQD: 5405750,
        profitAmountIQD: 1081150,
        investorProfitShareIQD: 648690,
        companyProfitShareIQD: 432460,
        status: 'PENDING',
      },
    ],
  },
];

const txs: LedgerTransaction[] = [
  {
    id: 'tx-dep-1',
    referenceNo: '1',
    date: '2026-07-12',
    type: 'DEPOSIT',
    investorId: 'inv-zuhair',
    fromWalletId: 'ext',
    fromWalletName: 'خارجي',
    toWalletId: 'w-zuhair',
    toWalletName: 'صندوق زهير',
    amountIQD: 30000000,
    description: 'إيداع رأس مال تأسيسي',
  },
  {
    id: 'tx-pur-1',
    referenceNo: '1',
    date: '2026-07-15',
    type: 'PURCHASE_INVENTORY',
    investorId: 'inv-zuhair',
    fromWalletId: 'w-zuhair',
    fromWalletName: 'صندوق زهير',
    toWalletId: 'supplier',
    toWalletName: 'مورد',
    amountIQD: 21623000,
    description: 'شراء بضاعه 21.623',
  },
  {
    id: 'tx-contract-c-5',
    referenceNo: '5',
    date: '2026-07-20',
    type: 'ISSUE_INSTALLMENT',
    investorId: 'inv-zuhair',
    borrowerId: 'b-5',
    borrowerName: 'زبون 5',
    fromWalletId: 'inv-zuhair',
    fromWalletName: 'صندوق زهير',
    toWalletId: 'wallet-borrower',
    toWalletName: 'زبون 5',
    amountIQD: 25947600,
    description: 'تمويل عقد تقسيط رقم #5 للزبون "زبون 5"',
  },
  {
    id: 'tx-pay-1',
    referenceNo: '1',
    date: '2026-08-20',
    type: 'PAYMENT_RECEIVED',
    investorId: 'inv-zuhair',
    borrowerId: 'b-5',
    borrowerName: 'زبون 5',
    fromWalletId: 'b-5',
    fromWalletName: 'زبون 5',
    toWalletId: 'w-zuhair',
    toWalletName: 'صندوق زهير',
    amountIQD: 6486900,
    investorProfitShareIQD: 648690,
    companyProfitShareIQD: 432462,
    description: 'سداد قسط عقد تقسيط',
  },
  {
    id: 'tx-pay-ref',
    referenceNo: '2',
    date: '2026-08-25',
    type: 'PAYMENT_RECEIVED',
    investorId: 'inv-zuhair',
    borrowerId: 'b-5',
    borrowerName: 'زبون 5',
    fromWalletId: 'b-5',
    fromWalletName: 'زبون 5',
    toWalletId: 'w-zuhair',
    toWalletName: 'صندوق زهير',
    amountIQD: 1000000,
    investorProfitShareIQD: 120000,
    companyProfitShareIQD: 60000,
    referrerProfitShareIQD: 20000,
    description: '<script>alert(1)</script> سداد قسط مع محيل',
  },
];

test('Detailed Ledger Share Split (Investor vs Company) Suite', async (t) => {
  await t.test('splits PAYMENT_RECEIVED accurately with exact dinar conservation (with and without referrer)', () => {
    const paySplit = resolveTransactionShareSplit(txs[3], contracts);
    assert.strictEqual(paySplit.hasSplit, true);
    assert.strictEqual(paySplit.grossAmountIQD, 6486900);
    assert.strictEqual(paySplit.investorAmountIQD, 6054438);
    assert.strictEqual(paySplit.investorPrincipalIQD, 5405748);
    assert.strictEqual(paySplit.investorProfitIQD, 648690);
    assert.strictEqual(paySplit.companyAmountIQD, 432462);
    assert.strictEqual(paySplit.investorAmountIQD + paySplit.companyAmountIQD, paySplit.grossAmountIQD);
    assert.strictEqual(paySplit.referenceLabel, 'مرجع وصل الزبون');

    const refPaySplit = resolveTransactionShareSplit(txs[4], contracts);
    assert.strictEqual(refPaySplit.companyNetProfitIQD, 60000);
    assert.strictEqual(refPaySplit.referrerProfitIQD, 20000);
    assert.strictEqual(refPaySplit.companyAmountIQD, 80000);
    assert.strictEqual(refPaySplit.investorAmountIQD, 920000);
    assert.strictEqual(refPaySplit.investorPrincipalIQD, 800000);
    assert.strictEqual(refPaySplit.investorProfitIQD, 120000);
    assert.strictEqual(refPaySplit.investorAmountIQD + refPaySplit.companyAmountIQD, 1000000);
  });

  await t.test('splits ISSUE_INSTALLMENT from matched contract schedules with exact dinar conservation', () => {
    const finSplit = resolveTransactionShareSplit(txs[2], contracts);
    assert.strictEqual(finSplit.hasSplit, true);
    assert.strictEqual(finSplit.grossAmountIQD, 25947600);
    assert.strictEqual(finSplit.investorAmountIQD, 24217760);
    assert.strictEqual(finSplit.investorPrincipalIQD, 21623000);
    assert.strictEqual(finSplit.investorProfitIQD, 2594760);
    assert.strictEqual(finSplit.companyAmountIQD, 1729840);
    assert.strictEqual(finSplit.investorAmountIQD + finSplit.companyAmountIQD, 25947600);
    assert.strictEqual(finSplit.referenceLabel, 'سعر البيع المرجعي للزبون');
  });

  await t.test('keeps pure investor transactions 100% investor and filters them out in COMPANY_ONLY mode', () => {
    const depSplit = resolveTransactionShareSplit(txs[0], contracts);
    assert.strictEqual(depSplit.hasSplit, false);
    assert.strictEqual(depSplit.investorAmountIQD, 30000000);
    assert.strictEqual(depSplit.companyAmountIQD, 0);

    const companyOnly = filterTransactionsByShareViewMode(txs, contracts, 'COMPANY_ONLY');
    assert.strictEqual(companyOnly.length, 3); // financing + 2 payments
    assert.ok(companyOnly.every((tx) => tx.type === 'ISSUE_INSTALLMENT' || tx.type === 'PAYMENT_RECEIVED'));

    assert.strictEqual(getTransactionPrimaryAmountForMode(txs[3], contracts, 'INVESTOR_ONLY'), 6054438);
    assert.strictEqual(getTransactionPrimaryAmountForMode(txs[3], contracts, 'COMPANY_ONLY'), 432462);
  });

  await t.test('summarizes period cash flow using actual investor inflows (excluding company profit share)', () => {
    const summary = summarizeDetailedLedgerPeriod(txs, contracts, '2026-07-01', '2026-12-31');
    assert.strictEqual(summary.periodDeposits, 30000000);
    assert.strictEqual(summary.periodPurchases, 21623000);
    assert.strictEqual(summary.periodGrossInstallments, 7486900);
    assert.strictEqual(summary.periodInvestorInstallments, 6974438); // 6,054,438 + 920,000
    assert.strictEqual(summary.periodCompanyInstallments, 512462);   // 432,462 + 80,000
    assert.strictEqual(
      summary.periodInvestorInstallments + summary.periodCompanyInstallments,
      summary.periodGrossInstallments
    );
    // Investor net wallet cash flow = 30,000,000 + 6,974,438 - 21,623,000 = 15,351,438
    assert.strictEqual(summary.netInvestorPeriodFlow, 15351438);
  });

  await t.test('builds print HTML, KPIs, and Excel parts cleanly for all 3 modes with XSS escaping and faint reference line', () => {
    const summary = summarizeDetailedLedgerPeriod(txs, contracts);
    const kpisBoth = buildDetailedLedgerReportKpis(summary, txs.length, 'BOTH_SEPARATED');
    assert.strictEqual(kpisBoth.length, 4);
    assert.ok(kpisBoth[1].title.includes('المستثمر'));
    assert.ok(kpisBoth[2].title.includes('الشركة'));

    assert.ok(getDetailedLedgerTitleForMode('INVESTOR_ONLY').includes('حصة المستثمر فقط'));
    assert.ok(getDetailedLedgerTitleForMode('COMPANY_ONLY').includes('حصة الشركة فقط'));

    const htmlBoth = buildDetailedLedgerPrintTableHtml(txs, {
      allTransactions: txs,
      contracts,
      shareViewMode: 'BOTH_SEPARATED',
    });
    assert.ok(htmlBoth.includes('حصة المستثمر (د.ع)'));
    assert.ok(htmlBoth.includes('حصة الشركة (د.ع)'));
    assert.ok(htmlBoth.includes('مرجع وصل الزبون'));
    assert.ok(htmlBoth.includes('سعر البيع المرجعي للزبون'));
    assert.ok(!htmlBoth.includes('<script>'));
    assert.ok(htmlBoth.includes('&lt;script&gt;'));

    const htmlInvestor = buildDetailedLedgerPrintTableHtml(txs, {
      allTransactions: txs,
      contracts,
      shareViewMode: 'INVESTOR_ONLY',
    });
    assert.ok(htmlInvestor.includes('حصة المستثمر (د.ع)'));
    assert.ok(!htmlInvestor.includes('حصة الشركة (د.ع)'));
    assert.ok(htmlInvestor.includes('مرجع وصل الزبون'));

    const companyTxs = filterTransactionsByShareViewMode(txs, contracts, 'COMPANY_ONLY');
    const htmlCompany = buildDetailedLedgerPrintTableHtml(companyTxs, {
      allTransactions: txs,
      contracts,
      shareViewMode: 'COMPANY_ONLY',
    });
    assert.ok(!htmlCompany.includes('حصة المستثمر (د.ع)'));
    assert.ok(htmlCompany.includes('حصة الشركة (د.ع)'));

    const excel = buildDetailedLedgerExcelParts(txs, {
      allTransactions: txs,
      contracts,
      shareViewMode: 'BOTH_SEPARATED',
    });
    assert.ok(excel.headersHtml.includes('حصة المستثمر (د.ع)'));
    assert.ok(excel.headersHtml.includes('حصة الشركة (د.ع)'));
    assert.ok(!excel.rowsHtml.includes('<script>'));
  });

  await t.test('InvestorStatementModal exposes the 3-mode switcher, prevents header squishing, aligns share boxes, and strictly filters ISSUE_INSTALLMENT', () => {
    const modalPath = path.resolve(process.cwd(), 'src/components/common/InvestorStatementModal.tsx');
    const source = fs.readFileSync(modalPath, 'utf-8');
    assert.ok(source.includes('الكل منفصل'));
    assert.ok(source.includes('حصة المستثمر فقط'));
    assert.ok(source.includes('حصة الشركة فقط'));
    assert.ok(source.includes('الديون المتبقية له'));
    assert.ok(source.includes('الديون المتبقية للشركة'));
    assert.ok(source.includes('flex-1 min-h-0 overflow-y-auto'));
    assert.ok(source.includes('min-w-[155px]'));
    assert.ok(source.includes('min-w-[135px]'));
    assert.ok(source.includes('جميع الحركات ({allDetailedTransactionsCount})'));
    assert.ok(!source.includes("!tx.description?.includes('عقد تقسيط')"));
  });
});
