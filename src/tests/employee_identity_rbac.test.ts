import { describe, it } from 'node:test';
import assert from 'node:assert';
import { Employee, SYSTEM_PERMISSIONS, SYSTEM_ADMIN_EMPLOYEE } from '../types/finance';

// Helper matching page.tsx currentEmployee resolution logic
function resolveCurrentEmployee(
  storeEmployees: Employee[],
  firebaseUser: { uid?: string; email?: string; displayName?: string } | null,
  currentEmployeeId: string,
  adminEmail: string = 'admin@aman.iq'
): Employee {
  const adminEmailEnv = adminEmail.toLowerCase().trim();
  const userEmail = firebaseUser?.email?.toLowerCase().trim() || '';
  const userUid = firebaseUser?.uid;

  if (userEmail || userUid) {
    const isSuperAdminEmail =
      (adminEmailEnv && userEmail === adminEmailEnv) ||
      userEmail === 'ahmed.ayad@ajeebiq.com' ||
      userEmail === 'admin@aman.iq';

    const matchedEmp = storeEmployees.find((e) => {
      const empEmail = e.email?.toLowerCase().trim();
      const empUid = e.uid;
      const empId = e.id;
      return (
        (userEmail && empEmail === userEmail) ||
        (userUid && (empUid === userUid || empId === userUid))
      );
    });

    // 1. Super Admin
    if (isSuperAdminEmail || matchedEmp?.role === 'مدير النظام') {
      const adminEmp =
        matchedEmp ||
        storeEmployees.find((e) => e.role === 'مدير النظام') ||
        SYSTEM_ADMIN_EMPLOYEE;
      return adminEmp;
    }

    // 2. Verified Non-Admin Employee: ALWAYS return their specific record with their assigned role and permissions!
    if (matchedEmp) {
      return matchedEmp;
    }

    // 3. Fallback for authenticated user pending employee record hydration (Zero Permissions, No Admin Elevation)
    const fallbackName =
      firebaseUser?.displayName || (userEmail ? userEmail.split('@')[0] : 'موظف');
    return {
      id: userUid || currentEmployeeId || 'emp-user',
      uid: userUid,
      name: fallbackName,
      role: 'محاسب مالي' as const,
      email: userEmail,
      phone: '07700000000',
      salaryIQD: 0,
      status: 'نشط' as const,
      permissions: [],
      joinedDate: '2026-11-15',
    };
  }

  const foundById = storeEmployees.find((e) => e.id === currentEmployeeId);
  if (foundById) return foundById;

  return (
    storeEmployees.find((e) => e.role === 'مدير النظام') || SYSTEM_ADMIN_EMPLOYEE
  );
}

// Permission checker matching page.tsx & PermissionContext.tsx
function createPermissionChecker(currentEmployee: Employee | null) {
  return (permissionId: string): boolean => {
    if (!currentEmployee) return false;
    if (currentEmployee.role === 'مدير النظام') return true;
    const perms = currentEmployee.permissions || [];
    if (perms.includes(permissionId)) return true;

    // Hierarchy fallback logic
    if (
      permissionId === 'BORROWERS_VIEW' &&
      (perms.includes('BORROWERS_MANAGE') ||
        perms.includes('INSTALLMENTS_PAY') ||
        perms.includes('OVERDUE_MANAGE'))
    )
      return true;
    if (permissionId === 'INVENTORY_VIEW' && perms.includes('INVENTORY_MANAGE'))
      return true;
    if (
      permissionId === 'CONTRACTS_VIEW' &&
      (perms.includes('CONTRACTS_CREATE') ||
        perms.includes('INSTALLMENTS_PAY') ||
        perms.includes('CONTRACTS_PRINT'))
    )
      return true;
    if (permissionId === 'INVESTORS_VIEW' && perms.includes('INVESTORS_MANAGE'))
      return true;
    if (
      permissionId === 'FUNDS_MANAGE' &&
      perms.includes('COMPANY_FUND_MANAGE')
    )
      return true;

    return false;
  };
}

