import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateDepositAdjustment,
  refreshAutoDepositDescription,
} from '../utils/depositAdjustment';
import { SimulationStore } from '../services/simulation';

test('Deposit Adjustment Logic & SimulationStore.updateDeposit', async (t) => {
  await t.test('allows increasing deposit amount and computes exact delta, balance, and capital', () => {
    const res = evaluateDepositAdjustment({
      oldAmountIQD: 10000000,
      newAmountIQD: 15000000,
      currentBalanceIQD: 4000000,
      currentTotalCapitalIQD: 10000000,
    });
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.deltaIQD, 5000000);
    assert.strictEqual(res.nextBalanceIQD, 9000000);
    assert.strictEqual(res.nextTotalCapitalIQD, 15000000);
    assert.strictEqual(res.minimumAllowedAmountIQD, 6000000);
  });

  await t.test('allows decreasing deposit down to exact zero remaining balance', () => {
    const res = evaluateDepositAdjustment({
      oldAmountIQD: 10000000,
      newAmountIQD: 6000000,
      currentBalanceIQD: 4000000,
      currentTotalCapitalIQD: 10000000,
    });
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.deltaIQD, -4000000);
    assert.strictEqual(res.nextBalanceIQD, 0);
    assert.strictEqual(res.nextTotalCapitalIQD, 6000000);
  });

  await t.test('rejects decrease that would cause negative wallet liquidity', () => {
    const res = evaluateDepositAdjustment({
      oldAmountIQD: 10000000,
      newAmountIQD: 5000000,
      currentBalanceIQD: 4000000,
      currentTotalCapitalIQD: 10000000,
    });
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.minimumAllowedAmountIQD, 6000000);
    assert.strictEqual(res.nextBalanceIQD, -1000000);
    assert.ok(res.error?.includes('سالبة'));
    assert.ok(res.error?.includes('6,000,000'));
  });

  await t.test('rejects zero, negative, NaN, and unchanged amounts', () => {
    for (const bad of [0, -5000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = evaluateDepositAdjustment({
        oldAmountIQD: 10000000,
        newAmountIQD: bad,
        currentBalanceIQD: 10000000,
        currentTotalCapitalIQD: 10000000,
      });
      assert.strictEqual(res.valid, false);
    }

    const same = evaluateDepositAdjustment({
      oldAmountIQD: 10000000,
      newAmountIQD: 10000000,
      currentBalanceIQD: 10000000,
      currentTotalCapitalIQD: 10000000,
    });
    assert.strictEqual(same.valid, false);
    assert.ok(same.error?.includes('مطابق'));
  });

  await t.test('refreshes auto-generated deposit description cleanly without touching initial or custom notes', () => {
    assert.strictEqual(
      refreshAutoDepositDescription('إيداع رأس مال تأسيسي للمستثمر أحمد', 8500000),
      'إيداع رأس مال تأسيسي للمستثمر أحمد'
    );
    assert.strictEqual(
      refreshAutoDepositDescription(
        'تغذية وإيداع رأس مال جديد بقيمة 5,000,000 د.ع إلى صندوق المستثمر أحمد',
        7500000
      ),
      'تغذية وإيداع رأس مال جديد بقيمة 7,500,000 د.ع إلى صندوق المستثمر أحمد'
    );
    assert.strictEqual(
      refreshAutoDepositDescription('دفعة نقدية من مكتب سامراء', 7500000),
      'دفعة نقدية من مكتب سامراء'
    );
  });

  await t.test('SimulationStore.updateDeposit updates investor initial deposit, subsequent top-up, and company deposit', () => {
    const store = new SimulationStore();
    store.transactions = [];

    // 1. Add investor with mistaken initial capital (100,000,000 instead of 10,000,000)
    const addRes = store.addInvestor({
      name: 'مستثمر اختبار',
      phone: '07701112233',
      capitalAmount: 100000000,
      investorSharePercent: 60,
      companySharePercent: 40,
      date: '2026-12-02',
    });
    assert.strictEqual(addRes.success, true);
    const inv = addRes.investor!;
    const initTx = addRes.transaction!;

    // Fix mistaken initial capital down to 10,000,000
    const editInit = store.updateDeposit({
      transactionId: initTx.id,
      newAmountIQD: 10000000,
    });
    assert.strictEqual(editInit.success, true);
    assert.strictEqual(initTx.amountIQD, 10000000);
    assert.strictEqual(inv.totalCapitalDeposited, 10000000);
    assert.strictEqual(inv.availableLiquidity, 10000000);
    assert.strictEqual(initTx.description, 'إيداع رأس مال تأسيسي للمستثمر مستثمر اختبار');

    // 2. Add subsequent top-up of 5,000,000 then spend 12,000,000 (leaving 3,000,000 liquidity)
    const topupRes = store.depositCapital({
      walletId: inv.walletId,
      amountIQD: 5000000,
      date: '2026-12-03',
    });
    assert.strictEqual(topupRes.success, true);
    const topupTx = topupRes.transaction!;
    const invWallet = store.wallets.find((w) => w.id === inv.walletId)!;
    invWallet.balance = 3000000;
    inv.availableLiquidity = 3000000;

    // Decreasing top-up from 5M to 1M (-4M) would make balance -1M -> MUST FAIL
    const badEdit = store.updateDeposit({
      transactionId: topupTx.id,
      newAmountIQD: 1000000,
    });
    assert.strictEqual(badEdit.success, false);
    assert.strictEqual(topupTx.amountIQD, 5000000);
    assert.strictEqual(invWallet.balance, 3000000);

    // Decreasing top-up from 5M to 2.5M (-2.5M) leaves 500k -> MUST SUCCEED & keep description clean
    const okEdit = store.updateDeposit({
      transactionId: topupTx.id,
      newAmountIQD: 2500000,
    });
    assert.strictEqual(okEdit.success, true);
    assert.strictEqual(topupTx.amountIQD, 2500000);
    assert.strictEqual(invWallet.balance, 500000);
    assert.strictEqual(inv.totalCapitalDeposited, 12500000);
    assert.ok(topupTx.description.includes('2,500,000'));
    assert.ok(!topupTx.description.includes('5,000,000'));

    // 3. Company fund deposit edit
    const compStartBal = store.companyWallet.balance;
    const compDep = store.depositCapital({
      walletId: store.companyWallet.id,
      amountIQD: 2000000,
      date: '2026-12-03',
    });
    assert.strictEqual(compDep.success, true);
    const compEdit = store.updateDeposit({
      transactionId: compDep.transaction!.id,
      newAmountIQD: 3500000,
    });
    assert.strictEqual(compEdit.success, true);
    assert.strictEqual(store.companyWallet.balance, compStartBal + 3500000);
    assert.strictEqual(compDep.transaction!.amountIQD, 3500000);
  });

  await t.test('SimulationStore.updateDeposit rejects non-DEPOSIT transactions and missing IDs', () => {
    const store = new SimulationStore();
    const missingRes = store.updateDeposit({ transactionId: 'non-existent-id', newAmountIQD: 5000000 });
    assert.strictEqual(missingRes.success, false);

    store.transactions.unshift({
      id: 'tx-exp-test',
      referenceNo: 'EXP-1',
      date: '2026-12-03',
      type: 'EXPENSE',
      fromWalletId: store.companyWallet.id,
      fromWalletName: store.companyWallet.ownerName,
      toWalletId: 'external',
      toWalletName: 'جهة خارجية',
      amountIQD: 100000,
      description: 'مصروف اختبار',
    });
    const nonDepositRes = store.updateDeposit({ transactionId: 'tx-exp-test', newAmountIQD: 200000 });
    assert.strictEqual(nonDepositRes.success, false);
    assert.ok(nonDepositRes.message.includes('قيود الإيداع فقط'));
  });

  await t.test('API route & UI security contracts are enforced', () => {
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/deposits/route.ts'),
      'utf8'
    );
    assert.ok(routeSrc.includes('export async function PUT'), 'PUT /api/deposits must exist');
    assert.ok(routeSrc.includes('verifyAdminPasscode'), 'PUT must verify admin passcode server-side');
    assert.ok(routeSrc.includes("txRecord.type !== 'DEPOSIT'"), 'PUT must restrict edits to DEPOSIT rows');
    assert.ok(routeSrc.includes('evaluateDepositAdjustment'), 'PUT must use shared negative-balance guard');
    assert.ok(routeSrc.includes('db.transaction'), 'PUT must update wallet and ledger atomically');

    const modalSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/common/EditDepositModal.tsx'),
      'utf8'
    );
    assert.ok(!modalSrc.includes('2026'), 'EditDepositModal must not expose hardcoded default passcode in UI');
    assert.ok(modalSrc.includes('evaluateDepositAdjustment'), 'EditDepositModal must compute live preview via shared logic');
  });
});
