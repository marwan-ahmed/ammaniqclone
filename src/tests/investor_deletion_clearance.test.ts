import test from 'node:test';
import assert from 'node:assert';
import { SimulationStore } from '@/services/simulation';
import { Investor, Wallet, InstallmentContract, InventoryItem } from '@/types/finance';

const makeInvestor = (overrides: Partial<Investor> & { id: string; name: string; walletId: string }): Investor => ({
  phone: '07700000000',
  totalCapitalDeposited: 5000000,
  activeInvestmentsAmount: 0,
  availableLiquidity: 0,
  totalProfitsEarned: 0,
  totalLossesIncurred: 0,
  createdAt: '2026-01-01',
  contract: {
    id: `ic-${overrides.id}`,
    investorId: overrides.id,
    investorSharePercent: 60,
    companySharePercent: 40,
    lossSharingPolicy: 'SHARED',
    contractDate: '2026-01-01',
  },
  ...overrides,
});

const makeWallet = (overrides: Partial<Wallet> & { id: string; ownerId: string; ownerName: string }): Wallet => ({
  ownerType: 'INVESTOR',
  balance: 0,
  totalAssetsValuation: 0,
  totalDebtsValuation: 0,
  currency: 'IQD',
  updatedAt: '2026-01-01',
  ...overrides,
});

