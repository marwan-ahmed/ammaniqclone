import { InstallmentContract } from '@/types/finance';

export type CompanyDebtSortMode = 'NEWEST' | 'OLDEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

export interface CompanyRemainingDebtRow {
  borrowerId: string;
  borrowerName: string;
  investorNames: string;
  contractsCount: number;
  itemsSummary: string;
  contractNumbers: string[];
  totalAmountIQD: number;
  paidAmountIQD: number;
  remainingAmountIQD: number;
  companyNetProfitIQD: number;
  referrerProfitIQD: number;
  companyRemainingShareIQD: number;
}

export interface CompanyRemainingDebtsResult {
  rows: CompanyRemainingDebtRow[];
  totals: {
    borrowersCount: number;
    contractsCount: number;
    totalAmountIQD: number;
    paidAmountIQD: number;
    remainingAmountIQD: number;
    companyNetProfitIQD: number;
    referrerProfitIQD: number;
    companyRemainingShareIQD: number;
  };
}

export function buildCompanyRemainingDebtRows(
  contracts: InstallmentContract[],
  options?: {
    companyWalletId?: string;
    knownInvestorIds?: string[];
    searchQuery?: string;
    sortMode?: CompanyDebtSortMode;
  }
): CompanyRemainingDebtsResult {
  const companyWalletId = options?.companyWalletId;
  const knownIds = options?.knownInvestorIds ? new Set(options.knownInvestorIds) : undefined;
  const q = (options?.searchQuery || '').toLowerCase().trim();
  const sortMode = options?.sortMode || 'AMOUNT_DESC';

  const map = new Map<
    string,
    {
      borrowerId: string;
      borrowerName: string;
      investorsSet: Set<string>;
      itemsSet: Set<string>;
      contractNumbers: string[];
      contractsCount: number;
      totalAmountIQD: number;
      paidAmountIQD: number;
      remainingAmountIQD: number;
      companyNetProfitIQD: number;
      referrerProfitIQD: number;
    }
  >();

  for (const contract of contracts || []) {
    if (!contract) continue;
    const invId = String(contract.investorId || '').trim();
    const companyOwned =
      !invId ||
      invId === 'company-s' ||
      (companyWalletId && invId === companyWalletId) ||
      (knownIds && knownIds.size > 0 && !knownIds.has(invId));

    const totalSale = Math.max(0, Number(contract.totalSalePriceIQD || 0));
    const downPay = Math.max(0, Number(contract.downPaymentIQD || 0));
    const schedules = Array.isArray(contract.schedules) ? contract.schedules : [];

    let paidAmount = 0;
    let remainingAmount = 0;
    let compNet = 0;
    let refProf = 0;

    if (schedules.length > 0) {
      let paidSched = 0;
      for (const s of schedules) {
        const amt = Math.max(0, Number(s.amountIQD || 0));
        if (s.status === 'PAID') {
          paidSched += amt;
          continue;
        }
        remainingAmount += amt;
        if (companyOwned) {
          compNet += amt;
        } else {
          compNet += Math.max(0, Number(s.companyProfitShareIQD || 0));
          refProf += Math.max(0, Number(s.referrerProfitShareIQD || 0));
        }
      }
      paidAmount = downPay + paidSched;
    } else if (contract.status !== 'COMPLETED') {
      const rem = Math.max(0, totalSale - downPay);
      paidAmount = downPay;
      remainingAmount = rem;
      if (companyOwned) {
        compNet = rem;
      } else {
        const estPrincipal = Math.min(rem, Math.max(0, Number(contract.itemCostPriceIQD || 0) - downPay));
        compNet = Math.max(0, rem - estPrincipal);
      }
    }

    const companyRemaining = compNet + refProf;
    if (remainingAmount <= 0 || companyRemaining <= 0) continue;

    const bId = contract.borrowerId || contract.borrowerName || 'unknown-borrower';
    const bName = contract.borrowerName || 'زبون غير مسمى';
    const invName = companyOwned ? 'صندوق الشركة' : contract.investorName || 'مستثمر';

    const existing = map.get(bId);
    if (!existing) {
      map.set(bId, {
        borrowerId: bId,
        borrowerName: bName,
        investorsSet: new Set([invName]),
        itemsSet: contract.inventoryItemName ? new Set([contract.inventoryItemName]) : new Set(),
        contractNumbers: contract.contractNumber ? [contract.contractNumber] : [],
        contractsCount: 1,
        totalAmountIQD: totalSale,
        paidAmountIQD: paidAmount,
        remainingAmountIQD: remainingAmount,
        companyNetProfitIQD: compNet,
        referrerProfitIQD: refProf,
      });
    } else {
      existing.contractsCount += 1;
      existing.investorsSet.add(invName);
      if (contract.inventoryItemName) existing.itemsSet.add(contract.inventoryItemName);
      if (contract.contractNumber) existing.contractNumbers.push(contract.contractNumber);
      existing.totalAmountIQD += totalSale;
      existing.paidAmountIQD += paidAmount;
      existing.remainingAmountIQD += remainingAmount;
      existing.companyNetProfitIQD += compNet;
      existing.referrerProfitIQD += refProf;
    }
  }

  let rows: CompanyRemainingDebtRow[] = Array.from(map.values()).map((v) => ({
    borrowerId: v.borrowerId,
    borrowerName: v.borrowerName,
    investorNames: Array.from(v.investorsSet).join('، '),
    contractsCount: v.contractsCount,
    itemsSummary: Array.from(v.itemsSet).join('، '),
    contractNumbers: v.contractNumbers,
    totalAmountIQD: v.totalAmountIQD,
    paidAmountIQD: v.paidAmountIQD,
    remainingAmountIQD: v.remainingAmountIQD,
    companyNetProfitIQD: v.companyNetProfitIQD,
    referrerProfitIQD: v.referrerProfitIQD,
    companyRemainingShareIQD: v.companyNetProfitIQD + v.referrerProfitIQD,
  }));

  if (q) {
    rows = rows.filter(
      (r) =>
        r.borrowerName.toLowerCase().includes(q) ||
        r.investorNames.toLowerCase().includes(q) ||
        r.itemsSummary.toLowerCase().includes(q) ||
        r.contractNumbers.some((cn) => cn.toLowerCase().includes(q))
    );
  }

  rows.sort((a, b) => {
    if (sortMode === 'AMOUNT_ASC') {
      return a.companyRemainingShareIQD - b.companyRemainingShareIQD || a.borrowerName.localeCompare(b.borrowerName, 'ar');
    }
    if (sortMode === 'OLDEST') {
      return a.borrowerName.localeCompare(b.borrowerName, 'ar');
    }
    return b.companyRemainingShareIQD - a.companyRemainingShareIQD || a.borrowerName.localeCompare(b.borrowerName, 'ar');
  });

  const totals = rows.reduce(
    (acc, r) => ({
      borrowersCount: acc.borrowersCount + 1,
      contractsCount: acc.contractsCount + r.contractsCount,
      totalAmountIQD: acc.totalAmountIQD + r.totalAmountIQD,
      paidAmountIQD: acc.paidAmountIQD + r.paidAmountIQD,
      remainingAmountIQD: acc.remainingAmountIQD + r.remainingAmountIQD,
      companyNetProfitIQD: acc.companyNetProfitIQD + r.companyNetProfitIQD,
      referrerProfitIQD: acc.referrerProfitIQD + r.referrerProfitIQD,
      companyRemainingShareIQD: acc.companyRemainingShareIQD + r.companyRemainingShareIQD,
    }),
    {
      borrowersCount: 0,
      contractsCount: 0,
      totalAmountIQD: 0,
      paidAmountIQD: 0,
      remainingAmountIQD: 0,
      companyNetProfitIQD: 0,
      referrerProfitIQD: 0,
      companyRemainingShareIQD: 0,
    }
  );

  return { rows, totals };
}
