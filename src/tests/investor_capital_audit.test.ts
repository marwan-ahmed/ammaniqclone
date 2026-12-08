import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isInvestorCapitalWithdrawalTx,
  resolveInvestorCapitalDeposited,
} from '@/utils/investorCapital';
import { evaluateDepositAdjustment } from '@/utils/depositAdjustment';

test('Investor Deposited Capital (رأس المال المودع) Audit Fixes Suite', async (t) => {
  await t.test('1. Preserves CAPITAL_WITHDRAWAL deduction using DB totalCapitalDepositedIQD instead of resetting to depositsSum', () => {
    const investorId = 'inv-cap-1';
    const walletId = 'wallet-cap-1';

    // Investor deposited 10,000,000, then withdrew 4,000,000 of capital.
    // Neon DB wallets.total_capital_deposited_iqd is 6,000,000 while DEPOSIT tx is still 10,000,000.
    const resolved = resolveInvestorCapitalDeposited({
      investorId,
      walletId,
      isBroker: false,
      dbTotalCapitalDepositedIQD: 6000000,
      transactions: [
        {
          type: 'DEPOSIT',
          investorId,
          toWalletId: walletId,
          amountIQD: 10000000,
          description: 'إيداع رأس مال تأسيسي',
        },
        {
          type: 'EXPENSE',
          investorId,
          fromWalletId: walletId,
          amountIQD: 4000000,
          description: 'سحب رأس مال بقيمة 4,000,000 د.ع',
        },
      ],
    });

    assert.strictEqual(resolved, 6000000);
  });

  await t.test('1b. Allows deposited capital to stay 0 when 100% of capital was withdrawn', () => {
    const investorId = 'inv-cap-zero';
    const walletId = 'wallet-cap-zero';

    const resolved = resolveInvestorCapitalDeposited({
      investorId,
      walletId,
      isBroker: false,
      dbTotalCapitalDepositedIQD: 0,
      transactions: [
        {
          type: 'DEPOSIT',
          investorId,
          toWalletId: walletId,
          amountIQD: 5000000,
          description: 'إيداع رأس مال تأسيسي',
        },
        {
          type: 'EXPENSE',
          investorId,
          fromWalletId: walletId,
          amountIQD: 5000000,
          description: 'سحب رأس مال بالكامل',
        },
      ],
    });

    assert.strictEqual(resolved, 0);
  });

  await t.test('1c. Does NOT reduce deposited capital on inventory purchases or profit withdrawals, and protects legacy rows', () => {
    const investorId = 'inv-legacy-1';
    const walletId = 'wallet-legacy-1';

    // Legacy wallet where DB column was 0 despite DEPOSIT linked via toWalletId and no capital withdrawals
    const legacyResolved = resolveInvestorCapitalDeposited({
      investorId,
      walletId,
      isBroker: false,
      dbTotalCapitalDepositedIQD: 0,
      transactions: [
        {
          type: 'DEPOSIT',
          investorId: null,
          toWalletId: walletId,
          amountIQD: 8000000,
          description: 'تغذية وإيداع رأس مال جديد',
        },
        {
          type: 'PURCHASE_INVENTORY',
          investorId,
          fromWalletId: walletId,
          amountIQD: 8000000,
          description: 'شراء بضاعة للمخزن',
        },
        {
          type: 'PROFIT_DISTRIBUTION',
          investorId,
          fromWalletId: walletId,
          amountIQD: 500000,
          description: 'سحب أرباح',
        },
      ],
    });

    assert.strictEqual(legacyResolved, 8000000);
    assert.strictEqual(
      isInvestorCapitalWithdrawalTx(
        { type: 'PURCHASE_INVENTORY', investorId, fromWalletId: walletId, amountIQD: 8000000, description: 'شراء بضاعة' },
        investorId,
        walletId
      ),
      false
    );
    assert.strictEqual(
      isInvestorCapitalWithdrawalTx(
        { type: 'PROFIT_DISTRIBUTION', investorId, fromWalletId: walletId, amountIQD: 500000, description: 'سحب أرباح' },
        investorId,
        walletId
      ),
      false
    );

    // Pure referral broker always has 0 deposited capital
    const brokerResolved = resolveInvestorCapitalDeposited({
      investorId: 'broker-1',
      walletId: 'wallet-broker-1',
      isBroker: true,
      dbTotalCapitalDepositedIQD: 500000,
      transactions: [],
    });
    assert.strictEqual(brokerResolved, 0);
  });

  await t.test('2. EditDepositModal preview matches server totalCapitalDepositedIQD after a capital withdrawal', () => {
    // Deposited 10,000,000, withdrew 4,000,000 capital -> true DB capital & balance = 6,000,000
    const resolvedCapital = resolveInvestorCapitalDeposited({
      investorId: 'inv-sync',
      walletId: 'w-sync',
      dbTotalCapitalDepositedIQD: 6000000,
      transactions: [
        { type: 'DEPOSIT', investorId: 'inv-sync', toWalletId: 'w-sync', amountIQD: 10000000, description: 'إيداع' },
        { type: 'EXPENSE', investorId: 'inv-sync', fromWalletId: 'w-sync', amountIQD: 4000000, description: 'سحب رأس مال' },
      ],
    });

    // Attempting to lower the 10M deposit to 3M (delta = -7M) would make capital -1M -> must be rejected identically on client & server
    const preview = evaluateDepositAdjustment({
      oldAmountIQD: 10000000,
      newAmountIQD: 3000000,
      currentBalanceIQD: 6000000,
      currentTotalCapitalIQD: resolvedCapital,
    });
    assert.strictEqual(preview.valid, false);
    assert.strictEqual(preview.minimumAllowedAmountIQD, 4000000);
  });

  await t.test('3. Verifies atomic transactions, no silent non-UUID company redirect, non-blocking capital warning, and investor API validation', () => {
    const depositsApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/deposits/route.ts'),
      'utf-8'
    );
    assert.ok(!depositsApiSrc.includes('!isUuid(walletId)'), '/api/deposits must not redirect arbitrary non-UUID walletId to company wallet');
    assert.ok(depositsApiSrc.includes('const isExplicitCompanyTarget'), '/api/deposits must restrict company fallback to explicit identifiers');
    assert.ok(depositsApiSrc.indexOf('db.transaction(async (tx)') < depositsApiSrc.indexOf('const newBalance'), '/api/deposits must read & compute inside db.transaction');

    const withdrawalsApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/withdrawals/route.ts'),
      'utf-8'
    );
    assert.ok(!withdrawalsApiSrc.includes('!isUuid(walletId)'), '/api/withdrawals must not redirect arbitrary non-UUID walletId to company wallet');
    assert.ok(withdrawalsApiSrc.indexOf('db.transaction(async (tx)') < withdrawalsApiSrc.indexOf('const currentBalance'), '/api/withdrawals must read & validate inside db.transaction');

    const investorsApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/investors/route.ts'),
      'utf-8'
    );
    assert.ok(investorsApiSrc.includes('Number.isFinite(parsedCapital)'), '/api/investors must validate capitalAmount');

    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/page.tsx'), 'utf-8');
    assert.ok(pageSrc.includes('resolveInvestorCapitalDeposited'), 'page.tsx must resolve capital via unified helper');
    assert.ok(!pageSrc.includes('isBroker ? 0 : (matchW ? matchW.balance : 0)'), 'page.tsx must not initialize deposited capital from wallet.balance');

    const investorsViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/views/InvestorsView.tsx'),
      'utf-8'
    );
    assert.ok(
      investorsViewSrc.includes("withdrawFormData.type === 'CAPITAL_WITHDRAWAL' && withdrawFormData.amountIQD > selectedInvestor.totalCapitalDeposited"),
      'InvestorsView must display non-blocking notice when CAPITAL_WITHDRAWAL exceeds recorded capital'
    );
    assert.ok(
      investorsViewSrc.includes("withdrawFormData.type === 'CAPITAL_WITHDRAWAL'\n              ? Math.max(0, selectedInvestor.totalCapitalDeposited - withdrawFormData.amountIQD)"),
      'InvestorsView must pass post-withdrawal capital to withdrawal receipt'
    );
  });
});
