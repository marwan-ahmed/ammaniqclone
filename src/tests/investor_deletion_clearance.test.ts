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

  await t.test('blocks deletion when investor has active unpaid direct debts', () => {
    const store = new SimulationStore();
    const testInv = makeInvestor({
      id: 'inv-active-dd',
      name: 'مستثمر لديه دين مباشر نشط',
      walletId: 'w-active-dd',
    });
    const testWallet = makeWallet({
      id: 'w-active-dd',
      ownerId: 'inv-active-dd',
      ownerName: testInv.name,
      balance: 0,
    });
    store.investors.push(testInv);
    store.wallets.push(testWallet);
    store.directDebts.push({
      id: 'dd-active-1',
      contractNumber: 'DD-1',
      borrowerId: 'b-dd-1',
      borrowerName: 'زبون دين مباشر',
      investorId: 'inv-active-dd',
      investorName: testInv.name,
      inventoryItemId: 'none',
      inventoryItemName: 'دين نقدي',
      itemCostPriceIQD: 1000000,
      profitMarginIQD: 0,
      totalSalePriceIQD: 1000000,
      financedAmountIQD: 1000000,
      downPaymentIQD: 0,
      monthlyInstallmentIQD: 500000,
      monthsCount: 2,
      startDate: '2026-01-01',
      endDate: '2026-03-01',
      status: 'ACTIVE',
      schedules: [
        {
          id: 'dd-sch-1',
          contractId: 'dd-active-1',
          installmentNumber: 1,
          dueDate: '2026-02-01',
          amountIQD: 500000,
          principalAmountIQD: 500000,
          profitAmountIQD: 0,
          investorProfitShareIQD: 0,
          companyProfitShareIQD: 0,
          status: 'PENDING',
        },
      ],
    });

    const audit = store.checkInvestorLiabilities('inv-active-dd');
    assert.strictEqual(audit.canDelete, false);
    assert.strictEqual(audit.activeDirectDebtsCount, 1);
    assert.ok(audit.reasons.some((r) => r.includes('ديون مباشرة جارية')));

    const deleteRes = store.deleteInvestor('inv-active-dd', '2026');
    assert.strictEqual(deleteRes.success, false);
  });

  await t.test('auto-deletes completed contracts, completed direct debts, and ledger transactions when investor has 0 active obligations', () => {
    const store = new SimulationStore();

    const targetInv = makeInvestor({
      id: 'inv-settled-1',
      name: 'اسعد خليل',
      phone: '0',
      walletId: 'w-settled-1',
      totalCapitalDeposited: 10000000,
    });
    const targetWallet = makeWallet({
      id: 'w-settled-1',
      ownerId: 'inv-settled-1',
      ownerName: 'اسعد خليل',
      balance: 0,
    });

    const otherInv = makeInvestor({
      id: 'inv-other-1',
      name: 'مستثمر آخر',
      walletId: 'w-other-1',
    });
    const otherWallet = makeWallet({
      id: 'w-other-1',
      ownerId: 'inv-other-1',
      ownerName: 'مستثمر آخر',
      balance: 1000000,
    });

    const completedContract: InstallmentContract = {
      id: 'cnt-completed-10',
      contractNumber: '10',
      borrowerId: 'b-mn',
      borrowerName: 'م ن',
      investorId: 'inv-settled-1',
      investorName: 'اسعد خليل',
      inventoryItemId: 'item-sold-1',
      inventoryItemName: 'بضاعة ممولة',
      itemCostPriceIQD: 10000000,
      profitMarginIQD: 5000000,
      totalSalePriceIQD: 15000000,
      financedAmountIQD: 15000000,
      downPaymentIQD: 0,
      monthlyInstallmentIQD: 1250000,
      monthsCount: 1,
      startDate: '2026-01-01',
      endDate: '2026-02-01',
      status: 'COMPLETED',
      schedules: [
        {
          id: 'sch-paid-10',
          contractId: 'cnt-completed-10',
          installmentNumber: 1,
          dueDate: '2026-02-01',
          amountIQD: 15000000,
          principalAmountIQD: 10000000,
          profitAmountIQD: 5000000,
          investorProfitShareIQD: 3000000,
          companyProfitShareIQD: 2000000,
          status: 'PAID',
          paidDate: '2026-02-01',
        },
      ],
    };

    store.investors.push(targetInv, otherInv);
    store.wallets.push(targetWallet, otherWallet);
    store.contracts.push(completedContract);
    store.transactions.push(
      {
        id: 'tx-target-deposit',
        referenceNo: 'DEP-1',
        date: '2026-01-01',
        type: 'DEPOSIT',
        fromWalletId: 'w-settled-1',
        fromWalletName: 'اسعد خليل',
        toWalletId: 'w-settled-1',
        toWalletName: 'اسعد خليل',
        investorId: 'inv-settled-1',
        amountIQD: 10000000,
        description: 'إيداع رأس مال',
      },
      {
        id: 'tx-target-payment',
        referenceNo: 'PAY-10',
        date: '2026-02-01',
        type: 'PAYMENT_RECEIVED',
        fromWalletId: 'external',
        fromWalletName: 'م ن',
        toWalletId: 'w-settled-1',
        toWalletName: 'اسعد خليل',
        investorId: 'inv-settled-1',
        amountIQD: 15000000,
        description: 'تحصيل قسط',
      },
      {
        id: 'tx-other-investor',
        referenceNo: 'DEP-2',
        date: '2026-01-02',
        type: 'DEPOSIT',
        fromWalletId: 'w-other-1',
        fromWalletName: 'مستثمر آخر',
        toWalletId: 'w-other-1',
        toWalletName: 'مستثمر آخر',
        investorId: 'inv-other-1',
        amountIQD: 1000000,
        description: 'إيداع مستثمر آخر',
      }
    );

    const audit = store.checkInvestorLiabilities('inv-settled-1');
    assert.strictEqual(audit.canDelete, true);
    assert.strictEqual(audit.activeContractsCount, 0);
    assert.strictEqual(audit.completedContractsCount, 1);
    assert.strictEqual(audit.relatedTransactionsCount, 2);

    const deleteRes = store.deleteInvestor('inv-settled-1', '2026');
    assert.strictEqual(deleteRes.success, true);

    // Target investor, wallet, completed contract, and target transactions are removed
    assert.strictEqual(store.investors.some((i) => i.id === 'inv-settled-1'), false);
    assert.strictEqual(store.wallets.some((w) => w.id === 'w-settled-1'), false);
    assert.strictEqual(store.contracts.some((c) => c.id === 'cnt-completed-10'), false);
    assert.strictEqual(store.transactions.some((tx) => tx.id === 'tx-target-deposit'), false);
    assert.strictEqual(store.transactions.some((tx) => tx.id === 'tx-target-payment'), false);

    // Other investor's data MUST remain completely untouched
    assert.strictEqual(store.investors.some((i) => i.id === 'inv-other-1'), true);
    assert.strictEqual(store.transactions.some((tx) => tx.id === 'tx-other-investor'), true);

    // Trash snapshot preserves completed contracts & transactions and restores cleanly
    const trash = store.trashItems.find((tr) => tr.entityId === 'inv-settled-1');
    assert.ok(trash);
    const restoreRes = store.restoreFromTrash(trash.id);
    assert.strictEqual(restoreRes.success, true);
    assert.strictEqual(store.investors.some((i) => i.id === 'inv-settled-1'), true);
    assert.strictEqual(store.contracts.some((c) => c.id === 'cnt-completed-10'), true);
    assert.strictEqual(store.transactions.some((tx) => tx.id === 'tx-target-deposit'), true);
  });

  await t.test('deleteCompletedContract allows only settled contracts with valid passcode and does NOT re-add sold inventory', () => {
    const store = new SimulationStore();
    store.setAdminPasscode('7788');
    store.setResetPasscode('7788');

    const soldItem: InventoryItem = {
      id: 'item-sold-0',
      sku: 'SKU-SOLD',
      name: 'جهاز مباع بالكامل',
      category: 'أجهزة',
      quantity: 0,
      unitCostIQD: 1000000,
      totalCostIQD: 0,
      targetSellingPriceIQD: 1300000,
      purchaseInvoiceId: '1',
      purchaseDate: '2026-01-01',
      status: 'FULLY_FINANCED',
      investorId: 'inv-1',
      investorName: 'مستثمر',
    };
    store.inventory.push(soldItem);

    const activeContract: InstallmentContract = {
      id: 'cnt-active-guard',
      contractNumber: '20',
      borrowerId: 'b-1',
      borrowerName: 'زبون نشط',
      investorId: 'inv-1',
      investorName: 'مستثمر',
      inventoryItemId: soldItem.id,
      inventoryItemName: soldItem.name,
      itemCostPriceIQD: 1000000,
      profitMarginIQD: 300000,
      totalSalePriceIQD: 1300000,
      financedAmountIQD: 1300000,
      downPaymentIQD: 0,
      monthlyInstallmentIQD: 650000,
      monthsCount: 2,
      startDate: '2026-01-01',
      endDate: '2026-03-01',
      status: 'ACTIVE',
      schedules: [
        {
          id: 'sch-a-1',
          contractId: 'cnt-active-guard',
          installmentNumber: 1,
          dueDate: '2026-02-01',
          amountIQD: 650000,
          principalAmountIQD: 500000,
          profitAmountIQD: 150000,
          investorProfitShareIQD: 90000,
          companyProfitShareIQD: 60000,
          status: 'PAID',
        },
        {
          id: 'sch-a-2',
          contractId: 'cnt-active-guard',
          installmentNumber: 2,
          dueDate: '2026-03-01',
          amountIQD: 650000,
          principalAmountIQD: 500000,
          profitAmountIQD: 150000,
          investorProfitShareIQD: 90000,
          companyProfitShareIQD: 60000,
          status: 'PENDING',
        },
      ],
    };

    const completedContract: InstallmentContract = {
      ...activeContract,
      id: 'cnt-done-guard',
      contractNumber: '21',
      borrowerName: 'زبون مكتمل',
      status: 'COMPLETED',
      schedules: activeContract.schedules.map((s) => ({
        ...s,
        id: `${s.id}-done`,
        contractId: 'cnt-done-guard',
        status: 'PAID',
        paidDate: '2026-02-01',
      })),
    };

    store.contracts.push(activeContract, completedContract);

    // 1. Rejects active contract even with valid passcode
    const activeRes = store.deleteCompletedContract('cnt-active-guard', '7788');
    assert.strictEqual(activeRes.success, false);
    assert.ok(activeRes.message.includes('المكتملة'));
    assert.strictEqual(store.contracts.some((c) => c.id === 'cnt-active-guard'), true);

    // 2. Rejects wrong/default passcode on completed contract
    const wrongPassRes = store.deleteCompletedContract('cnt-done-guard', '2026');
    assert.strictEqual(wrongPassRes.success, false);
    assert.strictEqual(store.contracts.some((c) => c.id === 'cnt-done-guard'), true);

    // 3. Deletes completed contract with valid passcode without restoring sold inventory
    const okRes = store.deleteCompletedContract('cnt-done-guard', '7788');
    assert.strictEqual(okRes.success, true);
    assert.strictEqual(store.contracts.some((c) => c.id === 'cnt-done-guard'), false);
    assert.strictEqual(soldItem.quantity, 0, 'Completed contract deletion must NOT re-add sold goods to inventory');
    assert.strictEqual(soldItem.status, 'FULLY_FINANCED');

    // 4. Restoring completed contract from trash preserves inventory quantity at 0
    const trash = store.trashItems.find((tr) => tr.entityId === 'cnt-done-guard');
    assert.ok(trash);
    const restoreRes = store.restoreFromTrash(trash.id);
    assert.strictEqual(restoreRes.success, true);
    assert.strictEqual(store.contracts.some((c) => c.id === 'cnt-done-guard'), true);
    assert.strictEqual(soldItem.quantity, 0);
  });
});
