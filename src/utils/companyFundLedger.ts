import { LedgerTransaction } from '@/types/finance';
export {
  buildCompanyRemainingDebtRows,
  type CompanyRemainingDebtRow,
  type CompanyRemainingDebtsResult,
} from '@/utils/companyRemainingDebts';

export type CompanyFundSection = 'LEDGER' | 'REMAINING_DEBTS';

export type CompanyFundTxFilter =
  | 'ALL'
  | 'PAYMENT_RECEIVED'
  | 'REVENUE'
  | 'PROFIT_AND_REVENUE'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'EXPENSE'
  | 'PURCHASE_INVENTORY';

export type CompanyFundDateFilter = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH';

export type CompanyFundSortMode = 'NEWEST' | 'OLDEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

export interface CompanyFundLedgerRow {
  tx: LedgerTransaction;
  isIncoming: boolean;
  effectiveAmount: number;
  runningBalanceAfter: number;
  numericRef: number;
}

export interface PaginatedResult<T> {
  items: T[];
  currentPage: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

const parseNumericRef = (ref?: string): number => {
  const digits = String(ref || '').replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Builds chronologically ordered ledger rows with running balance.
 * Uses secondary sorting by numeric voucher number so same-day entries appear in clean sequence (20 -> 21 -> 22).
 */
export function buildCompanyLedgerRows(
  companyTransactions: LedgerTransaction[],
  companyWalletId: string
): CompanyFundLedgerRow[] {
  const sorted = [...(companyTransactions || [])].sort((a, b) => {
    const timeDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (timeDiff !== 0) return timeDiff;
    const refDiff = parseNumericRef(a.referenceNo) - parseNumericRef(b.referenceNo);
    if (refDiff !== 0) return refDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  let runningBal = 0;
  return sorted.map((tx) => {
    let isIncoming = false;
    let effectiveAmount = Number(tx.amountIQD || 0);

    if (tx.toWalletId === companyWalletId) {
      isIncoming = true;
    } else if (tx.fromWalletId === companyWalletId) {
      isIncoming = false;
    } else if ((tx.companyProfitShareIQD || 0) > 0) {
      isIncoming = true;
      effectiveAmount = Number(tx.companyProfitShareIQD || 0);
    }

    if (isIncoming) {
      runningBal += effectiveAmount;
    } else {
      runningBal = Math.max(0, runningBal - effectiveAmount);
    }

    return {
      tx,
      isIncoming,
      effectiveAmount,
      runningBalanceAfter: runningBal,
      numericRef: parseNumericRef(tx.referenceNo),
    };
  });
}

export function filterAndSortCompanyLedgerRows(
  chronologicalRows: CompanyFundLedgerRow[],
  options: {
    txTypeFilter: CompanyFundTxFilter;
    dateFilter: CompanyFundDateFilter;
    searchQuery?: string;
    sortMode?: CompanyFundSortMode;
    now?: Date;
  }
): CompanyFundLedgerRow[] {
  const { txTypeFilter, dateFilter, searchQuery = '', sortMode = 'NEWEST', now = new Date() } = options;
  const today = now.toISOString().split('T')[0];
  const q = searchQuery.toLowerCase().trim();

  const filtered = chronologicalRows.filter(({ tx }) => {
    if (txTypeFilter === 'PROFIT_AND_REVENUE') {
      if (tx.type !== 'PAYMENT_RECEIVED' && tx.type !== 'REVENUE') return false;
    } else if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) {
      return false;
    }

    if (dateFilter === 'TODAY' && tx.date !== today) return false;
    if (dateFilter === 'WEEK' || dateFilter === 'MONTH') {
      const txTime = new Date(tx.date).getTime();
      if (!Number.isNaN(txTime)) {
        const diffDays = (now.getTime() - txTime) / (1000 * 3600 * 24);
        if (dateFilter === 'WEEK' && diffDays > 7) return false;
        if (dateFilter === 'MONTH' && diffDays > 30) return false;
      }
    }

    if (q) {
      const match =
        tx.referenceNo?.toLowerCase().includes(q) ||
        tx.description?.toLowerCase().includes(q) ||
        tx.borrowerName?.toLowerCase().includes(q) ||
        tx.investorName?.toLowerCase().includes(q) ||
        tx.fromWalletName?.toLowerCase().includes(q) ||
        tx.toWalletName?.toLowerCase().includes(q);
      if (!match) return false;
    }

    return true;
  });

  if (sortMode === 'OLDEST') {
    return filtered;
  }
  if (sortMode === 'NEWEST') {
    return [...filtered].reverse();
  }
  if (sortMode === 'AMOUNT_DESC') {
    return [...filtered].sort((a, b) => b.effectiveAmount - a.effectiveAmount || b.numericRef - a.numericRef);
  }
  return [...filtered].sort((a, b) => a.effectiveAmount - b.effectiveAmount || a.numericRef - b.numericRef);
}

export function paginateList<T>(items: T[], page: number, pageSize: number): PaginatedResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * safePageSize;
  const endIndex = Math.min(startIndex + safePageSize, totalItems);

  return {
    items: items.slice(startIndex, endIndex),
    currentPage,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
  };
}
