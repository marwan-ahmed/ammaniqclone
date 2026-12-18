import { NextResponse } from 'next/server';
import { db } from '@/db';
import {
  companies,
  investors,
  investorContracts,
  wallets,
  inventoryItems,
  borrowers,
  installmentContracts,
  installmentSchedules,
  ledgerTransactions,
  employees,
  expenses,
  revenues,
  directDebts,
  directDebtSchedules,
  trashItems,
  systemSettings
} from '@/db/schema';
import { eq, or } from 'drizzle-orm';
import { requireApiAuth } from '@/lib/apiAuthGuard';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const authResult = await requireApiAuth(req, { requireSuperAdmin: true });
    if (!authResult.ok) return authResult.response;

    const body = req ? await req.json().catch(() => ({})) : {};
    const { passcode, resetPasscode, adminPasscode, requestedBy = 'مدير النظام' } = body;
    const inputPass = String(passcode || resetPasscode || adminPasscode || '').trim();

    // 1. Fetch active reset passcode from systemSettings (or fallback to admin_passcode, or default '2026')
    let actualPasscode = '2026';
    try {
      const rows = await db
        .select({ key: systemSettings.key, value: systemSettings.value })
        .from(systemSettings)
        .where(
          or(
            eq(systemSettings.key, 'reset_passcode'),
            eq(systemSettings.key, 'admin_passcode')
          )
        );

      const rowMap: Record<string, string> = {};
      rows.forEach((r) => {
        rowMap[r.key] = r.value;
      });
      actualPasscode = rowMap['reset_passcode'] || rowMap['admin_passcode'] || '2026';
    } catch (dbErr) {
      console.warn('Could not read reset_passcode from db, falling back to default:', dbErr);
    }

    // Strict Password Validation
    if (!inputPass || inputPass !== actualPasscode.trim()) {
      return NextResponse.json(
        {
          success: false,
          error: 'كلمة مرور تصفير قاعدة البيانات غير صحيحة. يرجى إدخال كلمة المرور المعتمدة لتأكيد العملية.'
        },
        { status: 403 }
      );
    }

    // Preserve active Super Admin identity across DB reset so admin is never locked out
    const existingEmployees = await db.select().from(employees);
    const existingAdmin = existingEmployees.find((e) => e.role === 'مدير النظام' || e.id === 'emp-1');
    const savedAdminEmailRow = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'admin_email'));
    const adminEmail = (
      existingAdmin?.email ||
      savedAdminEmailRow[0]?.value ||
      process.env.NEXT_PUBLIC_ADMIN_EMAIL ||
      'admin@ammaniqclone.com'
    ).toLowerCase().trim();
    const adminName = existingAdmin?.name || 'أحمد إياد';
    const adminPhone = existingAdmin?.phone || '07705554433';
    const adminUid = existingAdmin?.uid || null;

    const cleanCompany = await db.transaction(async (tx) => {
      // 1. Wiping tables in strict relational dependency order
      await tx.delete(directDebtSchedules);
      await tx.delete(directDebts);
      await tx.delete(installmentSchedules);
      await tx.delete(installmentContracts);
      await tx.delete(ledgerTransactions);

      // Expenses and revenues reference wallets, delete before wallets!
      await tx.delete(expenses);
      await tx.delete(revenues);

      // Inventory items reference investors, delete before investors
      await tx.delete(inventoryItems);

      // Borrowers
      await tx.delete(borrowers);

      // Investor contracts reference investors, delete before investors
      await tx.delete(investorContracts);

      // Wallets reference investors, delete before investors
      await tx.delete(wallets);

      // Investors
      await tx.delete(investors);

      // Companies
      await tx.delete(companies);

      // Trash items
      await tx.delete(trashItems);

      // Employees
      await tx.delete(employees);

      // 2. Re-seed clean initial company record
      const [newCompany] = await tx.insert(companies).values({
        name: 'نظام أمان للتقسيط - سامراء',
        city: 'سامراء',
        governorate: 'صلاح الدين',
        currency: 'IQD'
      }).returning();

      // 3. Re-seed clean company wallet
      await tx.insert(wallets).values({
        ownerType: 'COMPANY',
        ownerName: 'صندوق نظام أمان الرئيسي',
        balanceIQD: '0.00',
        totalCapitalDepositedIQD: '0.00'
      });

      // 4. Re-seed clean Super Admin employee preserving updated credentials
      await tx.insert(employees).values({
        id: 'emp-1',
        uid: adminUid,
        name: adminName,
        role: 'مدير النظام',
        phone: adminPhone,
        email: adminEmail,
        nationalId: existingAdmin?.nationalId || 'IQ-10029384',
        salaryIQD: existingAdmin?.salaryIQD || '1500000.00',
        status: 'نشط',
        permissions: JSON.stringify([
          'DASHBOARD_VIEW', 'INVESTORS_MANAGE', 'BORROWERS_MANAGE',
          'FUNDS_MANAGE', 'INVENTORY_MANAGE', 'CONTRACTS_CREATE',
          'EXPENSES_MANAGE', 'REVENUES_MANAGE', 'REPORTS_VIEW',
          'DEBT_LEDGER_MANAGE', 'EMPLOYEES_MANAGE', 'SETTINGS_MANAGE',
          'TRASH_MANAGE'
        ]),
        notes: 'المدير العام المالك وصاحب الصلاحيات الشاملة المطلقة للنظام'
      });

      // 5. Ensure default reset_passcode and admin_passcode exist in systemSettings without overwriting custom passwords
      await tx.insert(systemSettings).values({
        key: 'reset_passcode',
        value: actualPasscode || '2026',
        description: 'كلمة مرور تأكيد تصفير وتهيئة قاعدة البيانات المركزية',
        updatedBy: String(requestedBy)
      }).onConflictDoNothing();

      await tx.insert(systemSettings).values({
        key: 'admin_passcode',
        value: '2026',
        description: 'رمز أمان الإدارة العامة لعمليات الحذف وتفريغ سلة المهملات',
        updatedBy: 'النظام'
      }).onConflictDoNothing();

      return newCompany;
    });

    return NextResponse.json({
      success: true,
      message: 'تم تصفير وإعادة تهيئة كافة جداول قاعدة البيانات المركزية بنجاح ونقطة بداية نظيفة (0 د.ع)',
      company: cleanCompany
    });

  } catch (error: any) {
    console.error('Error resetting database in Neon PostgreSQL:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'تعذر تصفير قاعدة البيانات المركزية'
      },
      { status: 500 }
    );
  }
}
