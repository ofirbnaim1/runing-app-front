// Must match the backend minimum (InternalAuthService.MinimumPasswordLength). The server trims
// passwords before checking, so the length is measured on the trimmed value here too.
import { t } from '../i18n/i18n.ts';

export const PASSWORD_MIN_LENGTH = 8;

export function validatePasswordChange(input: {
  currentPassword: string;
  newPassword: string;
  /** Omitted where the screen has one field with a show toggle instead of a confirmation. */
  confirmPassword?: string;
}): string {
  if (!input.currentPassword.trim()) return t('Current password is required.');
  if (!input.newPassword.trim()) return t('New password is required.');
  if (input.newPassword.trim().length < PASSWORD_MIN_LENGTH) {
    return t('New password must be at least {min} characters.', { min: PASSWORD_MIN_LENGTH });
  }
  if (input.confirmPassword !== undefined && input.newPassword !== input.confirmPassword) return t('New password and confirmation do not match.');
  return '';
}
