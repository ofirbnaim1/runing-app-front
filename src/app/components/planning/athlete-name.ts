import { t } from '../../i18n/i18n.ts';

// An athlete's name on the coach's screens: the display name, else first and last name, else the e-mail.

type AthleteLike = {
  athleteId: string;
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
};

export function scheduleAthleteName(athlete: AthleteLike): string {
  const full = `${athlete.firstName ?? ''} ${athlete.lastName ?? ''}`.trim();
  return athlete.displayName?.trim() || full || athlete.email?.trim() || t('Athlete');
}
