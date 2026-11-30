import { InstallmentContract } from '@/types/finance';

export interface InvestorPortfolioCustomerRow {
  borrowerId: string;
  borrowerName: string;
  totalAmount: number;
  contractsCount: number;
  itemsSummary: string;
  contractNumbers: string[];
  lastPurchaseDate: string;
}

export interface PortfolioCustomersOptions {
  startDate?: string;
  endDate?: string;
  searchQuery?: string;
  sortBy?: 'name' | 'amount';
  sortDir?: 'asc' | 'desc';
}

/**
 * Aggregates and extracts customers who purchased from an investor's portfolio.
 * Supports filtering by investor ID, date range, search query, and sorting by name or amount.
 */
export function aggregateInvestorPortfolioCustomers(
  contracts: InstallmentContract[] = [],
  investorId?: string | null,
  options: PortfolioCustomersOptions = {}
): InvestorPortfolioCustomerRow[] {
  const {
    startDate,
    endDate,
    searchQuery,
    sortBy = 'amount',
    sortDir = 'desc'
  } = options;

  const isAll = !investorId || investorId === 'ALL';

  // 1. Filter contracts by investor & date range
  const targetContracts = contracts.filter((c) => {
    if (!c) return false;
    if (!isAll && c.investorId !== investorId) {
      return false;
    }

    const cDate = (c.startDate || c.createdAt || '').slice(0, 10);
    if (startDate && cDate && cDate < startDate) return false;
    if (endDate && cDate && cDate > endDate) return false;

    return true;
  });

  // 2. Group by borrower (using borrowerId or borrowerName as key)
  const map = new Map<string, {
    borrowerId: string;
    borrowerName: string;
    totalAmount: number;
    contractsCount: number;
    itemsSet: Set<string>;
    contractNumbers: string[];
    lastPurchaseDate: string;
  }>();

  for (const c of targetContracts) {
    const bId = c.borrowerId || c.borrowerName || 'unknown-borrower';
    const bName = c.borrowerName || 'زبون غير مسمى';
    const amount = Number(c.totalSalePriceIQD || c.financedAmountIQD || 0);
    const cDate = (c.startDate || c.createdAt || '').slice(0, 10);

    const existing = map.get(bId);
    if (!existing) {
      const items = new Set<string>();
      if (c.inventoryItemName) items.add(c.inventoryItemName);
      map.set(bId, {
        borrowerId: bId,
        borrowerName: bName,
        totalAmount: amount,
        contractsCount: 1,
        itemsSet: items,
        contractNumbers: c.contractNumber ? [c.contractNumber] : [],
        lastPurchaseDate: cDate
      });
    } else {
      existing.totalAmount += amount;
      existing.contractsCount += 1;
      if (c.inventoryItemName) existing.itemsSet.add(c.inventoryItemName);
      if (c.contractNumber) existing.contractNumbers.push(c.contractNumber);
      if (cDate && (!existing.lastPurchaseDate || cDate > existing.lastPurchaseDate)) {
        existing.lastPurchaseDate = cDate;
      }
    }
  }

  // 3. Convert to row list
  let rows: InvestorPortfolioCustomerRow[] = Array.from(map.values()).map((val) => ({
    borrowerId: val.borrowerId,
    borrowerName: val.borrowerName,
    totalAmount: val.totalAmount,
    contractsCount: val.contractsCount,
    itemsSummary: Array.from(val.itemsSet).join('، '),
    contractNumbers: val.contractNumbers,
    lastPurchaseDate: val.lastPurchaseDate
  }));

  // 4. Search Filter
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    rows = rows.filter((r) => {
      return (
        r.borrowerName.toLowerCase().includes(q) ||
        r.itemsSummary.toLowerCase().includes(q) ||
        r.contractNumbers.some((cn) => cn.toLowerCase().includes(q))
      );
    });
  }

  // 5. Sorting
  rows.sort((a, b) => {
    if (sortBy === 'name') {
      const cmp = a.borrowerName.localeCompare(b.borrowerName, 'ar');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    // Amount sorting (default)
    const diff = a.totalAmount - b.totalAmount;
    if (diff !== 0) {
      return sortDir === 'asc' ? diff : -diff;
    }
    // Secondary fallback: by name
    return a.borrowerName.localeCompare(b.borrowerName, 'ar');
  });

  return rows;
}
