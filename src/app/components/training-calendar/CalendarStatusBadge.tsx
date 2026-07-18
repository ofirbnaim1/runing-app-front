import type { CalendarWorkoutStatus } from './types';

function getBadgeClass(status: CalendarWorkoutStatus) {
  if (status === 'completed') {
    return 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200';
  }

  if (status === 'missed') {
    return 'border-amber-400/30 bg-amber-500/15 text-amber-200';
  }

  return 'border-sky-400/30 bg-sky-500/15 text-sky-200';
}

function getLabel(status: CalendarWorkoutStatus) {
  if (status === 'completed') return 'Completed';
  if (status === 'missed') return 'Missed';
  return 'Scheduled';
}

export function CalendarStatusBadge({ status }: { status: CalendarWorkoutStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${getBadgeClass(status)}`}>
      {getLabel(status)}
    </span>
  );
}
