export type WithdrawalAccountingType =
  | 'PROFIT_WITHDRAWAL'
  | 'CAPITAL_WITHDRAWAL'
  | 'GENERAL_WITHDRAWAL';

export interface WithdrawalCategoryOption {
  id: string;
  label: string;
  accountingType: WithdrawalAccountingType;
}

export const WITHDRAWAL_CATEGORIES_SETTING_KEY = 'withdrawal_categories';
export const MAX_WITHDRAWAL_CATEGORIES = 30;
export const MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH = 120;

export const VALID_WITHDRAWAL_ACCOUNTING_TYPES: ReadonlySet<WithdrawalAccountingType> = new Set([
  'PROFIT_WITHDRAWAL',
  'CAPITAL_WITHDRAWAL',
  'GENERAL_WITHDRAWAL',
]);

export const WITHDRAWAL_ACCOUNTING_TYPE_META: Record<
  WithdrawalAccountingType,
  { shortLabel: string; description: string; badgeClass: string }
> = {
  PROFIT_WITHDRAWAL: {
    shortLabel: 'أثر: سحب أرباح',
    description: 'يُخصم من السيولة ومن الأرباح المستحصلة المتبقية',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  CAPITAL_WITHDRAWAL: {
    shortLabel: 'أثر: سحب رأس مال',
    description: 'يُخصم من السيولة ومن رأس المال المودع',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  GENERAL_WITHDRAWAL: {
    shortLabel: 'أثر: سحب سيولة عام',
    description: 'يُخصم من السيولة المتاحة فقط دون تعديل رأس المال أو الأرباح',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
};

export const DEFAULT_WITHDRAWAL_CATEGORIES: WithdrawalCategoryOption[] = [
  {
    id: 'profit-default',
    label: 'سحب أرباح متحققة (توزيع أرباح)',
    accountingType: 'PROFIT_WITHDRAWAL',
  },
  {
    id: 'capital-default',
    label: 'سحب جزئي من رأس المال المودع',
    accountingType: 'CAPITAL_WITHDRAWAL',
  },
  {
    id: 'general-default',
    label: 'سحب سيولة نقدية عام',
    accountingType: 'GENERAL_WITHDRAWAL',
  },
];

export function cloneDefaultWithdrawalCategories(): WithdrawalCategoryOption[] {
  return DEFAULT_WITHDRAWAL_CATEGORIES.map((item) => ({ ...item }));
}

function isValidAccountingType(val: unknown): val is WithdrawalAccountingType {
  return typeof val === 'string' && VALID_WITHDRAWAL_ACCOUNTING_TYPES.has(val as WithdrawalAccountingType);
}

/**
 * Sanitizes and normalizes withdrawal category definitions from DB JSON, API payloads,
 * or local cache. Always guarantees at least one valid entry (falls back to defaults).
 */
export function normalizeWithdrawalCategories(input: unknown): WithdrawalCategoryOption[] {
  let rawList: unknown = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return cloneDefaultWithdrawalCategories();
    try {
      rawList = JSON.parse(trimmed);
    } catch {
      return cloneDefaultWithdrawalCategories();
    }
  }

  if (!Array.isArray(rawList)) {
    return cloneDefaultWithdrawalCategories();
  }

  const normalized: WithdrawalCategoryOption[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < rawList.length && normalized.length < MAX_WITHDRAWAL_CATEGORIES; i++) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object') continue;

    const record = entry as Record<string, unknown>;
    const cleanLabel = String(record.label ?? '')
      .trim()
      .slice(0, MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH);
    if (!cleanLabel) continue;

    const accountingType: WithdrawalAccountingType = isValidAccountingType(record.accountingType)
      ? record.accountingType
      : 'GENERAL_WITHDRAWAL';

    let cleanId = String(record.id ?? '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 60);
    if (!cleanId || usedIds.has(cleanId)) {
      cleanId = `wcat-${i + 1}-${normalized.length + 1}`;
    }
    usedIds.add(cleanId);

    normalized.push({
      id: cleanId,
      label: cleanLabel,
      accountingType,
    });
  }

  return normalized.length > 0 ? normalized : cloneDefaultWithdrawalCategories();
}

export function resolveWithdrawalCategories(
  propCategories?: WithdrawalCategoryOption[] | null,
  storeCategories?: WithdrawalCategoryOption[] | null
): WithdrawalCategoryOption[] {
  if (Array.isArray(propCategories) && propCategories.length > 0) {
    return normalizeWithdrawalCategories(propCategories);
  }
  if (Array.isArray(storeCategories) && storeCategories.length > 0) {
    return normalizeWithdrawalCategories(storeCategories);
  }
  if (typeof window !== 'undefined') {
    try {
      const cached = JSON.parse(localStorage.getItem('aman_finance_live_cache') || '{}');
      if (Array.isArray(cached.withdrawalCategories) && cached.withdrawalCategories.length > 0) {
        return normalizeWithdrawalCategories(cached.withdrawalCategories);
      }
    } catch {
      // Ignore malformed cache
    }
  }
  return cloneDefaultWithdrawalCategories();
}

export function buildWithdrawalLedgerDescription(params: {
  type?: string;
  categoryLabel?: string;
  notes?: string;
  defaultBody: string;
}): string {
  const isCapital = params.type === 'CAPITAL_WITHDRAWAL';
  const cleanLabel = (params.categoryLabel || '')
    .trim()
    .slice(0, MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH);
  const trimmedNotes = (params.notes || '').trim();

  const hasCapitalMarker = (text: string) =>
    text.includes('رأس مال') || text.includes('رأس المال');

  const headingWithMarker = cleanLabel
    ? isCapital && !hasCapitalMarker(cleanLabel)
      ? `${cleanLabel} (سحب رأس مال)`
      : cleanLabel
    : '';

  if (trimmedNotes) {
    if (headingWithMarker) {
      return `${headingWithMarker} — ${trimmedNotes}`;
    }
    if (isCapital && !hasCapitalMarker(trimmedNotes)) {
      return `${trimmedNotes} (سحب رأس مال)`;
    }
    return trimmedNotes;
  }

  return headingWithMarker
    ? `${headingWithMarker} — ${params.defaultBody}`
    : params.defaultBody;
}
