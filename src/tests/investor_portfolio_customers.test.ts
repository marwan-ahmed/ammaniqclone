import test from 'node:test';
import assert from 'node:assert';
import { aggregateInvestorPortfolioCustomers } from '@/utils/investorPortfolioCustomers';
import { InstallmentContract } from '@/types/finance';

const mockContracts: InstallmentContract[] = [
  {
    id: 'c-1',
    contractNumber: 'CNT-101',
    borrowerId: 'b-1',
    borrowerName: 'علي حسن السامرائي',
    investorId: 'inv-marwan',
    investorName: 'مروان',
    inventoryItemId: 'item-1',
    inventoryItemName: 'آيفون 16 برو',
    itemCostPriceIQD: 2000000,
    profitMarginIQD: 500000,
    totalSalePriceIQD: 2500000,
    downPaymentIQD: 500000,
    financedAmountIQD: 2000000,
    monthlyInstallmentIQD: 200000,
    monthsCount: 10,
    startDate: '2026-02-01',
    endDate: '2026-12-01',
    schedules: [],
    status: 'ACTIVE'
  },
  {
    id: 'c-2',
    contractNumber: 'CNT-102',
    borrowerId: 'b-2',
    borrowerName: 'محمد أحمد الجبوري',
    investorId: 'inv-marwan',
    investorName: 'مروان',
    inventoryItemId: 'item-2',
    inventoryItemName: 'شاشة سامسونج 65 بوصة',
    itemCostPriceIQD: 1500000,
    profitMarginIQD: 300000,
    totalSalePriceIQD: 1800000,
    downPaymentIQD: 300000,
    financedAmountIQD: 1500000,
    monthlyInstallmentIQD: 150000,
    monthsCount: 10,
    startDate: '2026-03-15',
    endDate: '2027-01-15',
    schedules: [],
    status: 'ACTIVE'
  },
  {
    id: 'c-3',
    contractNumber: 'CNT-103',
    borrowerId: 'b-1', // Same borrower: علي حسن السامرائي
    borrowerName: 'علي حسن السامرائي',
    investorId: 'inv-marwan',
    investorName: 'مروان',
    inventoryItemId: 'item-3',
    inventoryItemName: 'سماعات آبل إيربودز',
    itemCostPriceIQD: 400000,
    profitMarginIQD: 100000,
    totalSalePriceIQD: 500000,
    downPaymentIQD: 100000,
    financedAmountIQD: 400000,
    monthlyInstallmentIQD: 100000,
    monthsCount: 4,
    startDate: '2026-04-10',
    endDate: '2026-08-10',
    schedules: [],
    status: 'ACTIVE'
  },
  {
    id: 'c-4',
    contractNumber: 'CNT-201',
    borrowerId: 'b-3',
    borrowerName: 'خالد عبد الله العبيدي',
    investorId: 'inv-other', // Different investor
    investorName: 'مستثمر آخر',
    inventoryItemId: 'item-1',
    inventoryItemName: 'آيفون 16 برو',
    itemCostPriceIQD: 2000000,
    profitMarginIQD: 500000,
    totalSalePriceIQD: 2500000,
    downPaymentIQD: 500000,
    financedAmountIQD: 2000000,
    monthlyInstallmentIQD: 200000,
    monthsCount: 10,
    startDate: '2026-02-15',
    endDate: '2026-12-15',
    schedules: [],
    status: 'ACTIVE'
  }
];

