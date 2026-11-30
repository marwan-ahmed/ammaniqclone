import { LedgerTransaction } from '@/types/finance';

const isCleanSequentialInt = (ref: string | number | undefined | null): number | null => {
  if (ref === undefined || ref === null) return null;
  const raw = String(ref).trim();
  if (!/^\d+$/.test(raw)) return null;
  const num = parseInt(raw, 10);
  return !isNaN(num) && num > 0 && num < 1000 ? num : null;
};

const isDepositTransaction = (tx: { type?: string; description?: string }): boolean => {
  return tx.type === 'DEPOSIT';
};

const isWithdrawalTransaction = (tx: { type?: string; investorId?: string; description?: string }): boolean => {
  return (
    tx.type === 'INVESTOR_WITHDRAWAL' ||
    tx.type === 'WITHDRAWAL' ||
    tx.type === 'PROFIT_DISTRIBUTION' ||
    (tx.type === 'EXPENSE' && Boolean(tx.description?.includes('سحب')))
  );
};

const resolveCategorySequentialNo = (
  tx: { id?: string; referenceNo?: string | number; date?: string; description?: string },
  categoryTxs: LedgerTransaction[],
  prioritizeFounding: boolean = false
): string => {
  const cleanOwn = isCleanSequentialInt(tx.referenceNo);
  if (cleanOwn !== null) {
    const cleanStr = String(cleanOwn);
    const sameRefCount = categoryTxs.filter((t) => {
      const n = isCleanSequentialInt(t.referenceNo);
      return n !== null && String(n) === cleanStr;
    }).length;
    if (sameRefCount <= 1) {
      return cleanStr;
    }
  }

  if (categoryTxs.length > 0) {
    const sorted = categoryTxs.slice().sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);

      if (prioritizeFounding) {
        const aFounding = a.description?.includes('تأسيسي') ? 0 : 1;
        const bFounding = b.description?.includes('تأسيسي') ? 0 : 1;
        if (aFounding !== bFounding) return aFounding - bFounding;
      }

      const numA = isCleanSequentialInt(a.referenceNo);
      const numB = isCleanSequentialInt(b.referenceNo);
      if (numA !== null && numB !== null && numA !== numB) {
        return numA - numB;
      }

      return (a.id || '').localeCompare(b.id || '');
    });

    const idx = sorted.findIndex(
      (t) =>
        (tx.id && t.id === tx.id) ||
        (!tx.id && tx.referenceNo !== undefined && t.referenceNo === String(tx.referenceNo))
    );
    if (idx !== -1) {
      return String(1 + idx);
    }
  }

  return formatDepositReceiptNo(tx.referenceNo);
};

/**
 * Calculates the next sequential receipt number for investor cash withdrawals.
 * Ensures the sequence starts at 1, 2, 3, 4, and so on.
 */
export function getNextInvestorWithdrawalReceiptNumber(
  transactions?: LedgerTransaction[],
  resetEpoch?: string | null
): string {
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return '1';
  }

  const epochDate = resetEpoch && !isNaN(Date.parse(resetEpoch))
    ? resetEpoch.split('T')[0]
    : null;

  // Filter transactions that represent investor cash withdrawals
  const withdrawalTxs = transactions.filter((tx) => {
    if (epochDate && tx.date < epochDate) return false;
    return isWithdrawalTransaction(tx);
  });

  const numericRefs: number[] = [];

  for (const tx of withdrawalTxs) {
    const num = isCleanSequentialInt(tx.referenceNo);
    if (num !== null) {
      numericRefs.push(num);
    }
  }

  if (numericRefs.length > 0) {
    return String(Math.max(...numericRefs) + 1);
  }

  return '1';
}

/**
 * Calculates the next sequential receipt number for capital deposits (إيداع رأس مال).
 * Ensures the sequence starts at 1, 2, 3, 4, and so on.
 */
export function getNextDepositReceiptNumber(
  transactions?: LedgerTransaction[],
  resetEpoch?: string | null
): string {
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return '1';
  }

  const epochDate = resetEpoch && !isNaN(Date.parse(resetEpoch))
    ? resetEpoch.split('T')[0]
    : null;

  // Strictly filter DEPOSIT transactions (do NOT match PAYMENT_RECEIVED descriptions mentioning 'تغذية')
  const depositTxs = transactions.filter((tx) => {
    if (epochDate && tx.date < epochDate) return false;
    return isDepositTransaction(tx);
  });

  const numericRefs: number[] = [];

  for (const tx of depositTxs) {
    const num = isCleanSequentialInt(tx.referenceNo);
    if (num !== null) {
      numericRefs.push(num);
    }
  }

  if (numericRefs.length > 0) {
    return String(Math.max(...numericRefs) + 1);
  }

  return '1';
}

/**
 * Formats a deposit receipt number to clean sequence (1, 2, 3, 4...)
 * Handles legacy random numbers (like DEP-5850 or 5850) and resets them to clean sequence.
 */
