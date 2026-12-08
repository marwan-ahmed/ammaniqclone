import { InstallmentContract, LedgerTransaction } from '@/types/finance';

export type DetailedLedgerShareViewMode =
  | 'BOTH_SEPARATED'
  | 'INVESTOR_ONLY'
  | 'COMPANY_ONLY';

export interface DetailedLedgerTxSplit {
  hasSplit: boolean;
  grossAmountIQD: number;
  investorAmountIQD: number;
  investorPrincipalIQD: number;
  investorProfitIQD: number;
  companyAmountIQD: number;
  companyNetProfitIQD: number;
  referrerProfitIQD: number;
  referenceLabel: string | null;
}

export interface DetailedLedgerPeriodSummary {
  periodDeposits: number;
  periodWithdrawals: number;
  periodPurchases: number;
  periodGrossInstallments: number;
  periodInvestorInstallments: number;
  periodCompanyInstallments: number;
  periodCompanyNetInstallments: number;
  periodCompanyReferrerInstallments: number;
  periodInvestorProfits: number;
  periodReferralCommissions: number;
  netInvestorPeriodFlow: number;
}

const findMatchingContract = (
  tx: LedgerTransaction,
  contracts: InstallmentContract[]
): InstallmentContract | undefined => {
  if (!contracts || contracts.length === 0) return undefined;

  if (tx.id && tx.id.startsWith('tx-contract-')) {
    const contractId = tx.id.slice('tx-contract-'.length);
    const byId = contracts.find((c) => c.id === contractId);
    if (byId) return byId;
  }

  const ref = String(tx.referenceNo || '').trim();
  if (ref) {
    const byRefAndBorrower = contracts.find(
      (c) =>
        String(c.contractNumber || '').trim() === ref &&
        (!tx.borrowerId || c.borrowerId === tx.borrowerId)
    );
    if (byRefAndBorrower) return byRefAndBorrower;
  }

  return undefined;
};

/**
 * Resolves the exact Investor vs. Company share breakdown for any detailed ledger transaction.
 * Ensures exact dinar conservation: investorAmountIQD + companyAmountIQD === grossAmountIQD.
 */
