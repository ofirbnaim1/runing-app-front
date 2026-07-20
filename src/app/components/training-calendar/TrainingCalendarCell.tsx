import { getRangeCellHeight } from './calendar-utils';
import type { CalendarDayCellModel, CalendarRangeMode, CalendarWorkoutStatus } from './types';

type TrainingCalendarCellProps = {
  cell: CalendarDayCellModel;
  rangeMode: CalendarRangeMode;
  onSelectDay: (dayKey: string) => void;
};

function indicatorClass(status: CalendarWorkoutStatus) {
  if (status === 'completed') {
    return 'bg-emerald-300';
  }

  return 'bg-sky-300';
}

export function TrainingCalendarCell({ cell, rangeMode, onSelectDay }: TrainingCalendarCellProps) {
  return (
    <button
      type="button"
      onClick={() => onSelectDay(cell.dayKey)}
      className={[
        'flex w-full min-w-0 flex-col items-start justify-between overflow-hidden rounded-lg border px-2 py-1.5 text-left transition-colors',
        getRangeCellHeight(rangeMode),
        cell.isSelected
          ? 'border-blue-400/50 bg-blue-500/12 ring-1 ring-blue-400/20'
          : cell.isToday
            ? 'border-zinc-600 bg-zinc-900/70'
            : 'border-zinc-800/80 bg-zinc-900/35 hover:border-zinc-700/90 hover:bg-zinc-900/50',
        cell.inCurrentMonth ? 'text-white' : 'text-zinc-500',
      ].join(' ')}
      aria-pressed={cell.isSelected}
    >
      <div className="min-h-[30px] min-w-0">
        <div className="mb-0.5 h-3 text-[10px] font-medium uppercase leading-3 tracking-[0.12em] text-zinc-500">
          {cell.monthLabel ?? ''}
        </div>
        <span className={`text-sm font-semibold ${cell.isSelected ? 'text-blue-200' : cell.isToday ? 'text-zinc-100' : ''}`}>
          {cell.dayNumber}
        </span>
      </div>

      <div className="flex h-4 items-center gap-1 overflow-hidden">
        {cell.indicators.map((status) => (
          <span key={status} className={`h-1.5 w-1.5 shrink-0 rounded-full ${indicatorClass(status)}`} />
        ))}
        {cell.extraCount > 0 ? <span className="text-[10px] font-medium text-zinc-400">+{cell.extraCount}</span> : null}
      </div>
    </button>
  );
}
