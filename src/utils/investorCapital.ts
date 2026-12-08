type CapitalLedgerLike = {
  type: string;
  investorId?: string | null;
  fromWalletId?: string | null;
  toWalletId?: string | null;
  amountIQD: number;
  description?: string | null;
};

/**
 * Determines whether a ledger transaction represents a capital withdrawal
 * for the given investor / wallet.
 */
export function isInvestorCapitalWithdrawalTx(
  tx: CapitalLedgerLike,
  investorId: string,
  walletId?: string
): boolean {
  const belongsToInvestor =
    tx.investorId === investorId || (Boolean(walletId) && tx.fromWalletId === walletId);
  if (!belongsToInvestor) return false;

  const desc = tx.description || '';
  const mentionsCapital = desc.includes('رأس المال') || desc.includes('رأس مال');
  if (!mentionsCapital) return false;

  return (
    tx.type === 'EXPENSE' ||
    tx.type === 'INVESTOR_WITHDRAWAL' ||
    tx.type === 'WITHDRAWAL'
  );
}

/**
 * Resolves an investor's true net deposited capital (`رأس المال المودع`):
 * - Uses the authoritative `wallets.total_capital_deposited_iqd` column from Neon DB
 *   so deposits, deposit edits, and capital withdrawals (`CAPITAL_WITHDRAWAL`) stay
 *   100% synchronized between DB, UI, and `EditDepositModal`.
 * - Never falls back to `wallet.balance` (cash liquidity), which changes on inventory
 *   purchases and profit collections.
 * - Includes a narrow legacy fallback ONLY if the DB column is missing/unpopulated (`0`)
 *   while deposit ledger entries exist and no capital withdrawals have occurred.
 */
export function resolveInvestorCapitalDeposited(params: {
  investorId: string;
  walletId?: string;
  isBroker?: boolean;
  dbTotalCapitalDepositedIQD?: number | null;
  transactions: CapitalLedgerLike[];
}): number {
  const { investorId, walletId, isBroker, dbTotalCapitalDepositedIQD, transactions } = params;
  if (isBroker) return 0;

  const hasDbValue =
    dbTotalCapitalDepositedIQD !== undefined &&
    dbTotalCapitalDepositedIQD !== null &&
    Number.isFinite(Number(dbTotalCapitalDepositedIQD));
  const dbVal = hasDbValue ? Math.max(0, Number(dbTotalCapitalDepositedIQD)) : null;

  const depositsSum = (transactions || [])
    .filter(
      (tx) =>
        tx.type === 'DEPOSIT' &&
        (tx.investorId === investorId || (Boolean(walletId) && tx.toWalletId === walletId))
    )
    .reduce((sum, tx) => sum + Math.max(0, Number(tx.amountIQD || 0)), 0);

  const capitalWithdrawalsSum = (transactions || [])
    .filter((tx) => isInvestorCapitalWithdrawalTx(tx, investorId, walletId))
    .reduce((sum, tx) => sum + Math.max(0, Number(tx.amountIQD || 0)), 0);

  if (dbVal !== null) {
    // If DB column is explicitly > 0, or if capital withdrawals reduced it to 0, trust DB directly.
    if (dbVal > 0 || capitalWithdrawalsSum > 0) {
      return dbVal;
    }
    // Legacy protection: DB column stayed 0 on old seeded wallets despite existing DEPOSIT rows and 0 withdrawals.
    if (depositsSum > 0) {
      return depositsSum;
    }
    return 0;
  }

  return Math.max(0, depositsSum - capitalWithdrawalsSum);
}
