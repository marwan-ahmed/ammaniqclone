import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { InstallmentContract } from '@/types/finance';
import { aggregateInvestorRemainingDebts } from '@/utils/investorRemainingDebts';
import {
  buildRemainingDebtsExcelParts,
  buildRemainingDebtsPrintTableHtml,
  buildRemainingDebtsReportKpis,
} from '@/utils/investorRemainingDebtsPrint';

const mockContracts: InstallmentContract[] = [
  // 1. Asaad with Zuhair (8M sale = 6M principal + 2M profit, 50/50 split; 3 of 4 installments paid = 6M paid, 2M remaining)
  {
    id: 'c-asaad-1',
    contractNumber: 'CNT-101',
    borrowerId: 'b-asaad',
    borrowerName: 'أسعد محمد',
    investorId: 'inv-zuhair',
    investorName: 'الأستاذ زهير',
    inventoryItemId: 'item-1',
    inventoryItemName: 'مولدة كهربائية',
    itemCostPriceIQD: 6000000,
    profitMarginIQD: 2000000,
    totalSalePriceIQD: 8000000,
    downPaymentIQD: 0,
    financedAmountIQD: 8000000,
    monthlyInstallmentIQD: 2000000,
    monthsCount: 4,
    startDate: '2025-11-01', // Older than default statement startDate -> must STILL appear
    endDate: '2026-03-01',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-1',
        contractId: 'c-asaad-1',
        installmentNumber: 1,
        dueDate: '2025-12-01',
        amountIQD: 2000000,
        principalAmountIQD: 1500000,
        profitAmountIQD: 500000,
        investorProfitShareIQD: 250000,
        companyProfitShareIQD: 250000,
        paidDate: '2025-12-01',
        status: 'PAID',
      },
      {
        id: 's-2',
        contractId: 'c-asaad-1',
        installmentNumber: 2,
        dueDate: '2026-01-01',
        amountIQD: 2000000,
        principalAmountIQD: 1500000,
        profitAmountIQD: 500000,
        investorProfitShareIQD: 250000,
        companyProfitShareIQD: 250000,
        paidDate: '2026-01-01',
        status: 'PAID',
      },
      {
        id: 's-3',
        contractId: 'c-asaad-1',
        installmentNumber: 3,
        dueDate: '2026-02-01',
        amountIQD: 2000000,
        principalAmountIQD: 1500000,
        profitAmountIQD: 500000,
        investorProfitShareIQD: 250000,
        companyProfitShareIQD: 250000,
        paidDate: '2026-02-01',
        status: 'PAID',
      },
      {
        id: 's-4',
        contractId: 'c-asaad-1',
        installmentNumber: 4,
        dueDate: '2026-03-01',
        amountIQD: 2000000,
        principalAmountIQD: 1500000,
        profitAmountIQD: 500000,
        investorProfitShareIQD: 250000,
        companyProfitShareIQD: 250000,
        status: 'OVERDUE',
      },
    ],
  },
  // 2. Second contract for Asaad with Zuhair including downPayment + referrer commission
  {
    id: 'c-asaad-2',
    contractNumber: 'CNT-102',
    borrowerId: 'b-asaad',
    borrowerName: 'أسعد محمد',
    investorId: 'inv-zuhair',
    investorName: 'الأستاذ زهير',
    inventoryItemId: 'item-2',
    inventoryItemName: 'سبلت طن ونص',
    itemCostPriceIQD: 1000000,
    profitMarginIQD: 500000,
    totalSalePriceIQD: 1500000,
    downPaymentIQD: 300000,
    financedAmountIQD: 1200000,
    monthlyInstallmentIQD: 600000,
    monthsCount: 2,
    startDate: '2026-01-10',
    endDate: '2026-03-10',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-21',
        contractId: 'c-asaad-2',
        installmentNumber: 1,
        dueDate: '2026-02-10',
        amountIQD: 600000,
        principalAmountIQD: 350000,
        profitAmountIQD: 250000,
        investorProfitShareIQD: 125000,
        referrerProfitShareIQD: 25000,
        companyProfitShareIQD: 100000,
        paidDate: '2026-02-10',
        status: 'PAID',
      },
      {
        id: 's-22',
        contractId: 'c-asaad-2',
        installmentNumber: 2,
        dueDate: '2026-03-10',
        amountIQD: 600000,
        principalAmountIQD: 350000,
        profitAmountIQD: 250000,
        investorProfitShareIQD: 125000,
        referrerProfitShareIQD: 25000,
        companyProfitShareIQD: 100000,
        status: 'PENDING',
      },
    ],
  },
  // 3. Fully settled customer with Zuhair (must be excluded from remaining debts)
  {
    id: 'c-settled',
    contractNumber: 'CNT-103',
    borrowerId: 'b-settled',
    borrowerName: 'كريم المسدد',
    investorId: 'inv-zuhair',
    investorName: 'الأستاذ زهير',
    inventoryItemId: 'item-3',
    inventoryItemName: 'ثلاجة',
    itemCostPriceIQD: 800000,
    profitMarginIQD: 200000,
    totalSalePriceIQD: 1000000,
    downPaymentIQD: 0,
    financedAmountIQD: 1000000,
    monthlyInstallmentIQD: 1000000,
    monthsCount: 1,
    startDate: '2026-01-05',
    endDate: '2026-02-05',
    status: 'COMPLETED',
    schedules: [
      {
        id: 's-31',
        contractId: 'c-settled',
        installmentNumber: 1,
        dueDate: '2026-02-05',
        amountIQD: 1000000,
        principalAmountIQD: 800000,
        profitAmountIQD: 200000,
        investorProfitShareIQD: 100000,
        companyProfitShareIQD: 100000,
        paidDate: '2026-02-05',
        status: 'PAID',
      },
    ],
  },
  // 4. Zero-company-profit customer with Zuhair (only investor owed)
  {
    id: 'c-zero-comp',
    contractNumber: 'CNT-104',
    borrowerId: 'b-basim',
    borrowerName: 'باسم علي',
    investorId: 'inv-zuhair',
    investorName: 'الأستاذ زهير',
    inventoryItemId: 'item-4',
    inventoryItemName: 'هاتف ذكي',
    itemCostPriceIQD: 500000,
    profitMarginIQD: 0,
    totalSalePriceIQD: 500000,
    downPaymentIQD: 100000,
    financedAmountIQD: 400000,
    monthlyInstallmentIQD: 400000,
    monthsCount: 1,
    startDate: '2026-02-01',
    endDate: '2026-03-01',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-41',
        contractId: 'c-zero-comp',
        installmentNumber: 1,
        dueDate: '2026-03-01',
        amountIQD: 400000,
        principalAmountIQD: 400000,
        profitAmountIQD: 0,
        investorProfitShareIQD: 0,
        companyProfitShareIQD: 0,
        status: 'PENDING',
      },
    ],
  },
  // 5. Different investor contract (must not appear when filtering for inv-zuhair)
  {
    id: 'c-other',
    contractNumber: 'CNT-201',
    borrowerId: 'b-other',
    borrowerName: 'خالد الآخر',
    investorId: 'inv-other',
    investorName: 'مستثمر آخر',
    inventoryItemId: 'item-5',
    inventoryItemName: 'غسالة',
    itemCostPriceIQD: 600000,
    profitMarginIQD: 200000,
    totalSalePriceIQD: 800000,
    downPaymentIQD: 0,
    financedAmountIQD: 800000,
    monthlyInstallmentIQD: 800000,
    monthsCount: 1,
    startDate: '2026-02-01',
    endDate: '2026-03-01',
    status: 'ACTIVE',
    schedules: [
      {
        id: 's-51',
        contractId: 'c-other',
        installmentNumber: 1,
        dueDate: '2026-03-01',
        amountIQD: 800000,
        principalAmountIQD: 600000,
        profitAmountIQD: 200000,
        investorProfitShareIQD: 120000,
        companyProfitShareIQD: 80000,
        status: 'PENDING',
      },
    ],
  },
];

