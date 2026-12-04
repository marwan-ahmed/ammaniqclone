import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { calculateInstallmentDueStatus, isContractCompleted } from '@/utils/installmentDates';
import { summarizeContractsRemainingDebts } from '@/utils/walletRemainingDebts';
import { InstallmentContract } from '@/types/finance';

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf-8');

test('System Consistency Fixes (Phases 1 & 2) Suite', async (t) => {
  await t.test('1. FundsView navigates directly to company_fund when opening Company Wallet statement and page.tsx passes setActiveTab', () => {
    const pageSrc = readSrc('src/app/page.tsx');
    const fundsSrc = readSrc('src/components/views/FundsView.tsx');

    assert.ok(pageSrc.includes('onWithdrawCompany={handleWithdrawCompanyFunds}\n                  setActiveTab={setActiveTab}'));
    assert.ok(fundsSrc.includes("if (isCompanyWallet && setActiveTab) {\n      setActiveTab('company_fund');\n      return;\n    }"));
    assert.ok(fundsSrc.includes('openStatementModalForWallet(w.id, e, isCompany)'));
  });

  await t.test('2. ReportsView uses dynamic calculateInstallmentDueStatus for PENDING past-due schedules', () => {
    const reportsSrc = readSrc('src/components/views/ReportsView.tsx');
    assert.ok(reportsSrc.includes("import { calculateInstallmentDueStatus } from '@/utils/installmentDates';"));
    assert.ok(reportsSrc.includes('calculateInstallmentDueStatus(sched.dueDate, false)'));
    assert.ok(reportsSrc.includes('calculateInstallmentDueStatus(s.dueDate, false).status === \'OVERDUE\''));

    // Behavioral verification: a PENDING schedule from 2025 is overdue dynamically; 2099 is future (not overdue)
    const pastDue = calculateInstallmentDueStatus('2025-01-01', false);
    assert.strictEqual(pastDue.status, 'OVERDUE');
    const futureDue = calculateInstallmentDueStatus('2099-01-01', false);
    assert.strictEqual(futureDue.status, 'FUTURE');
  });

  await t.test('3. InvestorsView details and ReportsView align investor remaining receivables (principal + profit) while keeping net portfolio on principal', () => {
    const investorsSrc = readSrc('src/components/views/InvestorsView.tsx');
    const reportsSrc = readSrc('src/components/views/ReportsView.tsx');

    assert.ok(investorsSrc.includes('selectedInvestorRemainingDebts.investorRemainingIQD'));
    assert.ok(investorsSrc.includes('const activeLoansPrincipal = selectedInvestorRemainingDebts.investorPrincipalIQD;'));
    assert.ok(investorsSrc.includes('return (investorWallet?.balance || 0) + totalInventoryValuation + activeLoansPrincipal;'));
    assert.ok(reportsSrc.includes('summarizeContractsRemainingDebts(store.contracts, { investorId: inv.id })'));
    assert.ok(reportsSrc.includes('ذمم قيد السداد (للمستثمر)'));
  });

  await t.test('4. InvestorsView loans tab distinguishes completed vs active contracts accurately', () => {
    const investorsSrc = readSrc('src/components/views/InvestorsView.tsx');
    assert.ok(investorsSrc.includes('const settled = isContractCompleted(contract);'));
    assert.ok(investorsSrc.includes("settled ? 'مسدّد بالكامل' : 'عقد تقسيط نشط'"));

    const completedContract: InstallmentContract = {
      id: 'c-done',
      contractNumber: '1',
      borrowerId: 'b-1',
      borrowerName: 'زبون مسدد',
      investorId: 'inv-1',
      investorName: 'مستثمر',
      inventoryItemId: 'item-1',
      inventoryItemName: 'مادة',
      itemCostPriceIQD: 1000000,
      profitMarginIQD: 200000,
      totalSalePriceIQD: 1200000,
      downPaymentIQD: 0,
      financedAmountIQD: 1200000,
      monthlyInstallmentIQD: 1200000,
      monthsCount: 1,
      startDate: '2026-01-01',
      endDate: '2026-02-01',
      status: 'ACTIVE', // even if status flag lagged, all schedules PAID => completed
      schedules: [
        {
          id: 's-1',
          contractId: 'c-done',
          installmentNumber: 1,
          dueDate: '2026-02-01',
          amountIQD: 1200000,
          principalAmountIQD: 1000000,
          profitAmountIQD: 200000,
          investorProfitShareIQD: 120000,
          companyProfitShareIQD: 80000,
          paidDate: '2026-02-01',
          status: 'PAID',
        },
      ],
    };
    assert.strictEqual(isContractCompleted(completedContract), true);
    assert.strictEqual(summarizeContractsRemainingDebts([completedContract]).totalRemainingIQD, 0);
  });

  await t.test('5–7. CompanyFundView, DashboardView, and InvestorsView table display separated live receivables and clean up dead code', () => {
    const companyFundSrc = readSrc('src/components/views/CompanyFundView.tsx');
    const dashboardSrc = readSrc('src/components/views/DashboardView.tsx');
    const investorsSrc = readSrc('src/components/views/InvestorsView.tsx');

    // 5. CompanyFundView
    assert.ok(companyFundSrc.includes('ذمم قيد السداد للشركة'));
    assert.ok(companyFundSrc.includes('companyRemainingDebts.companyRemainingIQD'));

    // 6. DashboardView
    assert.ok(dashboardSrc.includes('portfolioRemainingSplit.investorRemainingIQD'));
    assert.ok(dashboardSrc.includes('portfolioRemainingSplit.companyRemainingIQD'));

    // 7. InvestorsView table column + dead code cleanup
    assert.ok(investorsSrc.includes('<th className="py-3.5 px-4 whitespace-nowrap">ذمم قيد السداد (له)</th>'));
    assert.ok(investorsSrc.includes('invDebts.investorRemainingIQD'));
    assert.ok(!investorsSrc.includes('const totalLoansValuationAll'));
  });
});
