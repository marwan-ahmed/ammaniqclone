import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SimulationStore } from '../services/simulation';
import { buildInitialInvestorDepositReceipt } from '../components/views/InvestorsView';

test('Investor Creation Initial Deposit Receipt (وصل استلام رأس المال عند إضافة مستثمر جديد)', async (t) => {
  await t.test('SimulationStore.addInvestor returns wallet and sequential DEPOSIT transaction for capital investor', () => {
    const store = new SimulationStore();
    store.transactions = [];

    const res1 = store.addInvestor({
      name: 'مروان أحمد',
      phone: '07701234567',
      address: 'سامراء - الضباط',
      nationalId: 'IQ-10982736',
      capitalAmount: 10000000,
      investorSharePercent: 60,
      companySharePercent: 40,
      date: '2026-12-01'
    });

    assert.strictEqual(res1.success, true);
    assert.ok(res1.wallet, 'Must return created investor wallet');
    assert.ok(res1.transaction, 'Must return initial DEPOSIT ledger transaction');
    assert.strictEqual(res1.transaction?.type, 'DEPOSIT');
    assert.strictEqual(res1.transaction?.referenceNo, '1');
    assert.strictEqual(res1.transaction?.amountIQD, 10000000);
    assert.strictEqual(res1.wallet.ownerName, 'صندوق المستثمر مروان أحمد');

    // Second investor gets next sequential receipt number "2"
    const res2 = store.addInvestor({
      name: 'أحمد إياد',
      phone: '07709998888',
      capitalAmount: 5000000,
      investorSharePercent: 50,
      companySharePercent: 50,
      date: '2026-12-01'
    });
    assert.strictEqual(res2.transaction?.referenceNo, '2');

    // Referral-only partner (capitalAmount = 0) creates no DEPOSIT transaction
    const resPartner = store.addInvestor({
      name: 'وسيط إحالة',
      phone: '07701112222',
      capitalAmount: 0,
      investorSharePercent: 0,
      companySharePercent: 100,
      isReferralPartner: true,
      date: '2026-12-01'
    });
    assert.strictEqual(resPartner.transaction, undefined);
  });

  await t.test('buildInitialInvestorDepositReceipt produces identical DepositReceiptData structure to capital deposit', () => {
    const receipt = buildInitialInvestorDepositReceipt({
      investor: { id: 'inv-1', name: 'مروان', walletId: 'wallet-inv-1' },
      wallet: { id: 'wallet-inv-1', ownerName: 'صندوق المستثمر مروان' },
      transaction: {
        referenceNo: '7',
        date: '2026-12-01T00:00:00.000Z',
        description: 'إيداع رأس مال تأسيسي للمستثمر مروان'
      },
      capitalAmount: 10000000,
      date: '2026-12-01',
      fallbackReferenceNo: '1',
      time: '12:15:00'
    });

    assert.ok(receipt, 'Must build receipt for positive capital amount');
    assert.deepEqual(receipt, {
      referenceNo: '7',
      date: '2026-12-01',
      time: '12:15:00',
      walletId: 'wallet-inv-1',
      walletName: 'صندوق المستثمر مروان',
      ownerType: 'INVESTOR',
      investorName: 'مروان',
      depositorName: 'مروان',
      amountIQD: 10000000,
      previousBalance: 0,
      newBalance: 10000000,
      notes: 'إيداع رأس مال تأسيسي للمستثمر مروان',
      paymentMethod: 'نقداً',
      recordedBy: 'قسم الحسابات والمالية'
    });
  });

  await t.test('buildInitialInvestorDepositReceipt prefers custom contract notes and falls back safely when transaction is absent', () => {
    const receipt = buildInitialInvestorDepositReceipt({
      investor: { id: 'inv-2', name: 'علي' },
      capitalAmount: 2500000,
      date: '2026-12-01',
      notes: 'استلام نقدي في المكتب الرئيسي',
      fallbackReferenceNo: '3',
      time: '10:00:00'
    });

    assert.ok(receipt);
    assert.strictEqual(receipt.referenceNo, '3');
    assert.strictEqual(receipt.walletId, 'wallet-inv-2');
    assert.strictEqual(receipt.walletName, 'صندوق المستثمر علي');
    assert.strictEqual(receipt.notes, 'استلام نقدي في المكتب الرئيسي');
    assert.strictEqual(receipt.previousBalance, 0);
    assert.strictEqual(receipt.newBalance, 2500000);
  });

  await t.test('buildInitialInvestorDepositReceipt returns null for referral-only partners or zero/negative capital', () => {
    assert.strictEqual(
      buildInitialInvestorDepositReceipt({
        investor: { id: 'inv-ref', name: 'وسيط' },
        capitalAmount: 0,
        isReferralPartner: true,
        fallbackReferenceNo: '1'
      }),
      null
    );

    assert.strictEqual(
      buildInitialInvestorDepositReceipt({
        investor: { id: 'inv-zero', name: 'مروان' },
        capitalAmount: 0,
        fallbackReferenceNo: '1'
      }),
      null
    );

    assert.strictEqual(
      buildInitialInvestorDepositReceipt({
        investor: { id: 'inv-neg', name: 'مروان' },
        capitalAmount: -5000,
        fallbackReferenceNo: '1'
      }),
      null
    );
  });

  await t.test('InvestorsView, API route, and page.tsx wire DepositReceiptModal and transaction payload end-to-end', () => {
    const investorsViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/views/InvestorsView.tsx'),
      'utf8'
    );
    const apiRouteSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/investors/route.ts'),
      'utf8'
    );
    const pageSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/page.tsx'),
      'utf8'
    );

    const modalIdx = investorsViewSrc.indexOf('<DepositReceiptModal');
    assert.ok(modalIdx !== -1, 'InvestorsView must render <DepositReceiptModal');
    const modalSnippet = investorsViewSrc.slice(modalIdx, modalIdx + 350);
    assert.ok(
      modalSnippet.includes('companyProfile={store.companyProfile}') && modalSnippet.includes('store={store}'),
      'DepositReceiptModal in InvestorsView must pass companyProfile and store'
    );
    assert.ok(
      investorsViewSrc.includes('setIsDepositReceiptModalOpen(true)'),
      'InvestorsView must open DepositReceiptModal after successful investor creation'
    );
    assert.ok(
      apiRouteSrc.includes('transaction: initialDepositTransaction'),
      'POST /api/investors must return the created initial deposit transaction'
    );
    assert.ok(
      pageSrc.includes('transaction: json.data?.transaction') && pageSrc.includes('wallet: json.data?.wallet'),
      'handleAddInvestor in page.tsx must forward wallet and transaction to InvestorsView'
    );
  });
});