test('Investor & Company Remaining Debts Suite', async (t) => {
  await t.test('computes exact investor and company remaining shares with dinar conservation', () => {
    const single = aggregateInvestorRemainingDebts([mockContracts[0]], 'inv-zuhair', {
      perspective: 'INVESTOR',
    });

    assert.strictEqual(single.rows.length, 1);
    const asaad = single.rows[0];
    assert.strictEqual(asaad.totalAmountIQD, 8000000);
    assert.strictEqual(asaad.paidAmountIQD, 6000000);
    assert.strictEqual(asaad.remainingAmountIQD, 2000000);
    assert.strictEqual(asaad.remainingPrincipalIQD, 1500000);
    assert.strictEqual(asaad.remainingInvestorProfitIQD, 250000);
    assert.strictEqual(asaad.investorRemainingShareIQD, 1750000);
    assert.strictEqual(asaad.companyRemainingShareIQD, 250000);
    assert.strictEqual(
      asaad.investorRemainingShareIQD + asaad.companyRemainingShareIQD,
      asaad.remainingAmountIQD
    );
    assert.strictEqual(asaad.paidAmountIQD + asaad.remainingAmountIQD, asaad.totalAmountIQD);
  });

  await t.test('aggregates multiple contracts per customer, includes down payment and referrer share, excludes settled & other investors', () => {
    const invResult = aggregateInvestorRemainingDebts(mockContracts, 'inv-zuhair', {
      perspective: 'INVESTOR',
    });
    // Asaad (2 contracts) + Basim (1 contract). Settled Karim & Other investor Khalid excluded.
    assert.strictEqual(invResult.rows.length, 2);

    const asaad = invResult.rows.find((r) => r.borrowerId === 'b-asaad');
    assert.ok(asaad);
    assert.strictEqual(asaad.contractsCount, 2);
    assert.strictEqual(asaad.totalAmountIQD, 9500000); // 8M + 1.5M
    assert.strictEqual(asaad.paidAmountIQD, 6900000);  // 6M + (300k down + 600k paid)
    assert.strictEqual(asaad.remainingAmountIQD, 2600000); // 2M + 600k
    assert.strictEqual(asaad.investorRemainingShareIQD, 2225000); // 1.75M + (350k + 125k)
    assert.strictEqual(asaad.companyNetProfitShareIQD, 350000); // 250k + 100k
    assert.strictEqual(asaad.referrerProfitShareIQD, 25000);
    assert.strictEqual(asaad.companyRemainingShareIQD, 375000); // 350k + 25k
    assert.strictEqual(
      asaad.investorRemainingShareIQD + asaad.companyRemainingShareIQD,
      asaad.remainingAmountIQD
    );
    assert.strictEqual(invResult.totals.borrowersCount, 2);
    assert.strictEqual(invResult.totals.investorRemainingShareIQD, 2225000 + 400000);
  });

  await t.test('company perspective excludes rows with zero company remaining share', () => {
    const compResult = aggregateInvestorRemainingDebts(mockContracts, 'inv-zuhair', {
      perspective: 'COMPANY',
    });
    // Only Asaad has companyRemainingShareIQD > 0; Basim has 0 company share
    assert.strictEqual(compResult.rows.length, 1);
    assert.strictEqual(compResult.rows[0].borrowerId, 'b-asaad');
    assert.strictEqual(compResult.totals.companyRemainingShareIQD, 375000);
  });

  await t.test('supports ALL investors, search query, and sorting modes', () => {
    const allInv = aggregateInvestorRemainingDebts(mockContracts, 'ALL', {
      perspective: 'INVESTOR',
      sortMode: 'ALPHA_ASC',
    });
    assert.strictEqual(allInv.rows.length, 3);
    assert.strictEqual(allInv.rows[0].borrowerName, 'أسعد محمد');

    const byItem = aggregateInvestorRemainingDebts(mockContracts, 'ALL', {
      perspective: 'INVESTOR',
      searchQuery: 'غسالة',
    });
    assert.strictEqual(byItem.rows.length, 1);
    assert.strictEqual(byItem.rows[0].borrowerId, 'b-other');

    const ascAmount = aggregateInvestorRemainingDebts(mockContracts, 'inv-zuhair', {
      perspective: 'INVESTOR',
      sortMode: 'AMOUNT_ASC',
    });
    assert.strictEqual(ascAmount.rows[0].borrowerId, 'b-basim');
    assert.strictEqual(ascAmount.rows[1].borrowerId, 'b-asaad');
  });

  await t.test('handles empty inputs gracefully', () => {
    const empty = aggregateInvestorRemainingDebts([], 'inv-zuhair', { perspective: 'INVESTOR' });
    assert.strictEqual(empty.rows.length, 0);
    assert.strictEqual(empty.totals.remainingAmountIQD, 0);
  });

  await t.test('builds A4 print table, KPIs, and Excel HTML safely with XSS escaping', () => {
    const maliciousContract: InstallmentContract = {
      ...mockContracts[0],
      borrowerName: '<script>alert("xss")</script>أسعد',
      inventoryItemName: '<img src=x onerror=alert(1)>',
    };
    const res = aggregateInvestorRemainingDebts([maliciousContract], 'inv-zuhair', {
      perspective: 'INVESTOR',
    });

    const kpis = buildRemainingDebtsReportKpis(res, 'INVESTOR');
    assert.strictEqual(kpis.length, 4);
    assert.ok(kpis[2].value.includes('1.750.000'));

    const printHtml = buildRemainingDebtsPrintTableHtml(res, 'INVESTOR');
    assert.ok(printHtml.includes('المتبقي للمستثمر (د.ع)'));
    assert.ok(!printHtml.includes('<script>'));
    assert.ok(printHtml.includes('&lt;script&gt;'));
    assert.ok(printHtml.includes('1.750.000'));
    assert.ok(printHtml.includes('class="debt-amount-cell"'));
    assert.ok(printHtml.includes('<span dir="ltr" style="unicode-bidi: isolate;">1.750.000</span> د.ع'));

    const compPrintHtml = buildRemainingDebtsPrintTableHtml(res, 'COMPANY');
    assert.ok(compPrintHtml.includes('المتبقي للشركة (د.ع)'));
    assert.ok(compPrintHtml.includes('250.000'));
    // Redundant company subtitle must be omitted when referrer share is 0
    assert.ok(!compPrintHtml.includes('حصة أرباح الشركة المتبقية'));

    // When referrer share > 0, company print table shows the net vs referrer breakdown
    const withReferrer = aggregateInvestorRemainingDebts([mockContracts[1]], 'inv-zuhair', {
      perspective: 'COMPANY',
    });
    const compRefPrintHtml = buildRemainingDebtsPrintTableHtml(withReferrer, 'COMPANY');
    assert.ok(compRefPrintHtml.includes('صافي: 100.000 | محيل: 25.000'));

    const excel = buildRemainingDebtsExcelParts(res, 'COMPANY');
    assert.ok(excel.headersHtml.includes('المتبقي للشركة (د.ع)'));
    assert.ok(!excel.rowsHtml.includes('<script>'));
  });

  await t.test('InvestorStatementModal wires both buttons beside referral filter and preserves landscape A4 print', () => {
    const modalPath = path.resolve(process.cwd(), 'src/components/common/InvestorStatementModal.tsx');
    const source = fs.readFileSync(modalPath, 'utf-8');

    const refIdx = source.indexOf("setTxTypeFilter('REFERRAL_COMMISSION')");
    const invBtnIdx = source.indexOf('الديون المتبقية له', refIdx);
    const compBtnIdx = source.indexOf('الديون المتبقية للشركة', invBtnIdx);

    assert.ok(refIdx > -1, 'Referral commission filter button must still exist');
    assert.ok(invBtnIdx > refIdx, 'الديون المتبقية له button must appear right after عمولات الإحالة');
    assert.ok(compBtnIdx > invBtnIdx, 'الديون المتبقية للشركة button must appear right after الديون المتبقية له');
    assert.ok(
      source.includes("generateReportPrintStyles({ orientation: 'landscape' })"),
      'A4 landscape print stylesheet must be preserved'
    );
    assert.ok(
      source.includes('generateReportPrintHeaderHtml('),
      'Standard system print header must be preserved'
    );
    assert.ok(
      source.includes('table.remaining-debts-table'),
      'Compact A4 print styles for remaining debts table must be present'
    );
    assert.ok(
      !source.includes('إجمالي الديون المتبقية للمستثمر في ذمة الزبائن:'),
      'Duplicate grand-total-box below tfoot must be removed for remaining debts print'
    );
  });
});
