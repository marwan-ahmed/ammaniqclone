import { Borrower, InstallmentContract, LedgerTransaction } from '@/types/finance';
import { isInvestorProfitWithdrawalTx } from '@/utils/investorProfits';
import { getIraqDateKey, getIraqTimeLabel } from '@/utils/dailyCollections';

export type ProfitLedgerCategory =
  | 'ALL'
  | 'INSTALLMENT_PROFIT'
  | 'REFERRAL_COMMISSION'
  | 'PROFIT_WITHDRAWAL';

export type ProfitLedgerSortBy = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

export interface InvestorProfitLedgerRow {
  id: string;
  date: string;
  timeLabel: string;
  sortMs: number;
  referenceNo: string;
  category: Exclude<ProfitLedgerCategory, 'ALL'>;
  categoryLabel: string;
  direction: 'IN' | 'OUT';
  amountIQD: number;
  signedAmountIQD: number;
  runningBalanceAfterIQD: number;
  grossInstallmentAmountIQD?: number;
  principalReturnedIQD?: number;
  companyShareIQD?: number;
  borrowerName?: string;
  description: string;
  sourceTx?: LedgerTransaction;
}

export interface InvestorProfitLedgerCounts {
  ALL: number;
  INSTALLMENT_PROFIT: number;
  REFERRAL_COMMISSION: number;
  PROFIT_WITHDRAWAL: number;
}

const CATEGORY_ORDER: Record<Exclude<ProfitLedgerCategory, 'ALL'>, number> = {
  INSTALLMENT_PROFIT: 1,
  REFERRAL_COMMISSION: 2,
  PROFIT_WITHDRAWAL: 3,
};

/**
 * Builds the complete chronological Collected Profits Ledger for a specific investor,
 * including every installment profit received, every referral commission earned,
 * and every profit withdrawal — with an exact running balance after every row.
 */
export function buildInvestorProfitLedgerRows(params: {
  investorId: string;
  walletId?: string;
  contracts: InstallmentContract[];
  transactions: LedgerTransaction[];
  borrowers?: Pick<Borrower, 'id' | 'name'>[];
}): InvestorProfitLedgerRow[] {
  const { investorId, walletId, contracts, transactions, borrowers = [] } = params;
  const borrowerById = new Map(borrowers.map((b) => [b.id, b.name]));

  const rows: InvestorProfitLedgerRow[] = [];
  let ledgerDirectSum = 0;

  for (const tx of transactions || []) {
    // 1. Direct installment profit earned by investor
    if (tx.type === 'PAYMENT_RECEIVED' && tx.investorId === investorId) {
      const invProfit = Math.max(0, Number(tx.investorProfitShareIQD || 0));
      if (invProfit > 0) {
        ledgerDirectSum += invProfit;
        const gross = Math.max(0, Number(tx.amountIQD || 0));
        const companyShare = Math.min(
          gross,
          Math.max(0, Number(tx.companyProfitShareIQD || 0)) +
            Math.max(0, Number(tx.referrerProfitShareIQD || 0))
        );
        const principalReturned = Math.max(0, gross - companyShare - invProfit);
        const rawDate = tx.timestamp || tx.date;
        const dateKey = rawDate ? getIraqDateKey(rawDate) : '';
        const parsedMs = tx.timestamp ? Date.parse(tx.timestamp) : Date.parse(tx.date || '');

        rows.push({
          id: tx.id,
          date: dateKey || tx.date || '',
          timeLabel: getIraqTimeLabel(tx.timestamp),
          sortMs: Number.isNaN(parsedMs) ? 0 : parsedMs,
          referenceNo: tx.referenceNo || '—',
          category: 'INSTALLMENT_PROFIT',
          categoryLabel: 'ربح قسط',
          direction: 'IN',
          amountIQD: invProfit,
          signedAmountIQD: invProfit,
          runningBalanceAfterIQD: 0,
          grossInstallmentAmountIQD: gross,
          principalReturnedIQD: principalReturned,
          companyShareIQD: companyShare,
          borrowerName:
            tx.borrowerName ||
            (tx.borrowerId ? borrowerById.get(tx.borrowerId) : undefined) ||
            tx.fromWalletName ||
            undefined,
          description: tx.description || 'حصة أرباح المستثمر من سداد قسط تقسيط',
          sourceTx: tx,
        });
      }
      continue;
    }

    // 2. Referral commission earned by investor as referrer
    if (
      tx.type === 'REFERRAL_COMMISSION' &&
      (tx.investorId === investorId || (Boolean(walletId) && tx.toWalletId === walletId))
    ) {
      const commAmount = Math.max(0, Number(tx.amountIQD || 0));
      if (commAmount > 0) {
        const rawDate = tx.timestamp || tx.date;
        const dateKey = rawDate ? getIraqDateKey(rawDate) : '';
        const parsedMs = tx.timestamp ? Date.parse(tx.timestamp) : Date.parse(tx.date || '');

        rows.push({
          id: tx.id,
          date: dateKey || tx.date || '',
          timeLabel: getIraqTimeLabel(tx.timestamp),
          sortMs: Number.isNaN(parsedMs) ? 0 : parsedMs,
          referenceNo: tx.referenceNo || '—',
          category: 'REFERRAL_COMMISSION',
          categoryLabel: 'عمولة إحالة',
          direction: 'IN',
          amountIQD: commAmount,
          signedAmountIQD: commAmount,
          runningBalanceAfterIQD: 0,
          borrowerName:
            tx.borrowerName ||
            (tx.borrowerId ? borrowerById.get(tx.borrowerId) : undefined) ||
            undefined,
          description: tx.description || 'عمولة إحالة مستحقة للمُحيل',
          sourceTx: tx,
        });
      }
      continue;
    }

    // 3. Profit withdrawals deducted from collected profits
    if (isInvestorProfitWithdrawalTx(tx, investorId, walletId)) {
      const wAmount = Math.max(0, Number(tx.amountIQD || 0));
      if (wAmount > 0) {
        const rawDate = tx.timestamp || tx.date;
        const dateKey = rawDate ? getIraqDateKey(rawDate) : '';
        const parsedMs = tx.timestamp ? Date.parse(tx.timestamp) : Date.parse(tx.date || '');

        rows.push({
          id: tx.id,
          date: dateKey || tx.date || '',
          timeLabel: getIraqTimeLabel(tx.timestamp),
          sortMs: Number.isNaN(parsedMs) ? 0 : parsedMs,
          referenceNo: tx.referenceNo || '—',
          category: 'PROFIT_WITHDRAWAL',
          categoryLabel: 'سحب أرباح',
          direction: 'OUT',
          amountIQD: wAmount,
          signedAmountIQD: -wAmount,
          runningBalanceAfterIQD: 0,
          description: tx.description || 'سحب نقدي من الأرباح المستحصلة',
          sourceTx: tx,
        });
      }
    }
  }

  // Legacy fallback: if PAID installment schedules exist with no ledger investorProfitShareIQD
  if (ledgerDirectSum === 0) {
    for (const c of (contracts || []).filter((ct) => ct.investorId === investorId)) {
      for (const s of (c.schedules || []).filter((sch) => sch.status === 'PAID')) {
        const invProfit = Math.max(0, Number(s.investorProfitShareIQD || 0));
        if (invProfit <= 0) continue;
        const dateStr = s.paidDate || s.dueDate || '';
        const parsedMs = Date.parse(dateStr);
        rows.push({
          id: `legacy-profit-${c.id}-${s.id}`,
          date: dateStr ? getIraqDateKey(dateStr) : '',
          timeLabel: '',
          sortMs: Number.isNaN(parsedMs) ? 0 : parsedMs,
          referenceNo: String(s.receiptNumber || s.installmentNumber),
          category: 'INSTALLMENT_PROFIT',
          categoryLabel: 'ربح قسط',
          direction: 'IN',
          amountIQD: invProfit,
          signedAmountIQD: invProfit,
          runningBalanceAfterIQD: 0,
          grossInstallmentAmountIQD: Math.max(0, Number(s.amountIQD || 0)),
          principalReturnedIQD: Math.max(0, Number(s.principalAmountIQD || 0)),
          companyShareIQD:
            Math.max(0, Number(s.companyProfitShareIQD || 0)) +
            Math.max(0, Number(s.referrerProfitShareIQD || 0)),
          borrowerName: c.borrowerName,
          description: `حصة أرباح المستثمر من القسط رقم ${s.installmentNumber} للعقد #${c.contractNumber}`,
        });
      }
    }
  }

  // Sort chronologically ascending to calculate exact running balance
  rows.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortMs !== b.sortMs) return a.sortMs - b.sortMs;
    const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
    if (catDiff !== 0) return catDiff;
    return a.id.localeCompare(b.id);
  });

  // True accounting running balance (never clamped at 0 so advance/overdrawn withdrawals
  // are never erased and the final row always reconciles 100% with netProfitsBalanceIQD)
  let runningBalance = 0;
  for (const row of rows) {
    runningBalance += row.signedAmountIQD;
    row.runningBalanceAfterIQD = runningBalance;
  }

  return rows;
}

