import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  enrichInvestorContracts,
  filterEnrichedInvestorContracts,
  filterInvestorInventoryItems,
  filterInvestorWithdrawals,
  isInventoryItemInStock,
  summarizeInvestorContractCounts,
  summarizeInvestorInventoryCounts,
} from '../utils/investorPortfolioDetails';
import { InstallmentContract, InstallmentScheduleItem, InventoryItem, LedgerTransaction } from '../types/finance';

const makeSched = (overrides: Partial<InstallmentScheduleItem>): InstallmentScheduleItem => ({
  id: overrides.id || 's-1',
  contractId: overrides.contractId || 'c-1',
  installmentNumber: overrides.installmentNumber ?? 1,
  dueDate: overrides.dueDate || '2026-12-20',
  amountIQD: overrides.amountIQD ?? 500000,
  principalAmountIQD: overrides.principalAmountIQD ?? 350000,
  profitAmountIQD: overrides.profitAmountIQD ?? 150000,
  investorProfitShareIQD: overrides.investorProfitShareIQD ?? 90000,
  companyProfitShareIQD: overrides.companyProfitShareIQD ?? 60000,
  referrerProfitShareIQD: overrides.referrerProfitShareIQD ?? 0,
  status: overrides.status || 'PENDING',
});

const makeContract = (overrides: Partial<InstallmentContract>): InstallmentContract => ({
  id: overrides.id || 'c-1',
  contractNumber: overrides.contractNumber || '1',
  borrowerId: overrides.borrowerId || 'b-1',
  borrowerName: overrides.borrowerName || 'أحمد محمد',
  investorId: overrides.investorId || 'inv-1',
  investorName: overrides.investorName || 'الأستاذ زهير',
  inventoryItemId: overrides.inventoryItemId || 'item-1',
  inventoryItemName: overrides.inventoryItemName || 'بضاعة 20',
  itemCostPriceIQD: overrides.itemCostPriceIQD ?? 1000000,
  totalSalePriceIQD: overrides.totalSalePriceIQD ?? 1500000,
  profitMarginIQD: overrides.profitMarginIQD ?? 500000,
  downPaymentIQD: overrides.downPaymentIQD ?? 0,
  financedAmountIQD: overrides.financedAmountIQD ?? 1500000,
  monthlyInstallmentIQD: overrides.monthlyInstallmentIQD ?? 500000,
  monthsCount: overrides.monthsCount ?? 3,
  startDate: overrides.startDate || '2026-08-01',
  endDate: overrides.endDate || '2026-11-01',
  status: overrides.status || 'ACTIVE',
  schedules: overrides.schedules || [],
});

const makeItem = (overrides: Partial<InventoryItem>): InventoryItem => ({
  id: overrides.id || 'item-1',
  sku: overrides.sku || 'SKU-01',
  name: overrides.name || 'بضاعة 20',
  category: overrides.category || 'مواد عامة',
  investorId: overrides.investorId || 'inv-1',
  investorName: overrides.investorName || 'الأستاذ زهير',
  quantity: overrides.quantity ?? 1,
  unitCostIQD: overrides.unitCostIQD ?? 1000000,
  totalCostIQD: overrides.totalCostIQD ?? 1000000,
  targetSellingPriceIQD: overrides.targetSellingPriceIQD ?? 1300000,
  purchaseInvoiceId: overrides.purchaseInvoiceId || 'inv-p-1',
  status: overrides.status || 'IN_STOCK',
  purchaseDate: overrides.purchaseDate || '2026-08-01',
});

const makeWithdrawal = (overrides: Partial<LedgerTransaction>): LedgerTransaction => ({
  id: overrides.id || 'w-1',
  referenceNo: overrides.referenceNo || 'W-101',
  date: overrides.date || '2026-11-25',
  type: overrides.type || 'INVESTOR_WITHDRAWAL',
  fromWalletId: overrides.fromWalletId || 'wallet-inv-1',
  fromWalletName: overrides.fromWalletName || 'صندوق المستثمر',
  toWalletId: overrides.toWalletId || 'external',
  toWalletName: overrides.toWalletName || 'سحب نقدي',
  amountIQD: overrides.amountIQD ?? 500000,
  description: overrides.description || 'سحب أرباح نقدي',
});

