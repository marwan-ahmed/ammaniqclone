import { NextResponse } from 'next/server';
import { db } from '@/db';
import { wallets, ledgerTransactions, systemSettings } from '@/db/schema';
import { eq, or } from 'drizzle-orm';
import {
  evaluateDepositAdjustment,
  refreshAutoDepositDescription,
} from '@/utils/depositAdjustment';
import { requireApiAuth } from '@/lib/apiAuthGuard';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const isUuid = (val?: string) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

export async function POST(req: Request) {
  try {
    const authResult = await requireApiAuth(req, {
      requiredPermissions: ['FUNDS_MANAGE', 'INVESTORS_MANAGE', 'COMPANY_FUND_WITHDRAW', 'COMPANY_FUND_MANAGE'],
    });
    if (!authResult.ok) return authResult.response;

    const body = await req.json();
    const { walletId, amountIQD, notes, date } = body;

    const depositAmount = Number(amountIQD);
    if (!walletId || amountIQD === undefined || !Number.isFinite(depositAmount) || depositAmount <= 0) {
      return NextResponse.json(
        { success: false, error: 'المحفظة وقيمة الإيداع (أكبر من 0) مطلوبان' },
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

        if (companyWallet) {
          wallet = companyWallet;
        } else {
          // Auto-seed company wallet row if missing from DB
          const [created] = await tx
            .insert(wallets)
            .values({
              ownerType: 'COMPANY',
              ownerName: 'صندوق نظام أمان للتقسيط الرئيسي',
              balanceIQD: '0.00',
              totalCapitalDepositedIQD: '0.00',
              updatedAt: new Date(),
            })
            .returning();
          wallet = created;
        }
      }

      if (!wallet) {
        return {
          errorResponse: NextResponse.json(
            { success: false, error: 'المحفظة المحددة غير موجودة بالسيستم' },
            { status: 404 }
          ),
        };
      }

      const newBalance = Number(wallet.balanceIQD) + depositAmount;
      const newCapital = Number(wallet.totalCapitalDepositedIQD) + depositAmount;

      // Determine next sequential receipt number (1, 2, 3, 4...)
      let refNo = '1';
      try {
        const recentTxs = await tx
          .select({ referenceNo: ledgerTransactions.referenceNo })
          .from(ledgerTransactions)
          .where(eq(ledgerTransactions.type, 'DEPOSIT'))
          .limit(500);
        const numericRefs = recentTxs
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

      // 2. Update Wallet by its real DB UUID
      const [updatedWallet] = await tx
        .update(wallets)
        .set({
          balanceIQD: newBalance.toFixed(2),
          totalCapitalDepositedIQD: newCapital.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(wallets.id, wallet.id))
        .returning();

      // 3. Insert Transaction Ledger
      const [txRecord] = await tx
        .insert(ledgerTransactions)
        .values({
          referenceNo: refNo,
          date: parsedDate,
          type: 'DEPOSIT',
          fromWalletId: '00000000-0000-0000-0000-000000000000', // External source dummy UUID
          toWalletId: wallet.id,
          investorId: wallet.investorId,
          amountIQD: depositAmount.toFixed(2),
          description: notes || `تغذية وإيداع رأس مال جديد بقيمة ${depositAmount.toLocaleString('en-US')} د.ع إلى ${wallet.ownerName}`,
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
      message: `تم إيداع مبلغ ${depositAmount.toLocaleString('en-US')} د.ع بنجاح في ${txResult.ownerName}`,
      data: {
        wallet: txResult.wallet,
        transaction: txResult.transaction,
      },
    });
  } catch (error: unknown) {
    console.error('Error depositing capital:', error);
    const message = error instanceof Error ? error.message : 'فشل تسجيل عملية الإيداع في قاعدة البيانات';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

class DepositEditError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function verifyAdminPasscode(inputPasscode: unknown): Promise<boolean> {
  const inputPass = String(inputPasscode || '').trim();
  if (!inputPass) return false;

  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(or(eq(systemSettings.key, 'admin_passcode'), eq(systemSettings.key, 'reset_passcode')));
  const rowMap: Record<string, string> = {};
  for (const row of rows) rowMap[row.key] = row.value;
  const adminPass = (rowMap['admin_passcode'] || '2026').trim();
  const resetPass = (rowMap['reset_passcode'] || adminPass).trim();
  return inputPass === adminPass || inputPass === resetPass;
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireApiAuth(req, {
      requiredPermissions: ['FUNDS_MANAGE', 'INVESTORS_MANAGE', 'COMPANY_FUND_WITHDRAW', 'COMPANY_FUND_MANAGE'],
    });
    if (!authResult.ok) return authResult.response;

    const body = (await req.json().catch(() => ({}))) as {
      transactionId?: string;
      newAmountIQD?: number | string;
      passcode?: string;
    };
    const cleanTxId = typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
    if (!isUuid(cleanTxId)) {
      return NextResponse.json({ success: false, error: 'معرّف قيد الإيداع غير صالح' }, { status: 400 });
    }
    const parsedAmount = Number(body.newAmountIQD);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ success: false, error: 'مبلغ الإيداع الجديد يجب أن يكون رقماً صالحاً أكبر من صفر' }, { status: 400 });
    }
    if (!(await verifyAdminPasscode(body.passcode))) {
      return NextResponse.json({ success: false, error: 'رمز الأمان غير صحيح. يرجى إدخال رمز الإدارة المعتمد لإتمام التعديل.' }, { status: 403 });
    }

    const result = await db.transaction(async (tx) => {
      const [txRecord] = await tx
        .select()
        .from(ledgerTransactions)
        .where(eq(ledgerTransactions.id, cleanTxId))
        .limit(1);
      if (!txRecord) throw new DepositEditError('قيد الإيداع غير موجود في قاعدة البيانات', 404);
      if (txRecord.type !== 'DEPOSIT') {
        throw new DepositEditError('لا يمكن تعديل هذا القيد لأنه ليس قيد إيداع رأس مال', 400);
      }

      const [wallet] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.id, txRecord.toWalletId))
        .limit(1);
      if (!wallet) throw new DepositEditError('الصندوق المرتبط بهذا الإيداع غير موجود', 404);

      const currentBalanceIQD = Number(wallet.balanceIQD);
      const adjustment = evaluateDepositAdjustment({
        oldAmountIQD: Number(txRecord.amountIQD),
        newAmountIQD: parsedAmount,
        currentBalanceIQD,
        currentTotalCapitalIQD: Number(wallet.totalCapitalDepositedIQD),
      });
      if (!adjustment.valid) {
        throw new DepositEditError(adjustment.error || 'تعذر تعديل مبلغ الإيداع', 400);
      }

      const [updatedWallet] = await tx
        .update(wallets)
        .set({
          balanceIQD: adjustment.nextBalanceIQD.toFixed(2),
          totalCapitalDepositedIQD: adjustment.nextTotalCapitalIQD.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(wallets.id, wallet.id))
        .returning();

      const [updatedTransaction] = await tx
        .update(ledgerTransactions)
        .set({
          amountIQD: adjustment.newAmountIQD.toFixed(2),
          description: refreshAutoDepositDescription(txRecord.description, adjustment.newAmountIQD),
        })
        .where(eq(ledgerTransactions.id, txRecord.id))
        .returning();

      return {
        wallet: updatedWallet,
        transaction: updatedTransaction,
        previousAmount: adjustment.oldAmountIQD,
        newAmount: adjustment.newAmountIQD,
        deltaIQD: adjustment.deltaIQD,
        previousBalance: currentBalanceIQD,
        newBalance: adjustment.nextBalanceIQD,
      };
    });

    return NextResponse.json({
      success: true,
      message: `تم تعديل مبلغ الإيداع بنجاح من ${Math.round(result.previousAmount).toLocaleString('en-US')} إلى ${Math.round(result.newAmount).toLocaleString('en-US')} د.ع`,
      data: result,
    });
  } catch (error: unknown) {
    if (error instanceof DepositEditError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error('Error updating deposit amount:', error);
    return NextResponse.json({ success: false, error: 'تعذر تعديل مبلغ الإيداع في قاعدة البيانات' }, { status: 500 });
  }
}