export function summarizeInvestorProfitLedgerCounts(
  rows: InvestorProfitLedgerRow[]
): InvestorProfitLedgerCounts {
  const counts: InvestorProfitLedgerCounts = {
    ALL: rows.length,
    INSTALLMENT_PROFIT: 0,
    REFERRAL_COMMISSION: 0,
    PROFIT_WITHDRAWAL: 0,
  };
  for (const r of rows) {
    counts[r.category] += 1;
  }
  return counts;
}

export function filterAndSortInvestorProfitLedger(
  rows: InvestorProfitLedgerRow[],
  options: {
    category?: ProfitLedgerCategory;
    startDate?: string;
    endDate?: string;
    searchQuery?: string;
    sortBy?: ProfitLedgerSortBy;
  }
): InvestorProfitLedgerRow[] {
  const {
    category = 'ALL',
    startDate = '',
    endDate = '',
    searchQuery = '',
    sortBy = 'DATE_DESC',
  } = options;
  const q = searchQuery.trim().toLowerCase();

  const filtered = (rows || []).filter((r) => {
    if (category !== 'ALL' && r.category !== category) return false;
    if (startDate && r.date && r.date < startDate) return false;
    if (endDate && r.date && r.date > endDate) return false;
    if (q) {
      const hit =
        (r.borrowerName || '').toLowerCase().includes(q) ||
        r.referenceNo.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.categoryLabel.toLowerCase().includes(q) ||
        r.date.includes(q);
      if (!hit) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'DATE_ASC':
        return a.date.localeCompare(b.date) || a.sortMs - b.sortMs || a.id.localeCompare(b.id);
      case 'AMOUNT_DESC':
        return b.amountIQD - a.amountIQD || b.sortMs - a.sortMs;
      case 'AMOUNT_ASC':
        return a.amountIQD - b.amountIQD || b.sortMs - a.sortMs;
      case 'DATE_DESC':
      default:
        return b.date.localeCompare(a.date) || b.sortMs - a.sortMs || b.id.localeCompare(a.id);
    }
  });
}
