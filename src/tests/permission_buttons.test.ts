import assert from 'node:assert';
import { test, describe } from 'node:test';
import { Employee, SYSTEM_PERMISSIONS } from '../types/finance';

// Replicating the permission logic from src/context/PermissionContext.tsx & src/app/page.tsx
function createPermissionChecker(currentEmployee: Employee | null) {
  return (permissionId: string): boolean => {
    if (!currentEmployee) return true;
    if (currentEmployee.role === 'مدير النظام') return true;
    const perms = currentEmployee.permissions || [];
    if (perms.includes(permissionId)) return true;

    // Hierarchy fallback logic:
    if (permissionId === 'BORROWERS_VIEW' && (perms.includes('BORROWERS_MANAGE') || perms.includes('INSTALLMENTS_PAY') || perms.includes('OVERDUE_MANAGE'))) return true;
    if (permissionId === 'INVENTORY_VIEW' && perms.includes('INVENTORY_MANAGE')) return true;
    if (permissionId === 'CONTRACTS_VIEW' && (perms.includes('CONTRACTS_CREATE') || perms.includes('INSTALLMENTS_PAY') || perms.includes('CONTRACTS_PRINT'))) return true;
    if (permissionId === 'INVESTORS_VIEW' && perms.includes('INVESTORS_MANAGE')) return true;
    if (permissionId === 'FUNDS_MANAGE' && perms.includes('COMPANY_FUND_MANAGE')) return true;

    return false;
  };
}

