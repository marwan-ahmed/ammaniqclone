import { InstallmentContract } from '@/types/finance';

export type RemainingDebtPerspective = 'INVESTOR' | 'COMPANY';

export type RemainingDebtSortMode =
  | 'CHRONO_ASC'
  | 'CHRONO_DESC'
  | 'AMOUNT_DESC'
  | 'AMOUNT_ASC'
  | 'ALPHA_ASC'
  | 'ALPHA_DESC';

export interface InvestorRemainingDebtRow {
  borrowerId: string;
  borrowerName: string;
  contractsCount: number;
  itemsSummary: string;
  contractNumbers: string[];
  totalAmountIQD: number;
  paidAmountIQD: number;
  remainingAmountIQD: number;
  remainingPrincipalIQD: number;
  remainingInvestorProfitIQD: number;
  investorRemainingShareIQD: number;
  companyNetProfitShareIQD: number;
  referrerProfitShareIQD: number;
  companyRemainingShareIQD: number;
  unpaidInstallmentsCount: number;
  overdueAmountIQD: number;
}

export interface InvestorRemainingDebtsTotals {
  borrowersCount: number;
  contractsCount: number;
  totalAmountIQD: number;
  paidAmountIQD: number;
  remainingAmountIQD: number;
  remainingPrincipalIQD: number;
  remainingInvestorProfitIQD: number;
  investorRemainingShareIQD: number;
  companyNetProfitShareIQD: number;
  referrerProfitShareIQD: number;
  companyRemainingShareIQD: number;
  overdueAmountIQD: number;
}

export interface InvestorRemainingDebtsResult {
  rows: InvestorRemainingDebtRow[];
  totals: InvestorRemainingDebtsTotals;
}

export interface RemainingDebtsOptions {
  perspective: RemainingDebtPerspective;
  searchQuery?: string;
  sortMode?: RemainingDebtSortMode;
}

/**
 * Aggregates current unpaid customer debts per borrower for a specific investor (or ALL).
 * Intentionally independent of date range filters so open receivables from older contracts are never hidden.
 */
