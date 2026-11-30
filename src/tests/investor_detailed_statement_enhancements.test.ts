import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { LedgerTransaction } from '../types/finance';

// Helper mirror of the lifecycle weighting implemented in InvestorStatementModal
const getLifecycleWeight = (type: string, desc: string): number => {
  if (type === 'DEPOSIT') return 1;
  if (type === 'PURCHASE_INVENTORY') return 2;
  if (type === 'ISSUE_INSTALLMENT' || desc?.includes('تمويل')) return 3;
  if (type === 'PAYMENT_RECEIVED') return 4;
  if (
    type === 'PROFIT_DISTRIBUTION' ||
    type === 'INVESTOR_WITHDRAWAL' ||
    type === 'WITHDRAWAL' ||
    desc?.includes('سحب')
  )
    return 5;
  if (type === 'REFERRAL_COMMISSION') return 6;
  return 7;
};

type DetailedLedgerSortMode =
  | 'CHRONO_ASC'
  | 'CHRONO_DESC'
  | 'AMOUNT_DESC'
  | 'AMOUNT_ASC'
  | 'ALPHA_ASC'
  | 'ALPHA_DESC';

function sortDetailedTransactions(
  transactions: LedgerTransaction[],
  mode: DetailedLedgerSortMode
): LedgerTransaction[] {
  return [...transactions].sort((a, b) => {
    if (mode === 'CHRONO_ASC') {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);

      const weightA = getLifecycleWeight(a.type, a.description);
      const weightB = getLifecycleWeight(b.type, b.description);
      if (weightA !== weightB) return weightA - weightB;

      return (a.id || '').localeCompare(b.id || '');
    }

    if (mode === 'CHRONO_DESC') {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);

      const weightA = getLifecycleWeight(a.type, a.description);
      const weightB = getLifecycleWeight(b.type, b.description);
      if (weightA !== weightB) return weightB - weightA;

      return (b.id || '').localeCompare(a.id || '');
    }

    if (mode === 'AMOUNT_DESC') {
      const diff = b.amountIQD - a.amountIQD;
      if (diff !== 0) return diff;
      return (b.date || '').localeCompare(a.date || '');
    }

    if (mode === 'AMOUNT_ASC') {
      const diff = a.amountIQD - b.amountIQD;
      if (diff !== 0) return diff;
      return (a.date || '').localeCompare(b.date || '');
    }

    if (mode === 'ALPHA_ASC') {
      return (a.description || '').localeCompare(b.description || '', 'ar');
    }

    if (mode === 'ALPHA_DESC') {
      return (b.description || '').localeCompare(a.description || '', 'ar');
    }

    return 0;
  });
}

function paginateTransactions<T>(items: T[], page: number, pageSize: number): {
  items: T[];
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  return {
    items: items.slice(startIndex, endIndex),
    totalPages,
    startIndex,
    endIndex: Math.min(endIndex, items.length)
  };
}