export function resolveTransactionShareSplit(
  tx: LedgerTransaction,
  contracts: InstallmentContract[] = []
): DetailedLedgerTxSplit {
  const gross = Math.max(0, Number(tx.amountIQD || 0));

  if (tx.type === 'PAYMENT_RECEIVED') {
    const companyNet = Math.max(0, Number(tx.companyProfitShareIQD || 0));
    const referrerProfit = Math.max(0, Number(tx.referrerProfitShareIQD || 0));
    const companyTotal = Math.min(gross, companyNet + referrerProfit);
    const investorTotal = Math.max(0, gross - companyTotal);
    const investorProfit = Math.min(
      investorTotal,
      Math.max(0, Number(tx.investorProfitShareIQD || 0))
    );
    const investorPrincipal = Math.max(0, investorTotal - investorProfit);

    return {
      hasSplit: true,
      grossAmountIQD: gross,
      investorAmountIQD: investorTotal,
      investorPrincipalIQD: investorPrincipal,
      investorProfitIQD: investorProfit,
      companyAmountIQD: companyTotal,
      companyNetProfitIQD: Math.min(companyTotal, companyNet),
      referrerProfitIQD: Math.max(0, companyTotal - Math.min(companyTotal, companyNet)),
      referenceLabel: 'مرجع وصل الزبون',
    };
  }

  const isFinancingContract =
    (tx.type === 'ISSUE_INSTALLMENT' || tx.description?.includes('تمويل عقد تقسيط')) &&
    !tx.id?.startsWith('tx-dp-');

  if (isFinancingContract) {
    const contract = findMatchingContract(tx, contracts);
    if (contract) {
      const totalSale = Math.max(0, Number(contract.totalSalePriceIQD || gross));
      const downPay = Math.max(0, Number(contract.downPaymentIQD || 0));
      const schedules = Array.isArray(contract.schedules) ? contract.schedules : [];

      if (schedules.length > 0) {
        let schedPrincipal = 0;
        let schedInvProfit = 0;
        let schedCompNet = 0;
        let schedRefProfit = 0;

        for (const s of schedules) {
          schedPrincipal += Math.max(0, Number(s.principalAmountIQD || 0));
          schedInvProfit += Math.max(0, Number(s.investorProfitShareIQD || 0));
          schedCompNet += Math.max(0, Number(s.companyProfitShareIQD || 0));
          schedRefProfit += Math.max(0, Number(s.referrerProfitShareIQD || 0));
        }

        const companyTotal = Math.min(totalSale, schedCompNet + schedRefProfit);
        const investorTotal = Math.max(0, totalSale - companyTotal);
        const investorProfit = Math.min(investorTotal, schedInvProfit);
        const investorPrincipal = Math.max(0, downPay + schedPrincipal);

        return {
          hasSplit: true,
          grossAmountIQD: totalSale,
          investorAmountIQD: investorTotal,
          investorPrincipalIQD: Math.min(investorTotal, investorPrincipal),
          investorProfitIQD: investorProfit,
          companyAmountIQD: companyTotal,
          companyNetProfitIQD: Math.min(companyTotal, schedCompNet),
          referrerProfitIQD: Math.max(0, companyTotal - Math.min(companyTotal, schedCompNet)),
          referenceLabel: 'سعر البيع المرجعي للزبون',
        };
      }

      const costPrice = Math.max(0, Number(contract.itemCostPriceIQD || 0));
      const profitMargin = Math.max(0, totalSale - costPrice);
      const compFromTx = Math.max(0, Number(tx.companyProfitShareIQD || 0));
      const refFromTx = Math.max(0, Number(tx.referrerProfitShareIQD || 0));
      const invProfFromTx = Math.max(0, Number(tx.investorProfitShareIQD || 0));
      const companyTotal = Math.min(profitMargin, compFromTx + refFromTx);
      const investorProfit =
        invProfFromTx > 0
          ? Math.min(Math.max(0, profitMargin - companyTotal), invProfFromTx)
          : Math.max(0, profitMargin - companyTotal);
      const investorTotal = Math.max(0, totalSale - companyTotal);

      return {
        hasSplit: true,
        grossAmountIQD: totalSale,
        investorAmountIQD: investorTotal,
        investorPrincipalIQD: Math.min(investorTotal, costPrice),
        investorProfitIQD: investorProfit,
        companyAmountIQD: companyTotal,
        companyNetProfitIQD: Math.min(companyTotal, compFromTx),
        referrerProfitIQD: Math.max(0, companyTotal - Math.min(companyTotal, compFromTx)),
        referenceLabel: 'سعر البيع المرجعي للزبون',
      };
    }

    const compNet = Math.max(0, Number(tx.companyProfitShareIQD || 0));
    const refProf = Math.max(0, Number(tx.referrerProfitShareIQD || 0));
    if (compNet + refProf > 0) {
      const companyTotal = Math.min(gross, compNet + refProf);
      const investorTotal = Math.max(0, gross - companyTotal);
      const investorProfit = Math.min(
        investorTotal,
        Math.max(0, Number(tx.investorProfitShareIQD || 0))
      );
      return {
        hasSplit: true,
        grossAmountIQD: gross,
        investorAmountIQD: investorTotal,
        investorPrincipalIQD: Math.max(0, investorTotal - investorProfit),
        investorProfitIQD: investorProfit,
        companyAmountIQD: companyTotal,
        companyNetProfitIQD: Math.min(companyTotal, compNet),
        referrerProfitIQD: Math.max(0, companyTotal - Math.min(companyTotal, compNet)),
        referenceLabel: 'سعر البيع المرجعي للزبون',
      };
    }
  }

  return {
    hasSplit: false,
    grossAmountIQD: gross,
    investorAmountIQD: gross,
    investorPrincipalIQD: gross,
    investorProfitIQD: 0,
    companyAmountIQD: 0,
    companyNetProfitIQD: 0,
    referrerProfitIQD: 0,
    referenceLabel: null,
  };
}