export function aggregateInvestorRemainingDebts(
  contracts: InstallmentContract[] = [],
  investorId?: string | null,
  options: RemainingDebtsOptions = { perspective: 'INVESTOR' }
): InvestorRemainingDebtsResult {
  const { perspective, searchQuery, sortMode = 'AMOUNT_DESC' } = options;
  const isAll = !investorId || investorId === 'ALL';

  const map = new Map<
    string,
    {
      borrowerId: string;
      borrowerName: string;
      contractsCount: number;
      itemsSet: Set<string>;
      contractNumbers: string[];
      totalAmountIQD: number;
      paidAmountIQD: number;
      remainingAmountIQD: number;
      remainingPrincipalIQD: number;
      remainingInvestorProfitIQD: number;
      companyNetProfitShareIQD: number;
      referrerProfitShareIQD: number;
      unpaidInstallmentsCount: number;
      overdueAmountIQD: number;
    }
  >();

  for (const contract of contracts || []) {
    if (!contract) continue;
    if (!isAll && contract.investorId !== investorId) continue;

    const totalSalePrice = Number(contract.totalSalePriceIQD || 0);
    const downPayment = Number(contract.downPaymentIQD || 0);
    const schedules = Array.isArray(contract.schedules) ? contract.schedules : [];

    let paidAmount = 0;
    let remainingAmount = 0;
    let remainingPrincipal = 0;
    let remainingInvProfit = 0;
    let remainingCompNetProfit = 0;
    let remainingRefProfit = 0;
    let unpaidCount = 0;
    let overdueAmount = 0;

    if (schedules.length > 0) {
      let paidSchedulesSum = 0;
      for (const s of schedules) {
        const sAmount = Number(s.amountIQD || 0);
        if (s.status === 'PAID') {
          paidSchedulesSum += sAmount;
          continue;
        }
        unpaidCount += 1;
        remainingAmount += sAmount;
        if (s.status === 'OVERDUE') {
          overdueAmount += sAmount;
        }

        const sPrincipal = Number(s.principalAmountIQD || 0);
        const sInvProfit = Number(s.investorProfitShareIQD || 0);
        const sCompProfit = Number(s.companyProfitShareIQD || 0);
        const sRefProfit = Number(s.referrerProfitShareIQD || 0);
        const splitSum = sPrincipal + sInvProfit + sCompProfit + sRefProfit;

        if (splitSum > 0) {
          remainingPrincipal += sPrincipal;
          remainingInvProfit += sInvProfit;
          remainingCompNetProfit += sCompProfit;
          remainingRefProfit += sRefProfit;
        } else if (sAmount > 0) {
          remainingPrincipal += sAmount;
        }
      }
      paidAmount = downPayment + paidSchedulesSum;
    } else if (contract.status === 'COMPLETED') {
      paidAmount = totalSalePrice;
    } else {
      const financed = Math.max(0, totalSalePrice - downPayment);
      paidAmount = downPayment;
      remainingAmount = financed;
      const estPrincipal = Math.min(
        financed,
        Math.max(0, Number(contract.itemCostPriceIQD || 0) - downPayment)
      );
      remainingPrincipal = estPrincipal;
      remainingCompNetProfit = Math.max(0, financed - estPrincipal);
    }

    if (remainingAmount <= 0) continue;

    const bId = contract.borrowerId || contract.borrowerName || 'unknown-borrower';
    const bName = contract.borrowerName || 'زبون غير مسمى';
    const existing = map.get(bId);

    if (!existing) {
      const items = new Set<string>();
      if (contract.inventoryItemName) items.add(contract.inventoryItemName);
      map.set(bId, {
        borrowerId: bId,
        borrowerName: bName,
        contractsCount: 1,
        itemsSet: items,
        contractNumbers: contract.contractNumber ? [contract.contractNumber] : [],
        totalAmountIQD: totalSalePrice,
        paidAmountIQD: paidAmount,
        remainingAmountIQD: remainingAmount,
        remainingPrincipalIQD: remainingPrincipal,
        remainingInvestorProfitIQD: remainingInvProfit,
        companyNetProfitShareIQD: remainingCompNetProfit,
        referrerProfitShareIQD: remainingRefProfit,
        unpaidInstallmentsCount: unpaidCount,
        overdueAmountIQD: overdueAmount,
      });
    } else {
      existing.contractsCount += 1;
      if (contract.inventoryItemName) existing.itemsSet.add(contract.inventoryItemName);
      if (contract.contractNumber) existing.contractNumbers.push(contract.contractNumber);
      existing.totalAmountIQD += totalSalePrice;
      existing.paidAmountIQD += paidAmount;
      existing.remainingAmountIQD += remainingAmount;
      existing.remainingPrincipalIQD += remainingPrincipal;
      existing.remainingInvestorProfitIQD += remainingInvProfit;
      existing.companyNetProfitShareIQD += remainingCompNetProfit;
      existing.referrerProfitShareIQD += remainingRefProfit;
      existing.unpaidInstallmentsCount += unpaidCount;
      existing.overdueAmountIQD += overdueAmount;
    }
  }

  let rows: InvestorRemainingDebtRow[] = Array.from(map.values())
    .map((val) => {
      const investorRemainingShareIQD = val.remainingPrincipalIQD + val.remainingInvestorProfitIQD;
      const companyRemainingShareIQD = val.companyNetProfitShareIQD + val.referrerProfitShareIQD;
      return {
        borrowerId: val.borrowerId,
        borrowerName: val.borrowerName,
        contractsCount: val.contractsCount,
        itemsSummary: Array.from(val.itemsSet).join('، '),
        contractNumbers: val.contractNumbers,
        totalAmountIQD: val.totalAmountIQD,
        paidAmountIQD: val.paidAmountIQD,
        remainingAmountIQD: val.remainingAmountIQD,
        remainingPrincipalIQD: val.remainingPrincipalIQD,
        remainingInvestorProfitIQD: val.remainingInvestorProfitIQD,
        investorRemainingShareIQD,
        companyNetProfitShareIQD: val.companyNetProfitShareIQD,
        referrerProfitShareIQD: val.referrerProfitShareIQD,
        companyRemainingShareIQD,
        unpaidInstallmentsCount: val.unpaidInstallmentsCount,
        overdueAmountIQD: val.overdueAmountIQD,
      };
    })
    .filter((row) =>
      perspective === 'INVESTOR'
        ? row.investorRemainingShareIQD > 0
        : row.companyRemainingShareIQD > 0
    );

  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    rows = rows.filter(
      (r) =>
        r.borrowerName.toLowerCase().includes(q) ||
        r.itemsSummary.toLowerCase().includes(q) ||
        r.contractNumbers.some((cn) => cn.toLowerCase().includes(q))
    );
  }

  const getPrimaryAmount = (row: InvestorRemainingDebtRow) =>
    perspective === 'INVESTOR' ? row.investorRemainingShareIQD : row.companyRemainingShareIQD;

  rows.sort((a, b) => {
    if (sortMode === 'ALPHA_ASC') {
      return a.borrowerName.localeCompare(b.borrowerName, 'ar');
    }
    if (sortMode === 'ALPHA_DESC') {
      return b.borrowerName.localeCompare(a.borrowerName, 'ar');
    }
    if (sortMode === 'AMOUNT_ASC') {
      const diff = getPrimaryAmount(a) - getPrimaryAmount(b);
      return diff !== 0 ? diff : a.borrowerName.localeCompare(b.borrowerName, 'ar');
    }
    const diff = getPrimaryAmount(b) - getPrimaryAmount(a);
    return diff !== 0 ? diff : a.borrowerName.localeCompare(b.borrowerName, 'ar');
  });

  const totals = rows.reduce<InvestorRemainingDebtsTotals>(
    (acc, r) => ({
      borrowersCount: acc.borrowersCount + 1,
      contractsCount: acc.contractsCount + r.contractsCount,
      totalAmountIQD: acc.totalAmountIQD + r.totalAmountIQD,
      paidAmountIQD: acc.paidAmountIQD + r.paidAmountIQD,
      remainingAmountIQD: acc.remainingAmountIQD + r.remainingAmountIQD,
      remainingPrincipalIQD: acc.remainingPrincipalIQD + r.remainingPrincipalIQD,
      remainingInvestorProfitIQD: acc.remainingInvestorProfitIQD + r.remainingInvestorProfitIQD,
      investorRemainingShareIQD: acc.investorRemainingShareIQD + r.investorRemainingShareIQD,
      companyNetProfitShareIQD: acc.companyNetProfitShareIQD + r.companyNetProfitShareIQD,
      referrerProfitShareIQD: acc.referrerProfitShareIQD + r.referrerProfitShareIQD,
      companyRemainingShareIQD: acc.companyRemainingShareIQD + r.companyRemainingShareIQD,
      overdueAmountIQD: acc.overdueAmountIQD + r.overdueAmountIQD,
    }),
    {
      borrowersCount: 0,
      contractsCount: 0,
      totalAmountIQD: 0,
      paidAmountIQD: 0,
      remainingAmountIQD: 0,
      remainingPrincipalIQD: 0,
      remainingInvestorProfitIQD: 0,
      investorRemainingShareIQD: 0,
      companyNetProfitShareIQD: 0,
      referrerProfitShareIQD: 0,
      companyRemainingShareIQD: 0,
      overdueAmountIQD: 0,
    }
  );

  return { rows, totals };
}
