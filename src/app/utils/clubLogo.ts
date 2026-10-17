import { t } from '../i18n/i18n.ts';

// Club logo upload rules (backend: png, jpeg, webp, up to 1 MB). Messages are Hebrew via i18n.

export const CLUB_LOGO_MAX_BYTES = 1024 * 1024;
export const CLUB_LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];

/** Returns a user-facing message, or '' when the file can be uploaded. */
export function validateClubLogoFile(file: { type: string; size: number } | null | undefined): string {
  if (!file) return t('Choose an image file.');
  if (!CLUB_LOGO_TYPES.includes((file.type || '').toLowerCase())) return t('The logo must be a PNG, JPEG or WebP image.');
  if (file.size <= 0) return t('The selected file is empty.');
  if (file.size > CLUB_LOGO_MAX_BYTES) return t('The logo is larger than 1 MB. Choose a smaller image.');
  return '';
}
