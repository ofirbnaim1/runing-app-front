import { getLocale, ltr, t } from '../../i18n/i18n.ts';

// "The plan for the week is ready": the same words on the athlete's Home card and in the coach's preview.
// The card's text is the coach's own (for everyone, or edited for this athlete); here are only the heading
// (the coach's name) and the title (the week).

/** "מאופיר" when the coach's name is known, else "מהמאמן/ת". */
export function planReadyHeading(coachName: string | null | undefined): string {
  const name = (coachName ?? '').trim();
  return name ? t('From {name}', { name }) : t('From the coach');
}

/** "1–7 בנובמבר": the days read left to right as one unit, the month in full like the screen's date line.
 * Across months: "29 באוקטובר – 4 בנובמבר". */
export function planReadyWeekRange(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return '';
  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + 6);
  const format = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' });
  if (start.getUTCMonth() === end.getUTCMonth()) {
    const days = ltr(`${start.getUTCDate()}–${end.getUTCDate()}`);
    return format.format(end).replace(String(end.getUTCDate()), days);
  }
  return `${format.format(start)} – ${format.format(end)}`;
}

/** "התכנית לשבוע 1–7 בנובמבר מוכנה" */
export function planReadyTitle(weekStart: string): string {
  return t('The plan for the week of {range} is ready', { range: planReadyWeekRange(weekStart) });
}

/** The Sunday a week after `weekStart` (yyyy-MM-dd). */
export function nextWeekStart(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}

/** The weeks whose card Home looks up, in order: next week's first, so a plan sent on Friday or Saturday
 * shows at once even while this week's card is still open; then this week's. Weeks the athlete closed are skipped. */
export function planReadyWeeksToShow(weekStart: string, dismissed: readonly string[]): string[] {
  return [nextWeekStart(weekStart), weekStart].filter((week) => !dismissed.includes(week));
}
