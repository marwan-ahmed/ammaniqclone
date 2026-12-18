import { NextResponse } from 'next/server';
import { db } from '@/db';
import {
  installmentContracts,
  installmentSchedules,
  inventoryItems,
  borrowers,
  investorContracts,
  trashItems,
  systemSettings,
} from '@/db/schema';
import { eq, and, gte, lt, or } from 'drizzle-orm';
import { requireApiAuth } from '@/lib/apiAuthGuard';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const authResult = await requireApiAuth(req, { requiredPermissions: ['CONTRACTS_CREATE'] });
    if (!authResult.ok) return authResult.response;

    const body = await req.json();
    const {
      borrowerId,
      inventoryItemId,
      totalSalePriceIQD,
      downPaymentIQD,
      monthsCount,
      startDate,
      quantity,
    } = body;

    if (!borrowerId || !inventoryItemId || totalSalePriceIQD === undefined || downPaymentIQD === undefined || !monthsCount) {
      return NextResponse.json(
        { success: false, error: 'جميع تفاصيل العقد والدفع والمدد مطلوبة' },
        { status: 400 }
      );
    }

    // 1. Fetch Borrower
    const [borrower] = await db
      .select()
      .from(borrowers)
      .where(eq(borrowers.id, borrowerId))
      .limit(1);

    if (!borrower) {
      return NextResponse.json({ success: false, error: 'الزبون المحدد غير موجود بالسيستم' }, { status: 404 });
    }

    // 2. Fetch Inventory Item
    const [item] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, inventoryItemId))
      .limit(1);

    if (!item) {
      return NextResponse.json({ success: false, error: 'البضاعة المحددة غير موجودة بالسيستم' }, { status: 404 });
    }

    if (item.status === 'FULLY_FINANCED' && (item.quantity === null || item.quantity <= 0)) {
      return NextResponse.json({ success: false, error: 'البضاعة المحددة تم تمويل كامل كميتها مسبقاً' }, { status: 400 });
    }

    const reqQty = Math.max(1, parseInt(quantity || '1', 10) || 1);
    const currentQty = item.quantity !== null && item.quantity !== undefined ? item.quantity : 1;
    if (currentQty < reqQty) {
      return NextResponse.json(
        { success: false, error: `الكمية المطلوبة (${reqQty}) غير متوفرة بالمخزن. المتوفر حالياً: (${currentQty}) قطعة` },
        { status: 400 }
      );
    }

    // 3. Fetch Investor Contract for profit split details
    const [contractConfig] = await db
      .select()
      .from(investorContracts)
      .where(eq(investorContracts.investorId, item.investorId))
      .limit(1);

    const isCompanyOwned = !item.investorId;
    const investorSharePercent = isCompanyOwned ? 0 : (contractConfig ? parseFloat(contractConfig.investorSharePercent) : 60);
    const referrerSharePercent = isCompanyOwned ? 0 : (contractConfig && contractConfig.referrerSharePercent ? parseFloat(contractConfig.referrerSharePercent) : 0);
    const companySharePercent = isCompanyOwned ? 100 : (contractConfig ? parseFloat(contractConfig.companySharePercent) : 40);

    // Calculate finances
    const contractStartDate = startDate && !isNaN(Date.parse(startDate)) ? new Date(startDate) : new Date();

    // Check if numbering cycle was manually reset by admin
    const [epochSetting] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'numbering_reset_epoch'))
      .limit(1);

    const resetEpochStr = epochSetting?.value;
    const resetEpochDate = resetEpochStr && !isNaN(Date.parse(resetEpochStr)) ? new Date(resetEpochStr) : null;

    let existingContracts;
    if (resetEpochDate) {
      existingContracts = await db
        .select({ contractNumber: installmentContracts.contractNumber })
        .from(installmentContracts)
        .where(gte(installmentContracts.createdAt, resetEpochDate));
    } else {
      existingContracts = await db
        .select({ contractNumber: installmentContracts.contractNumber })
        .from(installmentContracts);
    }

    let maxContractNum = 0;
    for (const ec of existingContracts) {
      const n = parseInt(String(ec.contractNumber || '').replace(/\D/g, ''), 10);
      if (!isNaN(n) && n > maxContractNum) maxContractNum = n;
    }
    const contractNumber = String(maxContractNum + 1);
    const itemCostPriceIQD = parseFloat(item.unitCostIQD) * reqQty;
    const safeDownPayment = Math.min(itemCostPriceIQD, Math.max(0, parseFloat(downPaymentIQD || '0')));
    const financedAmountIQD = totalSalePriceIQD - safeDownPayment;
    const profitMarginIQD = totalSalePriceIQD - itemCostPriceIQD;
    const months = Number(monthsCount);
    const monthlyInstallmentIQD = Math.round(financedAmountIQD / months);

    const totalInvProfit = isCompanyOwned ? 0 : Math.round(profitMarginIQD * (investorSharePercent / 100));
    // حصة الشركة الإجمالية قبل استقطاع عمولة الوسيط
    const grossCompProfit = profitMarginIQD - totalInvProfit;
    // عمولة الوسيط تُحسب كنسبة مستقطعة من حصة أرباح الشركة فقط
    const totalRefProfit = (!isCompanyOwned && referrerSharePercent > 0)
      ? Math.round(grossCompProfit * (referrerSharePercent / 100))
      : 0;
    // صافي ربح الشركة المتبقي
    const totalCompProfit = grossCompProfit - totalRefProfit;

    const baseAmt = Math.floor(financedAmountIQD / months);
    const remAmt = financedAmountIQD % months;

    const baseInv = Math.floor(totalInvProfit / months);
    const remInv = totalInvProfit % months;

    const baseRef = Math.floor(totalRefProfit / months);
    const remRef = totalRefProfit % months;

    const baseComp = Math.floor(totalCompProfit / months);
    const remComp = totalCompProfit % months;



    const result = await db.transaction(async (tx) => {
      // 1. Insert Installment Contract
      const [newContract] = await tx
        .insert(installmentContracts)
        .values({
          contractNumber,
          borrowerId,
          investorId: item.investorId,
          inventoryItemId,
          itemCostPriceIQD: itemCostPriceIQD.toFixed(2),
          totalSalePriceIQD: Number(totalSalePriceIQD).toFixed(2),
          downPaymentIQD: Number(safeDownPayment).toFixed(2),
          monthlyInstallmentIQD: monthlyInstallmentIQD.toFixed(2),
          monthsCount: months,
          status: 'ACTIVE',
          startDate: contractStartDate,
        })
        .returning();

      // 2. Generate and Insert Schedules with exact remainder distribution (100% dinar conservation)
      const schedulesToInsert = [];
      const baseDate = new Date(contractStartDate);

      for (let i = 1; i <= months; i++) {
        const dueDate = new Date(baseDate);
        dueDate.setMonth(dueDate.getMonth() + i);

        const amount = baseAmt + (i <= remAmt ? 1 : 0);
        const invShare = baseInv + (i <= remInv ? 1 : 0);
        const refShare = baseRef + (i <= remRef ? 1 : 0);
        let isCompExtra = false;
        if (remComp > 0) {
          const shift = (remInv + remRef) % months;
          const idx = ((i - 1 + months - shift) % months) + 1;
          if (idx <= remComp) isCompExtra = true;
        }
        const compShare = baseComp + (isCompExtra ? 1 : 0);
        const profit = invShare + refShare + compShare;
        const principal = amount - profit;

        schedulesToInsert.push({
          contractId: newContract.id,
          installmentNumber: i,
          dueDate,
          amountIQD: amount.toFixed(2),
          principalAmountIQD: principal.toFixed(2),
          profitAmountIQD: profit.toFixed(2),
          investorProfitShareIQD: invShare.toFixed(2),
          referrerProfitShareIQD: refShare.toFixed(2),
          companyProfitShareIQD: compShare.toFixed(2),
          status: 'PENDING' as const,
        });
      }

      const newSchedules = await tx
        .insert(installmentSchedules)
        .values(schedulesToInsert)
        .returning();

      // 3. Decrement Inventory Item quantity and update status
      const newQty = Math.max(0, currentQty - reqQty);
      const newStatus = newQty === 0 ? 'FULLY_FINANCED' : 'PARTIALLY_FINANCED';

      await tx
        .update(inventoryItems)
        .set({
          quantity: newQty,
          status: newStatus,
        })
        .where(eq(inventoryItems.id, inventoryItemId));

      return {
        contract: newContract,
        schedules: newSchedules,
      };
    });

    return NextResponse.json({
      success: true,
      message: `تم إنشاء عقد التقسيط رقم ${contractNumber} بنجاح للعميل ${borrower.name}`,
      data: result,
    });
  } catch (error: any) {
    console.error('Error creating contract in Neon DB:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'تعذر تسجيل عقد التقسيط' },
      { status: 500 }
    );
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(req: Request) {
  try {
    const authResult = await requireApiAuth(req, {
      requiredPermissions: ['CONTRACTS_CREATE', 'SETTINGS_MANAGE'],
    });
    if (!authResult.ok) return authResult.response;

    const body = await req.json().catch(() => ({}));
    const { contractId, passcode, deletedBy = 'مدير النظام' } = body;

    if (!contractId || !UUID_REGEX.test(String(contractId))) {
      return NextResponse.json(
        { success: false, error: 'معرف العقد مطلوب وصالح لإتمام الحذف' },
        { status: 400 }
      );
    }

    // 1. Verify passcode server-side against systemSettings
    const inputPass = String(passcode || '').trim();
    let adminPass = '2026';
    let resetPass = '2026';
    try {
      const rows = await db
        .select({ key: systemSettings.key, value: systemSettings.value })
        .from(systemSettings)
        .where(
          or(
            eq(systemSettings.key, 'admin_passcode'),
            eq(systemSettings.key, 'reset_passcode')
          )
        );
      const rowMap: Record<string, string> = {};
      rows.forEach((r) => {
        rowMap[r.key] = r.value;
      });
      adminPass = (rowMap['admin_passcode'] || '2026').trim();
      resetPass = (rowMap['reset_passcode'] || adminPass).trim();
    } catch {}

    if (!inputPass || (inputPass !== adminPass && inputPass !== resetPass)) {
      return NextResponse.json(
        { success: false, error: 'كلمة مرور الحذف غير صحيحة. يرجى إدخال رمز الأمان المعتمد.' },
        { status: 403 }
      );
    }

    // 2. Fetch contract and its installment schedules
    const [contract] = await db
      .select()
      .from(installmentContracts)
      .where(eq(installmentContracts.id, contractId))
      .limit(1);

    if (!contract) {
      return NextResponse.json(
        { success: false, error: 'العقد غير موجود في قاعدة البيانات' },
        { status: 404 }
      );
    }

    const schedules = await db
      .select()
      .from(installmentSchedules)
      .where(eq(installmentSchedules.contractId, contract.id));

    // 3. Strict Guard: ONLY completed (100% paid off) contracts may be deleted here
    const hasUnpaid = schedules.some((s) => s.status !== 'PAID');
    const isSettled = !hasUnpaid && (contract.status === 'COMPLETED' || schedules.length > 0);
    if (!isSettled) {
      return NextResponse.json(
        {
          success: false,
          error: 'لا يمكن حذف عقد تقسيط نشط أو يحتوي على أقساط غير مسددة. يُسمح فقط بحذف العقود المكتملة السداد.',
        },
        { status: 400 }
      );
    }

    const [borrower] = await db
      .select({ name: borrowers.name })
      .from(borrowers)
      .where(eq(borrowers.id, contract.borrowerId))
      .limit(1);
    const borrowerName = borrower?.name || 'عميل';

    // 4. Atomic deletion of completed contract & schedules + soft-delete snapshot in trash
    const trashId = `trash-contract-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    await db.transaction(async (tx) => {
      await tx.insert(trashItems).values({
        id: trashId,
        entityType: 'CONTRACT',
        entityId: contract.id,
        title: `عقد تقسيط مكتمل #${contract.contractNumber}`,
        subtitle: `عقد العميل: ${borrowerName} - الإجمالي: ${Math.round(parseFloat(contract.totalSalePriceIQD || '0')).toLocaleString('en-US')} د.ع (مسدد بالكامل)`,
        category: 'عقود التقسيط',
        amountIQD: contract.totalSalePriceIQD,
        originalData: JSON.stringify({ contract, schedules }),
        deletedBy: String(deletedBy || 'مدير النظام'),
      });

      await tx
        .delete(installmentSchedules)
        .where(eq(installmentSchedules.contractId, contract.id));

      await tx
        .delete(installmentContracts)
        .where(eq(installmentContracts.id, contract.id));
    });

    return NextResponse.json({
      success: true,
      message: `تم حذف العقد المكتمل #${contract.contractNumber} للعميل "${borrowerName}" ونقله لسلة المهملات بنجاح`,
    });
  } catch (error: unknown) {
    console.error('Error deleting completed contract in Neon DB:', error);
    const message = error instanceof Error ? error.message : 'تعذر حذف العقد المكتمل';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