test('Investor Deletion & Financial Liabilities Clearance Audit Suite', async (t) => {
  await t.test('blocks deletion when investor has active installment contracts', () => {
    const store = new SimulationStore();

    const testInv = makeInvestor({
      id: 'inv-test-contracts',
      name: 'مستثمر لديه عقود نشطة',
      phone: '07700000001',
      totalCapitalDeposited: 5000000,
      walletId: 'w-test-contracts',
      availableLiquidity: 0,
    });

    const testWallet = makeWallet({
      id: 'w-test-contracts',
      ownerId: 'inv-test-contracts',
      ownerName: testInv.name,
      balance: 0,
    });

    const activeContract: InstallmentContract = {
      id: 'cnt-1',
      contractNumber: 'CNT-901',
      borrowerId: 'b-1',
      borrowerName: 'زبون تجريبي',
      investorId: 'inv-test-contracts',
      investorName: testInv.name,
      inventoryItemId: 'item-1',
      inventoryItemName: 'هاتف ذكي',
      itemCostPriceIQD: 800000,
      profitMarginIQD: 200000,
      totalSalePriceIQD: 1000000,
      financedAmountIQD: 800000,
      downPaymentIQD: 200000,
      monthlyInstallmentIQD: 100000,
      monthsCount: 8,
      startDate: '2026-01-10',
      endDate: '2026-09-10',
      status: 'ACTIVE',
      schedules: [
        {
          id: 'sch-1',
          contractId: 'cnt-1',
          installmentNumber: 1,
          dueDate: '2026-02-10',
          amountIQD: 100000,
          principalAmountIQD: 80000,
          profitAmountIQD: 20000,
          investorProfitShareIQD: 12000,
          companyProfitShareIQD: 8000,
          status: 'PENDING',
        }
      ]
    };

    store.investors.push(testInv);
    store.wallets.push(testWallet);
    store.contracts.push(activeContract);

    const audit = store.checkInvestorLiabilities('inv-test-contracts');
    assert.strictEqual(audit.canDelete, false);
    assert.strictEqual(audit.activeContractsCount, 1);
    assert.ok(audit.reasons.some((r) => r.includes('عقود تقسيط جارية')));

    // Attempt delete with correct passcode should be blocked by liabilities
    const deleteRes = store.deleteInvestor('inv-test-contracts', '2026');
    assert.strictEqual(deleteRes.success, false);
    assert.ok(deleteRes.message.includes('لا يمكن حذف المستثمر'));
  });

  await t.test('blocks deletion when investor wallet has unsettled liquidity (balance > 0)', () => {
    const store = new SimulationStore();

    const testInv = makeInvestor({
      id: 'inv-test-liquidity',
      name: 'مستثمر لديه سيولة بالصندوق',
      phone: '07700000002',
      totalCapitalDeposited: 10000000,
      walletId: 'w-test-liquidity',
      availableLiquidity: 4500000
    });

    const testWallet = makeWallet({
      id: 'w-test-liquidity',
      ownerId: 'inv-test-liquidity',
      ownerName: testInv.name,
      balance: 4500000,
    });

    store.investors.push(testInv);
    store.wallets.push(testWallet);

    const audit = store.checkInvestorLiabilities('inv-test-liquidity');
    assert.strictEqual(audit.canDelete, false);
    assert.strictEqual(audit.walletBalanceIQD, 4500000);
    assert.ok(audit.reasons.some((r) => r.includes('سيولة نقدية متبقية بالصندوق')));

    const deleteRes = store.deleteInvestor('inv-test-liquidity', '2026');
    assert.strictEqual(deleteRes.success, false);
  });

  await t.test('blocks deletion when investor owns remaining inventory items in stock', () => {
    const store = new SimulationStore();

    const testInv = makeInvestor({
      id: 'inv-test-inventory',
      name: 'مستثمر لديه بضاعة بالمخزن',
      phone: '07700000003',
      totalCapitalDeposited: 3000000,
      walletId: 'w-test-inventory',
      availableLiquidity: 0
    });

    const testWallet = makeWallet({
      id: 'w-test-inventory',
      ownerId: 'inv-test-inventory',
      ownerName: testInv.name,
      balance: 0,
    });

    const item: InventoryItem = {
      id: 'inv-item-1',
      sku: 'SKU-5501',
      name: 'تلفزيون 55 بوصة',
      category: 'أجهزة منزلية',
      quantity: 3,
      unitCostIQD: 500000,
      totalCostIQD: 1500000,
      targetSellingPriceIQD: 650000,
      purchaseInvoiceId: '1',
      purchaseDate: '2026-01-05',
      status: 'IN_STOCK',
      investorId: 'inv-test-inventory',
      investorName: testInv.name
    };

    store.investors.push(testInv);
    store.wallets.push(testWallet);
    store.inventory.push(item);

    const audit = store.checkInvestorLiabilities('inv-test-inventory');
    assert.strictEqual(audit.canDelete, false);
    assert.strictEqual(audit.totalInventoryUnits, 3);
    assert.ok(audit.reasons.some((r) => r.includes('بضائع مسجلة باسم المستثمر')));

    const deleteRes = store.deleteInvestor('inv-test-inventory', '2026');
    assert.strictEqual(deleteRes.success, false);
  });

  await t.test('allows deletion when investor is 100% free of liabilities, enforces custom passcode, and restores cleanly from trash', () => {
    const store = new SimulationStore();

    const cleanInv = makeInvestor({
      id: 'inv-clean-1',
      name: 'مستثمر بريء الذمة تماماً',
      phone: '07700000004',
      totalCapitalDeposited: 2000000,
      walletId: 'w-clean-1',
      availableLiquidity: 0
    });

    const cleanWallet = makeWallet({
      id: 'w-clean-1',
      ownerId: 'inv-clean-1',
      ownerName: cleanInv.name,
      balance: 0,
    });

    store.investors.push(cleanInv);
    store.wallets.push(cleanWallet);

    // 1. Audit must confirm canDelete === true
    const audit = store.checkInvestorLiabilities('inv-clean-1');
    assert.strictEqual(audit.canDelete, true);
    assert.strictEqual(audit.reasons.length, 0);
    assert.strictEqual(audit.activeContractsCount, 0);
    assert.strictEqual(audit.walletBalanceIQD, 0);
    assert.strictEqual(audit.totalInventoryUnits, 0);

    // 2. Rejects incorrect passcode
    const wrongPassRes = store.deleteInvestor('inv-clean-1', '0000');
    assert.strictEqual(wrongPassRes.success, false);
    assert.ok(wrongPassRes.message.includes('كلمة مرور الحذف غير صحيحة'));

    // 3. Rejects empty passcode
    const emptyPassRes = store.deleteInvestor('inv-clean-1', '');
    assert.strictEqual(emptyPassRes.success, false);

    // 4. Changing both passcodes invalidates default '2026' (no hardcoded backdoor)
    store.setAdminPasscode('998877');
    store.setResetPasscode('998877');
    const oldDefaultRes = store.deleteInvestor('inv-clean-1', '2026');
    assert.strictEqual(oldDefaultRes.success, false, 'Old default 2026 must NOT bypass customized passcode');

    // 5. Accepts custom passcode
    const successRes = store.deleteInvestor('inv-clean-1', '998877');
    assert.strictEqual(successRes.success, true);
    assert.ok(successRes.message.includes('سلة المهملات'));

    // Verify investor & wallet removed from active lists
    assert.strictEqual(store.investors.some((i) => i.id === 'inv-clean-1'), false);
    assert.strictEqual(store.wallets.some((w) => w.id === 'w-clean-1'), false);

    // Verify snapshot stored in trashItems
    const trash = store.trashItems.find((tr) => tr.entityId === 'inv-clean-1');
    assert.ok(trash);
    assert.strictEqual(trash.entityType, 'INVESTOR');
    assert.strictEqual(trash.title, 'مستثمر بريء الذمة تماماً');

    // 6. Restoring deleted investor from trash unwraps investor AND restores wallet cleanly
    const restoreRes = store.restoreFromTrash(trash.id);
    assert.strictEqual(restoreRes.success, true);
    const restoredInv = store.investors.find((i) => i.id === 'inv-clean-1');
    assert.ok(restoredInv, 'Restored investor must exist with valid id (not wrapper object)');
    assert.strictEqual(restoredInv.name, 'مستثمر بريء الذمة تماماً');
    assert.strictEqual(restoredInv.totalCapitalDeposited, 2000000);
    assert.strictEqual(store.wallets.some((w) => w.id === 'w-clean-1'), true, 'Restored investor wallet must also be restored');
  });

  await t.test('returns error when trying to check or delete non-existent investor', () => {
    const store = new SimulationStore();
    const audit = store.checkInvestorLiabilities('non-existent-id');
    assert.strictEqual(audit.canDelete, false);

    const res = store.deleteInvestor('non-existent-id', '2026');
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.message, 'المستثمر غير موجود');
  });
});
