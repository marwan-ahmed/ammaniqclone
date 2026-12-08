export interface InvestorProfitsBreakdown {
  grossDirectProfitsIQD: number;
  grossReferralCommissionsIQD: number;
  grossProfitsEarnedIQD: number;
  withdrawnProfitsIQD: number;
  remainingProfitsIQD: number;
  netProfitsBalanceIQD: number;
  overdrawnProfitsIQD: number;
}

export interface ProfitWithdrawalValidationResult {
  valid: boolean;
  error?: string;
}

type ProfitLedgerLike = {
  type: string;
  investorId?: string | null;
  fromWalletId?: string | null;
  toWalletId?: string | null;
  amountIQD: number;
  investorProfitShareIQD?: number | null;
  description?: string | null;
};

type ContractSchedulesLike = {
  investorId?: string | null;
  schedules?: Array<{
    status: string;
    investorProfitShareIQD?: number | null;
  }>;
};

/**
 * Determines whether a ledger transaction represents an investor profit withdrawal
 * (as opposed to a capital withdrawal, inventory purchase, or general liquidity withdrawal).
 */
export function isInvestorProfitWithdrawalTx(
  tx: ProfitLedgerLike,
  investorId: string,
  walletId?: string
): boolean {
  const belongsToInvestor =
    tx.investorId === investorId || (Boolean(walletId) && tx.fromWalletId === walletId);
  if (!belongsToInvestor) return false;

  if (tx.type === 'PROFIT_DISTRIBUTION') {
    return true;
  }

  if (tx.type === 'INVESTOR_WITHDRAWAL') {
    const desc = tx.description || '';
    if (desc.includes('رأس المال') || desc.includes('رأس مال')) return false;
    return (
      desc.includes('سحب أرباح') ||
      desc.includes('توزيع أرباح') ||
      desc.includes('سحب عمولة إحالة')
    );
  }

  return false;
}

/**
 * Computes an investor's complete collected-profits breakdown using the permanent ledger
 * (`PAYMENT_RECEIVED` + `REFERRAL_COMMISSION`) as the primary source of truth so that
 * deleting completed contracts never erases earned profits, while keeping a legacy fallback
 * to existing `PAID` installment schedules.
 *
 * `remainingProfitsIQD` reflects gross earned profits minus profit withdrawals (Option B).
 */
export function computeInvestorProfitsBreakdown(params: {
  investorId: string;
  walletId?: string;
  contracts: ContractSchedulesLike[];
  transactions: ProfitLedgerLike[];
}): InvestorProfitsBreakdown {
  const { investorId, walletId, contracts, transactions } = params;

  const ledgerDirectProfitsIQD = (transactions || [])
    .filter((tx) => tx.type === 'PAYMENT_RECEIVED' && tx.investorId === investorId)
    .reduce((sum, tx) => sum + Math.max(0, Number(tx.investorProfitShareIQD || 0)), 0);

  const schedulesDirectProfitsIQD = (contracts || [])
    .filter((c) => c.investorId === investorId)
    .reduce((contractSum, c) => {
      const paidProfit = (c.schedules || [])
        .filter((s) => s.status === 'PAID')
        .reduce((sSum, s) => sSum + Math.max(0, Number(s.investorProfitShareIQD || 0)), 0);
      return contractSum + paidProfit;
    }, 0);

  // Permanent ledger preserves profits even after completed contracts are deleted;
  // Math.max protects legacy DB records where early PAYMENT_RECEIVED rows lacked investorProfitShareIQD.
  const grossDirectProfitsIQD = Math.max(ledgerDirectProfitsIQD, schedulesDirectProfitsIQD);

  const grossReferralCommissionsIQD = (transactions || [])
    .filter(
      (tx) =>
        tx.type === 'REFERRAL_COMMISSION' &&
        (tx.investorId === investorId || (Boolean(walletId) && tx.toWalletId === walletId))
    )
    .reduce((sum, tx) => sum + Math.max(0, Number(tx.amountIQD || 0)), 0);

  const grossProfitsEarnedIQD = grossDirectProfitsIQD + grossReferralCommissionsIQD;

  const withdrawnProfitsIQD = (transactions || [])
    .filter((tx) => isInvestorProfitWithdrawalTx(tx, investorId, walletId))
    .reduce((sum, tx) => sum + Math.max(0, Number(tx.amountIQD || 0)), 0);

  const netProfitsBalanceIQD = grossProfitsEarnedIQD - withdrawnProfitsIQD;
  const remainingProfitsIQD = Math.max(0, netProfitsBalanceIQD);
  const overdrawnProfitsIQD = Math.max(0, withdrawnProfitsIQD - grossProfitsEarnedIQD);

  return {
    grossDirectProfitsIQD,
    grossReferralCommissionsIQD,
    grossProfitsEarnedIQD,
    withdrawnProfitsIQD,
    remainingProfitsIQD,
    netProfitsBalanceIQD,
    overdrawnProfitsIQD,
  };
}

/**
 * Validates that a `PROFIT_WITHDRAWAL` does not exceed the investor's remaining
 * collected profits (preventing silent withdrawal of principal capital under a profit label).
 */
export function validateInvestorProfitWithdrawal(params: {
  type?: string;
  amountIQD: number;
  remainingProfitsIQD: number;
}): ProfitWithdrawalValidationResult {
  if (params.type !== 'PROFIT_WITHDRAWAL') {
    return { valid: true };
  }

  const amount = Number(params.amountIQD) || 0;
  const remaining = Math.max(0, Number(params.remainingProfitsIQD) || 0);

  if (amount > remaining) {
    return {
      valid: false,
      error: `مبلغ سحب الأرباح (${Math.round(amount).toLocaleString('en-US')} د.ع) يتجاوز الأرباح المستحصلة المتبقية (${Math.round(remaining).toLocaleString('en-US')} د.ع). للسحب من رأس المال يرجى اختيار "سحب جزئي من رأس المال المودع".`,
    };
  }

  return { valid: true };
}
