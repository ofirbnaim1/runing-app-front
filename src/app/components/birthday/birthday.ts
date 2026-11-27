import { getLocale, t } from '../../i18n/i18n.ts';
import type { CoachBirthdayUpcomingDto } from '../../api/contracts.ts';

/** The line the athlete sees when the coach wrote nothing (same text as the server's 08:00 push). */
export function defaultBirthdayGreeting(): string {
  return t('Wishing you a year of good runs, no injuries and new records');
}

/** Quick lines the coach can start a greeting from. "אחר" = write freely. */
export function greetingChips(firstName: string): { id: string; label: string; text: string }[] {
  const name = firstName.trim();
  return [
    { id: 'runs', label: t('A year of good runs'), text: t('Happy birthday, {name}! Wishing you a year of good runs and no injuries', { name }) },
    { id: 'records', label: t('New records'), text: t('Happy birthday, {name}! May this year bring new personal records', { name }) },
    { id: 'race', label: t('See you at the race'), text: t("Happy birthday, {name}! Can't wait to see you at the finish line", { name }) },
  ];
}

/**
 * wa.me link for an Israeli or international phone: "050-1234567" → "972501234567". null when the number
 * has too few digits to be real.
 */
export function whatsAppLink(phone: string, text: string): string | null {
  let digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `972${digits.slice(1)}`;
  if (digits.length < 9) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** "27.11" from "2026-11-27". */
export function shortDate(isoDate: string): string {
  const [, month, day] = (isoDate || '').split('-').map((part) => Number(part));
  return month && day ? `${day}.${month}` : '';
}

/** "חן · יום שלישי 1.12" for the coach card's "in the coming week" line. */
export function upcomingLabel(item: Pick<CoachBirthdayUpcomingDto, 'name' | 'date' | 'daysAway'>): string {
  const firstName = item.name.trim().split(/\s+/)[0] ?? item.name;
  if (item.daysAway === 1) return t('{name} · tomorrow', { name: firstName });
  const date = new Date(`${item.date}T12:00:00`);
  const weekday = Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(date);
  return `${firstName} · ${weekday} ${shortDate(item.date)}`.replace(/\s+/g, ' ').trim();
}

/**
 * The age turned today when today is the birthday ("yyyy-MM-dd" date of birth; 29.2 is celebrated on 28.2 in
 * other years, like the server), else null.
 */
export function birthdayAgeToday(dateOfBirth: string | null | undefined, todayIso: string): number | null {
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateOfBirth || '').trim());
  const today = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso || '');
  if (!birth || !today) return null;
  const [year, month, day] = [Number(birth[1]), Number(birth[2]), Number(birth[3])];
  const thisYear = Number(today[1]);
  const daysInMonth = new Date(Date.UTC(thisYear, month, 0)).getUTCDate();
  const celebrated = Math.min(day, daysInMonth);
  if (year >= thisYear || month !== Number(today[2]) || celebrated !== Number(today[3])) return null;
  return thisYear - year;
}

/** Keys of banners the athlete closed, kept for the last few birthdays. */
export function withClosed(closed: readonly string[], date: string): string[] {
  return [...closed.filter((item) => item !== date), date].slice(-4);
}