test('Investor Portfolio Customers Aggregation Suite', async (t) => {
  await t.test('filters contracts by specific investor and aggregates multiple contracts for one customer', () => {
    const rows = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan');
    // Only Ali and Mohammed belong to inv-marwan
    assert.strictEqual(rows.length, 2);

    const ali = rows.find((r) => r.borrowerId === 'b-1');
    assert.ok(ali);
    assert.strictEqual(ali.borrowerName, 'علي حسن السامرائي');
    assert.strictEqual(ali.totalAmount, 3000000); // 2,500,000 + 500,000
    assert.strictEqual(ali.contractsCount, 2);
    assert.ok(ali.itemsSummary.includes('آيفون 16 برو'));
    assert.ok(ali.itemsSummary.includes('سماعات آبل إيربودز'));

    const mohammed = rows.find((r) => r.borrowerId === 'b-2');
    assert.ok(mohammed);
    assert.strictEqual(mohammed.totalAmount, 1800000);
    assert.strictEqual(mohammed.contractsCount, 1);
  });

  await t.test('includes all investors when investorId is ALL or undefined', () => {
    const rowsAll = aggregateInvestorPortfolioCustomers(mockContracts, 'ALL');
    assert.strictEqual(rowsAll.length, 3); // Ali, Mohammed, Khalid

    const rowsUndefined = aggregateInvestorPortfolioCustomers(mockContracts);
    assert.strictEqual(rowsUndefined.length, 3);
  });

  await t.test('filters by date range correctly', () => {
    // Only contracts between 2026-03-01 and 2026-03-31
    const rows = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan', {
      startDate: '2026-03-01',
      endDate: '2026-03-31'
    });
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].borrowerName, 'محمد أحمد الجبوري');
  });

  await t.test('searches by customer name, product item, and contract number', () => {
    // Search customer name
    const searchByName = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan', {
      searchQuery: 'علي'
    });
    assert.strictEqual(searchByName.length, 1);
    assert.strictEqual(searchByName[0].borrowerId, 'b-1');

    // Search item name
    const searchByItem = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan', {
      searchQuery: 'سامسونج'
    });
    assert.strictEqual(searchByItem.length, 1);
    assert.strictEqual(searchByItem[0].borrowerName, 'محمد أحمد الجبوري');

    // Search contract number
    const searchByContract = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan', {
      searchQuery: 'CNT-103'
    });
    assert.strictEqual(searchByContract.length, 1);
    assert.strictEqual(searchByContract[0].borrowerId, 'b-1');
  });

  await t.test('sorts by amount descending and ascending', () => {
    const desc = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan', {
      sortBy: 'amount',
      sortDir: 'desc'
    });
    assert.strictEqual(desc[0].totalAmount, 3000000); // Ali
    assert.strictEqual(desc[1].totalAmount, 1800000); // Mohammed

    const asc = aggregateInvestorPortfolioCustomers(mockContracts, 'inv-marwan', {
      sortBy: 'amount',
      sortDir: 'asc'
    });
    assert.strictEqual(asc[0].totalAmount, 1800000); // Mohammed
    assert.strictEqual(asc[1].totalAmount, 3000000); // Ali
  });

  await t.test('sorts by customer name alphabetically', () => {
    const nameAsc = aggregateInvestorPortfolioCustomers(mockContracts, 'ALL', {
      sortBy: 'name',
      sortDir: 'asc'
    });
    // In Arabic: خالد (Kh), علي (A), محمد (M)
    assert.strictEqual(nameAsc[0].borrowerName, 'خالد عبد الله العبيدي');
    assert.strictEqual(nameAsc[1].borrowerName, 'علي حسن السامرائي');
    assert.strictEqual(nameAsc[2].borrowerName, 'محمد أحمد الجبوري');

    const nameDesc = aggregateInvestorPortfolioCustomers(mockContracts, 'ALL', {
      sortBy: 'name',
      sortDir: 'desc'
    });
    assert.strictEqual(nameDesc[0].borrowerName, 'محمد أحمد الجبوري');
    assert.strictEqual(nameDesc[1].borrowerName, 'علي حسن السامرائي');
    assert.strictEqual(nameDesc[2].borrowerName, 'خالد عبد الله العبيدي');
  });

  await t.test('gracefully handles empty list and undefined inputs', () => {
    assert.deepStrictEqual(aggregateInvestorPortfolioCustomers([]), []);
    assert.deepStrictEqual(aggregateInvestorPortfolioCustomers(undefined), []);
  });
});
