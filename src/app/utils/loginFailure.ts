import { t, tn, tk } from '../i18n/i18n.ts';

// English source; render with t().
export const LOGIN_FAILED_MESSAGE = tk('Invalid email or password.');

type HttpErrorLike = {
  isAxiosError?: boolean;
  response?: { status?: number; headers?: Record<string, unknown> };
  config?: { url?: string };
};

const isLoginCall = (candidate: HttpErrorLike) => /\/api\/auth\/login$/.test(candidate.config?.url ?? '');

// Any 4xx answer to the login call means the email and password were not accepted. Show one
// message whatever the server said, so the screen never reveals whether the account exists or
// what state it is in. Rate limiting (429), server and network errors keep their own messages.
export function isRejectedLogin(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as HttpErrorLike;
  const status = candidate.response?.status;
  return candidate.isAxiosError === true
    && typeof status === 'number'
    && status >= 400
    && status < 500
    && status !== 429
    && isLoginCall(candidate);
}

// The server locks an email or IP after repeated failures and says how long in Retry-After (seconds).
export function loginThrottledMessage(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const candidate = error as HttpErrorLike;
  if (candidate.isAxiosError !== true || candidate.response?.status !== 429 || !isLoginCall(candidate)) return null;

  const seconds = Number(candidate.response.headers?.['retry-after']);
  if (!Number.isFinite(seconds) || seconds <= 0) return t('Too many sign-in attempts. Try again in a few minutes.');
  const minutes = Math.ceil(seconds / 60);
  return tn(minutes, 'Too many sign-in attempts. Try again in {count} minute.', 'Too many sign-in attempts. Try again in {count} minutes.');
}
