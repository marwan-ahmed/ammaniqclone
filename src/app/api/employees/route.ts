import { NextResponse } from 'next/server';
import { db } from '@/db';
import { employees } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireApiAuth } from '@/lib/apiAuthGuard';
import { SYSTEM_PERMISSIONS } from '@/types/finance';

const ALLOWED_SELF_REGISTER_ROLES = new Set([
  'محاسب مالي',
  'مسؤول مخزن',
  'متابعة أقساط',
  'استعلام ميداني',
]);
const VALID_PERMISSION_IDS = new Set(SYSTEM_PERMISSIONS.map((p) => p.id));

function sanitizePermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id): id is string => typeof id === 'string' && VALID_PERMISSION_IDS.has(id)))];
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. Register Employee (Pending Approval) — requires a valid Firebase ID Token of the newly created user
    if (action === 'register') {
      const authResult = await requireApiAuth(req, { allowUnlinkedFirebaseUser: true });
      if (!authResult.ok) return authResult.response;

      const { name, role, phone, nationalId } = body;
      const uid = authResult.firebaseUser.uid;
      const email = authResult.firebaseUser.email;
      if (!name || !email) {
        return NextResponse.json({ success: false, error: 'الاسم والبريد الإلكتروني مطلوبان' }, { status: 400 });
      }

      const existing = await db.select().from(employees).where(eq(employees.email, email.toLowerCase().trim()));
      if (existing.length > 0) {
        if (uid && !existing[0].uid) {
          await db.update(employees).set({ uid }).where(eq(employees.id, existing[0].id));
        }
        return NextResponse.json({
          success: true,
          message: 'الحساب مسجل سابقاً وموجود بالسيستم',
          employee: { ...existing[0], uid: uid || existing[0].uid }
        });
      }

      const empId = uid || `emp-${Date.now()}`;
      const requestedRole = typeof role === 'string' ? role.trim() : '';
      const safeRole = ALLOWED_SELF_REGISTER_ROLES.has(requestedRole)
        ? requestedRole
        : 'محاسب مالي';
      const [newEmp] = await db.insert(employees).values({
        id: empId,
        uid: uid || null,
        name: String(name).trim().slice(0, 120),
        role: safeRole,
        email: email.toLowerCase().trim(),
        phone: phone ? String(phone).trim().slice(0, 50) : '07700000000',
        nationalId: nationalId ? String(nationalId).trim().slice(0, 50) : null,
        salaryIQD: '0.00',
        status: 'بانتظار الموافقة',
        permissions: '[]',
        notes: 'طلب انضمام مسجل عبر البوابة بانتظار موافقة مدير النظام'
      }).returning();

      return NextResponse.json({
        success: true,
        message: `تم تقديم طلب تسجيل الحساب للموظف "${newEmp.name}" بنجاح، وهو الآن بانتظار موافقة مدير النظام (أحمد إياد) لتفعيل الدخول وتعيين الصلاحيات`,
        employee: newEmp
      });
    }

    // 2. Approve Employee & Grant Permissions
    if (action === 'approve') {
      const authResult = await requireApiAuth(req, { requiredPermissions: ['EMPLOYEES_MANAGE'] });
      if (!authResult.ok) return authResult.response;

      const { employeeId, permissions, salaryIQD } = body;
      if (!employeeId) {
        return NextResponse.json({ success: false, error: 'معرف الموظف مطلوب' }, { status: 400 });
      }

      const [targetEmp] = await db.select().from(employees).where(eq(employees.id, String(employeeId))).limit(1);
      if (!targetEmp) {
        return NextResponse.json({ success: false, error: 'الموظف غير موجود' }, { status: 404 });
      }
      if (targetEmp.role === 'مدير النظام' || targetEmp.id === 'emp-1') {
        return NextResponse.json({ success: false, error: 'لا يمكن تعديل حالة حساب مدير النظام من هذا المسار' }, { status: 403 });
      }

      const safePerms = sanitizePermissions(permissions);
      const defaultPerms = safePerms.length > 0
        ? safePerms
        : ['DASHBOARD_VIEW', 'FUNDS_MANAGE', 'EXPENSES_MANAGE', 'REVENUES_MANAGE', 'REPORTS_VIEW'];

      const safeSalary = salaryIQD !== undefined && Number.isFinite(Number(salaryIQD)) && Number(salaryIQD) >= 0
        ? String(Number(salaryIQD))
        : '850000.00';

      const [updatedEmp] = await db.update(employees)
        .set({
          status: 'نشط',
          permissions: JSON.stringify(defaultPerms),
          salaryIQD: safeSalary
        })
        .where(eq(employees.id, String(employeeId)))
        .returning();

      return NextResponse.json({
        success: true,
        message: `تم قبول وتفعيل حساب الموظف "${updatedEmp?.name || employeeId}" وتأكيد الصلاحيات بنجاح، ويمكنه الآن تسجيل الدخول بالنظام`,
        employee: updatedEmp
      });
    }

    // 3. Reject Employee Registration
    if (action === 'reject') {
      const authResult = await requireApiAuth(req, { requiredPermissions: ['EMPLOYEES_MANAGE'] });
      if (!authResult.ok) return authResult.response;

      const { employeeId } = body;
      if (!employeeId) {
        return NextResponse.json({ success: false, error: 'معرف الموظف مطلوب' }, { status: 400 });
      }

      const [targetEmp] = await db.select().from(employees).where(eq(employees.id, String(employeeId))).limit(1);
      if (targetEmp && (targetEmp.role === 'مدير النظام' || targetEmp.id === 'emp-1')) {
        return NextResponse.json({ success: false, error: 'لا يمكن حذف حساب مدير النظام' }, { status: 403 });
      }

      await db.delete(employees).where(eq(employees.id, String(employeeId)));

      return NextResponse.json({
        success: true,
        message: 'تم رفض وإلغاء طلب انضمام الموظف بنجاح'
      });
    }

    // 4. Update Permissions Only
    if (action === 'update_permissions') {
      const authResult = await requireApiAuth(req, {
        requiredPermissions: ['PERMISSIONS_ASSIGN', 'EMPLOYEES_MANAGE'],
      });
      if (!authResult.ok) return authResult.response;

      const { employeeId, permissions } = body;
      if (!employeeId) {
        return NextResponse.json({ success: false, error: 'معرف الموظف مطلوب' }, { status: 400 });
      }

      const [targetEmp] = await db.select().from(employees).where(eq(employees.id, String(employeeId))).limit(1);
      if (!targetEmp) {
        return NextResponse.json({ success: false, error: 'الموظف غير موجود' }, { status: 404 });
      }
      if (targetEmp.role === 'مدير النظام' || targetEmp.id === 'emp-1') {
        return NextResponse.json({ success: false, error: 'لا يمكن تعديل صلاحيات حساب مدير النظام' }, { status: 403 });
      }

      const safePerms = sanitizePermissions(permissions);
      const [updatedEmp] = await db.update(employees)
        .set({
          permissions: JSON.stringify(safePerms)
        })
        .where(eq(employees.id, String(employeeId)))
        .returning();

      return NextResponse.json({
        success: true,
        message: `تم تحديث صلاحيات الموظف "${updatedEmp?.name || employeeId}" بنجاح (${safePerms.length} صلاحية مخصصة)`,
        employee: updatedEmp
      });
    }

    return NextResponse.json({ success: false, error: 'إجراء غير معروف' }, { status: 400 });

  } catch (error: unknown) {
    console.error('Error in /api/employees route:', error);
    return NextResponse.json({ success: false, error: 'حدث خطأ داخلي في خادم الموظفين' }, { status: 500 });
  }
}
