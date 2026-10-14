export const LOGIN_FAILED_MESSAGE = 'Invalid email or password.';

type HttpErrorLike = {
  isAxiosError?: boolean;
  response?: { status?: number };
  config?: { url?: string };
};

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
    && /\/api\/auth\/login$/.test(candidate.config?.url ?? '');
}
