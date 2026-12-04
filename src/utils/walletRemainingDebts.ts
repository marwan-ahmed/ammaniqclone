import { InstallmentContract } from '@/types/finance';

export interface WalletRemainingDebtsSummary {
  totalRemainingIQD: number;
  investorRemainingIQD: number;
  investorPrincipalIQD: number;
  investorProfitIQD: number;
  companyRemainingIQD: number;
  companyNetProfitIQD: number;
  referrerProfitIQD: number;
}

const emptySummary = (): WalletRemainingDebtsSummary => ({
  totalRemainingIQD: 0,
  investorRemainingIQD: 0,
  investorPrincipalIQD: 0,
  investorProfitIQD: 0,
  companyRemainingIQD: 0,
  companyNetProfitIQD: 0,
  referrerProfitIQD: 0,
});

const isCompanyFundedContract = (
  contract: InstallmentContract,
  companyWalletId?: string,
  knownInvestorIds?: Set<string>
): boolean => {
  const invId = String(contract.investorId || '').trim();
  if (!invId || invId === 'company-s') return true;
  if (companyWalletId && invId === companyWalletId) return true;
  if (knownInvestorIds && knownInvestorIds.size > 0 && !knownInvestorIds.has(invId)) {
    return true;
  }
  return false;
};

/**
 * Computes live remaining (unpaid) installment receivables for a wallet or across the portfolio.
 * Decreases automatically whenever installments are paid, and separates Investor vs Company shares.
 */
export function summarizeContractsRemainingDebts(
  contracts: InstallmentContract[] = [],
  options?: {
    investorId?: string;
    companyWalletId?: string;
    knownInvestorIds?: string[];
  }
): WalletRemainingDebtsSummary {
  const targetInvestorId = options?.investorId;
  const companyWalletId = options?.companyWalletId;
  const investorIdSet = options?.knownInvestorIds
    ? new Set(options.knownInvestorIds)
    : undefined;

  const acc = emptySummary();

  for (const contract of contracts || []) {
    if (!contract) continue;
    if (targetInvestorId && contract.investorId !== targetInvestorId) continue;

    const schedules = Array.isArray(contract.schedules) ? contract.schedules : [];
    const companyOwned =
      !targetInvestorId &&
      isCompanyFundedContract(contract, companyWalletId, investorIdSet);

    if (schedules.length > 0) {
      for (const s of schedules) {
        if (s.status === 'PAID') continue;
        const amount = Math.max(0, Number(s.amountIQD || 0));
        if (amount <= 0) continue;

        acc.totalRemainingIQD += amount;

        if (companyOwned) {
          acc.companyRemainingIQD += amount;
          acc.companyNetProfitIQD += amount;
          continue;
        }

        const principal = Math.max(0, Number(s.principalAmountIQD || 0));
        const invProfit = Math.max(0, Number(s.investorProfitShareIQD || 0));
        const compProfit = Math.max(0, Number(s.companyProfitShareIQD || 0));
        const refProfit = Math.max(0, Number(s.referrerProfitShareIQD || 0));
        const splitSum = principal + invProfit + compProfit + refProfit;

        if (splitSum > 0) {
          acc.investorPrincipalIQD += principal;
          acc.investorProfitIQD += invProfit;
          acc.investorRemainingIQD += principal + invProfit;
          acc.companyNetProfitIQD += compProfit;
          acc.referrerProfitIQD += refProfit;
          acc.companyRemainingIQD += compProfit + refProfit;
        } else {
          acc.investorPrincipalIQD += amount;
          acc.investorRemainingIQD += amount;
        }
      }
      continue;
    }

    if (contract.status === 'COMPLETED') continue;

    const totalSale = Math.max(0, Number(contract.totalSalePriceIQD || 0));
    const downPayment = Math.max(0, Number(contract.downPaymentIQD || 0));
    const remaining = Math.max(0, totalSale - downPayment);
    if (remaining <= 0) continue;

    acc.totalRemainingIQD += remaining;
    if (companyOwned) {
      acc.companyRemainingIQD += remaining;
      acc.companyNetProfitIQD += remaining;
    } else {
      const estPrincipal = Math.min(
        remaining,
        Math.max(0, Number(contract.itemCostPriceIQD || 0) - downPayment)
      );
      const estCompany = Math.max(0, remaining - estPrincipal);
      acc.investorPrincipalIQD += estPrincipal;
      acc.investorRemainingIQD += estPrincipal;
      acc.companyNetProfitIQD += estCompany;
      acc.companyRemainingIQD += estCompany;
    }
  }

  return acc;
}
