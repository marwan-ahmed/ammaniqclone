import { Borrower, InstallmentScheduleItem } from '@/types/finance';
import { isBorrowerSettled, InstallmentDueInfo } from '@/utils/installmentDates';

export type GuarantorStatusFilter = 'ALL' | 'ACTIVE' | 'SETTLED';
export type GuarantorSortOption =
  | 'NAME_ASC'
  | 'NAME_DESC'
  | 'DEBT_DESC'
  | 'DEBT_ASC'
  | 'DEPARTMENT_ASC';

export type ScheduleSortOption =
  | 'DUE_ASC'
  | 'DUE_DESC'
  | 'AMOUNT_DESC'
  | 'AMOUNT_ASC'
  | 'BORROWER_ASC';

export interface GuarantorDirectoryRow {
  name: string;
  phone: string;
  nationalId: string;
  address?: string;
  department?: string;
  letterNumber?: string;
  letterDate?: string;
  borrowerId: string;
  borrowerName: string;
  borrowerPhone: string;
  borrowerCity: string;
  borrowerStatus: Borrower['status'];
  isSettled: boolean;
  totalFinancedIQD: number;
  remainingDebtIQD: number;
}

export interface ScheduleDirectoryRow extends InstallmentScheduleItem {
  contractNumber: string;
  invoiceNumber: string;
  borrowerName: string;
  borrowerId: string;
  investorName: string;
  inventoryItemName: string;
  dueInfo: InstallmentDueInfo;
}

const compareArabic = (a: string, b: string): number =>
  (a || '').localeCompare(b || '', 'ar', { sensitivity: 'base' });

export function filterAndSortGuarantors(
  borrowers: Borrower[],
  options: {
    searchQuery: string;
    departmentFilter: string;
    statusFilter: GuarantorStatusFilter;
    sortBy: GuarantorSortOption;
  }
): GuarantorDirectoryRow[] {
  const q = options.searchQuery.trim().toLowerCase();
  const qRaw = options.searchQuery.trim();

  const rows: GuarantorDirectoryRow[] = borrowers.flatMap((b) => {
    const settled = isBorrowerSettled(b);
    return (b.guarantors || []).map((g) => ({
      ...g,
      borrowerId: b.id,
      borrowerName: b.name,
      borrowerPhone: b.phone,
      borrowerCity: b.city || 'سامراء',
      borrowerStatus: b.status,
      isSettled: settled,
      totalFinancedIQD: b.totalFinancedIQD,
      remainingDebtIQD: b.remainingDebtIQD
    }));
  });

  const filtered = rows.filter((g) => {
    const matchesSearch =
      !q ||
      g.name.toLowerCase().includes(q) ||
      g.phone.includes(qRaw) ||
      g.borrowerName.toLowerCase().includes(q) ||
      (g.department ? g.department.toLowerCase().includes(q) : false) ||
      (g.nationalId ? g.nationalId.includes(qRaw) : false);
    if (!matchesSearch) return false;
    if (options.departmentFilter !== 'ALL' && (g.department || '').trim() !== options.departmentFilter) {
      return false;
    }
    if (options.statusFilter === 'ACTIVE' && g.isSettled) return false;
    if (options.statusFilter === 'SETTLED' && !g.isSettled) return false;
    return true;
  });

  return [...filtered].sort((a, b) => compareGuarantors(a, b, options.sortBy));
}

function compareGuarantors(
  a: GuarantorDirectoryRow,
  b: GuarantorDirectoryRow,
  sortBy: GuarantorSortOption
): number {
  switch (sortBy) {
    case 'NAME_DESC':
      return compareArabic(b.name, a.name);
    case 'DEBT_DESC':
      return b.remainingDebtIQD - a.remainingDebtIQD || compareArabic(a.name, b.name);
    case 'DEBT_ASC':
      return a.remainingDebtIQD - b.remainingDebtIQD || compareArabic(a.name, b.name);
    case 'DEPARTMENT_ASC':
      return compareArabic(a.department || 'ي', b.department || 'ي') || compareArabic(a.name, b.name);
    case 'NAME_ASC':
    default:
      return compareArabic(a.name, b.name);
  }
}

export function sortScheduleRows<T extends ScheduleDirectoryRow>(
  schedules: T[],
  sortBy: ScheduleSortOption
): T[] {
  return [...schedules].sort((a, b) => {
    switch (sortBy) {
      case 'DUE_DESC':
        return (b.dueDate || '').localeCompare(a.dueDate || '');
      case 'AMOUNT_DESC':
        return b.amountIQD - a.amountIQD;
      case 'AMOUNT_ASC':
        return a.amountIQD - b.amountIQD;
      case 'BORROWER_ASC':
        return compareArabic(a.borrowerName, b.borrowerName) || (a.dueDate || '').localeCompare(b.dueDate || '');
      case 'DUE_ASC':
      default:
        return (a.dueDate || '').localeCompare(b.dueDate || '');
    }
  });
}
