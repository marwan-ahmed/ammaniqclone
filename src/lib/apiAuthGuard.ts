import { NextResponse } from 'next/server';
import { db } from '@/db';
import { employees } from '@/db/schema';
import {
  VerifiedFirebaseIdentity,
  verifyFirebaseIdToken,
} from '@/lib/firebaseServerAuth';
import {
  normalizeEmail,
  resolveAuthorizedAdminRecord,
} from '@/utils/adminAccount';

export interface AuthenticatedEmployeeContext {
  id: string;
  uid: string | null;
  name: string;
  email: string;
  role: string;
  status: string;
  permissions: string[];
  isSuperAdmin: boolean;
}

export interface ApiAuthSuccess {
  ok: true;
  firebaseUser: VerifiedFirebaseIdentity;
  employee: AuthenticatedEmployeeContext | null;
}

export interface ApiAuthFailure {
  ok: false;
  response: NextResponse;
}

export type ApiAuthResult = ApiAuthSuccess | ApiAuthFailure;

export interface RequireApiAuthOptions {
  /** Require one of these permission IDs (Super Admin always satisfies). */
  requiredPermissions?: string[];
  /** Restrict strictly to Super Admin (مدير النظام). */
  requireSuperAdmin?: boolean;
  /**
   * Allow a newly created Firebase account to register as a pending employee
   * (used ONLY by POST /api/employees action='register').
   */
  allowUnlinkedFirebaseUser?: boolean;
  /**
   * Allow bootstrap access when the employees table is completely empty and
   * the verified email matches NEXT_PUBLIC_ADMIN_EMAIL (initial first-run seed).
   */
  allowBootstrapAdmin?: boolean;
}

export const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
} as const;

export function extractBearerToken(req: Request): string {
  const header = req.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || '';
}

export function parseEmployeePermissions(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string');
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function employeeHasPermission(
  employee: AuthenticatedEmployeeContext | null,
  permissionId: string
): boolean {
  if (!employee) return false;
  if (employee.isSuperAdmin || employee.role === 'مدير النظام') return true;
  const perms = employee.permissions;
  if (perms.includes(permissionId)) return true;

  // Parent permission hierarchy matching PermissionContext.tsx
  if (
    permissionId === 'BORROWERS_VIEW' &&
    (perms.includes('BORROWERS_MANAGE') ||
      perms.includes('INSTALLMENTS_PAY') ||
      perms.includes('OVERDUE_MANAGE'))
  ) {
    return true;
  }
  if (permissionId === 'INVENTORY_VIEW' && perms.includes('INVENTORY_MANAGE')) {
    return true;
  }
  if (
    permissionId === 'CONTRACTS_VIEW' &&
    (perms.includes('CONTRACTS_CREATE') ||
      perms.includes('INSTALLMENTS_PAY') ||
      perms.includes('CONTRACTS_PRINT'))
  ) {
    return true;
  }
  if (permissionId === 'INVESTORS_VIEW' && perms.includes('INVESTORS_MANAGE')) {
    return true;
  }
  if (permissionId === 'FUNDS_MANAGE' && perms.includes('COMPANY_FUND_MANAGE')) {
    return true;
  }
  return false;
}

export function employeeHasAnyPermission(
  employee: AuthenticatedEmployeeContext | null,
  requiredPermissions: string[]
): boolean {
  if (requiredPermissions.length === 0) return true;
  return requiredPermissions.some((perm) => employeeHasPermission(employee, perm));
}

/**
 * Central Server-Side Authentication & Authorization Guard for all API Route Handlers.
 * 1. Verifies Firebase Bearer ID Token against Google Identity Toolkit.
 * 2. Resolves the caller in Neon DB `employees` and verifies active status.
 * 3. Enforces role / granular permission checks server-side (default-deny).
 */
export async function requireApiAuth(
  req: Request,
  options: RequireApiAuthOptions = {}
): Promise<ApiAuthResult> {
  const idToken = extractBearerToken(req);
  if (!idToken) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'مصادقة مطلوبة للوصول إلى هذا المورد.', message: 'مصادقة مطلوبة للوصول إلى هذا المورد.' },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'جلسة المصادقة غير صالحة أو منتهية.', message: 'جلسة المصادقة غير صالحة أو منتهية.' },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const allEmployees = await db.select().from(employees);
  const envAdminEmail = normalizeEmail(
    process.env.NEXT_PUBLIC_ADMIN_EMAIL || 'admin@ammaniqclone.com'
  );

  const adminRow = resolveAuthorizedAdminRecord(
    allEmployees,
    verifiedUser.uid,
    verifiedUser.email,
    envAdminEmail
  );

  const matchedRow =
    adminRow ||
    allEmployees.find((e) => {
      const empUid = String(e.uid ?? '').trim();
      const empEmail = normalizeEmail(e.email);
      return (
        (Boolean(verifiedUser.uid) && (empUid === verifiedUser.uid || e.id === verifiedUser.uid)) ||
        empEmail === verifiedUser.email
      );
    }) ||
    null;

  if (!matchedRow) {
    // Allow initial first-run bootstrap ONLY when employees table has zero rows and email matches envAdminEmail
    if (
      options.allowBootstrapAdmin &&
      allEmployees.length === 0 &&
      envAdminEmail &&
      verifiedUser.email === envAdminEmail
    ) {
      return {
        ok: true,
        firebaseUser: verifiedUser,
        employee: {
          id: 'emp-1',
          uid: verifiedUser.uid,
          name: 'مدير النظام',
          email: verifiedUser.email,
          role: 'مدير النظام',
          status: 'نشط',
          permissions: [],
          isSuperAdmin: true,
        },
      };
    }

    if (options.allowUnlinkedFirebaseUser) {
      return { ok: true, firebaseUser: verifiedUser, employee: null };
    }

    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'الحساب غير مسجل أو غير مصرح له بالدخول.', message: 'الحساب غير مسجل أو غير مصرح له بالدخول.' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const isSuperAdmin = Boolean(adminRow && adminRow.id === matchedRow.id);

  if (!isSuperAdmin && matchedRow.status !== 'نشط') {
    if (options.allowUnlinkedFirebaseUser) {
      return { ok: true, firebaseUser: verifiedUser, employee: null };
    }
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'الحساب معطل أو بانتظار موافقة مدير النظام.', message: 'الحساب معطل أو بانتظار موافقة مدير النظام.' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const employeeCtx: AuthenticatedEmployeeContext = {
    id: matchedRow.id,
    uid: matchedRow.uid ?? verifiedUser.uid,
    name: matchedRow.name,
    email: normalizeEmail(matchedRow.email),
    role: matchedRow.role,
    status: matchedRow.status,
    permissions: parseEmployeePermissions(matchedRow.permissions),
    isSuperAdmin,
  };

  if (options.requireSuperAdmin && !employeeCtx.isSuperAdmin) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'هذه العملية محصورة بمدير النظام فقط.', message: 'هذه العملية محصورة بمدير النظام فقط.' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  if (
    options.requiredPermissions &&
    options.requiredPermissions.length > 0 &&
    !employeeHasAnyPermission(employeeCtx, options.requiredPermissions)
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'ليس لديك الصلاحية الكافية لتنفيذ هذه العملية.', message: 'ليس لديك الصلاحية الكافية لتنفيذ هذه العملية.' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return {
    ok: true,
    firebaseUser: verifiedUser,
    employee: employeeCtx,
  };
}