export function formatDepositReceiptNo(ref: string | number | undefined | null): string {
  if (!ref) return '1';
  const str = String(ref).trim();

  // If already pure integer
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    // Random legacy numbers from Math.floor(1000 + Math.random() * 9000) or 0
    if (num <= 0 || num >= 1000) {
      return '1';
    }
    return String(num);
  }

  // Legacy random prefix DEP-xxxx
  if (str.startsWith('DEP-')) {
    const match = str.match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > 0 && num < 1000) return String(num);
    }
    return '1';
  }

  const match = str.match(/(\d+)$/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num <= 0 || num >= 1000) return '1';
    return String(num);
  }

  const digitsOnly = str.replace(/\D/g, '');
  if (digitsOnly) {
    const num = parseInt(digitsOnly, 10);
    if (num <= 0 || num >= 1000) return '1';
    return String(num);
  }

  return '1';
}

/**
 * Resolves the sequential receipt number for a specific deposit transaction (1, 2, 3, 4...).
 * Respects clean sequential numbers already saved on the transaction, and computes
 * chronological 1-based index for legacy/random deposit records.
 */
export function getDepositReceiptNumber(
  tx: { id?: string; referenceNo?: string | number; date?: string; description?: string },
  allTransactions?: LedgerTransaction[],
  resetEpoch?: string | null
): string {
  if (Array.isArray(allTransactions) && allTransactions.length > 0) {
    const epochDate = resetEpoch && !isNaN(Date.parse(resetEpoch))
      ? resetEpoch.split('T')[0]
      : null;

    const depositTxs = allTransactions.filter((t) => {
      if (epochDate && t.date < epochDate) return false;
      return isDepositTransaction(t);
    });

    return resolveCategorySequentialNo(tx, depositTxs, true);
  }

  return formatDepositReceiptNo(tx.referenceNo);
}

/**
 * Resolves the clean sequential voucher/receipt number (رقم السند/الوصل) for any transaction (1, 2, 3, 4...)
 * according to the strict system rules:
 * - Sequential integers 1, 2, 3, 4... without legacy prefixes (DEP-, PUR-, PAY-, REF-)
 * - Respects clean stored sequential integers (1..999) without scrambling by UUID
 * - Discards random thousands (>= 1000) and resolves clean chronological sequence per category
 * - Harmonizes on-screen statement entries with printed vouchers and receipts
 */
export function resolveTransactionVoucherNo(
  tx: LedgerTransaction | { id?: string; referenceNo?: string | number; type?: string; date?: string; description?: string },
  allTransactions?: LedgerTransaction[],
  resetEpoch?: string | null
): string {
  if (!tx) return '1';

  const epochDate = resetEpoch && !isNaN(Date.parse(resetEpoch))
    ? resetEpoch.split('T')[0]
    : null;

  const filterByEpoch = (list: LedgerTransaction[]) =>
    epochDate ? list.filter((t) => t.date >= epochDate) : list;

  // 1. Deposits (strictly type === 'DEPOSIT' so PAYMENT_RECEIVED with 'تغذية' is never misclassified)
  if (isDepositTransaction(tx)) {
    return getDepositReceiptNumber(tx, allTransactions, resetEpoch);
  }

  // 2. Installment payments (سداد قسط)
  if (tx.type === 'PAYMENT_RECEIVED') {
    if (Array.isArray(allTransactions) && allTransactions.length > 0) {
      const paymentTxs = filterByEpoch(allTransactions.filter((t) => t.type === 'PAYMENT_RECEIVED'));
      return resolveCategorySequentialNo(tx, paymentTxs);
    }
  }

  // 3. Inventory Purchases (شراء مواد)
  if (tx.type === 'PURCHASE_INVENTORY') {
    if (Array.isArray(allTransactions) && allTransactions.length > 0) {
      const purTxs = filterByEpoch(allTransactions.filter((t) => t.type === 'PURCHASE_INVENTORY'));
      return resolveCategorySequentialNo(tx, purTxs);
    }
  }

  // 4. Cash Withdrawals / Profit distributions
  if (isWithdrawalTransaction(tx)) {
    if (Array.isArray(allTransactions) && allTransactions.length > 0) {
      const wthTxs = filterByEpoch(allTransactions.filter((t) => isWithdrawalTransaction(t)));
      return resolveCategorySequentialNo(tx, wthTxs);
    }
  }

  // 5. Referral Commissions (عمولات الإحالة)
  if (tx.type === 'REFERRAL_COMMISSION') {
    if (Array.isArray(allTransactions) && allTransactions.length > 0) {
      const refTxs = filterByEpoch(allTransactions.filter((t) => t.type === 'REFERRAL_COMMISSION'));
      return resolveCategorySequentialNo(tx, refTxs);
    }
  }

  // 6. Customer financing contracts (ISSUE_INSTALLMENT)
  if (
    tx.type === 'ISSUE_INSTALLMENT' ||
    tx.description?.includes('عقد تقسيط') ||
    tx.description?.includes('تمويل')
  ) {
    const rawRef = String(tx.referenceNo || '').trim();
    const digitsOnly = rawRef.replace(/\D/g, '');
    if (digitsOnly) {
      const n = parseInt(digitsOnly, 10);
      if (n > 0 && n < 1000) return String(n);
    }
  }

  // 7. Generic clean-up of pure positive integers < 1000
  const cleanOwn = isCleanSequentialInt(tx.referenceNo);
  if (cleanOwn !== null) return String(cleanOwn);

  const raw = String(tx.referenceNo || '').trim();
  const match = raw.match(/(\d+)$/);
  if (match) {
    const n = parseInt(match[1], 10);
    if (n > 0 && n < 1000) return String(n);
  }

  return '1';
}
