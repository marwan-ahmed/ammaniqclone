import { Borrower, Investor, LedgerTransaction } from '@/types/finance';

export const IRAQ_TIMEZONE = 'Asia/Baghdad';

export type DailyCollectionSortBy =
  | 'TIME_DESC'
  | 'TIME_ASC'
  | 'AMOUNT_DESC'
  | 'AMOUNT_ASC'
  | 'BORROWER_ASC'
  | 'BORROWER_DESC';

export interface DailyCollectionRow {
  id: string;
  referenceNo: string;
  dateKey: string;
  timeLabel: string;
  sortTimeMs: number;
  borrowerId?: string;
  borrowerName: string;
  investorId: string;
  investorName: string;
  isCompanyFunded: boolean;
  amountIQD: number;
  investorShareIQD: number;
  investorPrincipalIQD: number;
  investorProfitIQD: number;
  companyShareIQD: number;
  companyNetProfitIQD: number;
  referrerProfitIQD: number;
  description: string;
}

export interface DailyCollectionSummary {
  count: number;
  totalAmountIQD: number;
  totalInvestorShareIQD: number;
  totalInvestorPrincipalIQD: number;
  totalInvestorProfitIQD: number;
  totalCompanyShareIQD: number;
  totalCompanyNetProfitIQD: number;
  totalReferrerProfitIQD: number;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns `YYYY-MM-DD` in Iraq local time (`Asia/Baghdad`, 00:00:00–23:59:59).
 * Date-only strings (`YYYY-MM-DD`) are preserved verbatim without timezone shift.
 */
export function getIraqDateKey(input?: string | Date | null): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (DATE_ONLY_REGEX.test(trimmed)) return trimmed;
  }

  const dateObj = input instanceof Date ? input : input ? new Date(input) : new Date();
  if (Number.isNaN(dateObj.getTime())) {
    return getIraqDateKey(new Date());
  }

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IRAQ_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj);
}

/**
 * Returns formatted local Iraq time (HH:mm) for full ISO timestamps; empty for date-only values.
 */
export function getIraqTimeLabel(input?: string | Date | null): string {
  if (!input) return '';
  if (typeof input === 'string' && DATE_ONLY_REGEX.test(input.trim())) return '';

  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) return '';

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: IRAQ_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(dateObj)
    .replace('am', 'ص')
    .replace('pm', 'م')
    .replace('AM', 'ص')
    .replace('PM', 'م');
}

/**
 * Milliseconds remaining until next 00:00:01 in Iraq local time (`Asia/Baghdad`).
 */
export function getMsUntilNextIraqMidnight(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IRAQ_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const second = Number(parts.find((p) => p.type === 'second')?.value ?? 0);

  const elapsedSeconds = hour * 3600 + minute * 60 + second;
  const remainingSeconds = Math.max(1, 86400 - elapsedSeconds + 1);
  return remainingSeconds * 1000;
}

/**
 * Extracts strictly installment payment collections (`PAYMENT_RECEIVED`) belonging to
 * the exact target day (00:00–23:59 Iraq time) with 100% dinar conservation:
 * `investorShareIQD + companyShareIQD === amountIQD`.
 */
