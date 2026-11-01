import { ltr, t, tn } from '../../i18n/i18n.ts';

/** The "plan is ready" card line, the same on the athlete's Home and in the coach's preview:
 * "יעד הנפח השבועי: 45 ק״מ · 3 אימוני איכות" (no target → the quality count alone). */
export function planReadySummary(targetKm: number | null | undefined, qualityCount: number): string {
  const parts: string[] = [];
  if (targetKm != null && targetKm > 0) parts.push(t('Weekly volume target: {km} km', { km: ltr(String(Math.round(targetKm))) }));
  parts.push(tn(qualityCount, '{count} quality workout', '{count} quality workouts'));
  return parts.join(' · ');
}

/** The Sunday a week after `weekStart` (yyyy-MM-dd). */
export function nextWeekStart(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}
