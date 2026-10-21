import { tk } from '../i18n/i18n.ts';

// English source; render with t().
export const SESSION_ENDED_MESSAGE = tk('Your session ended. Please sign in again.');

type HttpErrorLike = {
  isAxiosError?: boolean;
  response?: { status?: number };
  config?: { url?: string };
};

// A 401 from these calls is about the request itself (wrong password, already signed out),
// not about the stored token, so it must not end the session. Forgot / reset password are
// anonymous calls and never speak for the stored token either.
const CREDENTIAL_CALLS = [
  /\/api\/auth\/login$/,
  /\/api\/auth\/change-password$/,
  /\/api\/session\/logout$/,
  /\/api\/auth\/forgot-password$/,
  /\/api\/auth\/reset-password$/,
];

function pathOf(url: string | undefined) {
  return (url ?? '').split('?')[0];
}

export function isUnauthorizedResponse(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as HttpErrorLike;
  return candidate.isAxiosError === true && candidate.response?.status === 401;
}

// True when the server rejected the stored token, so the app should sign out locally and
// send the person to the login screen instead of showing errors on every page.
export function endsSession(error: unknown): boolean {
  if (!isUnauthorizedResponse(error)) return false;
  const path = pathOf((error as HttpErrorLike).config?.url);
  return !CREDENTIAL_CALLS.some((pattern) => pattern.test(path));
}