export function filterTransactionsByShareViewMode(
  transactions: LedgerTransaction[],
  contracts: InstallmentContract[],
  shareViewMode: DetailedLedgerShareViewMode
): LedgerTransaction[] {
  if (shareViewMode !== 'COMPANY_ONLY') return transactions;
  return transactions.filter(
    (tx) => resolveTransactionShareSplit(tx, contracts).companyAmountIQD > 0
  );
}

export function getTransactionPrimaryAmountForMode(
  tx: LedgerTransaction,
  contracts: InstallmentContract[],
  shareViewMode: DetailedLedgerShareViewMode
): number {
  const split = resolveTransactionShareSplit(tx, contracts);
  if (shareViewMode === 'COMPANY_ONLY') return split.companyAmountIQD;
  return split.investorAmountIQD;
}

export function summarizeDetailedLedgerPeriod(
  rawTargetTransactions: LedgerTransaction[],
  contracts: InstallmentContract[],
  startDate?: string,
  endDate?: string
): DetailedLedgerPeriodSummary {
  let periodDeposits = 0;
  let periodWithdrawals = 0;
  let periodPurchases = 0;
  let periodGrossInstallments = 0;
  let periodInvestorInstallments = 0;
  let periodCompanyInstallments = 0;
  let periodCompanyNetInstallments = 0;
  let periodCompanyReferrerInstallments = 0;
  let periodInvestorProfits = 0;
  let periodReferralCommissions = 0;

  for (const tx of rawTargetTransactions || []) {
    if (startDate && tx.date < startDate) continue;
    if (endDate && tx.date > endDate) continue;

    if (tx.type === 'DEPOSIT') {
      periodDeposits += Number(tx.amountIQD || 0);
    }
    if (
      tx.type === 'PROFIT_DISTRIBUTION' ||
      tx.type === 'INVESTOR_WITHDRAWAL' ||
      tx.type === 'WITHDRAWAL' ||
      tx.description?.includes('سحب')
    ) {
      periodWithdrawals += Number(tx.amountIQD || 0);
    }
    if (tx.type === 'PURCHASE_INVENTORY') {
      periodPurchases += Number(tx.amountIQD || 0);
    }
    if (tx.type === 'PAYMENT_RECEIVED') {
      const split = resolveTransactionShareSplit(tx, contracts);
      periodGrossInstallments += split.grossAmountIQD;
      periodInvestorInstallments += split.investorAmountIQD;
      periodCompanyInstallments += split.companyAmountIQD;
      periodCompanyNetInstallments += split.companyNetProfitIQD;
      periodCompanyReferrerInstallments += split.referrerProfitIQD;
      if (tx.investorProfitShareIQD) {
        periodInvestorProfits += Number(tx.investorProfitShareIQD || 0);
      }
    }
    const isOutflowTx =
      tx.type === 'PROFIT_DISTRIBUTION' ||
      tx.type === 'INVESTOR_WITHDRAWAL' ||
      tx.type === 'WITHDRAWAL' ||
      tx.type === 'EXPENSE';
    if (tx.type === 'REFERRAL_COMMISSION' || (!isOutflowTx && tx.description?.includes('عمولة إحالة'))) {
      periodReferralCommissions += Number(tx.amountIQD || 0);
    }
  }

  return {
    periodDeposits,
    periodWithdrawals,
    periodPurchases,
    periodGrossInstallments,
    periodInvestorInstallments,
    periodCompanyInstallments,
    periodCompanyNetInstallments,
    periodCompanyReferrerInstallments,
    periodInvestorProfits,
    periodReferralCommissions,
    netInvestorPeriodFlow:
      periodDeposits + periodInvestorInstallments - (periodWithdrawals + periodPurchases),
  };
}
