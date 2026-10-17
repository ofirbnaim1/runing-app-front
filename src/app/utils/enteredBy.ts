import { t } from '../i18n/i18n.ts';

/** "Ana" from "ana.cohen@club.com": the coach's first name without exposing the address. */
export function coachFirstNameFromEmail(email: string | null | undefined): string {
  const local = (email || '').trim().split('@')[0] || '';
  const first = local.split(/[._\-+\d]+/).find(Boolean) || '';
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
}

/** "Entered by coach Ana · sent at 07:12", built from createdByCoachEmail (else coachEmail) and sentAt. */
export function buildEnteredByLine(coachEmail: string, sentAt: string | null | undefined): string {
  const name = coachFirstNameFromEmail(coachEmail);
  const parsed = sentAt ? new Date(sentAt) : null;
  const time = parsed && !Number.isNaN(parsed.getTime())
    ? `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`
    : '';
  return [name ? t('Entered by coach {coach}', { coach: name }) : '', time ? t('Sent at {time}', { time }) : ''].filter(Boolean).join(' · ');
}
