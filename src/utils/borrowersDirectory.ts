import { Borrower, InstallmentContract } from '@/types/finance';
import { getBorrowerDueSummary, isBorrowerSettled } from '@/utils/installmentDates';
import { toEnglishDigits } from '@/utils/formatters';

export type BorrowerStatusFilter = 'ALL' | 'ACTIVE' | 'SETTLED' | 'DEFAULTED';
export type BorrowerComplianceFilter = 'ALL' | 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING' | 'ON_TRACK';
export type BorrowerGuarantorFilter = 'ALL' | 'WITH_GUARANTOR' | 'WITHOUT_GUARANTOR';
export type BorrowerSortOption =
  | 'DEFAULT'
  | 'NAME_ASC'
  | 'NAME_DESC'
  | 'DEBT_DESC'
  | 'DEBT_ASC'
  | 'FINANCED_DESC'
  | 'DATE_DESC'
  | 'DATE_ASC'
  | 'OVERDUE_FIRST';

export type PageSizeOption = 25 | 50 | 100 | 200;
export const PAGE_SIZE_OPTIONS: PageSizeOption[] = [25, 50, 100, 200];

export interface BorrowerDirectoryFilterState {
  searchQuery: string;
  statusFilter: BorrowerStatusFilter;
  complianceFilter: BorrowerComplianceFilter;
  guarantorFilter: BorrowerGuarantorFilter;
  cityFilter: string;
  introducerFilter: string;
  investorFilter: string;
  sortBy: BorrowerSortOption;
}

export interface FilteredBorrowersSummary {
  count: number;
  totalFinancedIQD: number;
  totalRepaidIQD: number;
  totalRemainingIQD: number;
  overdueCount: number;
  withoutGuarantorCount: number;
}

export interface BorrowerFilterOptions {
  cities: string[];
  introducers: string[];
  investors: { id: string; name: string }[];
  departments: string[];
}

export interface PaginationResult<T> {
  pageItems: T[];
  safePage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  totalItems: number;
}

const compareArabic = (a: string, b: string): number =>
  (a || '').localeCompare(b || '', 'ar', { sensitivity: 'base' });

export function extractBorrowerFilterOptions(
  borrowers: Borrower[],
  contracts: InstallmentContract[]
): BorrowerFilterOptions {
  const citySet = new Set<string>();
  const introducerSet = new Set<string>();
  const deptSet = new Set<string>();
  const investorMap = new Map<string, string>();

  for (const b of borrowers) {
    if (b.city?.trim()) citySet.add(b.city.trim());
    if (b.introducedBy?.trim()) introducerSet.add(b.introducedBy.trim());
    for (const g of b.guarantors || []) {
      if (g.department?.trim()) deptSet.add(g.department.trim());
    }
  }
  for (const c of contracts) {
    if (c.investorId && c.investorName?.trim()) {
      investorMap.set(c.investorId, c.investorName.trim());
    }
  }

  return {
    cities: Array.from(citySet).sort(compareArabic),
    introducers: Array.from(introducerSet).sort(compareArabic),
    investors: Array.from(investorMap.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => compareArabic(a.name, b.name)),
    departments: Array.from(deptSet).sort(compareArabic)
  };
}

interface BorrowerSearchHelpers {
  getContractNo?: (c: InstallmentContract) => string;
  getInvoiceNo?: (c: InstallmentContract) => string;
  referenceDate?: Date;
}

function matchesBorrowerSearch(
  b: Borrower,
  contracts: InstallmentContract[],
  q: string,
  qRaw: string,
  helpers?: BorrowerSearchHelpers
): boolean {
  if (
    b.name.toLowerCase().includes(q) ||
    b.phone.includes(qRaw) ||
    b.address.toLowerCase().includes(q) ||
    (b.city ? b.city.toLowerCase().includes(q) : false) ||
    (b.jobTitle ? b.jobTitle.toLowerCase().includes(q) : false) ||
    (b.introducedBy ? b.introducedBy.toLowerCase().includes(q) : false)
  ) {
    return true;
  }
  if (b.guarantors.some((g) => g.name.toLowerCase().includes(q) || g.phone.includes(qRaw))) {
    return true;
  }
  return contracts.some((c) => {
    if (c.borrowerId !== b.id) return false;
    const contractNo = helpers?.getContractNo ? helpers.getContractNo(c) : c.contractNumber;
    const invoiceNo = helpers?.getInvoiceNo ? helpers.getInvoiceNo(c) : String(c.invoiceNumber ?? '');
    return (
      c.contractNumber.toLowerCase().includes(q) ||
      contractNo.toLowerCase().includes(q) ||
      invoiceNo.includes(qRaw)
    );
  });
}

