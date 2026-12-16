import { auth } from '@/lib/firebase';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  updateEmail,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  User as FirebaseUser,
} from 'firebase/auth';

export interface AuthState {
  user: FirebaseUser | null;
  loading: boolean;
  error: string | null;
}

/**
 * Hardened Authentication Service
 * Strictly authenticates against Firebase Auth with encrypted credential verification.
 * Zero hardcoded passwords or mock bypasses.
 */
export const loginWithEmail = async (email: string, pass: string) => {
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanEmail || !pass) {
    return { success: false, error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' };
  }

  try {
    const userCred = await signInWithEmailAndPassword(auth, cleanEmail, pass);
    
    // Store public session token metadata for client hydration
    if (typeof window !== 'undefined') {
      localStorage.setItem(
        'aman_auth_session',
        JSON.stringify({
          email: cleanEmail,
          uid: userCred.user.uid,
          name: userCred.user.displayName || cleanEmail.split('@')[0],
          timestamp: Date.now()
        })
      );
    }
    
    return { success: true, user: userCred.user, message: 'تم تسجيل الدخول بنجاح' };
  } catch (err: any) {
    let msg = 'فشل تسجيل الدخول، يرجى التأكد من صحة البيانات';
    
    if (
      err.code === 'auth/user-not-found' ||
      err.code === 'auth/wrong-password' ||
      err.code === 'auth/invalid-credential'
    ) {
      msg = 'البريد الإلكتروني أو كلمة المرور غير صحيحة';
    } else if (err.code === 'auth/invalid-email') {
      msg = 'صيغة البريد الإلكتروني غير صالحة';
    } else if (err.code === 'auth/user-disabled') {
      msg = 'تم تعطيل هذا الحساب من قبل إدارة النظام';
    } else if (err.code === 'auth/too-many-requests') {
      msg = 'تم حظر المحاولات مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى المحاولة لاحقاً';
    } else if (err.code === 'auth/network-request-failed') {
      msg = 'تعذر الاتصال بالخادم، يرجى التحقق من اتصال الإنترنت';
    } else if (err.code === 'auth/unauthorized-domain') {
      msg = 'النطاق الحالي غير مصرح به في إعدادات خادم المصادقة';
    }
    
    return { success: false, error: msg, rawError: err };
  }
};

/**
 * Register New Employee User in Firebase Auth
 */
export const registerWithEmail = async (
  email: string,
  pass: string,
  fullName: string,
  role?: string
) => {
  const cleanEmail = email.trim().toLowerCase();
  
  if (!cleanEmail || !pass) {
    return { success: false, error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' };
  }

  if (pass.length < 6) {
    return { success: false, error: 'كلمة المرور ضعيفة، يجب ألا تقل عن 6 أحرف أو أرقام' };
  }

  try {
    const userCred = await createUserWithEmailAndPassword(auth, cleanEmail, pass);
    if (fullName.trim()) {
      try {
        await updateProfile(userCred.user, { displayName: fullName.trim() });
      } catch (profileErr) {
        console.warn('Could not update Firebase user displayName:', profileErr);
      }
    }
    return {
      success: true,
      user: userCred.user,
      message: `تم إنشاء حساب الموظف "${fullName}" بنجاح`
    };
  } catch (err: any) {
    let msg = 'فشل إنشاء الحساب بالنظام';

    if (err.code === 'auth/email-already-in-use') {
      msg = 'هذا البريد الإلكتروني مسجل سابقاً في النظام';
    } else if (err.code === 'auth/weak-password') {
      msg = 'كلمة المرور ضعيفة، يرجى استخدام كلمة مرور أكثر قوة';
    } else if (err.code === 'auth/invalid-email') {
      msg = 'صيغة البريد الإلكتروني غير صالحة';
    }
    return { success: false, error: msg, rawError: err };
  }
};

/**
 * Send Password Reset Email
 */
export const resetPasswordWithEmail = async (email: string) => {
  const cleanEmail = email.trim().toLowerCase();
  
  if (!cleanEmail) {
    return { success: false, error: 'يرجى إدخال البريد الإلكتروني' };
  }

  try {
    await sendPasswordResetEmail(auth, cleanEmail);
    return {
      success: true,
      message: `تم إرسال رابط استعادة كلمة المرور بنجاح إلى (${cleanEmail})`
    };
  } catch (err: any) {
    let msg = 'فشل إرسال رابط استعادة كلمة المرور';
    if (err.code === 'auth/user-not-found') {
      msg = 'البريد الإلكتروني غير مسجل في النظام';
    } else if (err.code === 'auth/invalid-email') {
      msg = 'صيغة البريد الإلكتروني غير صالحة';
    }
    return { success: false, error: msg, rawError: err };
  }
};

/**
 * Secure Logout
 */
export const logoutUser = async () => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('aman_auth_session');
    }
    await firebaseSignOut(auth);
    return { success: true, message: 'تم تسجيل الخروج بنجاح' };
  } catch (err: any) {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('aman_auth_session');
    }
    return { success: false, error: err?.message || 'خطأ أثناء تسجيل الخروج' };
  }
};

