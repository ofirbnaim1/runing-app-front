// Must match the backend minimum (InternalAuthService.MinimumPasswordLength). The server trims
// passwords before checking, so the length is measured on the trimmed value here too.
export const PASSWORD_MIN_LENGTH = 8;

export function validatePasswordChange(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): string {
  if (!input.currentPassword.trim()) return 'Current password is required.';
  if (!input.newPassword.trim()) return 'New password is required.';
  if (input.newPassword.trim().length < PASSWORD_MIN_LENGTH) {
    return `New password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (input.newPassword !== input.confirmPassword) return 'New password and confirmation do not match.';
  return '';
}