describe('Individual Portfolio Details Redesign Suite', () => {
  it('computes dynamic ACTIVE, OVERDUE, and COMPLETED contract statuses, progress, and investor remaining share', () => {
    const refDate = new Date('2026-12-03T12:00:00Z');
    const contracts: InstallmentContract[] = [
      makeContract({
        id: 'c-active',
        contractNumber: '1',
        borrowerName: 'زبون نشط',
        totalSalePriceIQD: 1000000,
        downPaymentIQD: 0,
        schedules: [
          makeSched({ id: 's1', contractId: 'c-active', dueDate: '2026-11-01', amountIQD: 500000, status: 'PAID' }),
          makeSched({ id: 's2', contractId: 'c-active', dueDate: '2027-01-01', amountIQD: 500000, principalAmountIQD: 350000, investorProfitShareIQD: 90000, status: 'PENDING' }),
        ],
      }),
      makeContract({
        id: 'c-overdue',
        contractNumber: '2',
        borrowerName: 'زبون متأخر',
        totalSalePriceIQD: 1000000,
        schedules: [
          makeSched({ id: 's3', contractId: 'c-overdue', dueDate: '2026-10-01', amountIQD: 500000, principalAmountIQD: 400000, investorProfitShareIQD: 60000, status: 'PENDING' }),
          makeSched({ id: 's4', contractId: 'c-overdue', dueDate: '2027-01-01', amountIQD: 500000, principalAmountIQD: 400000, investorProfitShareIQD: 60000, status: 'PENDING' }),
        ],
      }),
      makeContract({
        id: 'c-done',
        contractNumber: '3',
        borrowerName: 'زبون مسدد',
        status: 'ACTIVE', // even if raw status lags, all schedules PAID => COMPLETED
        totalSalePriceIQD: 500000,
        schedules: [
          makeSched({ id: 's5', contractId: 'c-done', dueDate: '2026-09-01', amountIQD: 500000, status: 'PAID' }),
        ],
      }),
    ];

    const enriched = enrichInvestorContracts(contracts, refDate);
    const counts = summarizeInvestorContractCounts(enriched);
    assert.deepEqual(counts, { ALL: 3, ACTIVE: 1, OVERDUE: 1, COMPLETED: 1 });

    const activeEntry = enriched.find((e) => e.contract.id === 'c-active')!;
    assert.equal(activeEntry.computedStatus, 'ACTIVE');
    assert.equal(activeEntry.paidAmountIQD, 500000);
    assert.equal(activeEntry.remainingTotalIQD, 500000);
    assert.equal(activeEntry.investorRemainingIQD, 440000);
    assert.equal(activeEntry.progressPercent, 50);

    const overdueEntry = enriched.find((e) => e.contract.id === 'c-overdue')!;
    assert.equal(overdueEntry.computedStatus, 'OVERDUE');
    assert.equal(overdueEntry.overdueInstallmentsCount, 1);

    const doneEntry = enriched.find((e) => e.contract.id === 'c-done')!;
    assert.equal(doneEntry.computedStatus, 'COMPLETED');
    assert.equal(doneEntry.remainingTotalIQD, 0);
    assert.equal(doneEntry.investorRemainingIQD, 0);
    assert.equal(doneEntry.progressPercent, 100);

    const onlyOverdue = filterEnrichedInvestorContracts(enriched, {
      statusFilter: 'OVERDUE',
      searchQuery: 'متأخر',
    });
    assert.equal(onlyOverdue.length, 1);
    assert.equal(onlyOverdue[0].contract.id, 'c-overdue');
  });

  it('classifies and filters inventory items (IN_STOCK vs FINANCED) and withdrawals accurately', () => {
    const items: InventoryItem[] = [
      makeItem({ id: 'i1', name: 'مولدة', sku: 'GEN-1', quantity: 2, totalCostIQD: 2000000, status: 'IN_STOCK' }),
      makeItem({ id: 'i2', name: 'بضاعة 20', sku: 'B-20', quantity: 0, totalCostIQD: 0, status: 'FULLY_FINANCED' }),
    ];

    assert.equal(isInventoryItemInStock(items[0]), true);
    assert.equal(isInventoryItemInStock(items[1]), false);
    assert.deepEqual(summarizeInvestorInventoryCounts(items), { ALL: 2, IN_STOCK: 1, FINANCED: 1 });

    const inStock = filterInvestorInventoryItems(items, { stockFilter: 'IN_STOCK', searchQuery: 'GEN' });
    assert.equal(inStock.length, 1);
    assert.equal(inStock[0].id, 'i1');

    const withdrawals = [
      makeWithdrawal({ id: 'w1', referenceNo: 'W-10', description: 'سحب أرباح شهر 11' }),
      makeWithdrawal({ id: 'w2', referenceNo: 'W-11', description: 'سحب رأس مال' }),
    ];
    const filteredW = filterInvestorWithdrawals(withdrawals, 'رأس مال');
    assert.equal(filteredW.length, 1);
    assert.equal(filteredW[0].id, 'w2');
  });

  it('verifies InvestorsView integrates full-width portfolio components without breaking existing logic', () => {
    const viewSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/views/InvestorsView.tsx'), 'utf8');
    const tabsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/common/InvestorPortfolioTabs.tsx'), 'utf8');
    const headerSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/common/InvestorPortfolioHeader.tsx'), 'utf8');

    assert.ok(viewSrc.includes('<InvestorPortfolioHeader'));
    assert.ok(viewSrc.includes('<InvestorPortfolioTabs'));
    assert.ok(viewSrc.includes('selectedInvestorRemainingDebts.investorRemainingIQD'));
    assert.ok(tabsSrc.includes('useState<number>(25)'));
    assert.ok(tabsSrc.includes('CompanyFundPaginationBar'));
    assert.ok(headerSrc.includes('InvestorSelectorBar'));
    assert.ok(headerSrc.includes('size="sm"'));
    // Guard against HTML hydration error: clickable KPI cards containing PrivacyMaskedAmount must not use <button>
    assert.ok(!/<button[\s\S]*?<PrivacyMaskedAmount/.test(headerSrc.replace(/<\/button>/g, '__END_BTN__').split('__END_BTN__').filter((chunk) => chunk.includes('<button')).join('\n')));
    assert.ok(headerSrc.includes('role="button"'));
  });
});
