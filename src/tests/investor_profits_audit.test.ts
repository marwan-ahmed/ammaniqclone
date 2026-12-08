import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeInvestorProfitsBreakdown,
  isInvestorProfitWithdrawalTx,
  validateInvestorProfitWithdrawal,
} from '@/utils/investorProfits';
import { summarizeDetailedLedgerPeriod } from '@/utils/investorDetailedLedgerSplit';
import { SimulationStore } from '@/services/simulation';
import { LedgerTransaction } from '@/types/finance';

test('Investor Collected Profits Audit Fixes Suite', async (t) => {
  await t.test('1. Preserves collected profits when a completed contract is deleted (permanent ledger source of truth)', () => {
    const investorId = 'inv-1';
    const walletId = 'wallet-inv-1';

    // Completed contract #1 was deleted (no longer in contracts array), while its PAYMENT_RECEIVED
    // ledger rows remain permanently. Contract #2 is still active with 1 paid installment.
    const activeContracts = [
      {
        investorId,
        schedules: [
          { status: 'PAID', investorProfitShareIQD: 50000 },
          { status: 'PENDING', investorProfitShareIQD: 50000 },
        ],
      },
    ];

    const transactions = [
      // From deleted completed contract #1
      {
        type: 'PAYMENT_RECEIVED',
        investorId,
        toWalletId: walletId,
        amountIQD: 300000,
        investorProfitShareIQD: 120000,
        description: 'سداد قسط عقد مكتمل محذوف',
      },
      // From active contract #2
      {
        type: 'PAYMENT_RECEIVED',
        investorId,
        toWalletId: walletId,
        amountIQD: 200000,
        investorProfitShareIQD: 50000,
        description: 'سداد قسط عقد نشط',
      },
      // Referral commission earned by this investor
      {
        type: 'REFERRAL_COMMISSION',
        investorId,
        toWalletId: walletId,
        amountIQD: 15000,
        investorProfitShareIQD: 15000,
        description: 'عمولة إحالة مستحقة للمُحيل',
      },
    ];

    const breakdown = computeInvestorProfitsBreakdown({
      investorId,
      walletId,
      contracts: activeContracts,
      transactions,
    });

    assert.strictEqual(breakdown.grossDirectProfitsIQD, 170000);
    assert.strictEqual(breakdown.grossReferralCommissionsIQD, 15000);
    assert.strictEqual(breakdown.grossProfitsEarnedIQD, 185000);
    assert.strictEqual(breakdown.withdrawnProfitsIQD, 0);
    assert.strictEqual(breakdown.remainingProfitsIQD, 185000);
  });

  await t.test('1b. Falls back safely to existing PAID schedules for legacy records missing ledger investorProfitShareIQD', () => {
    const breakdown = computeInvestorProfitsBreakdown({
      investorId: 'inv-legacy',
      walletId: 'wallet-legacy',
      contracts: [
        {
          investorId: 'inv-legacy',
          schedules: [
            { status: 'PAID', investorProfitShareIQD: 80000 },
            { status: 'PAID', investorProfitShareIQD: 80000 },
          ],
        },
      ],
      transactions: [
        {
          type: 'PAYMENT_RECEIVED',
          investorId: 'inv-legacy',
          toWalletId: 'wallet-legacy',
          amountIQD: 500000,
          investorProfitShareIQD: null,
          description: 'قيد قديم بدون تفصيل ربح',
        },
      ],
    });

    assert.strictEqual(breakdown.grossDirectProfitsIQD, 160000);
    assert.strictEqual(breakdown.remainingProfitsIQD, 160000);
  });

  await t.test('2. Option B: Deducts profit withdrawals directly from remainingProfitsIQD without affecting capital/general withdrawals', () => {
    const investorId = 'inv-2';
    const walletId = 'wallet-inv-2';

    const transactions = [
      {
        type: 'PAYMENT_RECEIVED',
        investorId,
        toWalletId: walletId,
        amountIQD: 1000000,
        investorProfitShareIQD: 300000,
        description: 'سداد قسط',
      },
      // Profit withdrawal (live DB enum)
      {
        type: 'PROFIT_DISTRIBUTION',
        investorId,
        fromWalletId: walletId,
        amountIQD: 120000,
        description: 'سحب أرباح نقدية',
      },
      // Capital withdrawal (should NOT reduce remaining profits)
      {
        type: 'EXPENSE',
        investorId,
        fromWalletId: walletId,
        amountIQD: 500000,
        description: 'سحب رأس مال بقيمة 500,000 د.ع',
      },
      // General liquidity withdrawal (should NOT reduce remaining profits)
      {
        type: 'EXPENSE',
        investorId,
        fromWalletId: walletId,
        amountIQD: 100000,
        description: 'سحب سيولة نقدية عام',
      },
    ];

    assert.strictEqual(isInvestorProfitWithdrawalTx(transactions[1], investorId, walletId), true);
    assert.strictEqual(isInvestorProfitWithdrawalTx(transactions[2], investorId, walletId), false);
    assert.strictEqual(isInvestorProfitWithdrawalTx(transactions[3], investorId, walletId), false);

    const breakdown = computeInvestorProfitsBreakdown({
      investorId,
      walletId,
      contracts: [],
      transactions,
    });

    assert.strictEqual(breakdown.grossProfitsEarnedIQD, 300000);
    assert.strictEqual(breakdown.withdrawnProfitsIQD, 120000);
    assert.strictEqual(breakdown.remainingProfitsIQD, 180000);
  });

  await t.test('3. validateInvestorProfitWithdrawal blocks PROFIT_WITHDRAWAL exceeding remaining profits while allowing capital/general withdrawals', () => {
    const blocked = validateInvestorProfitWithdrawal({
      type: 'PROFIT_WITHDRAWAL',
      amountIQD: 250000,
      remainingProfitsIQD: 180000,
    });
    assert.strictEqual(blocked.valid, false);
    assert.ok(blocked.error?.includes('يتجاوز الأرباح المستحصلة المتبقية'));

    const allowedExact = validateInvestorProfitWithdrawal({
      type: 'PROFIT_WITHDRAWAL',
      amountIQD: 180000,
      remainingProfitsIQD: 180000,
    });
    assert.strictEqual(allowedExact.valid, true);

    const allowedCapital = validateInvestorProfitWithdrawal({
      type: 'CAPITAL_WITHDRAWAL',
      amountIQD: 1000000,
      remainingProfitsIQD: 0,
    });
    assert.strictEqual(allowedCapital.valid, true);

    const allowedGeneral = validateInvestorProfitWithdrawal({
      type: 'GENERAL_WITHDRAWAL',
      amountIQD: 500000,
      remainingProfitsIQD: 0,
    });
    assert.strictEqual(allowedGeneral.valid, true);
  });

  await t.test('4. SimulationStore.withdrawInvestorFunds reduces totalProfitsEarned on PROFIT_WITHDRAWAL and preserves it on CAPITAL_WITHDRAWAL', () => {
    const store = new SimulationStore();
    const res = store.addInvestor({
      name: 'مستثمر اختبار الأرباح',
      phone: '07701112233',
      address: 'سامراء',
      capitalAmount: 5000000,
      investorSharePercent: 60,
      companySharePercent: 40,
    });
    const inv = res.investor!;
    const wallet = store.wallets.find((w) => w.id === inv.walletId)!;
    inv.totalProfitsEarned = 400000;
    inv.grossProfitsEarned = 400000;
    wallet.balance = 5400000;
    inv.availableLiquidity = 5400000;

    // Profit withdrawal reduces totalProfitsEarned directly (Option B)
    const profitW = store.withdrawInvestorFunds({
      investorId: inv.id,
      amountIQD: 150000,
      type: 'PROFIT_WITHDRAWAL',
    });
    assert.strictEqual(profitW.success, true);
    assert.strictEqual(inv.totalProfitsEarned, 250000);
    assert.strictEqual(inv.totalProfitsWithdrawn, 150000);
    assert.strictEqual(inv.totalCapitalDeposited, 5000000);

    // Capital withdrawal reduces capital, leaves remaining profits untouched
    const capW = store.withdrawInvestorFunds({
      investorId: inv.id,
      amountIQD: 1000000,
      type: 'CAPITAL_WITHDRAWAL',
    });
    assert.strictEqual(capW.success, true);
    assert.strictEqual(inv.totalProfitsEarned, 250000);
    assert.strictEqual(inv.totalCapitalDeposited, 4000000);
  });

  await t.test('5. summarizeDetailedLedgerPeriod eliminates 2x double-counting of referral commissions and excludes commission withdrawals', () => {
    const txs: LedgerTransaction[] = [
      {
        id: 'tx-pay-1',
        referenceNo: '1',
        date: '2026-06-01',
        type: 'PAYMENT_RECEIVED',
        investorId: 'inv-khalid',
        fromWalletId: 'borrower-1',
        fromWalletName: 'زبون',
        toWalletId: 'w-khalid',
        toWalletName: 'صندوق خالد',
        amountIQD: 500000,
        investorProfitShareIQD: 120000,
        companyProfitShareIQD: 80000,
        description: 'سداد قسط',
      },
      {
        id: 'tx-ref-1',
        referenceNo: '1',
        date: '2026-06-02',
        type: 'REFERRAL_COMMISSION',
        investorId: 'inv-khalid',
        referrerId: 'inv-khalid',
        fromWalletId: 'w-company',
        fromWalletName: 'صندوق الشركة',
        toWalletId: 'w-khalid',
        toWalletName: 'صندوق خالد',
        amountIQD: 23700,
        investorProfitShareIQD: 23700, // Stored by /api/installments/pay
        companyProfitShareIQD: 0,
        description: 'عمولة إحالة مستحقة للمُحيل بقيمة 23,700 د.ع',
      },
      {
        id: 'tx-wth-ref-1',
        referenceNo: '1',
        date: '2026-06-03',
        type: 'INVESTOR_WITHDRAWAL',
        investorId: 'inv-khalid',
        fromWalletId: 'w-khalid',
        fromWalletName: 'صندوق خالد',
        toWalletId: 'cash-out',
        toWalletName: 'نقداً',
        amountIQD: 10000,
        description: 'سحب عمولة إحالة للمستثمر خالد',
      },
    ];

    const summary = summarizeDetailedLedgerPeriod(txs, []);

    // Direct profits MUST NOT include REFERRAL_COMMISSION
    assert.strictEqual(summary.periodInvestorProfits, 120000);
    // Referral commissions MUST NOT include commission withdrawals
    assert.strictEqual(summary.periodReferralCommissions, 23700);
    // Unified return (direct + referral) equals exact 143,700 (not 167,400!)
    assert.strictEqual(summary.periodInvestorProfits + summary.periodReferralCommissions, 143700);
  });

  await t.test('6. Verifies live API atomicity, final-installment partial rollover, server withdrawal guard, and UI alignment', () => {
    const payApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/installments/pay/route.ts'),
      'utf-8'
    );
    assert.ok(payApiSrc.includes('db.transaction(async (tx)'), 'pay route must run inside db.transaction');
    assert.ok(payApiSrc.includes("ne(installmentSchedules.status, 'PAID')"), 'pay route must guard against concurrent double payment');
    assert.ok(payApiSrc.includes('tx.insert(installmentSchedules).values({'), 'pay route must create rollover schedule on final installment partial payment');

    const withdrawApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/withdrawals/route.ts'),
      'utf-8'
    );
    assert.ok(withdrawApiSrc.includes('validateInvestorProfitWithdrawal'), 'withdrawals API must validate profit cap server-side');

    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/page.tsx'), 'utf-8');
    assert.ok(pageSrc.includes('computeInvestorProfitsBreakdown'), 'page.tsx must compute profits via unified helper');

    const investorsViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/views/InvestorsView.tsx'),
      'utf-8'
    );
    assert.ok(investorsViewSrc.includes('validateInvestorProfitWithdrawal'), 'InvestorsView must enforce profit withdrawal validation');
    assert.ok(
      investorsViewSrc.includes('(formData.companySharePercent * formData.referrerSharePercent) / 100'),
      'InvestorsView add modal must use server company-share referral formula'
    );
    assert.ok(
      investorsViewSrc.includes('(editFormData.companySharePercent * editFormData.referrerSharePercent) / 100'),
      'InvestorsView edit modal must use server company-share referral formula'
    );

    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/InvestorPortfolioHeader.tsx'),
      'utf-8'
    );
    assert.ok(headerSrc.includes('totalReferralCommissionsEarned'), 'InvestorPortfolioHeader must disclose referral commissions');
    assert.ok(headerSrc.includes('totalProfitsWithdrawn'), 'InvestorPortfolioHeader must disclose withdrawn profits');
  });
});
