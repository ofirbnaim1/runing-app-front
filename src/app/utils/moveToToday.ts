import { getLocale, t } from '../i18n/i18n.ts';
import type { MoveToTodayWarning, MoveToTodayWatchDelivery } from '../api/planning-contracts.ts';

// "Move to today": the athlete's own action on this week's unfinished workout. Pure wording and date phrasing,
// so the sheet, the toast and the coach's chip say the same thing (owner-approved strings, 2026-12-18).

function parseIso(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((value ?? '').trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "חמישי" / "Thursday": the weekday alone, without the Hebrew "יום". */
export function weekdayLong(iso: string): string {
  const date = parseIso(iso);
  if (!date) return '';
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long', timeZone: 'UTC' }).format(date).replace(/^יום\s+/, '');
}

function monthLong(date: Date): string {
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', timeZone: 'UTC' }).format(date);
}

/** "17 בדצמבר". */
export function dayAndMonth(iso: string): string {
  const date = parseIso(iso);
  if (!date) return '';
  return t('{day} {month}', { day: date.getUTCDate(), month: monthLong(date) });
}

/** "16.12" (day.month), the coach chip's short date. */
export function dayDotMonth(iso: string): string {
  const date = parseIso(iso);
  if (!date) return '';
  return `${String(date.getUTCDate()).padStart(2, '0')}.${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? '').trim().split(/\s+/)[0] ?? '';
}

/** The line above the button; without a connected watch the part about the watch is left out. */
export function moveOfferLine(sendsToWatch: boolean): string {
  return sendsToWatch
    ? t('Want to run this workout today? You can move it to today, and it will be sent to your watch')
    : t('Want to run this workout today? You can move it to today');
}

/** The confirm title split around the code, so the code is shown isolated (LTR, breaking only at joints). */
const CODE_MARK = '\u0000';
export function moveConfirmTitleParts(): { before: string; after: string } {
  const [before = '', after = ''] = t('Move {code} to today?', { code: CODE_MARK }).split(CODE_MARK);
  return { before, after };
}

/** "מחמישי, 17 בדצמבר, לשישי, 18 בדצמבר. האימון יישלח לשעון שלך, ויופיע בו אחרי סנכרון" (the watch sentence only with a watch). */
export function moveConfirmBody(fromIso: string, toIso: string, sendsToWatch: boolean): string {
  const days = t('From {from}, to {to}.', {
    from: `${weekdayLong(fromIso)}, ${dayAndMonth(fromIso)}`,
    to: `${weekdayLong(toIso)}, ${dayAndMonth(toIso)}`,
  });
  return sendsToWatch ? `${days} ${t('The workout will be sent to your watch, and show up there after a sync')}` : days;
}

/** The other workout's code is Latin text inside a Hebrew sentence: isolated, so RTL never scrambles it. */
const isolate = (text: string) => `⁨${text}⁩`;

export function moveWarningText(warning: MoveToTodayWarning): string {
  const name = isolate(warning.name);
  if (warning.kind === 'sameDay') return t('You already have {name} today. Two hard workouts on one day', { name });
  if (warning.kind === 'tomorrow') return t('You have {name} tomorrow. Two hard workouts in a row', { name });
  return t('You ran {name} yesterday. Two hard workouts in a row', { name });
}

export function moveResultMessage(delivery: MoveToTodayWatchDelivery): string {
  if (delivery === 'sent') return t('The workout was moved to today and sent to your watch');
  if (delivery === 'failed') return t('The workout was moved to today, but sending it to your watch failed');
  return t('The workout was moved to today');
}

/** The coach chip's bubble: "מיכאל העביר מרביעי, 16.12". Empty without a known day. */
export function coachMovedTip(athleteName: string | null | undefined, fromIso: string | null | undefined): string {
  if (!fromIso || !parseIso(fromIso)) return '';
  return t('{name} moved it from {weekday}, {date}', {
    name: firstName(athleteName) || t('The athlete'),
    weekday: weekdayLong(fromIso),
    date: dayDotMonth(fromIso),
  });
}
