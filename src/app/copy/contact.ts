// Where a coach writes to join. Set VITE_CONTACT_EMAIL for the deployed site; until it is set,
// the Welcome page explains the invite path without an address.
import { t } from '../i18n/i18n.ts';

const env = (import.meta as { env?: Record<string, string | undefined> }).env;

export const CONTACT_EMAIL = (env?.VITE_CONTACT_EMAIL || '').trim();

/** mailto: link with a ready subject, or '' when no contact address is configured. */
export function buildCoachJoinMailto(email: string): string {
  const address = email.trim();
  if (!address) {
    return '';
  }
  return `mailto:${address}?subject=${encodeURIComponent(t('Coach account for my club'))}`;
}
