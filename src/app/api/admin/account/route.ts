import { NextResponse } from 'next/server';
import { db } from '@/db';
import { employees, systemSettings } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { verifyFirebaseIdToken } from '@/lib/firebaseServerAuth';
import {
  ADMIN_EMAIL_SETTING_KEY,
  PENDING_ADMIN_EMAIL_SETTING_KEY,
  isValidEmailFormat,
  normalizeEmail,
  resolveAuthorizedAdminRecord,
  toAdminAccountDTO,
  MAX_ADMIN_NAME_LENGTH,
  MAX_ADMIN_PHONE_LENGTH,
} from '@/utils/adminAccount';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function getStoredAdminPasscode(): Promise<string> {
  const rows = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'admin_passcode'));
  return (rows[0]?.value || '2026').trim();
}

export async function POST(req: Request) {
  try {
    // 1. Authenticate caller via Firebase Bearer ID Token
    const authHeader = req.headers.get('authorization') || '';
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const idToken = tokenMatch?.[1]?.trim() || '';

    if (!idToken) {
      return NextResponse.json(
        { success: false, message: 'رمز المصادقة مطلوب لتنفيذ هذه العملية.' },
        { status: 401 }
      );
    }

    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser) {
      return NextResponse.json(
        { success: false, message: 'جلسة المصادقة غير صالحة أو منتهية. يرجى تسجيل الدخول مجدداً.' },
        { status: 401 }
      );
    }

    // 2. Authorize caller strictly as Super Admin (مدير النظام) in Neon DB
    const allEmployees = await db.select().from(employees);
    const envAdminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL || 'admin@ammaniqclone.com';
    const adminRecord = resolveAuthorizedAdminRecord(
      allEmployees,
      verifiedUser.uid,
      verifiedUser.email,
      envAdminEmail
    );

    if (!adminRecord) {
      return NextResponse.json(
        { success: false, message: 'غير مصرح لك بتعديل حساب مدير النظام. هذه الصلاحية محصورة بالمدير العام فقط.' },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, message: 'بيانات الطلب غير صالحة.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action : 'update';

    // Action A: Auto-sync verified email after Firebase verifyBeforeUpdateEmail completes
    if (action === 'sync_verified_email') {
      const currentDbEmail = normalizeEmail(adminRecord.email);
      const tokenEmail = verifiedUser.email;

      // Ensure no collision with another employee
      const emailConflict = allEmployees.some(
        (e) => e.id !== adminRecord.id && normalizeEmail(e.email) === tokenEmail
      );
      if (emailConflict) {
        return NextResponse.json(
          { success: false, message: 'البريد الإلكتروني مستخدم بالفعل لحساب موظف آخر.' },
          { status: 409 }
        );
      }

      if (currentDbEmail === tokenEmail && adminRecord.uid === verifiedUser.uid) {
        return NextResponse.json({
          success: true,
          synced: false,
          admin: toAdminAccountDTO(adminRecord),
        });
      }

      const now = new Date();
      const updatedAdmin = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(employees)
          .set({
            uid: verifiedUser.uid,
            email: tokenEmail,
          })
          .where(eq(employees.id, adminRecord.id))
          .returning();

        await tx
          .insert(systemSettings)
          .values({
            key: ADMIN_EMAIL_SETTING_KEY,
            value: tokenEmail,
            description: 'البريد الإلكتروني المعتمد لحساب مدير النظام',
            updatedAt: now,
            updatedBy: updated.name,
          })
          .onConflictDoUpdate({
            target: systemSettings.key,
            set: { value: tokenEmail, updatedAt: now, updatedBy: updated.name },
          });

        await tx
          .delete(systemSettings)
          .where(eq(systemSettings.key, PENDING_ADMIN_EMAIL_SETTING_KEY));

        return updated;
      });

      return NextResponse.json({
        success: true,
        synced: true,
        message: 'تمت مزامنة البريد الإلكتروني الجديد لحساب المدير مع قاعدة البيانات بنجاح.',
        admin: toAdminAccountDTO(updatedAdmin),
      });
    }

    // 3. Server-side Admin Passcode Verification (required for both pre-check and update)
    const inputPasscode = String(body.adminPasscode ?? '').trim();
    const storedPasscode = await getStoredAdminPasscode();

    if (!inputPasscode || inputPasscode !== storedPasscode) {
      return NextResponse.json(
        { success: false, message: 'رمز الحماية الإداري (Admin Passcode) غير صحيح.' },
        { status: 403 }
      );
    }

    // Action B: Pre-check before mutating Firebase credentials (prevents partial updates)
    if (action === 'verify_passcode') {
      const candidateEmail = typeof body.newEmail === 'string' ? normalizeEmail(body.newEmail) : '';
      if (candidateEmail) {
        if (!isValidEmailFormat(candidateEmail)) {
          return NextResponse.json(
            { success: false, message: 'صيغة البريد الإلكتروني الجديد غير صالحة.' },
            { status: 400 }
          );
        }
        const conflict = allEmployees.some(
          (e) => e.id !== adminRecord.id && normalizeEmail(e.email) === candidateEmail
        );
        if (conflict) {
          return NextResponse.json(
            { success: false, message: 'البريد الإلكتروني الجديد مسجل مسبقاً لموظف آخر في النظام.' },
            { status: 409 }
          );
        }
      }

      return NextResponse.json({ success: true, verified: true });
    }

    // Action C: Persist updated Admin profile & synced email state to Neon DB
    if (action === 'update') {
      const name = String(body.name ?? '').trim();
      const phone = String(body.phone ?? '').trim();
      const pendingEmail =
        typeof body.pendingEmail === 'string' && body.pendingEmail.trim()
          ? normalizeEmail(body.pendingEmail)
          : null;

      if (!name || name.length < 2 || name.length > MAX_ADMIN_NAME_LENGTH) {
        return NextResponse.json(
          { success: false, message: 'يرجى إدخال اسم مدير صالح (بين 2 و 120 حرفاً).' },
          { status: 400 }
        );
      }

      if (phone && (phone.length < 5 || phone.length > MAX_ADMIN_PHONE_LENGTH)) {
        return NextResponse.json(
          { success: false, message: 'صيغة رقم الهاتف غير صالحة.' },
          { status: 400 }
        );
      }

      if (pendingEmail && !isValidEmailFormat(pendingEmail)) {
        return NextResponse.json(
          { success: false, message: 'صيغة البريد الإلكتروني المعلّق غير صالحة.' },
          { status: 400 }
        );
      }

      // Authoritative email ALWAYS comes from the Google-verified Firebase ID token
      const authoritativeEmail = verifiedUser.email;

      const emailConflict = allEmployees.some(
        (e) =>
          e.id !== adminRecord.id &&
          (normalizeEmail(e.email) === authoritativeEmail ||
            (pendingEmail && normalizeEmail(e.email) === pendingEmail))
      );
      if (emailConflict) {
        return NextResponse.json(
          { success: false, message: 'البريد الإلكتروني مسجل مسبقاً لحساب موظف آخر.' },
          { status: 409 }
        );
      }

      const now = new Date();
      const updatedAdmin = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(employees)
          .set({
            uid: verifiedUser.uid,
            name,
            phone: phone || adminRecord.phone,
            email: authoritativeEmail,
          })
          .where(eq(employees.id, adminRecord.id))
          .returning();

        await tx
          .insert(systemSettings)
          .values({
            key: ADMIN_EMAIL_SETTING_KEY,
            value: authoritativeEmail,
            description: 'البريد الإلكتروني المعتمد لحساب مدير النظام',
            updatedAt: now,
            updatedBy: name,
          })
          .onConflictDoUpdate({
            target: systemSettings.key,
            set: { value: authoritativeEmail, updatedAt: now, updatedBy: name },
          });

        if (pendingEmail && pendingEmail !== authoritativeEmail) {
          await tx
            .insert(systemSettings)
            .values({
              key: PENDING_ADMIN_EMAIL_SETTING_KEY,
              value: pendingEmail,
              description: 'بريد إلكتروني جديد لحساب المدير بانتظار تأكيد رابط Firebase',
              updatedAt: now,
              updatedBy: name,
            })
            .onConflictDoUpdate({
              target: systemSettings.key,
              set: { value: pendingEmail, updatedAt: now, updatedBy: name },
            });
        } else {
          await tx
            .delete(systemSettings)
            .where(eq(systemSettings.key, PENDING_ADMIN_EMAIL_SETTING_KEY));
        }

        return updated;
      });

      return NextResponse.json({
        success: true,
        message: 'تم تحديث بيانات حساب المدير بنجاح في قاعدة البيانات.',
        admin: toAdminAccountDTO(updatedAdmin),
        pendingAdminEmail: pendingEmail && pendingEmail !== authoritativeEmail ? pendingEmail : null,
      });
    }

    return NextResponse.json({ success: false, message: 'إجراء غير معروف.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Error in POST /api/admin/account:', error);
    return NextResponse.json(
      { success: false, message: 'حدث خطأ داخلي أثناء تحديث حساب المدير.' },
      { status: 500 }
    );
  }
}
