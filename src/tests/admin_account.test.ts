import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isValidEmailFormat,
  isUserSuperAdmin,
  resolveAuthorizedAdminRecord,
  toAdminAccountDTO,
  validateAdminAccountUpdateInput,
} from '../utils/adminAccount';
import { Employee, SYSTEM_PERMISSIONS } from '../types/finance';

const makeEmployee = (overrides: Partial<Employee>): Employee => ({
  id: overrides.id || 'emp-1',
  uid: overrides.uid,
  name: overrides.name || 'أحمد إياد',
  role: overrides.role || 'مدير النظام',
  phone: overrides.phone || '07705554433',
  email: overrides.email || 'admin@ammaniqclone.com',
  salaryIQD: overrides.salaryIQD ?? 1500000,
  status: overrides.status || 'نشط',
  joinedDate: overrides.joinedDate || '2026-01-01',
  permissions: overrides.permissions || SYSTEM_PERMISSIONS.map((p) => p.id),
});

describe('Super Admin Account Management & Dual-Verification Security Suite', () => {
  it('validates happy-path full update and profile-only update cleanly', () => {
    const full = validateAdminAccountUpdateInput({
      name: '  المدير الجديد  ',
      phone: '07701234567',
      newEmail: '  Owner@Company.IQ ',
      newPassword: 'NewStrongPassword2026',
      confirmNewPassword: 'NewStrongPassword2026',
      currentPassword: 'OldPassword123',
      adminPasscode: '2026',
    });
    assert.equal(full.valid, true);
    assert.equal(full.normalized?.name, 'المدير الجديد');
    assert.equal(full.normalized?.newEmail, 'owner@company.iq');
    assert.equal(full.normalized?.newPassword, 'NewStrongPassword2026');

    const profileOnly = validateAdminAccountUpdateInput({
      name: 'أحمد إياد',
      phone: '07705554433',
      currentPassword: 'OldPassword123',
      adminPasscode: '2026',
    });
    assert.equal(profileOnly.valid, true);
    assert.equal(profileOnly.normalized?.newEmail, undefined);
    assert.equal(profileOnly.normalized?.newPassword, undefined);
  });

  it('rejects invalid email, short/mismatched passwords, missing currentPassword, and missing adminPasscode', () => {
    assert.equal(isValidEmailFormat('not-an-email'), false);
    assert.equal(isValidEmailFormat('a@b'), false);
    assert.equal(isValidEmailFormat('valid.user@domain.iq'), true);

    assert.equal(
      validateAdminAccountUpdateInput({
        name: 'أ',
        phone: '07705554433',
        currentPassword: 'OldPassword123',
        adminPasscode: '2026',
      }).valid,
      false
    );

    assert.equal(
      validateAdminAccountUpdateInput({
        name: 'أحمد إياد',
        phone: '07705554433',
        newEmail: 'bad-email@',
        currentPassword: 'OldPassword123',
        adminPasscode: '2026',
      }).valid,
      false
    );

    assert.equal(
      validateAdminAccountUpdateInput({
        name: 'أحمد إياد',
        phone: '07705554433',
        newPassword: 'short',
        confirmNewPassword: 'short',
        currentPassword: 'OldPassword123',
        adminPasscode: '2026',
      }).valid,
      false
    );

    assert.equal(
      validateAdminAccountUpdateInput({
        name: 'أحمد إياد',
        phone: '07705554433',
        newPassword: 'ValidPassword123',
        confirmNewPassword: 'DifferentPassword123',
        currentPassword: 'OldPassword123',
        adminPasscode: '2026',
      }).valid,
      false
    );

    assert.equal(
      validateAdminAccountUpdateInput({
        name: 'أحمد إياد',
        phone: '07705554433',
        currentPassword: '',
        adminPasscode: '2026',
      }).valid,
      false
    );

    assert.equal(
      validateAdminAccountUpdateInput({
        name: 'أحمد إياد',
        phone: '07705554433',
        currentPassword: 'OldPassword123',
        adminPasscode: '',
      }).valid,
      false
    );
  });

  it('authorizes migrated Super Admin by UID and revokes stale env email elevation', () => {
    const migratedAdmin = makeEmployee({
      id: 'emp-1',
      uid: 'firebase-admin-uid-1',
      email: 'new-admin@company.iq',
      role: 'مدير النظام',
      status: 'نشط',
    });
    const settingsEmployee = makeEmployee({
      id: 'emp-2',
      uid: 'firebase-staff-uid-2',
      name: 'محاسب صلاحيات عالية',
      email: 'staff@company.iq',
      role: 'محاسب مالي',
      status: 'نشط',
      permissions: ['SETTINGS_MANAGE', 'EMPLOYEES_MANAGE'],
    });

    const list = [migratedAdmin, settingsEmployee];

    // 1. Migrated admin matched by UID even while Firebase email just changed to a brand new verified email
    const byUid = resolveAuthorizedAdminRecord(
      list,
      'firebase-admin-uid-1',
      'brand-new-verified@company.iq',
      'admin@ammaniqclone.com'
    );
    assert.equal(byUid?.id, 'emp-1');

    // 2. Old stale env email MUST NOT gain Super Admin privileges once DB admin migrated
    const staleEnvAttempt = resolveAuthorizedAdminRecord(
      list,
      'attacker-uid-999',
      'admin@ammaniqclone.com',
      'admin@ammaniqclone.com'
    );
    assert.equal(staleEnvAttempt, null);
    assert.equal(
      isUserSuperAdmin(list, 'attacker-uid-999', 'admin@ammaniqclone.com', 'admin@ammaniqclone.com'),
      false
    );

    // 3. Regular employee with SETTINGS_MANAGE MUST NOT be authorized as Super Admin
    const staffAttempt = resolveAuthorizedAdminRecord(
      list,
      'firebase-staff-uid-2',
      'staff@company.iq',
      'admin@ammaniqclone.com'
    );
    assert.equal(staffAttempt, null);
    assert.equal(
      isUserSuperAdmin(list, 'firebase-staff-uid-2', 'staff@company.iq', 'admin@ammaniqclone.com'),
      false
    );

    // 4. Disabled or pending admin row is denied on both server and client helpers
    const disabledAdmin = makeEmployee({ ...migratedAdmin, status: 'معطل' });
    assert.equal(
      resolveAuthorizedAdminRecord([disabledAdmin], 'firebase-admin-uid-1', 'new-admin@company.iq'),
      null
    );
    assert.equal(
      isUserSuperAdmin([disabledAdmin], 'firebase-admin-uid-1', 'new-admin@company.iq'),
      false
    );

    const pendingAdmin = makeEmployee({ ...migratedAdmin, status: 'بانتظار الموافقة' });
    assert.equal(
      resolveAuthorizedAdminRecord([pendingAdmin], 'firebase-admin-uid-1', 'new-admin@company.iq'),
      null
    );
    assert.equal(
      isUserSuperAdmin([pendingAdmin], 'firebase-admin-uid-1', 'new-admin@company.iq'),
      false
    );
  });

  it('toAdminAccountDTO returns allow-listed public admin fields only', () => {
    const rawRow = {
      id: 'emp-1',
      uid: 'uid-1',
      name: 'أحمد إياد',
      email: '  ADMIN@Company.IQ  ',
      phone: '07705554433',
      role: 'مدير النظام',
      status: 'نشط',
      salaryIQD: '1500000.00',
      notes: 'internal secret note',
    };
    const dto = toAdminAccountDTO(rawRow);
    assert.deepEqual(Object.keys(dto).sort(), ['email', 'id', 'name', 'phone', 'role', 'status', 'uid']);
    assert.equal(dto.email, 'admin@company.iq');
  });

  it('verifies API route, dashboard/reset persistence, and SettingsView UI security wiring', () => {
    const apiSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/admin/account/route.ts'),
      'utf8'
    );
    const firebaseAuthSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/firebaseServerAuth.ts'),
      'utf8'
    );
    assert.ok(firebaseAuthSrc.includes('accounts:lookup'));
    assert.ok(apiSrc.includes('verifyFirebaseIdToken'));
    assert.ok(apiSrc.includes('resolveAuthorizedAdminRecord'));
    assert.ok(apiSrc.includes('getStoredAdminPasscode'));
    assert.ok(apiSrc.includes('db.transaction'));
    assert.ok(apiSrc.includes('toAdminAccountDTO'));
    assert.ok(apiSrc.includes('verify_passcode'));
    assert.ok(apiSrc.includes('sync_verified_email'));

    const dashboardSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/dashboard/route.ts'),
      'utf8'
    );
    assert.ok(dashboardSrc.includes("settingsMap['admin_email']"));
    assert.ok(dashboardSrc.includes("e.role === 'مدير النظام'"));

    const resetSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/database/reset/route.ts'),
      'utf8'
    );
    assert.ok(resetSrc.includes('existingAdmin'));

    const settingsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/views/SettingsView.tsx'),
      'utf8'
    );
    assert.ok(settingsSrc.includes('<AdminAccountSettingsCard'));

    const cardSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/common/AdminAccountSettingsCard.tsx'),
      'utf8'
    );
    assert.ok(cardSrc.includes('currentPassword'));
    assert.ok(cardSrc.includes('adminPasscodeInput'));
  });
});