export function buildDailyCollectionRows(
  transactions: LedgerTransaction[],
  options: {
    targetDateKey: string;
    investors?: Pick<Investor, 'id' | 'name' | 'walletId'>[];
    borrowers?: Pick<Borrower, 'id' | 'name'>[];
    companyWalletId?: string;
  }
): DailyCollectionRow[] {
  const { targetDateKey, investors = [], borrowers = [], companyWalletId } = options;
  const investorById = new Map(investors.map((inv) => [inv.id, inv]));
  const investorByWallet = new Map(investors.map((inv) => [inv.walletId, inv]));
  const borrowerById = new Map(borrowers.map((b) => [b.id, b]));

  const rows: DailyCollectionRow[] = [];

  for (const tx of transactions || []) {
    if (tx.type !== 'PAYMENT_RECEIVED') continue;
    if (tx.id?.startsWith('tx-direct-')) continue;

    const rawDateSource = tx.timestamp || tx.date;
    if (!rawDateSource) continue;

    const dateKey = getIraqDateKey(rawDateSource);
    if (dateKey !== targetDateKey) continue;

    const amountIQD = Math.max(0, Number(tx.amountIQD || 0));
    const matchedInvestor =
      (tx.investorId ? investorById.get(tx.investorId) : undefined) ||
      (tx.toWalletId ? investorByWallet.get(tx.toWalletId) : undefined);

    const isCompanyFunded =
      !matchedInvestor &&
      (!tx.investorId ||
        tx.investorId === 'COMPANY_MAIN' ||
        tx.investorId === 'company-s' ||
        tx.investorId === 'wallet-company' ||
        (Boolean(companyWalletId) &&
          (tx.investorId === companyWalletId || tx.toWalletId === companyWalletId)));

    let investorShareIQD = 0;
    let investorPrincipalIQD = 0;
    let investorProfitIQD = 0;
    let companyShareIQD = 0;
    let companyNetProfitIQD = 0;
    let referrerProfitIQD = 0;

    if (isCompanyFunded) {
      companyShareIQD = amountIQD;
      companyNetProfitIQD = amountIQD;
    } else {
      const companyNet = Math.max(0, Number(tx.companyProfitShareIQD || 0));
      const referrerProfit = Math.max(0, Number(tx.referrerProfitShareIQD || 0));
      companyShareIQD = Math.min(amountIQD, companyNet + referrerProfit);
      investorShareIQD = Math.max(0, amountIQD - companyShareIQD);
      investorProfitIQD = Math.min(
        investorShareIQD,
        Math.max(0, Number(tx.investorProfitShareIQD || 0))
      );
      investorPrincipalIQD = Math.max(0, investorShareIQD - investorProfitIQD);
      companyNetProfitIQD = Math.min(companyShareIQD, companyNet);
      referrerProfitIQD = Math.max(0, companyShareIQD - companyNetProfitIQD);
    }

    const matchedBorrower = tx.borrowerId ? borrowerById.get(tx.borrowerId) : undefined;
    const borrowerName =
      tx.borrowerName || matchedBorrower?.name || tx.fromWalletName || 'زبون غير محدد';
    const investorName = isCompanyFunded
      ? 'صندوق الشركة الرئيسي'
      : tx.investorName || matchedInvestor?.name || tx.toWalletName || 'مستثمر';

    const parsedTime = tx.timestamp ? Date.parse(tx.timestamp) : Date.parse(tx.date);

    rows.push({
      id: tx.id,
      referenceNo: tx.referenceNo || '—',
      dateKey,
      timeLabel: getIraqTimeLabel(tx.timestamp),
      sortTimeMs: Number.isNaN(parsedTime) ? 0 : parsedTime,
      borrowerId: tx.borrowerId,
      borrowerName,
      investorId: isCompanyFunded ? 'COMPANY' : matchedInvestor?.id || tx.investorId || 'UNKNOWN',
      investorName,
      isCompanyFunded,
      amountIQD,
      investorShareIQD,
      investorPrincipalIQD,
      investorProfitIQD,
      companyShareIQD,
      companyNetProfitIQD,
      referrerProfitIQD,
      description: tx.description || '',
    });
  }

  return rows;
}

export function filterAndSortDailyCollections(
  rows: DailyCollectionRow[],
  options: {
    searchQuery?: string;
    investorFilter?: string;
    sortBy?: DailyCollectionSortBy;
  }
): DailyCollectionRow[] {
  const { searchQuery = '', investorFilter = 'ALL', sortBy = 'TIME_DESC' } = options;
  const q = searchQuery.trim().toLowerCase();

  const filtered = (rows || []).filter((row) => {
    if (investorFilter !== 'ALL') {
      if (investorFilter === 'COMPANY') {
        if (!row.isCompanyFunded) return false;
      } else if (row.investorId !== investorFilter) {
        return false;
      }
    }

    if (q) {
      const hit =
        row.borrowerName.toLowerCase().includes(q) ||
        row.investorName.toLowerCase().includes(q) ||
        row.referenceNo.toLowerCase().includes(q) ||
        row.description.toLowerCase().includes(q);
      if (!hit) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'TIME_ASC':
        return a.sortTimeMs - b.sortTimeMs || a.id.localeCompare(b.id);
      case 'AMOUNT_DESC':
        return b.amountIQD - a.amountIQD || b.sortTimeMs - a.sortTimeMs;
      case 'AMOUNT_ASC':
        return a.amountIQD - b.amountIQD || b.sortTimeMs - a.sortTimeMs;
      case 'BORROWER_ASC':
        return a.borrowerName.localeCompare(b.borrowerName, 'ar');
      case 'BORROWER_DESC':
        return b.borrowerName.localeCompare(a.borrowerName, 'ar');
      case 'TIME_DESC':
      default:
        return b.sortTimeMs - a.sortTimeMs || b.id.localeCompare(a.id);
    }
  });
}

export function summarizeDailyCollections(rows: DailyCollectionRow[]): DailyCollectionSummary {
  return (rows || []).reduce<DailyCollectionSummary>(
    (acc, r) => {
      acc.count += 1;
      acc.totalAmountIQD += r.amountIQD;
      acc.totalInvestorShareIQD += r.investorShareIQD;
      acc.totalInvestorPrincipalIQD += r.investorPrincipalIQD;
      acc.totalInvestorProfitIQD += r.investorProfitIQD;
      acc.totalCompanyShareIQD += r.companyShareIQD;
      acc.totalCompanyNetProfitIQD += r.companyNetProfitIQD;
      acc.totalReferrerProfitIQD += r.referrerProfitIQD;
      return acc;
    },
    {
      count: 0,
      totalAmountIQD: 0,
      totalInvestorShareIQD: 0,
      totalInvestorPrincipalIQD: 0,
      totalInvestorProfitIQD: 0,
      totalCompanyShareIQD: 0,
      totalCompanyNetProfitIQD: 0,
      totalReferrerProfitIQD: 0,
    }
  );
}
