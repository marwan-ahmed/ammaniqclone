'use client';

import { auth } from '@/lib/firebase';

/**
 * Authenticated fetch wrapper for internal `/api/*` endpoints.
 * Automatically awaits Firebase Auth hydration, attaches `Authorization: Bearer <idToken>`,
 * and retries once with a force-refreshed token if the server responds with HTTP 401.
 */
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }

  const buildHeaders = (token?: string): Headers => {
    const headers = new Headers(init.headers);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : undefined;
  const response = await fetch(input, { ...init, headers: buildHeaders(token) });

  // Retry once on 401 with a freshly minted Firebase ID token (handles token expiry cleanly)
  if (response.status === 401 && auth.currentUser) {
    try {
      const freshToken = await auth.currentUser.getIdToken(true);
      const retryHeaders = new Headers(init.headers);
      retryHeaders.set('Authorization', `Bearer ${freshToken}`);
      return await fetch(input, { ...init, headers: retryHeaders });
    } catch {
      return response;
    }
  }

  return response;
}
