import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { SimulationStore } from '@/services/simulation';
import { summarizeContractsRemainingDebts } from '@/utils/walletRemainingDebts';

test('FundsView Live Remaining Debts (Investor vs Company) Suite', async (t) => {
  await t.test('decreases live remaining debts automatically on each installment payment and separates Investor vs Company shares', () => {
    const store = new SimulationStore();
    store.contracts = [];
    store.inventory = [];
    store.investors = [];
    store.wallets = [store.companyWallet];

    const invRes = store.addInvestor({
      name: 'الأستاذ زهير',
      phone: '07701112233',
      address: 'سامراء',
      capitalAmount: 10_000_000,
      investorSharePercent: 60,
      companySharePercent: 40,
    });
    assert.strictEqual(invRes.success, true);
    const investor = invRes.investor!;

    const itemRes = store.purchaseInventory({
      name: 'بضاعة تجريبية',
      category: 'أجهزة',
      investorId: investor.id,
      quantity: 1,
      unitCostIQD: 6_000_000,
    });
    assert.strictEqual(itemRes.success, true);

    const borRes = store.addBorrower({
      name: 'أسعد',
      phone: '07709998877',
      address: 'سامراء',
      city: 'سامراء',
      guarantors: [],
    });
    assert.strictEqual(borRes.success, true);

    // Sale 8M (6M cost + 2M profit: 1.2M investor + 800k company), 0 down, 4 months (2M/month)
    const conRes = store.createContract({
      borrowerId: borRes.borrower!.id,
      inventoryItemId: itemRes.item!.id,
      totalSalePriceIQD: 8_000_000,
      downPaymentIQD: 0,
      monthsCount: 4,
    });
    assert.strictEqual(conRes.success, true);
    const contract = conRes.contract!;

    // Before any payment: full 8M remaining (7.2M investor + 800k company)
    const beforePay = summarizeContractsRemainingDebts(store.contracts, {
      investorId: investor.id,
    });
    assert.strictEqual(beforePay.totalRemainingIQD, 8_000_000);
    assert.strictEqual(beforePay.investorPrincipalIQD, 6_000_000);
    assert.strictEqual(beforePay.investorProfitIQD, 1_200_000);
    assert.strictEqual(beforePay.investorRemainingIQD, 7_200_000);
    assert.strictEqual(beforePay.companyRemainingIQD, 800_000);

    // Pay 1st installment (2M): remaining MUST drop to 6M (5.4M investor + 600k company)
    const pay1 = store.payInstallmentSchedule(contract.id, contract.schedules[0].id);
    assert.strictEqual(pay1.success, true);

    const afterPay1 = summarizeContractsRemainingDebts(store.contracts, {
      investorId: investor.id,
    });
    assert.strictEqual(afterPay1.totalRemainingIQD, 6_000_000);
    assert.strictEqual(afterPay1.investorPrincipalIQD, 4_500_000);
    assert.strictEqual(afterPay1.investorProfitIQD, 900_000);
    assert.strictEqual(afterPay1.investorRemainingIQD, 5_400_000);
    assert.strictEqual(afterPay1.companyRemainingIQD, 600_000);
    assert.strictEqual(
      afterPay1.investorRemainingIQD + afterPay1.companyRemainingIQD,
      afterPay1.totalRemainingIQD
    );

    // Pay remaining 3 installments -> must drop to 0
    for (let i = 1; i < 4; i++) {
      const p = store.payInstallmentSchedule(contract.id, contract.schedules[i].id);
      assert.strictEqual(p.success, true);
    }
    const afterFull = summarizeContractsRemainingDebts(store.contracts, {
      investorId: investor.id,
    });
    assert.strictEqual(afterFull.totalRemainingIQD, 0);
    assert.strictEqual(afterFull.investorRemainingIQD, 0);
    assert.strictEqual(afterFull.companyRemainingIQD, 0);
  });

  await t.test('attributes 100% of company-funded contract remaining debt to company wallet', () => {
    const store = new SimulationStore();
    store.contracts = [];
    store.inventory = [];
    store.investors = [];
    store.wallets = [store.companyWallet];
    store.companyWallet.balance = 10_000_000;

    const itemRes = store.purchaseInventory({
      name: 'مولدة شركة',
      category: 'مولدات',
      investorId: store.companyWallet.id,
      quantity: 1,
      unitCostIQD: 4_000_000,
    });
    assert.strictEqual(itemRes.success, true);

    const borRes = store.addBorrower({
      name: 'عميل شركة',
      phone: '07705551122',
      address: 'سامراء',
      city: 'سامراء',
      guarantors: [],
    });
    assert.strictEqual(borRes.success, true);

    const conRes = store.createContract({
      borrowerId: borRes.borrower!.id,
      inventoryItemId: itemRes.item!.id,
      totalSalePriceIQD: 5_000_000,
      downPaymentIQD: 1_000_000,
      monthsCount: 4,
    });
    assert.strictEqual(conRes.success, true);

    const portfolio = summarizeContractsRemainingDebts(store.contracts, {
      companyWalletId: store.companyWallet.id,
      knownInvestorIds: store.investors.map((i) => i.id),
    });
    assert.strictEqual(portfolio.totalRemainingIQD, 4_000_000);
    assert.strictEqual(portfolio.investorRemainingIQD, 0);
    assert.strictEqual(portfolio.companyRemainingIQD, 4_000_000);
  });

  await t.test('FundsView uses live separated remaining debts instead of static totalSalePriceIQD', () => {
    const fundsPath = path.resolve(process.cwd(), 'src/components/views/FundsView.tsx');
    const source = fs.readFileSync(fundsPath, 'utf-8');

    assert.ok(source.includes('summarizeContractsRemainingDebts'));
    assert.ok(!source.includes('c.totalSalePriceIQD'));
    assert.ok(source.includes('ذمم قيد السداد (للمستثمر):'));
    assert.ok(source.includes('ذمم قيد السداد (للشركة):'));
    assert.ok(source.includes('ذمم قيد السداد للشركة:'));
  });
});
