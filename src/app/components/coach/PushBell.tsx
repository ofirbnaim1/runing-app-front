import { Bell, BellDot, BellOff } from 'lucide-react';
import { t } from '../../i18n/i18n';
import type { AthletePushStatus, CoachAthletePushStatusDto } from '../../api/contracts';
import { cn } from '../ui/utils';
import type { TipRich } from '../ui/app-tooltip';

// Coach roster: a small bell next to the athlete's name — notifications on, partly on (a switch turned off)
// or off (no registered device). The details sit in the hover title on a computer and in the peek chip.

const ICON = { on: Bell, partial: BellDot, off: BellOff } as const;

const PREFERENCE_LABEL: Record<string, string> = {
  workoutChanges: 'Workout changes',
  tomorrowReminder: 'Tomorrow reminder',
  workoutComments: 'My comments',
  birthdays: 'Birthday greeting',
};

export function pushStatusLabel(status: AthletePushStatus): string {
  if (status === 'on') return t('Notifications on');
  if (status === 'partial') return t('Notifications partly on');
  return t('Notifications off');
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : `${date.getDate()}.${date.getMonth() + 1}`;
}

/** "Notifications partly on · One device · Turned off: Tomorrow reminder · Updated 25.11" */
export function pushStatusDetails(row: CoachAthletePushStatusDto): string {
  const parts = [pushStatusLabel(row.status)];
  if (row.devices.length === 0) {
    parts.push(t('No registered device'));
  } else {
    parts.push(row.devices.length === 1 ? t('One device') : t('{count} devices', { count: row.devices.length }));
    const off = row.disabledPreferences.map((key) => (PREFERENCE_LABEL[key] ? t(PREFERENCE_LABEL[key]) : key));
    if (off.length > 0) parts.push(t('Turned off: {list}', { list: off.join(', ') }));
    const updated = shortDate(row.devices[0].updatedAt);
    if (updated) parts.push(t('Updated {date}', { date: updated }));
  }
  return parts.join(' · ');
}

/** The hover bubble: status on top, then each notification with פעיל/כבוי, then devices and last update. */
export function pushStatusTip(row: CoachAthletePushStatusDto): TipRich {
  const tip: TipRich = { title: pushStatusLabel(row.status), tone: row.status };
  if (row.devices.length === 0) return { ...tip, note: t('No registered device') };
  const off = new Set(row.disabledPreferences);
  tip.rows = Object.entries(PREFERENCE_LABEL).map(([key, label]) => {
    const on = !off.has(key);
    return { label: t(label), on, value: on ? t('On') : t('Off') };
  });
  const note = [row.devices.length === 1 ? t('One device') : t('{count} devices', { count: row.devices.length })];
  const updated = shortDate(row.devices[0].updatedAt);
  if (updated) note.push(t('Updated {date}', { date: updated }));
  tip.note = note.join(' · ');
  return tip;
}

export function PushBell({ row, className }: { row: CoachAthletePushStatusDto | undefined; className?: string }) {
  if (!row) return null;
  const Icon = ICON[row.status] ?? BellOff;
  const details = pushStatusDetails(row);
  return (
    <span className={cn('g-push-bell', `is-${row.status}`, className)} data-tip-rich={JSON.stringify(pushStatusTip(row))} role="img" aria-label={details} data-testid="push-bell" data-status={row.status}>
      <Icon aria-hidden="true" />
    </span>
  );
}

/** Peek sheet chip: bell + "Notifications off". */
export function PushStatusChip({ row }: { row: CoachAthletePushStatusDto | undefined }) {
  if (!row) return null;
  const Icon = ICON[row.status] ?? BellOff;
  return (
    <span className={cn('g-peek-chip g-push-chip', `is-${row.status}`)} data-tip-rich={JSON.stringify(pushStatusTip(row))} data-testid="peek-push">
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {pushStatusLabel(row.status)}
    </span>
  );
}