function matchesBorrowerFilters(
  b: Borrower,
  contracts: InstallmentContract[],
  filters: BorrowerDirectoryFilterState,
  getDue: (id: string) => ReturnType<typeof getBorrowerDueSummary>
): boolean {
  const settled = isBorrowerSettled(b);
  if (filters.statusFilter === 'ACTIVE' && settled) return false;
  if (filters.statusFilter === 'SETTLED' && !settled) return false;
  if (filters.statusFilter === 'DEFAULTED' && b.status !== 'DEFAULTED') return false;
  if (filters.guarantorFilter === 'WITH_GUARANTOR' && (!b.guarantors || b.guarantors.length === 0)) return false;
  if (filters.guarantorFilter === 'WITHOUT_GUARANTOR' && b.guarantors && b.guarantors.length > 0) return false;
  if (filters.cityFilter !== 'ALL' && (b.city || '').trim() !== filters.cityFilter) return false;
  if (filters.introducerFilter !== 'ALL' && (b.introducedBy || '').trim() !== filters.introducerFilter) return false;
  if (
    filters.investorFilter !== 'ALL' &&
    !contracts.some((c) => c.borrowerId === b.id && c.investorId === filters.investorFilter)
  ) {
    return false;
  }
  if (filters.complianceFilter !== 'ALL') {
    const dueStatus = getDue(b.id).overallStatus;
    if (filters.complianceFilter === 'ON_TRACK') {
      return dueStatus !== 'OVERDUE' && dueStatus !== 'DUE_TODAY';
    }
    return dueStatus === filters.complianceFilter;
  }
  return true;
}

function compareBorrowers(
  a: Borrower,
  b: Borrower,
  sortBy: BorrowerSortOption,
  getDue: (id: string) => ReturnType<typeof getBorrowerDueSummary>
): number {
  switch (sortBy) {
    case 'NAME_ASC':
      return compareArabic(a.name, b.name);
    case 'NAME_DESC':
      return compareArabic(b.name, a.name);
    case 'DEBT_DESC':
      return b.remainingDebtIQD - a.remainingDebtIQD || compareArabic(a.name, b.name);
    case 'DEBT_ASC':
      return a.remainingDebtIQD - b.remainingDebtIQD || compareArabic(a.name, b.name);
    case 'FINANCED_DESC':
      return b.totalFinancedIQD - a.totalFinancedIQD || compareArabic(a.name, b.name);
    case 'DATE_DESC':
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    case 'DATE_ASC':
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    case 'OVERDUE_FIRST': {
      const rank = (id: string) => {
        const s = getDue(id).overallStatus;
        return s === 'OVERDUE' ? 0 : s === 'DUE_TODAY' ? 1 : s === 'UPCOMING' ? 2 : 3;
      };
      const diff = rank(a.id) - rank(b.id);
      if (diff !== 0) return diff;
      const daysDiff = getDue(b.id).maxDaysOverdue - getDue(a.id).maxDaysOverdue;
      return daysDiff !== 0 ? daysDiff : b.remainingDebtIQD - a.remainingDebtIQD;
    }
    default:
      return 0;
  }
}

export function filterAndSortBorrowers(
  borrowers: Borrower[],
  contracts: InstallmentContract[],
  filters: BorrowerDirectoryFilterState,
  helpers?: BorrowerSearchHelpers
): Borrower[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const qRaw = filters.searchQuery.trim();
  const refDate = helpers?.referenceDate || new Date();
  const dueMap = new Map<string, ReturnType<typeof getBorrowerDueSummary>>();
  const getDue = (id: string) => {
    let cached = dueMap.get(id);
    if (!cached) {
      cached = getBorrowerDueSummary(id, contracts, refDate);
      dueMap.set(id, cached);
    }
    return cached;
  };

  const filtered = borrowers.filter(
    (b) => (!q || matchesBorrowerSearch(b, contracts, q, qRaw, helpers)) && matchesBorrowerFilters(b, contracts, filters, getDue)
  );
  return filters.sortBy === 'DEFAULT'
    ? filtered
    : [...filtered].sort((a, b) => compareBorrowers(a, b, filters.sortBy, getDue));
}

export function summarizeFilteredBorrowers(
  borrowers: Borrower[],
  contracts: InstallmentContract[],
  referenceDate: Date = new Date()
): FilteredBorrowersSummary {
  let totalFinancedIQD = 0;
  let totalRepaidIQD = 0;
  let totalRemainingIQD = 0;
  let overdueCount = 0;
  let withoutGuarantorCount = 0;

  for (const b of borrowers) {
    totalFinancedIQD += b.totalFinancedIQD || 0;
    totalRepaidIQD += b.totalRepaidIQD || 0;
    totalRemainingIQD += b.remainingDebtIQD || 0;
    if (!b.guarantors || b.guarantors.length === 0) withoutGuarantorCount++;
    if (getBorrowerDueSummary(b.id, contracts, referenceDate).overallStatus === 'OVERDUE') overdueCount++;
  }

  return { count: borrowers.length, totalFinancedIQD, totalRepaidIQD, totalRemainingIQD, overdueCount, withoutGuarantorCount };
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: PageSizeOption
): PaginationResult<T> {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const pageItems = items.slice(startIndex, startIndex + pageSize);
  return { pageItems, safePage, totalPages, startIndex, endIndex: startIndex + pageItems.length, totalItems };
}

export function buildWhatsAppUrl(phone: string, message?: string): string | null {
  const digits = toEnglishDigits(phone || '').replace(/\D/g, '');
  if (digits.length < 9) return null;
  let normalized = digits;
  if (digits.startsWith('07') && digits.length === 11) normalized = '964' + digits.slice(1);
  else if (digits.startsWith('7') && digits.length === 10) normalized = '964' + digits;
  else if (digits.startsWith('00')) normalized = digits.slice(2);
  const base = `https://wa.me/${normalized}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
