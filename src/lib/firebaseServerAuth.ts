import { normalizeEmail } from '@/utils/adminAccount';

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Verifies a Firebase ID Token server-side using Google's Identity Toolkit REST API.
 * Never trusts client-supplied uid, email, or role fields.
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseIdentity | null> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey || !idToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );

    if (!res.ok) return null;

    const payload = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }>;
    };
    const user = payload.users?.[0];
    if (!user || !user.localId || !user.email || user.disabled) {
      return null;
    }

    return {
      uid: user.localId,
      email: normalizeEmail(user.email),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch (err) {
    console.error('Firebase ID token server verification failed:', err);
    return null;
  }
}
