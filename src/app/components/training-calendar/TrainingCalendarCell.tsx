import type { CalendarDayCellModel, CalendarWorkoutStatus } from './types';

type TrainingCalendarCellProps = {
  cell: CalendarDayCellModel;
  onSelectDay: (dayKey: string) => void;
};

function indicatorClass(status: CalendarWorkoutStatus) {
  if (status === 'missed') {
    return 'bg-amber-300';
  }

  if (status === 'completed') {
    return 'bg-emerald-300';
  }

  return 'bg-sky-300';
}

export function TrainingCalendarCell({ cell, onSelectDay }: TrainingCalendarCellProps) {
  return (
    <button
      type="button"
      onClick={() => onSelectDay(cell.dayKey)}
      className={[
        'flex min-h-[72px] w-full min-w-0 flex-col items-start justify-between rounded-xl border p-2 text-left transition-colors',
        cell.isSelected
          ? 'border-blue-400/50 bg-blue-500/15'
          : cell.isToday
            ? 'border-zinc-600 bg-zinc-900/80'
            : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700',
        cell.inCurrentMonth ? 'text-white' : 'text-zinc-500',
      ].join(' ')}
      aria-pressed={cell.isSelected}
    >
      <span className={`text-sm font-medium ${cell.isSelected ? 'text-blue-200' : cell.isToday ? 'text-zinc-100' : ''}`}>
        {cell.dayNumber}
      </span>

      <div className="flex min-h-4 items-center gap-1">
        {cell.indicators.map((status) => (
          <span key={status} className={`h-2 w-2 shrink-0 rounded-full ${indicatorClass(status)}`} />
        ))}
        {cell.extraCount > 0 ? <span className="text-[10px] text-zinc-400">+{cell.extraCount}</span> : null}
      </div>
    </button>
  );
}