function mapFirebaseAuthError(err: unknown, fallback: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'كلمة مرور الدخول الحالية غير صحيحة.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'البريد الإلكتروني الجديد مستخدم بالفعل لحساب آخر في Firebase.';
  }
  if (code === 'auth/invalid-email') {
    return 'صيغة البريد الإلكتروني غير صالحة.';
  }
  if (code === 'auth/weak-password') {
    return 'كلمة المرور الجديدة ضعيفة، يرجى اختيار كلمة مرور أقوى (8 أحرف على الأقل).';
  }
  if (code === 'auth/requires-recent-login') {
    return 'انتهت صلاحية جلسة التحقق، يرجى تسجيل الخروج والدخول مجدداً ثم المحاولة.';
  }
  if (code === 'auth/too-many-requests') {
    return 'تم إيقاف المحاولات مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى المحاولة لاحقاً.';
  }
  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخادم المصادقة، يرجى التحقق من اتصال الإنترنت.';
  }
  return fallback;
}

/**
 * Re-authenticates the currently signed-in Firebase user with their current password
 * and returns a fresh Google-signed ID token for server-side verification.
 */
export const reauthenticateCurrentUser = async (
  currentPassword: string
): Promise<{ success: boolean; idToken?: string; uid?: string; email?: string; error?: string }> => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    return {
      success: false,
      error: 'لا توجد جلسة مصادقة نشطة في Firebase. يرجى تسجيل الدخول بحساب المدير أولاً.',
    };
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    const idToken = await user.getIdToken(true);
    return {
      success: true,
      idToken,
      uid: user.uid,
      email: user.email.toLowerCase().trim(),
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: mapFirebaseAuthError(err, 'تعذر التحقق من كلمة مرور الدخول الحالية.'),
    };
  }
};

export interface ApplyAdminFirebaseUpdateParams {
  displayName?: string;
  newEmail?: string;
  newPassword?: string;
}

export interface ApplyAdminFirebaseUpdateResult {
  success: boolean;
  idToken?: string;
  uid?: string;
  activeEmail?: string;
  emailUpdatedDirectly?: boolean;
  emailVerificationPending?: boolean;
  pendingEmail?: string;
  passwordUpdated?: boolean;
  error?: string;
}

/**
 * Applies verified credential updates to the currently re-authenticated Firebase Admin user.
 * Must be called immediately after `reauthenticateCurrentUser` and server-side passcode pre-check.
 */
export const applyAdminFirebaseUpdates = async (
  params: ApplyAdminFirebaseUpdateParams
): Promise<ApplyAdminFirebaseUpdateResult> => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    return {
      success: false,
      error: 'لا توجد جلسة مصادقة نشطة في Firebase.',
    };
  }

  const currentEmail = user.email.toLowerCase().trim();
  const cleanDisplayName = params.displayName?.trim();
  const cleanNewEmail = params.newEmail?.trim().toLowerCase();
  const newPassword = params.newPassword || '';

  let passwordUpdated = false;
  let emailUpdatedDirectly = false;
  let emailVerificationPending = false;
  let pendingEmail: string | undefined;

  try {
    if (cleanDisplayName && cleanDisplayName !== (user.displayName || '').trim()) {
      await updateProfile(user, { displayName: cleanDisplayName });
    }

    if (newPassword) {
      await updatePassword(user, newPassword);
      passwordUpdated = true;
    }

    if (cleanNewEmail && cleanNewEmail !== currentEmail) {
      try {
        await updateEmail(user, cleanNewEmail);
        emailUpdatedDirectly = true;
      } catch (emailErr: unknown) {
        const code =
          typeof emailErr === 'object' && emailErr !== null && 'code' in emailErr
            ? String((emailErr as { code?: unknown }).code ?? '')
            : '';
        // Modern Firebase projects enforce Email Enumeration Protection and require verification first
        if (code === 'auth/operation-not-allowed') {
          await verifyBeforeUpdateEmail(user, cleanNewEmail);
          emailVerificationPending = true;
          pendingEmail = cleanNewEmail;
        } else {
          throw emailErr;
        }
      }
    }

    const idToken = await user.getIdToken(true);
    const activeEmail = (user.email || currentEmail).toLowerCase().trim();

    if (typeof window !== 'undefined') {
      const existingRaw = localStorage.getItem('aman_auth_session');
      let existingRole = 'مدير النظام';
      if (existingRaw) {
        try {
          const parsed = JSON.parse(existingRaw) as { role?: string };
          if (parsed.role) existingRole = parsed.role;
        } catch {
          // Ignore malformed local metadata
        }
      }
      localStorage.setItem(
        'aman_auth_session',
        JSON.stringify({
          email: activeEmail,
          uid: user.uid,
          name: cleanDisplayName || user.displayName || activeEmail.split('@')[0],
          role: existingRole,
          timestamp: Date.now(),
        })
      );
    }

    return {
      success: true,
      idToken,
      uid: user.uid,
      activeEmail,
      emailUpdatedDirectly,
      emailVerificationPending,
      pendingEmail,
      passwordUpdated,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: mapFirebaseAuthError(err, 'تعذر تحديث بيانات حساب المدير في Firebase.'),
    };
  }
};