describe('Detailed Financial Statement (الكشف المالي التفصيلي) Enhancements', () => {
  const mockTransactions: LedgerTransaction[] = [
    {
      id: 'tx-withdraw-1',
      referenceNo: 'WTH-101',
      date: '2026-11-18',
      type: 'WITHDRAWAL',
      fromWalletId: 'w-1',
      fromWalletName: 'صندوق المستثمر مروان',
      toWalletId: 'w-ext',
      toWalletName: 'خارجي',
      amountIQD: 1000000,
      description: 'سحب أرباح نقدية'
    },
    {
      id: 'tx-repay-1',
      referenceNo: 'PAY-101',
      date: '2026-11-18',
      type: 'PAYMENT_RECEIVED',
      fromWalletId: 'w-borrower',
      fromWalletName: 'الزبون علي',
      toWalletId: 'w-1',
      toWalletName: 'صندوق المستثمر مروان',
      amountIQD: 500000,
      description: 'سداد قسط واستلام أرباح'
    },
    {
      id: 'tx-finance-1',
      referenceNo: 'CNT-101',
      date: '2026-11-18',
      type: 'ISSUE_INSTALLMENT',
      fromWalletId: 'w-1',
      fromWalletName: 'صندوق المستثمر مروان',
      toWalletId: 'w-borrower',
      toWalletName: 'الزبون علي',
      amountIQD: 3000000,
      description: 'تمويل عقد تقسيط رقم #CNT-101 للزبون علي'
    },
    {
      id: 'tx-purchase-1',
      referenceNo: 'PUR-101',
      date: '2026-11-18',
      type: 'PURCHASE_INVENTORY',
      fromWalletId: 'w-1',
      fromWalletName: 'صندوق المستثمر مروان',
      toWalletId: 'w-supplier',
      toWalletName: 'مجهز بضائع',
      amountIQD: 6000000,
      description: 'شراء بضاعة ومواد بالمخزن'
    },
    {
      id: 'tx-deposit-1',
      referenceNo: 'DEP-1',
      date: '2026-11-18',
      type: 'DEPOSIT',
      fromWalletId: 'w-ext',
      fromWalletName: 'إيداع خارجي',
      toWalletId: 'w-1',
      toWalletName: 'صندوق المستثمر مروان',
      amountIQD: 10000000,
      description: 'إيداع رأس مال تأسيسي للمستثمر'
    }
  ];

  it('1. Orders transactions in natural lifecycle sequence (إيداع -> شراء -> تمويل -> سداد -> سحب)', () => {
    const sorted = sortDetailedTransactions(mockTransactions, 'CHRONO_ASC');
    const sequenceTypes = sorted.map((t) => t.type);

    assert.deepStrictEqual(sequenceTypes, [
      'DEPOSIT',
      'PURCHASE_INVENTORY',
      'ISSUE_INSTALLMENT',
      'PAYMENT_RECEIVED',
      'WITHDRAWAL'
    ]);
  });

  it('2. Orders transactions in reverse chronological lifecycle sequence (CHRONO_DESC)', () => {
    const sorted = sortDetailedTransactions(mockTransactions, 'CHRONO_DESC');
    const sequenceTypes = sorted.map((t) => t.type);

    assert.deepStrictEqual(sequenceTypes, [
      'WITHDRAWAL',
      'PAYMENT_RECEIVED',
      'ISSUE_INSTALLMENT',
      'PURCHASE_INVENTORY',
      'DEPOSIT'
    ]);
  });

  it('3. Orders transactions by amount descending (AMOUNT_DESC) and ascending (AMOUNT_ASC)', () => {
    const descSorted = sortDetailedTransactions(mockTransactions, 'AMOUNT_DESC');
    assert.strictEqual(descSorted[0].amountIQD, 10000000);
    assert.strictEqual(descSorted[1].amountIQD, 6000000);
    assert.strictEqual(descSorted[descSorted.length - 1].amountIQD, 500000);

    const ascSorted = sortDetailedTransactions(mockTransactions, 'AMOUNT_ASC');
    assert.strictEqual(ascSorted[0].amountIQD, 500000);
    assert.strictEqual(ascSorted[ascSorted.length - 1].amountIQD, 10000000);
  });

  it('4. Orders transactions alphabetically from A to Z and Z to A', () => {
    const alphaAsc = sortDetailedTransactions(mockTransactions, 'ALPHA_ASC');
    assert.ok(alphaAsc[0].description.localeCompare(alphaAsc[1].description, 'ar') <= 0);

    const alphaDesc = sortDetailedTransactions(mockTransactions, 'ALPHA_DESC');
    assert.ok(alphaDesc[0].description.localeCompare(alphaDesc[1].description, 'ar') >= 0);
  });

  it('5. Supports pagination slice with 50, 100, and 200 items per page', () => {
    // Generate 120 dummy transactions
    const dummyList: LedgerTransaction[] = Array.from({ length: 120 }, (_, i) => ({
      id: `tx-${i + 1}`,
      referenceNo: `REF-${i + 1}`,
      date: '2026-11-18',
      type: 'DEPOSIT',
      fromWalletId: 'w-1',
      fromWalletName: 'W1',
      toWalletId: 'w-2',
      toWalletName: 'W2',
      amountIQD: (i + 1) * 1000,
      description: `قيد تجريبي رقم ${i + 1}`
    }));

    // Page size 50
    const page1_50 = paginateTransactions(dummyList, 1, 50);
    assert.strictEqual(page1_50.items.length, 50);
    assert.strictEqual(page1_50.totalPages, 3);
    assert.strictEqual(page1_50.items[0].id, 'tx-1');
    assert.strictEqual(page1_50.items[49].id, 'tx-50');

    const page2_50 = paginateTransactions(dummyList, 2, 50);
    assert.strictEqual(page2_50.items.length, 50);
    assert.strictEqual(page2_50.items[0].id, 'tx-51');

    const page3_50 = paginateTransactions(dummyList, 3, 50);
    assert.strictEqual(page3_50.items.length, 20); // Remaining 20

    // Page size 100
    const page1_100 = paginateTransactions(dummyList, 1, 100);
    assert.strictEqual(page1_100.items.length, 100);
    assert.strictEqual(page1_100.totalPages, 2);

    const page2_100 = paginateTransactions(dummyList, 2, 100);
    assert.strictEqual(page2_100.items.length, 20);

    // Page size 200
    const page1_200 = paginateTransactions(dummyList, 1, 200);
    assert.strictEqual(page1_200.items.length, 120);
    assert.strictEqual(page1_200.totalPages, 1);
  });

  it('6. Resolves voucher and receipt numbers according to our rule 1, 2, 3, 4 without prefixes or random thousands', async () => {
    const { resolveTransactionVoucherNo } = await import('../utils/receiptNumbering');

    const sampleTransactions: LedgerTransaction[] = [
      {
        id: 'tx-dep-1',
        referenceNo: 'DEP-2026-677',
        date: '2026-11-18',
        type: 'DEPOSIT',
        fromWalletId: 'w-ext',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق المستثمر مروان',
        amountIQD: 5000000,
        description: 'تغذية وإيداع رأس مال جديد'
      },
      {
        id: 'tx-dep-2',
        referenceNo: '0000000000000000',
        date: '2026-11-18',
        type: 'DEPOSIT',
        fromWalletId: 'w-ext',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق المستثمر مروان',
        amountIQD: 5000000,
        description: 'إيداع رأس مال نقدي'
      },
      {
        id: 'tx-dep-3',
        referenceNo: 'DEP-5847',
        date: '2026-11-18',
        type: 'DEPOSIT',
        fromWalletId: 'w-ext',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق المستثمر مروان',
        amountIQD: 10000000,
        description: 'إيداع رأس مال تأسيسي للمستثمر مروان'
      },
      {
        id: 'tx-pur-1',
        referenceNo: 'PUR-873',
        date: '2026-11-18',
        type: 'PURCHASE_INVENTORY',
        fromWalletId: 'w-1',
        fromWalletName: 'صندوق المستثمر مروان',
        toWalletId: 'w-sup',
        toWalletName: 'مجهز',
        amountIQD: 6000000,
        description: 'شراء مواد بالمخزن'
      },
      {
        id: 'tx-pay-1',
        referenceNo: '5848',
        date: '2026-11-18',
        type: 'PAYMENT_RECEIVED',
        fromWalletId: 'w-b',
        fromWalletName: 'زبون',
        toWalletId: 'w-1',
        toWalletName: 'صندوق المستثمر مروان',
        amountIQD: 600000,
        description: 'سداد قسط عقد تقسيط'
      },
      {
        id: 'tx-pay-2',
        referenceNo: '5849',
        date: '2026-11-18',
        type: 'PAYMENT_RECEIVED',
        fromWalletId: 'w-b',
        fromWalletName: 'زبون',
        toWalletId: 'w-1',
        toWalletName: 'صندوق المستثمر مروان',
        amountIQD: 600000,
        description: 'سداد قسط عقد تقسيط'
      },
      {
        id: 'tx-pay-3',
        referenceNo: '5850',
        date: '2026-11-18',
        type: 'PAYMENT_RECEIVED',
        fromWalletId: 'w-b',
        fromWalletName: 'زبون',
        toWalletId: 'w-1',
        toWalletName: 'صندوق المستثمر مروان',
        amountIQD: 800000,
        description: 'سداد قسط عقد تقسيط'
      }
    ];

    // Deposits resolved to clean 1, 2, 3 (founding deposit 'تأسيسي' prioritized first on same day)
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[2], sampleTransactions), '1');
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[0], sampleTransactions), '2');
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[1], sampleTransactions), '3');

    // Purchase resolved to 1
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[3], sampleTransactions), '1');

    // Payments resolved to clean 1, 2, 3 instead of 5848, 5849, 5850
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[4], sampleTransactions), '1');
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[5], sampleTransactions), '2');
    assert.strictEqual(resolveTransactionVoucherNo(sampleTransactions[6], sampleTransactions), '3');
  });

  it('7. Never misclassifies PAYMENT_RECEIVED with "تغذية" as DEPOSIT, and preserves clean stored sequential numbers without UUID scrambling', async () => {
    const { resolveTransactionVoucherNo, getNextDepositReceiptNumber } = await import('../utils/receiptNumbering');

    // Simulating exact real Neon DB rows on same date where UUID sort != sequential referenceNo
    const dbTxs: LedgerTransaction[] = [
      {
        id: 'fea783c5-3713-4a87-a3f0-aa5f0db75ca4',
        referenceNo: '1',
        date: '2026-11-18',
        type: 'DEPOSIT',
        fromWalletId: 'w-ext',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 10000000,
        description: 'إيداع رأس مال تأسيسي للمستثمر مروان'
      },
      {
        id: '8e7e1604-558f-4282-86fc-e6cf9fe134b3',
        referenceNo: '2',
        date: '2026-11-18',
        type: 'DEPOSIT',
        fromWalletId: 'w-ext',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 5000000,
        description: 'تغذية وإيداع رأس مال جديد بقيمة 5,000,000 د.ع'
      },
      {
        id: '2f24bb38-5b71-4602-9795-b8e1d748739f',
        referenceNo: '4',
        date: '2026-11-18',
        type: 'PAYMENT_RECEIVED',
        fromWalletId: 'w-b',
        fromWalletName: 'زبون',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 600000,
        description: 'سداد قسط عقد تقسيط بقيمة 600,000 د.ع وتغذية حساب المستثمر والشركة'
      },
      {
        id: 'c2d6aa6b-5e48-459e-aaf8-e4fa64d8fb3a',
        referenceNo: '5',
        date: '2026-11-18',
        type: 'PAYMENT_RECEIVED',
        fromWalletId: 'w-b',
        fromWalletName: 'زبون',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 600000,
        description: 'سداد قسط عقد تقسيط بقيمة 600,000 د.ع وتغذية حساب المستثمر والشركة'
      }
    ];

    // Next deposit MUST be '3', NOT '6' (payments containing 'تغذية' must not pollute deposit sequence!)
    assert.strictEqual(getNextDepositReceiptNumber(dbTxs), '3');

    // Stored clean sequential numbers MUST be preserved despite UUID order ('8e7e' < 'fea7' and '2f24' < 'c2d6')
    assert.strictEqual(resolveTransactionVoucherNo(dbTxs[0], dbTxs), '1');
    assert.strictEqual(resolveTransactionVoucherNo(dbTxs[1], dbTxs), '2');
    assert.strictEqual(resolveTransactionVoucherNo(dbTxs[2], dbTxs), '4');
    assert.strictEqual(resolveTransactionVoucherNo(dbTxs[3], dbTxs), '5');
  });

  it('8. InvestorStatementModal prints all 4 statements in A4 landscape with unified 3-column header and updated management signature', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/common/InvestorStatementModal.tsx'),
      'utf8'
    );
    const printBlockMatch = src.match(/const handlePrint = \(\) => \{[\s\S]*?iframe\.contentWindow\?\.print\(\);/);
    assert.ok(printBlockMatch, 'handlePrint block should exist in InvestorStatementModal');
    const printSrc = printBlockMatch[0];

    assert.ok(
      printSrc.includes("generateReportPrintStyles({ orientation: 'landscape' })"),
      'All 4 investor statements must print in A4 landscape'
    );
    assert.ok(
      !printSrc.includes('size: A4 portrait') && !printSrc.includes('max-width: 190mm'),
      'Must not keep portrait page size or narrow 190mm container cap'
    );
    assert.ok(
      printSrc.includes('generateReportPrintHeaderHtml('),
      'Must use unified 3-column print header engine'
    );
    assert.ok(
      printSrc.includes('generateReportKpisHtml('),
      'Must render unified KPI summary cards for all 4 statements'
    );
    assert.ok(
      printSrc.includes('الادارة : احمد اياد ابراهيم'),
      'Must use updated management signature "الادارة : احمد اياد ابراهيم"'
    );
    assert.ok(
      !printSrc.includes('اعتماد الإدارة العامة'),
      'Must not contain old signature label "اعتماد الإدارة العامة"'
    );
    assert.ok(
      printSrc.includes('display: table-header-group;'),
      'Must repeat table headers across printed pages'
    );
  });
});
