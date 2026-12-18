import { Employee } from '@/types/finance';

export const ADMIN_EMAIL_SETTING_KEY = 'admin_email';
export const PENDING_ADMIN_EMAIL_SETTING_KEY = 'pending_admin_email';
export const MIN_ADMIN_PASSWORD_LENGTH = 8;
export const MAX_ADMIN_NAME_LENGTH = 120;
export const MAX_ADMIN_PHONE_LENGTH = 50;
export const MAX_ADMIN_EMAIL_LENGTH = 254;

export interface AdminAccountUpdatePayload {
  name: string;
  phone: string;
  newEmail?: string;
  newPassword?: string;
  confirmNewPassword?: string;
  currentPassword: string;
  adminPasscode: string;
}

export interface AdminAccountValidationResult {
  valid: boolean;
  error?: string;
  normalized?: {
    name: string;
    phone: string;
    newEmail?: string;
    newPassword?: string;
    currentPassword: string;
    adminPasscode: string;
  };
}

export interface AdminAccountDTO {
  id: string;
  uid: string | null;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
}

export interface AdminEmployeeRecordLike {
  id: string;
  uid?: string | null;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string | null | undefined): string {
  return String(email ?? '').trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length > 0 && clean.length <= MAX_ADMIN_EMAIL_LENGTH && EMAIL_REGEX.test(clean);
}

export function validateAdminAccountUpdateInput(
  input: Partial<AdminAccountUpdatePayload>
): AdminAccountValidationResult {
  const name = String(input.name ?? '').trim();
  const phone = String(input.phone ?? '').trim();
  const rawNewEmail = String(input.newEmail ?? '').trim();
  const newEmail = rawNewEmail ? normalizeEmail(rawNewEmail) : undefined;
  const newPassword = String(input.newPassword ?? '');
  const confirmNewPassword = String(input.confirmNewPassword ?? '');
  const currentPassword = String(input.currentPassword ?? '');
  const adminPasscode = String(input.adminPasscode ?? '').trim();

  if (!name || name.length < 2) {
    return { valid: false, error: 'يرجى إدخال اسم المدير الكامل (حرفان على الأقل).' };
  }
  if (name.length > MAX_ADMIN_NAME_LENGTH) {
    return { valid: false, error: `اسم المدير يجب ألا يتجاوز ${MAX_ADMIN_NAME_LENGTH} حرفاً.` };
  }

  if (phone && (phone.length < 5 || phone.length > MAX_ADMIN_PHONE_LENGTH)) {
    return { valid: false, error: 'صيغة رقم الهاتف غير صالحة.' };
  }

  if (newEmail && !isValidEmailFormat(newEmail)) {
    return { valid: false, error: 'صيغة البريد الإلكتروني الجديد غير صالحة.' };
  }

  if (newPassword || confirmNewPassword) {
    if (newPassword.length < MIN_ADMIN_PASSWORD_LENGTH) {
      return {
        valid: false,
        error: `كلمة المرور الجديدة يجب أن تتكون من ${MIN_ADMIN_PASSWORD_LENGTH} أحرف أو أرقام على الأقل.`,
      };
    }
    if (newPassword !== confirmNewPassword) {
      return { valid: false, error: 'تأكيد كلمة المرور الجديدة غير متطابق.' };
    }
  }

  if (!currentPassword) {
    return { valid: false, error: 'يرجى إدخال كلمة مرور الدخول الحالية للتحقق من هويتك.' };
  }

  if (!adminPasscode) {
    return { valid: false, error: 'يرجى إدخال رمز الحماية الإداري (Admin Passcode) للتأكيد.' };
  }

  return {
    valid: true,
    normalized: {
      name,
      phone: phone || '07705554433',
      newEmail,
      newPassword: newPassword || undefined,
      currentPassword,
      adminPasscode,
    },
  };
}

/**
 * Resolves the authoritative Super Admin employee record for a verified Firebase identity.
 * Security: Once a DB admin row exists with a custom email/uid, a stale env email
 * can no longer elevate to Super Admin.
 */
export function resolveAuthorizedAdminRecord<T extends AdminEmployeeRecordLike>(
  allEmployees: T[],
  verifiedUid: string | null | undefined,
  verifiedEmail: string | null | undefined,
  envAdminEmail?: string | null
): T | null {
  const cleanUid = String(verifiedUid ?? '').trim();
  const cleanEmail = normalizeEmail(verifiedEmail);
  const cleanEnvEmail = normalizeEmail(envAdminEmail);

  if (!cleanUid && !cleanEmail) return null;

  const adminRows = allEmployees.filter((e) => e.role === 'مدير النظام');

  // 1. Direct match against an active Super Admin row by UID or Email
  const matchedAdmin = adminRows.find((e) => {
    const empEmail = normalizeEmail(e.email);
    const empUid = String(e.uid ?? '').trim();
    const uidMatches = Boolean(cleanUid && (empUid === cleanUid || e.id === cleanUid));
    const emailMatches = Boolean(cleanEmail && empEmail === cleanEmail);
    return uidMatches || emailMatches;
  });

  if (matchedAdmin) {
    if (matchedAdmin.status === 'معطل' || matchedAdmin.status === 'بانتظار الموافقة') {
      return null;
    }
    return matchedAdmin;
  }

  // 2. Bootstrap fallback ONLY when no Super Admin row exists yet in DB
  if (adminRows.length === 0 && cleanEnvEmail && cleanEmail === cleanEnvEmail) {
    const byId = allEmployees.find((e) => e.id === 'emp-1');
    if (byId && byId.status !== 'معطل') return byId;
  }

  return null;
}

/**
 * Checks whether a signed-in user should be treated as Super Admin on the client.
 * Prevents stale hardcoded/env emails from retaining Super Admin access after admin email migration.
 */
export function isUserSuperAdmin(
  allEmployees: Employee[],
  userUid: string | null | undefined,
  userEmail: string | null | undefined,
  envAdminEmail?: string | null
): boolean {
  const cleanUid = String(userUid ?? '').trim();
  const cleanEmail = normalizeEmail(userEmail);
  const cleanEnvEmail = normalizeEmail(envAdminEmail || 'admin@ammaniqclone.com');

  const anyAdminRows = allEmployees.filter((e) => e.role === 'مدير النظام');
  const activeAdminRows = anyAdminRows.filter((e) => e.status === 'نشط');

  if (anyAdminRows.length > 0) {
    return activeAdminRows.some((e) => {
      const empUid = String(e.uid ?? '').trim();
      const empEmail = normalizeEmail(e.email);
      return (
        (Boolean(cleanUid) && (empUid === cleanUid || e.id === cleanUid)) ||
        (Boolean(cleanEmail) && empEmail === cleanEmail)
      );
    });
  }

  return Boolean(
    cleanEmail &&
      ((cleanEnvEmail && cleanEmail === cleanEnvEmail) || cleanEmail === 'admin@ammaniqclone.com')
  );
}

export function toAdminAccountDTO(emp: AdminEmployeeRecordLike): AdminAccountDTO {
  return {
    id: emp.id,
    uid: emp.uid ?? null,
    name: emp.name,
    email: normalizeEmail(emp.email),
    phone: emp.phone,
    role: emp.role,
    status: emp.status,
  };
}