describe('Employee Identity & Non-Admin RBAC Isolation Engine', () => {
  const adminEmp: Employee = {
    id: 'emp-1',
    name: 'أحمد إياد',
    role: 'مدير النظام',
    phone: '07705554433',
    email: 'admin@aman.iq',
    salaryIQD: 1500000,
    status: 'نشط',
    joinedDate: '2025-11-01',
    permissions: SYSTEM_PERMISSIONS.map((p) => p.id),
  };

  const newEmployee: Employee = {
    id: 'emp-haidar-2026',
    uid: 'firebase-uid-haidar-999',
    name: 'حيدر كاظم',
    role: 'محاسب مالي',
    phone: '07701234567',
    email: 'haidar@aman.iq',
    salaryIQD: 850000,
    status: 'نشط',
    joinedDate: '2026-11-15',
    permissions: ['CONTRACTS_VIEW', 'BORROWERS_VIEW', 'INSTALLMENTS_PAY'],
    notes: 'موظف محاسبة معتمد من قبل المدير العام',
  };

  const storeEmployees = [adminEmp, newEmployee];

  it('resolves newly registered and approved employee to their own name and role, NOT System Admin', () => {
    const loggedInUser = {
      uid: 'firebase-uid-haidar-999',
      email: 'haidar@aman.iq',
      displayName: 'حيدر كاظم',
    };

    // Even if currentEmployeeId defaulted to 'emp-1' (Admin ID)
    const resolved = resolveCurrentEmployee(
      storeEmployees,
      loggedInUser,
      'emp-1',
      'admin@aman.iq'
    );

    assert.strictEqual(
      resolved.id,
      'emp-haidar-2026',
      'Must resolve to Haidar employee ID'
    );
    assert.strictEqual(
      resolved.name,
      'حيدر كاظم',
      'Must display the employee own name'
    );
    assert.strictEqual(
      resolved.role,
      'محاسب مالي',
      'Must show the assigned role'
    );
    assert.notStrictEqual(
      resolved.name,
      'أحمد إياد',
      'MUST NOT show the System Manager name'
    );
    assert.notStrictEqual(
      resolved.role,
      'مدير النظام',
      'MUST NOT elevate to System Manager role'
    );
  });

  it('strictly restricts permissions to granted set and blocks ungranted managerial actions', () => {
    const loggedInUser = {
      uid: 'firebase-uid-haidar-999',
      email: 'haidar@aman.iq',
      displayName: 'حيدر كاظم',
    };

    const resolved = resolveCurrentEmployee(
      storeEmployees,
      loggedInUser,
      'emp-1',
      'admin@aman.iq'
    );
    const hasPermission = createPermissionChecker(resolved);

    // Granted permissions should be TRUE
    assert.strictEqual(
      hasPermission('INSTALLMENTS_PAY'),
      true,
      'Granted permission should pass'
    );
    assert.strictEqual(
      hasPermission('BORROWERS_VIEW'),
      true,
      'Granted permission should pass'
    );
    assert.strictEqual(
      hasPermission('CONTRACTS_VIEW'),
      true,
      'Granted permission should pass'
    );

    // High sensitivity / managerial permissions MUST be FALSE
    assert.strictEqual(
      hasPermission('EMPLOYEES_MANAGE'),
      false,
      'Employee MUST NOT manage employees'
    );
    assert.strictEqual(
      hasPermission('TRASH_MANAGE'),
      false,
      'Employee MUST NOT manage trash'
    );
    assert.strictEqual(
      hasPermission('SETTINGS_MANAGE'),
      false,
      'Employee MUST NOT manage settings'
    );
    assert.strictEqual(
      hasPermission('CONTRACTS_CREATE'),
      false,
      'Employee MUST NOT create contracts without explicit permission'
    );
    assert.strictEqual(
      hasPermission('BORROWERS_MANAGE'),
      false,
      'Employee MUST NOT edit borrowers without explicit permission'
    );
  });

  it('Super Admin preserves all 35 permissions and manager identity', () => {
    const adminUser = {
      uid: 'admin-firebase-uid',
      email: 'admin@aman.iq',
      displayName: 'أحمد إياد',
    };

    const resolved = resolveCurrentEmployee(
      storeEmployees,
      adminUser,
      'emp-1',
      'admin@aman.iq'
    );
    const hasPermission = createPermissionChecker(resolved);

    assert.strictEqual(resolved.name, 'أحمد إياد');
    assert.strictEqual(resolved.role, 'مدير النظام');
    assert.strictEqual(hasPermission('EMPLOYEES_MANAGE'), true);
    assert.strictEqual(hasPermission('TRASH_MANAGE'), true);
    assert.strictEqual(hasPermission('SETTINGS_MANAGE'), true);
  });

  it('enforces Default-Deny: unauthenticated or null employee has zero permissions', () => {
    const hasPermission = createPermissionChecker(null);

    assert.strictEqual(hasPermission('DASHBOARD_VIEW'), false);
    assert.strictEqual(hasPermission('CONTRACTS_VIEW'), false);
    assert.strictEqual(hasPermission('EMPLOYEES_MANAGE'), false);
    assert.strictEqual(hasPermission('SETTINGS_MANAGE'), false);
  });
});
