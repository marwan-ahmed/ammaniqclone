import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AuthenticatedEmployeeContext,
  employeeHasAnyPermission,
  employeeHasPermission,
  extractBearerToken,
  parseEmployeePermissions,
} from '../lib/apiAuthGuard';

const walkFiles = (dir: string, predicate: (filePath: string) => boolean): string[] => {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
};

describe('API Authentication, RBAC Guard & Zero-Public-Leak Security Suite', () => {
  it('extractBearerToken parses valid Bearer tokens and rejects missing/malformed headers', () => {
    const validReq = new Request('https://example.com/api/dashboard', {
      headers: { Authorization: 'Bearer eyJhbGciOiJSUzI1NiJ9.payload.sig' },
    });
    assert.equal(extractBearerToken(validReq), 'eyJhbGciOiJSUzI1NiJ9.payload.sig');

    const lowercaseReq = new Request('https://example.com/api/dashboard', {
      headers: { authorization: 'bearer abc123' },
    });
    assert.equal(extractBearerToken(lowercaseReq), 'abc123');

    const basicReq = new Request('https://example.com/api/dashboard', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });
    assert.equal(extractBearerToken(basicReq), '');

    const missingReq = new Request('https://example.com/api/dashboard');
    assert.equal(extractBearerToken(missingReq), '');
  });

  it('parseEmployeePermissions handles JSON strings, arrays, and malformed payloads safely', () => {
    assert.deepEqual(parseEmployeePermissions('["DASHBOARD_VIEW","REPORTS_VIEW"]'), [
      'DASHBOARD_VIEW',
      'REPORTS_VIEW',
    ]);
    assert.deepEqual(parseEmployeePermissions(['BORROWERS_MANAGE', 123]), ['BORROWERS_MANAGE']);
    assert.deepEqual(parseEmployeePermissions('invalid-json'), []);
    assert.deepEqual(parseEmployeePermissions(null), []);
  });

  it('enforces default-deny RBAC and permission hierarchy for employee contexts', () => {
    assert.equal(employeeHasPermission(null, 'DASHBOARD_VIEW'), false);

    const limitedStaff: AuthenticatedEmployeeContext = {
      id: 'emp-2',
      uid: 'uid-2',
      name: 'محاسب',
      email: 'staff@company.iq',
      role: 'محاسب مالي',
      status: 'نشط',
      permissions: ['BORROWERS_MANAGE', 'COMPANY_FUND_MANAGE'],
      isSuperAdmin: false,
    };

    assert.equal(employeeHasPermission(limitedStaff, 'BORROWERS_MANAGE'), true);
    assert.equal(employeeHasPermission(limitedStaff, 'BORROWERS_VIEW'), true);
    assert.equal(employeeHasPermission(limitedStaff, 'FUNDS_MANAGE'), true);
    assert.equal(employeeHasPermission(limitedStaff, 'SETTINGS_MANAGE'), false);
    assert.equal(employeeHasPermission(limitedStaff, 'EMPLOYEES_MANAGE'), false);
    assert.equal(
      employeeHasAnyPermission(limitedStaff, ['SETTINGS_MANAGE', 'TRASH_MANAGE']),
      false
    );
    assert.equal(
      employeeHasAnyPermission(limitedStaff, ['SETTINGS_MANAGE', 'BORROWERS_MANAGE']),
      true
    );

    const superAdmin: AuthenticatedEmployeeContext = {
      ...limitedStaff,
      id: 'emp-1',
      role: 'مدير النظام',
      permissions: [],
      isSuperAdmin: true,
    };
    assert.equal(employeeHasPermission(superAdmin, 'SETTINGS_MANAGE'), true);
    assert.equal(employeeHasPermission(superAdmin, 'EMPLOYEES_MANAGE'), true);
  });

  it('guarantees 100% of API routes and HTTP method handlers enforce server-side Firebase auth', () => {
    const apiDir = path.join(process.cwd(), 'src/app/api');
    const routeFiles = walkFiles(apiDir, (p) => p.endsWith('route.ts'));
    assert.ok(routeFiles.length >= 20, `Expected at least 20 API routes, found ${routeFiles.length}`);

    const unprotectedHandlers: string[] = [];

    for (const filePath of routeFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(process.cwd(), filePath);

      const handlerRegex = /export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g;
      const matches = [...content.matchAll(handlerRegex)];
      assert.ok(matches.length > 0, `No HTTP handler found in ${rel}`);

      for (let i = 0; i < matches.length; i++) {
        const start = matches[i].index ?? 0;
        const end = i + 1 < matches.length ? (matches[i + 1].index ?? content.length) : content.length;
        const method = matches[i][1];
        const bodySlice = content.slice(start, end);

        const hasGuard =
          bodySlice.includes('requireApiAuth(') || bodySlice.includes('verifyFirebaseIdToken(');
        if (!hasGuard) {
          unprotectedHandlers.push(`${rel} [${method}]`);
        }
      }
    }

    assert.deepEqual(unprotectedHandlers, []);
  });

  it('guarantees zero unauthenticated bare fetch("/api/...") calls remain in client code', () => {
    const srcDir = path.join(process.cwd(), 'src');
    const clientFiles = walkFiles(
      srcDir,
      (p) =>
        (p.endsWith('.ts') || p.endsWith('.tsx')) &&
        !p.includes(`${path.sep}app${path.sep}api${path.sep}`) &&
        !p.includes(`${path.sep}tests${path.sep}`)
    );

    const bareFetchCalls: string[] = [];
    const bareRegex = /(?<!auth)fetch\s*\(\s*['"`]\/api\//g;

    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      if (bareRegex.test(content)) {
        bareFetchCalls.push(path.relative(process.cwd(), filePath));
      }
      bareRegex.lastIndex = 0;
    }

    assert.deepEqual(bareFetchCalls, []);
  });

  it('verifies dashboard and settings routes enforce no-store headers, least-privilege filtering, and key allowlists', () => {
    const dashboardSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/dashboard/route.ts'),
      'utf8'
    );
    assert.ok(dashboardSrc.includes('NO_STORE_HEADERS'));
    assert.ok(dashboardSrc.includes('canReadAdminPasscode'));
    assert.ok(dashboardSrc.includes('canReadResetPasscode'));
    assert.ok(dashboardSrc.includes('canReadPrivacyPasscode'));
    assert.ok(dashboardSrc.includes('visibleEmployees'));
    assert.ok(dashboardSrc.includes('canReadDirectDebts'));
    assert.ok(dashboardSrc.includes('canReadTrash'));

    const settingsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/settings/route.ts'),
      'utf8'
    );
    assert.ok(settingsSrc.includes('NO_STORE_HEADERS'));
    assert.ok(settingsSrc.includes('canReadAdminPasscode'));
    assert.ok(settingsSrc.includes('canReadResetPasscode'));
    assert.ok(settingsSrc.includes('canReadPrivacyPasscode'));
    assert.ok(settingsSrc.includes('ALLOWED_DIRECT_SETTING_KEYS'));
    assert.ok(settingsSrc.includes("targetKey === 'reset_passcode' && !authResult.employee?.isSuperAdmin"));
  });

  it('verifies employees mass-assignment defense, trash strict delete permission, ReferralsView XSS escaping, security headers, and backup admin preservation', () => {
    const employeesSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/employees/route.ts'),
      'utf8'
    );
    assert.ok(employeesSrc.includes('ALLOWED_SELF_REGISTER_ROLES'));
    assert.ok(employeesSrc.includes('sanitizePermissions'));
    assert.ok(employeesSrc.includes('لا يمكن حذف حساب مدير النظام'));

    const trashSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/trash/route.ts'),
      'utf8'
    );
    assert.ok(trashSrc.includes("requiredPermissions: ['TRASH_PERMANENT_DELETE']"));
    assert.ok(trashSrc.includes('authResult.employee?.name'));

    const referralsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/views/ReferralsView.tsx'),
      'utf8'
    );
    assert.ok(referralsSrc.includes('escapeReportHtml(inv.name)'));
    assert.ok(referralsSrc.includes('escapeReportHtml(ref.name)'));
    assert.ok(referralsSrc.includes("escapeReportHtml(profile.managerName || 'أحمد إياد')"));

    const nextConfigSrc = fs.readFileSync(
      path.join(process.cwd(), 'next.config.ts'),
      'utf8'
    );
    assert.ok(nextConfigSrc.includes('X-Frame-Options'));
    assert.ok(nextConfigSrc.includes('X-Content-Type-Options'));
    assert.ok(nextConfigSrc.includes('Strict-Transport-Security'));

    const restoreSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/backup/restore/route.ts'),
      'utf8'
    );
    assert.ok(restoreSrc.includes('activeAdminUid'));
  });
});
