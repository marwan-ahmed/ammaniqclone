import { NextResponse } from 'next/server';
import { db } from '@/db';
import { wallets, ledgerTransactions, installmentContracts, installmentSchedules } from '@/db/schema';
import { eq, inArray, or } from 'drizzle-orm';
import { computeInvestorProfitsBreakdown, validateInvestorProfitWithdrawal } from '@/utils/investorProfits';
import { buildWithdrawalLedgerDescription } from '@/utils/withdrawalCategories';
import { requireApiAuth } from '@/lib/apiAuthGuard';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const isUuid = (val?: string) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

export async function POST(req: Request) {
  try {
    const authResult = await requireApiAuth(req, {
      requiredPermissions: [
        'INVESTORS_WITHDRAW',
        'COMPANY_FUND_WITHDRAW',
        'FUNDS_MANAGE',
        'INVESTORS_MANAGE',
        'COMPANY_FUND_MANAGE',
        'REFERRALS_MANAGE',
      ],
    });
    if (!authResult.ok) return authResult.response;

    const body = await req.json();
    const { walletId, amountIQD, type, categoryLabel, notes, receiptNo, recipientName, date } = body;
    const cleanCategoryLabel =
      typeof categoryLabel === 'string' ? categoryLabel.trim().slice(0, 120) : '';

    const withdrawAmount = Number(amountIQD);
    if (!walletId || amountIQD === undefined || !Number.isFinite(withdrawAmount) || withdrawAmount <= 0) {
      return NextResponse.json(
        { success: false, error: 'المحفظة وقيمة السحب (أكبر من 0) مطلوبان' },
        { status: 400 }
      );
    }

    const parsedDate = date && !isNaN(Date.parse(date)) ? new Date(date) : new Date();
    const isExplicitCompanyTarget = walletId === 'wallet-company' || walletId === 'COMPANY';

    const txResult = await db.transaction(async (tx) => {
      // 1. Fetch Wallet atomically inside transaction (strict UUID or explicit company identifier only)
      let wallet: typeof wallets.$inferSelect | undefined;
      if (isUuid(walletId)) {
        const [found] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.id, walletId))
          .limit(1);
        wallet = found;
      } else if (isExplicitCompanyTarget) {
        const [companyWallet] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.ownerType, 'COMPANY'))
          .limit(1);
        wallet = companyWallet;
      }

      if (!wallet) {
        return {
          errorResponse: NextResponse.json(
            { success: false, error: 'المحفظة المحددة غير موجودة بالسيستم' },
            { status: 404 }
          ),
        };
      }

      const currentBalance = Number(wallet.balanceIQD);

      if (currentBalance < withdrawAmount) {
        return {
          errorResponse: NextResponse.json(
            {
              success: false,
              error: `الرصيد المتاح (${currentBalance.toLocaleString('en-US')} د.ع) لا يكفي لسحب مبلغ ${withdrawAmount.toLocaleString('en-US')} د.ع`
            },
            { status: 400 }
          ),
        };
      }

      // Enforce server-side cap on PROFIT_WITHDRAWAL so principal capital cannot be silently withdrawn as profit
      if (wallet.ownerType === 'INVESTOR' && wallet.investorId && type === 'PROFIT_WITHDRAWAL') {
        const invId = wallet.investorId;
        const [invTxs, invContracts] = await Promise.all([
          tx
            .select()
            .from(ledgerTransactions)
            .where(
              or(
                eq(ledgerTransactions.investorId, invId),
                eq(ledgerTransactions.fromWalletId, wallet.id),
                eq(ledgerTransactions.toWalletId, wallet.id)
              )
            ),
          tx
            .select({ id: installmentContracts.id, investorId: installmentContracts.investorId })
            .from(installmentContracts)
            .where(eq(installmentContracts.investorId, invId)),
        ]);

        const contractIds = invContracts.map((c) => c.id);
        const invSchedules =
          contractIds.length > 0
            ? await tx
                .select({
                  contractId: installmentSchedules.contractId,
                  status: installmentSchedules.status,
                  investorProfitShareIQD: installmentSchedules.investorProfitShareIQD,
                })
                .from(installmentSchedules)
                .where(inArray(installmentSchedules.contractId, contractIds))
            : [];

        const contractsWithSchedules = invContracts.map((c) => ({
          investorId: c.investorId,
          schedules: invSchedules
            .filter((s) => s.contractId === c.id)
            .map((s) => ({
              status: s.status,
              investorProfitShareIQD: parseFloat(s.investorProfitShareIQD || '0'),
            })),
        }));

        const normalizedTxs = invTxs.map((t) => ({
          type: t.type,
          investorId: t.investorId || undefined,
          fromWalletId: t.fromWalletId,
          toWalletId: t.toWalletId,
          amountIQD: parseFloat(t.amountIQD || '0'),
          investorProfitShareIQD: t.investorProfitShareIQD ? parseFloat(t.investorProfitShareIQD) : undefined,
          description: t.description,
        }));

        const breakdown = computeInvestorProfitsBreakdown({
          investorId: invId,
          walletId: wallet.id,
          contracts: contractsWithSchedules,
          transactions: normalizedTxs,
        });

        const profitCheck = validateInvestorProfitWithdrawal({
          type,
          amountIQD: withdrawAmount,
          remainingProfitsIQD: breakdown.remainingProfitsIQD,
        });

        if (!profitCheck.valid) {
          return {
            errorResponse: NextResponse.json(
              { success: false, error: profitCheck.error },
              { status: 400 }
            ),
          };
        }
      }

      const newBalance = currentBalance - withdrawAmount;
      const isCapital = type === 'CAPITAL_WITHDRAWAL';
      const isProfitWithdrawal = type === 'PROFIT_WITHDRAWAL' || type === 'COMMISSION_WITHDRAWAL' || !type;
      const currentCapital = Number(wallet.totalCapitalDepositedIQD);
      const newCapital = isCapital ? Math.max(0, currentCapital - withdrawAmount) : currentCapital;
      let refNo = receiptNo && String(receiptNo).trim() ? String(receiptNo).trim() : '';
      if (!refNo) {
        try {
          const recentTxs = await tx
            .select({ referenceNo: ledgerTransactions.referenceNo, type: ledgerTransactions.type, description: ledgerTransactions.description })
            .from(ledgerTransactions)
            .where(inArray(ledgerTransactions.type, ['PROFIT_DISTRIBUTION', 'EXPENSE']))
            .limit(500);
          const numericRefs = recentTxs
            .filter((t) => t.type === 'PROFIT_DISTRIBUTION' || Boolean(t.description?.includes('سحب')))
            .map((t) => {
              const raw = String(t.referenceNo || '').trim();
              if (/^\d+$/.test(raw)) {
                const n = parseInt(raw, 10);
                return !isNaN(n) && n > 0 && n < 1000 ? n : null;
              }
              return null;
            })
            .filter((n): n is number => n !== null);
          refNo = numericRefs.length > 0 ? String(Math.max(...numericRefs) + 1) : '1';
        } catch {
          refNo = '1';
        }
      }

      // 2. Update Wallet by real DB UUID
      const [updatedWallet] = await tx
        .update(wallets)
        .set({
          balanceIQD: newBalance.toFixed(2),
          totalCapitalDepositedIQD: newCapital.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(wallets.id, wallet.id))
        .returning();

      // 3. Insert Transaction Ledger using valid Postgres tx_type enum ('PROFIT_DISTRIBUTION' for profits, 'EXPENSE' for capital/general)
      const dbTxType: 'PROFIT_DISTRIBUTION' | 'EXPENSE' =
        isProfitWithdrawal ? 'PROFIT_DISTRIBUTION' : 'EXPENSE';
      const withdrawalTypeLabel = isCapital
        ? 'رأس مال'
        : isProfitWithdrawal
        ? 'أرباح'
        : 'سيولة نقدية عام';
      const defaultBody = recipientName
        ? `سحب ${withdrawalTypeLabel} لصالح (${recipientName}) بقيمة ${withdrawAmount.toLocaleString('en-US')} د.ع من ${wallet.ownerName}`
        : `سحب ${withdrawalTypeLabel} بقيمة ${withdrawAmount.toLocaleString('en-US')} د.ع من ${wallet.ownerName}`;
      const finalDescription = buildWithdrawalLedgerDescription({
        type,
        categoryLabel: cleanCategoryLabel,
        notes: typeof notes === 'string' ? notes : undefined,
        defaultBody,
      });

      const [txRecord] = await tx
        .insert(ledgerTransactions)
        .values({
          referenceNo: refNo,
          date: parsedDate,
          type: dbTxType,
          fromWalletId: wallet.id,
          toWalletId: '00000000-0000-0000-0000-000000000000', // External recipient dummy UUID
          investorId: wallet.investorId,
          amountIQD: withdrawAmount.toFixed(2),
          description: finalDescription,
        })
        .returning();

      return {
        wallet: updatedWallet,
        transaction: txRecord,
        ownerName: wallet.ownerName,
      };
    });

    if ('errorResponse' in txResult && txResult.errorResponse) {
      return txResult.errorResponse;
    }

    return NextResponse.json({
      success: true,
      message: `تم سحب مبلغ ${withdrawAmount.toLocaleString('en-US')} د.ع بنجاح من ${txResult.ownerName}`,
      data: {
        wallet: txResult.wallet,
        transaction: txResult.transaction,
      },
    });
  } catch (error: any) {
    console.error('Error withdrawing capital/profits:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'فشل تسجيل عملية السحب في قاعدة البيانات' },
      { status: 500 }
    );
  }
}
