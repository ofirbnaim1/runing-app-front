// Copy and helpers for the single-use emailed password links (self-service reset, invites and
// coach / owner resets). The backend sends /reset-password?uid={userId}&token={token}.
import { t, tk, tn } from '../i18n/i18n.ts';

export const PASSWORD_LINK_VALID_HOURS = 72;

// English source; render with t().
export const FORGOT_PASSWORD_SENT_MESSAGE =
  tk('If an account exists for this email, we sent a link to reset the password.');
export const RESET_LINK_INVALID_MESSAGE = tk('This link is invalid or has expired. Ask for a new one.');
export const RESET_PASSWORD_DONE_MESSAGE = tk('Your password is set. Sign in with your new password.');

export const INVITE_EMAIL_FAILED_MESSAGE =
  tk('The account was created but the invite email could not be sent. Use Reset password to send a new link.');
export const RESET_EMAIL_FAILED_MESSAGE =
  tk('The password was reset but the email could not be sent. Try Reset password again.');

export interface ResetLinkParams {
  userId: string;
  token: string;
}

export function readResetLinkParams(search: string): ResetLinkParams | null {
  const params = new URLSearchParams(search);
  const userId = params.get('uid')?.trim() ?? '';
  const token = params.get('token')?.trim() ?? '';
  return userId && token ? { userId, token } : null;
}

// The server answers a used, expired or tampered link with this wording; a weak password is
// a different 400 and leaves the link usable.
export function isInvalidLinkMessage(message: string): boolean {
  return /link is invalid|has expired/i.test(message);
}

type HttpErrorLike = {
  isAxiosError?: boolean;
  response?: { status?: number; headers?: Record<string, unknown> };
};

// Forgot / reset password share the login IP throttle, which says how long in Retry-After (seconds).
export function passwordLinkThrottledMessage(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const candidate = error as HttpErrorLike;
  if (candidate.isAxiosError !== true || candidate.response?.status !== 429) return null;

  const seconds = Number(candidate.response.headers?.['retry-after']);
  if (!Number.isFinite(seconds) || seconds <= 0) return t('Too many attempts. Try again in a few minutes.');
  const minutes = Math.ceil(seconds / 60);
  return tn(minutes, 'Too many attempts. Try again in {count} minute.', 'Too many attempts. Try again in {count} minutes.');
}

export type LinkResultTone = 'success' | 'warning';

export interface LinkResult {
  tone: LinkResultTone;
  message: string;
}

// After creating a member. inviteEmailSent is false both when sending failed and when the email
// already had an account; userCreated (where the response has it) tells the two apart.
export function inviteResult(input: { email: string; inviteEmailSent?: boolean; userCreated?: boolean }): LinkResult {
  if (input.inviteEmailSent) {
    return {
      tone: 'success',
      message: t('Invite email sent to {email}. The link is valid for {hours} hours.', {
        email: input.email,
        hours: PASSWORD_LINK_VALID_HOURS,
      }),
    };
  }
  if (input.userCreated) {
    return { tone: 'warning', message: t(INVITE_EMAIL_FAILED_MESSAGE) };
  }
  return {
    tone: 'success',
    message: t('This email already has an account. They can sign in with their existing password, or use Forgot password on the sign-in screen.'),
  };
}

export function memberResetResult(input: { email: string; emailSent: boolean }): LinkResult {
  if (!input.emailSent) {
    return { tone: 'warning', message: t(RESET_EMAIL_FAILED_MESSAGE) };
  }
  return {
    tone: 'success',
    message: t('Password reset. We emailed {email} a link to choose a new password (valid for {hours} hours). Their old password no longer works.', {
      email: input.email,
      hours: PASSWORD_LINK_VALID_HOURS,
    }),
  };
}
