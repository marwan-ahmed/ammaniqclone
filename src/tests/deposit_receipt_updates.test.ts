import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { getNextDepositReceiptNumber, formatDepositReceiptNo, getDepositReceiptNumber } from '@/utils/receiptNumbering';
import { SimulationStore } from '@/services/simulation';
import { LedgerTransaction } from '@/types/finance';

test('Capital Deposit Sequential Receipt Numbering (1, 2, 3, 4...) & Format', async (t) => {
  await t.test('returns "1" when transactions list is empty or undefined', () => {
    assert.strictEqual(getNextDepositReceiptNumber([]), '1');
    assert.strictEqual(getNextDepositReceiptNumber(undefined), '1');
  });

  await t.test('returns "1" when existing transactions only have legacy non-numeric DEP-2026-xxx codes', () => {
    const legacyTxs: LedgerTransaction[] = [
      {
        id: 'tx-1',
        referenceNo: 'DEP-2026-444',
        date: '2026-11-01',
        type: 'DEPOSIT',
        fromWalletId: 'external',
        fromWalletName: 'خارجي',
        toWalletId: 'wallet-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 5000000,
        description: 'إيداع رأس مال'
      },
      {
        id: 'tx-2',
        referenceNo: 'DEP-2026-891',
        date: '2026-11-02',
        type: 'DEPOSIT',
        fromWalletId: 'external',
        fromWalletName: 'خارجي',
        toWalletId: 'wallet-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 10000000,
        description: 'إيداع إضافي'
      }
    ];

    assert.strictEqual(getNextDepositReceiptNumber(legacyTxs), '1');
  });

  await t.test('increments sequentially starting from 1: 1 -> 2 -> 3 -> 4', () => {
    const txs: LedgerTransaction[] = [
      {
        id: 'tx-1',
        referenceNo: '1',
        date: '2026-11-03',
        type: 'DEPOSIT',
        fromWalletId: 'external',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 1000000,
        description: 'إيداع'
      }
    ];

    assert.strictEqual(getNextDepositReceiptNumber(txs), '2');

    txs.push({
      id: 'tx-2',
      referenceNo: '2',
      date: '2026-11-04',
      type: 'DEPOSIT',
      fromWalletId: 'external',
      fromWalletName: 'خارجي',
      toWalletId: 'w-1',
      toWalletName: 'صندوق مروان',
      amountIQD: 2000000,
      description: 'إيداع'
    });

    assert.strictEqual(getNextDepositReceiptNumber(txs), '3');

    txs.push({
      id: 'tx-3',
      referenceNo: '3',
      date: '2026-11-05',
      type: 'DEPOSIT',
      fromWalletId: 'external',
      fromWalletName: 'خارجي',
      toWalletId: 'w-1',
      toWalletName: 'صندوق مروان',
      amountIQD: 3000000,
      description: 'إيداع'
    });

    assert.strictEqual(getNextDepositReceiptNumber(txs), '4');
  });

  await t.test('formatDepositReceiptNo cleans legacy codes and preserves pure numbers', () => {
    assert.strictEqual(formatDepositReceiptNo('1'), '1');
    assert.strictEqual(formatDepositReceiptNo(4), '4');
    assert.strictEqual(formatDepositReceiptNo('DEP-2026-444'), '444');
    assert.strictEqual(formatDepositReceiptNo('#12'), '12');
    assert.strictEqual(formatDepositReceiptNo(''), '1');
    assert.strictEqual(formatDepositReceiptNo(null), '1');
    assert.strictEqual(formatDepositReceiptNo(undefined), '1');
    // Random legacy numbers from Math.random() >= 1000 default to '1'
    assert.strictEqual(formatDepositReceiptNo('5850'), '1');
    assert.strictEqual(formatDepositReceiptNo('DEP-5850'), '1');
  });

  await t.test('getDepositReceiptNumber resolves chronological sequence for legacy transactions', () => {
    const allTxs: LedgerTransaction[] = [
      {
        id: 'tx-dep-1',
        referenceNo: 'DEP-5850', // legacy random number
        date: '2026-11-01',
        type: 'DEPOSIT',
        fromWalletId: 'external',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 10000000,
        description: 'إيداع رأس مال تأسيسي'
      },
      {
        id: 'tx-dep-2',
        referenceNo: 'DEP-9821', // legacy random number
        date: '2026-11-05',
        type: 'DEPOSIT',
        fromWalletId: 'external',
        fromWalletName: 'خارجي',
        toWalletId: 'w-1',
        toWalletName: 'صندوق مروان',
        amountIQD: 5000000,
        description: 'إيداع إضافي'
      }
    ];

    // First deposit gets '1' despite legacy 5850
    assert.strictEqual(getDepositReceiptNumber(allTxs[0], allTxs), '1');
    // Second deposit gets '2' despite legacy 9821
    assert.strictEqual(getDepositReceiptNumber(allTxs[1], allTxs), '2');
  });

  await t.test('SimulationStore.depositCapital uses sequential numbering', () => {
    const store = new SimulationStore();
    // Clear transactions to test pure sequence
    store.transactions = [];

    const dep1 = store.depositCapital({
      walletId: 'wallet-company',
      amountIQD: 1000000,
      notes: 'إيداع 1'
    });
    assert.strictEqual(dep1.success, true);
    assert.strictEqual(dep1.transaction?.referenceNo, '1');

    const dep2 = store.depositCapital({
      walletId: 'wallet-company',
      amountIQD: 2000000,
      notes: 'إيداع 2'
    });
    assert.strictEqual(dep2.success, true);
    assert.strictEqual(dep2.transaction?.referenceNo, '2');

    const dep3 = store.depositCapital({
      walletId: 'wallet-company',
      amountIQD: 3000000,
      notes: 'إيداع 3'
    });
    assert.strictEqual(dep3.success, true);
    assert.strictEqual(dep3.transaction?.referenceNo, '3');
  });

  await t.test('DepositReceiptModal source verification: removed disclaimers, barcode, and verified banner', () => {
    const filePath = path.join(process.cwd(), 'src/components/common/DepositReceiptModal.tsx');
    const content = fs.readFileSync(filePath, 'utf-8');

    // 1. Verification banner removed
    assert.strictEqual(
      content.includes('سند مالي رسمي مقيد ومطابق دفترياً وموثق برمجياً في قاعدة البيانات'),
      false,
      'Must NOT contain verification banner'
    );
    assert.strictEqual(
      content.includes('VERIFIED TRANSACTION'),
      false,
      'Must NOT contain VERIFIED TRANSACTION'
    );
    assert.strictEqual(
      content.includes('AUTH: VERIFIED'),
      false,
      'Must NOT contain AUTH: VERIFIED'
    );

    // 2. Disclaimers removed
    assert.strictEqual(
      content.includes('الخطأ والسهو مرجوع للطرفين'),
      false,
      'Must NOT contain disclaimer "الخطأ والسهو مرجوع للطرفين"'
    );
    assert.strictEqual(
      content.includes('منظم السند: قسم الحسابات والمالية'),
      false,
      'Must NOT contain disclaimer "منظم السند: قسم الحسابات والمالية"'
    );

    // 3. Barcode removed
    assert.strictEqual(
      content.includes('barcode-strip'),
      false,
      'Must NOT contain barcode-strip'
    );
    assert.strictEqual(
      content.includes('||| |||| | |||||'),
      false,
      'Must NOT contain visual barcode lines'
    );

    // 4. Payment method strictly "نقداً"
    assert.strictEqual(
      content.includes('نقداً (صندوق كاش)'),
      false,
      'Must NOT contain "نقداً (صندوق كاش)"'
    );
    assert.strictEqual(
      content.includes('نقداً'),
      true,
      'Must contain strictly "نقداً"'
    );

    // 5. Uses formatDepositReceiptNo for display
    assert.strictEqual(
      content.includes('formatDepositReceiptNo'),
      true,
      'Must use formatDepositReceiptNo'
    );

    // 6. Removed English subtitle, copy-note badges, and account number field
    assert.strictEqual(
      content.includes('CAPITAL DEPOSIT RECEIPT'),
      false,
      'Must NOT contain English subtitle "CAPITAL DEPOSIT RECEIPT"'
    );
    assert.strictEqual(
      content.includes('copy-note') ||
        content.includes('النسخة الأصلية المعتمدة') ||
        content.includes('نسخة المودع / المستثمر (Original)') ||
        content.includes('نسخة الحسابات والإدارة (Accounting Copy)'),
      false,
      'Must NOT contain copy-note labels for 1-copy or 2-copy prints'
    );
    assert.strictEqual(
      content.includes('رقم الحساب:'),
      false,
      'Must NOT contain "رقم الحساب:" field'
    );

    // 7. Updated management signature label and 2cm top spacing
    assert.strictEqual(
      content.includes('ختم واعتماد الإدارة المالية:') || content.includes('ختم الإدارة المالية:'),
      false,
      'Must NOT contain old management signature labels'
    );
    assert.strictEqual(
      content.includes('الادارة: احمد اياد ابراهيم'),
      true,
      'Must contain updated management signature "الادارة: احمد اياد ابراهيم"'
    );
    assert.strictEqual(
      content.includes('padding-top: 20mm;'),
      true,
      'Must include 20mm (2cm) top padding on .receipt-footer for signature space'
    );
  });
});
