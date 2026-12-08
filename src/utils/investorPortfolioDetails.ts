import { InstallmentContract, InventoryItem, LedgerTransaction } from '@/types/finance';
import { calculateInstallmentDueStatus, isContractCompleted } from '@/utils/installmentDates';

export type PortfolioSubTab = 'CONTRACTS' | 'INVENTORY' | 'WITHDRAWALS' | 'PROFITS';
export type PortfolioContractStatusFilter = 'ALL' | 'ACTIVE' | 'OVERDUE' | 'COMPLETED';
export type PortfolioInventoryFilter = 'ALL' | 'IN_STOCK' | 'FINANCED';

export interface EnrichedInvestorContract {
  contract: InstallmentContract;
  computedStatus: 'COMPLETED' | 'OVERDUE' | 'ACTIVE';
  paidAmountIQD: number;
  remainingTotalIQD: number;
  investorRemainingIQD: number;
  paidInstallmentsCount: number;
  totalInstallmentsCount: number;
  overdueInstallmentsCount: number;
  progressPercent: number;
}

export interface InvestorContractCounts {
  ALL: number;
  ACTIVE: number;
  OVERDUE: number;
  COMPLETED: number;
}

export interface InvestorInventoryCounts {
  ALL: number;
  IN_STOCK: number;
  FINANCED: number;
}

export function isInventoryItemInStock(item: InventoryItem): boolean {
  return item.status !== 'FULLY_FINANCED' && Number(item.quantity || 0) > 0 && Number(item.totalCostIQD || 0) > 0;
}

export function enrichInvestorContracts(
  contracts: InstallmentContract[],
  referenceDate: Date = new Date()
): EnrichedInvestorContract[] {
  return (contracts || []).map((contract) => {
    const schedules = Array.isArray(contract.schedules) ? contract.schedules : [];
    const totalSale = Math.max(0, Number(contract.totalSalePriceIQD || 0));
    const downPayment = Math.max(0, Number(contract.downPaymentIQD || 0));
    const settled = isContractCompleted(contract);

    let paidSchedAmount = 0;
    let remainingTotal = 0;
    let investorRemaining = 0;
    let paidInstallmentsCount = 0;
    let overdueInstallmentsCount = 0;

    if (schedules.length > 0) {
      for (const sched of schedules) {
        const amt = Math.max(0, Number(sched.amountIQD || 0));
        if (sched.status === 'PAID') {
          paidSchedAmount += amt;
          paidInstallmentsCount += 1;
          continue;
        }
        remainingTotal += amt;
        const invPrincipal = Math.max(0, Number(sched.principalAmountIQD || 0));
        const invProfit = Math.max(0, Number(sched.investorProfitShareIQD || 0));
        investorRemaining += invPrincipal + invProfit;

        const dueInfo = calculateInstallmentDueStatus(sched.dueDate, false, referenceDate);
        if (sched.status === 'OVERDUE' || dueInfo.status === 'OVERDUE') {
          overdueInstallmentsCount += 1;
        }
      }
    } else if (!settled) {
      remainingTotal = Math.max(0, totalSale - downPayment);
      investorRemaining = remainingTotal;
    }

    const paidAmountIQD = settled && schedules.length === 0 ? totalSale : downPayment + paidSchedAmount;
    const progressPercent =
      totalSale > 0 ? Math.min(100, Math.max(0, Math.round((paidAmountIQD / totalSale) * 100))) : settled ? 100 : 0;

    const computedStatus: 'COMPLETED' | 'OVERDUE' | 'ACTIVE' = settled
      ? 'COMPLETED'
      : overdueInstallmentsCount > 0 || contract.status === 'DEFAULTED'
      ? 'OVERDUE'
      : 'ACTIVE';

    return {
      contract,
      computedStatus,
      paidAmountIQD,
      remainingTotalIQD: settled ? 0 : remainingTotal,
      investorRemainingIQD: settled ? 0 : investorRemaining,
      paidInstallmentsCount,
      totalInstallmentsCount: schedules.length,
      overdueInstallmentsCount,
      progressPercent,
    };
  });
}

export function summarizeInvestorContractCounts(
  enriched: EnrichedInvestorContract[]
): InvestorContractCounts {
  const counts: InvestorContractCounts = {
    ALL: enriched.length,
    ACTIVE: 0,
    OVERDUE: 0,
    COMPLETED: 0,
  };
  for (const item of enriched) {
    if (item.computedStatus === 'COMPLETED') counts.COMPLETED += 1;
    else if (item.computedStatus === 'OVERDUE') counts.OVERDUE += 1;
    else counts.ACTIVE += 1;
  }
  return counts;
}

export function summarizeInvestorInventoryCounts(items: InventoryItem[]): InvestorInventoryCounts {
  let inStock = 0;
  let financed = 0;
  for (const item of items || []) {
    if (isInventoryItemInStock(item)) inStock += 1;
    else financed += 1;
  }
  return { ALL: (items || []).length, IN_STOCK: inStock, FINANCED: financed };
}

export function filterEnrichedInvestorContracts(
  enriched: EnrichedInvestorContract[],
  options: {
    statusFilter: PortfolioContractStatusFilter;
    searchQuery?: string;
    getContractNo?: (contract: InstallmentContract) => string;
  }
): EnrichedInvestorContract[] {
  const { statusFilter, searchQuery = '', getContractNo } = options;
  const q = searchQuery.toLowerCase().trim();

  return enriched.filter((entry) => {
    if (statusFilter !== 'ALL' && entry.computedStatus !== statusFilter) {
      return false;
    }
    if (!q) return true;
    const c = entry.contract;
    const numStr = getContractNo ? getContractNo(c) : c.contractNumber || '';
    return (
      (c.borrowerName || '').toLowerCase().includes(q) ||
      (c.inventoryItemName || '').toLowerCase().includes(q) ||
      String(numStr).toLowerCase().includes(q) ||
      String(c.contractNumber || '').toLowerCase().includes(q)
    );
  });
}

export function filterInvestorInventoryItems(
  items: InventoryItem[],
  options: {
    stockFilter: PortfolioInventoryFilter;
    searchQuery?: string;
  }
): InventoryItem[] {
  const { stockFilter, searchQuery = '' } = options;
  const q = searchQuery.toLowerCase().trim();

  return (items || []).filter((item) => {
    const inStock = isInventoryItemInStock(item);
    if (stockFilter === 'IN_STOCK' && !inStock) return false;
    if (stockFilter === 'FINANCED' && inStock) return false;
    if (!q) return true;
    return (
      (item.name || '').toLowerCase().includes(q) ||
      (item.sku || '').toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q)
    );
  });
}

export function filterInvestorWithdrawals(
  withdrawals: LedgerTransaction[],
  searchQuery?: string
): LedgerTransaction[] {
  const q = (searchQuery || '').toLowerCase().trim();
  if (!q) return withdrawals || [];
  return (withdrawals || []).filter(
    (tx) =>
      (tx.referenceNo || '').toLowerCase().includes(q) ||
      (tx.description || '').toLowerCase().includes(q) ||
      (tx.date || '').toLowerCase().includes(q)
  );
}