describe('RBAC Button-Level Permission Enforcement Tests', () => {
  const collectorEmployee: Employee = {
    id: 'emp-collector',
    name: 'محصل ميداني',
    role: 'استعلام ميداني',
    phone: '07701112233',
    email: 'collector@aman.iq',
    salaryIQD: 750000,
    status: 'نشط',
    joinedDate: '2026-01-01',
    permissions: ['INSTALLMENTS_PAY'], // Only installment payment & receipt
    notes: 'موظف جباية وتحصيل أقساط فقط'
  };

  test('INSTALLMENTS_PAY permission strictly DOES NOT grant CONTRACTS_CREATE permission', () => {
    const hasPermission = createPermissionChecker(collectorEmployee);

    // CRITICAL REQUIREMENT: Must NOT be able to create invoices or contracts
    assert.strictEqual(
      hasPermission('CONTRACTS_CREATE'),
      false,
      'Employee with only INSTALLMENTS_PAY must NOT have CONTRACTS_CREATE permission'
    );
  });

  test('INSTALLMENTS_PAY permission grants installment collection and contract viewing', () => {
    const hasPermission = createPermissionChecker(collectorEmployee);

    // Can collect installments
    assert.strictEqual(
      hasPermission('INSTALLMENTS_PAY'),
      true,
      'Collector must have INSTALLMENTS_PAY permission'
    );

    // Can view contracts and borrower info to view installment schedules
    assert.strictEqual(
      hasPermission('CONTRACTS_VIEW'),
      true,
      'Collector must be able to view contracts to access schedules'
    );

    assert.strictEqual(
      hasPermission('BORROWERS_VIEW'),
      true,
      'Collector must be able to view borrowers to check debt status'
    );
  });

  test('INSTALLMENTS_PAY does not grant borrower mutation or inventory management', () => {
    const hasPermission = createPermissionChecker(collectorEmployee);

    assert.strictEqual(hasPermission('BORROWERS_MANAGE'), false);
    assert.strictEqual(hasPermission('BORROWERS_DELETE'), false);
    assert.strictEqual(hasPermission('INVENTORY_MANAGE'), false);
    assert.strictEqual(hasPermission('INVENTORY_EDIT'), false);
    assert.strictEqual(hasPermission('INVENTORY_DELETE'), false);
    assert.strictEqual(hasPermission('EXPENSES_MANAGE'), false);
    assert.strictEqual(hasPermission('REVENUES_MANAGE'), false);
    assert.strictEqual(hasPermission('SETTINGS_MANAGE'), false);
    assert.strictEqual(hasPermission('EMPLOYEES_MANAGE'), false);
  });

  test('Employee with CONTRACTS_CREATE can create contracts but not delete borrowers', () => {
    const salesEmployee: Employee = {
      id: 'emp-sales',
      name: 'مسؤول مبيعات',
      role: 'محاسب مالي',
      phone: '07702223344',
      email: 'sales@aman.iq',
      salaryIQD: 900000,
      status: 'نشط',
      joinedDate: '2026-01-01',
      permissions: ['CONTRACTS_CREATE', 'BORROWERS_MANAGE'],
      notes: 'إصدار عقود جديدة وتسجيل زبائن'
    };

    const hasPermission = createPermissionChecker(salesEmployee);

    assert.strictEqual(hasPermission('CONTRACTS_CREATE'), true);
    assert.strictEqual(hasPermission('CONTRACTS_VIEW'), true);
    assert.strictEqual(hasPermission('BORROWERS_MANAGE'), true);
    assert.strictEqual(hasPermission('BORROWERS_VIEW'), true);
    assert.strictEqual(hasPermission('BORROWERS_DELETE'), false);
    assert.strictEqual(hasPermission('SETTINGS_MANAGE'), false);
  });

  test('System Administrator bypasses all permission gates', () => {
    const adminEmployee: Employee = {
      id: 'emp-admin',
      name: 'أحمد إياد',
      role: 'مدير النظام',
      phone: '07705554433',
      email: 'admin@aman.iq',
      salaryIQD: 1500000,
      status: 'نشط',
      joinedDate: '2025-11-01',
      permissions: SYSTEM_PERMISSIONS.map(p => p.id),
      notes: 'المدير العام'
    };

    const hasPermission = createPermissionChecker(adminEmployee);

    SYSTEM_PERMISSIONS.forEach(perm => {
      assert.strictEqual(
        hasPermission(perm.id),
        true,
        `Admin must have permission ${perm.id}`
      );
    });
  });

  test('Button action mapping is consistent with SYSTEM_PERMISSIONS definitions', () => {
    const permMap = new Map(SYSTEM_PERMISSIONS.map(p => [p.id, p]));

    // 1. InvoicesView buttons
    assert.strictEqual(permMap.get('CONTRACTS_CREATE')?.actionType, 'CREATE');
    assert.strictEqual(permMap.get('INSTALLMENTS_PAY')?.actionType, 'FINANCIAL');
    assert.strictEqual(permMap.get('CONTRACTS_PRINT')?.actionType, 'PRINT');
    assert.strictEqual(permMap.get('SETTINGS_MANAGE')?.actionType, 'EDIT');

    // 2. BorrowersView buttons
    assert.strictEqual(permMap.get('BORROWERS_MANAGE')?.actionType, 'CREATE');
    assert.strictEqual(permMap.get('BORROWERS_DELETE')?.actionType, 'DELETE');
    assert.strictEqual(permMap.get('COLLECTION_PRINT')?.actionType, 'PRINT');

    // 3. InventoryView buttons
    assert.strictEqual(permMap.get('INVENTORY_MANAGE')?.actionType, 'CREATE');
    assert.strictEqual(permMap.get('INVENTORY_EDIT')?.actionType, 'EDIT');
    assert.strictEqual(permMap.get('INVENTORY_DELETE')?.actionType, 'DELETE');

    // 4. Financial & Company Fund buttons
    assert.strictEqual(permMap.get('COMPANY_FUND_WITHDRAW')?.actionType, 'FINANCIAL');
    assert.strictEqual(permMap.get('EXPENSES_MANAGE')?.actionType, 'FINANCIAL');
    assert.strictEqual(permMap.get('EXPENSES_DELETE')?.actionType, 'DELETE');
    assert.strictEqual(permMap.get('REVENUES_MANAGE')?.actionType, 'FINANCIAL');

    // 5. Investors & Debt Ledger
    assert.strictEqual(permMap.get('INVESTORS_MANAGE')?.actionType, 'CREATE');
    assert.strictEqual(permMap.get('INVESTORS_WITHDRAW')?.actionType, 'FINANCIAL');
    assert.strictEqual(permMap.get('INVESTORS_STATEMENT_PRINT')?.actionType, 'PRINT');
    assert.strictEqual(permMap.get('DEBT_LEDGER_MANAGE')?.actionType, 'FINANCIAL');
    assert.strictEqual(permMap.get('REFERRALS_MANAGE')?.actionType, 'EDIT');

    // 6. Admin & Security
    assert.strictEqual(permMap.get('EMPLOYEES_MANAGE')?.actionType, 'CREATE');
    assert.strictEqual(permMap.get('PERMISSIONS_ASSIGN')?.actionType, 'SECURITY');
    assert.strictEqual(permMap.get('TRASH_MANAGE')?.actionType, 'VIEW');
    assert.strictEqual(permMap.get('TRASH_PERMANENT_DELETE')?.actionType, 'DELETE');
    assert.strictEqual(permMap.get('REPORTS_EXPORT')?.actionType, 'PRINT');
  });
});

