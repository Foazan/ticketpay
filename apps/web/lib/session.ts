import type { SessionUser } from '@ticketpay/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { ApiError, serverFetch } from './api';

/** The visitor's cookies as a header string, for forwarding to the API. */
export async function cookieHeader(): Promise<string> {
  const store = await cookies();
  return store
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');
}

/**
 * The logged-in user, or null. The API decides; the web app never trusts its own copy of the role.
 * Memoised per request: the header, a layout and a page can all ask without three calls to the API.
 */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const header = await cookieHeader();
  if (!header.includes('tp_session=')) return null;
  try {
    const { user } = await serverFetch<{ user: SessionUser }>('/v1/auth/me', header);
    return user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
});
