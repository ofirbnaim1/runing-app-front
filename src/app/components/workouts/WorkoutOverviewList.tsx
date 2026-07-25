import { useMemo, useState, type ReactNode } from 'react';
import { TrendingUp } from 'lucide-react';
import {
  MobileSortControl,
  SortableColumnHeader,
  compareSortValues,
  parseDateSortValue,
  parsePaceSortValue,
  useSortableRows,
  type SortDirection,
  type SortOption,
  type SortState,
  type SortValue,
} from '../table/sorting';
import { Card } from '../ui/card';
import { formatAppDate, formatDistanceMeters, formatDurationHms } from '../../utils/formatters';

export type WorkoutOverviewStatus = 'completed' | 'scheduled' | 'cancelled';

export type WorkoutOverviewRow = {
  id: string;
  title: string;
  date: string;
  status: WorkoutOverviewStatus;
  distanceMeters: number | null;
  durationSeconds: number | null;
  avgPace: string;
  hasActualMetrics: boolean;
};

export const EMPTY_WORKOUT_METRIC = '\u2014';

type SortKey = 'workout' | 'date' | 'status' | 'distance' | 'time' | 'pace';

const SORT_OPTIONS: SortOption<SortKey>[] = [
  { key: 'workout', label: 'Workout' },
  { key: 'date', label: 'Date' },
  { key: 'status', label: 'Status' },
  { key: 'distance', label: 'Distance' },
  { key: 'time', label: 'Time' },
  { key: 'pace', label: 'Avg Pace' },
];

const STATUS_SORT_ORDER: Record<WorkoutOverviewStatus, number> = {
  scheduled: 0,
  completed: 1,
  cancelled: 2,
};

export function getWorkoutOverviewStatusLabel(status: WorkoutOverviewStatus) {
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  return 'Scheduled';
}

export function getWorkoutOverviewStatusClass(status: WorkoutOverviewStatus) {
  if (status === 'completed') return 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200';
  if (status === 'cancelled') return 'border-zinc-600 bg-zinc-800/70 text-zinc-200';
  return 'border-sky-400/30 bg-sky-500/15 text-sky-200';
}

export function formatWorkoutOverviewDistance(row: WorkoutOverviewRow) {
  if (!row.hasActualMetrics || !row.distanceMeters || row.distanceMeters <= 0) {
    return EMPTY_WORKOUT_METRIC;
  }

  return formatDistanceMeters(row.distanceMeters);
}

export function formatWorkoutOverviewTime(row: WorkoutOverviewRow) {
  if (!row.hasActualMetrics || !row.durationSeconds || row.durationSeconds <= 0) {
    return EMPTY_WORKOUT_METRIC;
  }

  return formatDurationHms(row.durationSeconds);
}

export function formatWorkoutOverviewPace(row: WorkoutOverviewRow) {
  return row.hasActualMetrics && row.avgPace.trim() ? row.avgPace : EMPTY_WORKOUT_METRIC;
}

function getWorkoutOverviewSortValue(row: WorkoutOverviewRow, key: SortKey): SortValue {
  if (key === 'workout') {
    return row.title;
  }

  if (key === 'date') {
    return parseDateSortValue(row.date);
  }

  if (key === 'status') {
    return STATUS_SORT_ORDER[row.status] ?? Number.MAX_SAFE_INTEGER;
  }

  if (!row.hasActualMetrics) {
    return null;
  }

  if (key === 'distance') {
    return row.distanceMeters && row.distanceMeters > 0 ? row.distanceMeters : null;
  }

  if (key === 'time') {
    return row.durationSeconds && row.durationSeconds > 0 ? row.durationSeconds : null;
  }

  return row.avgPace.trim() ? parsePaceSortValue(row.avgPace) : null;
}

function compareWorkoutOverviewValues(left: SortValue, right: SortValue, sortKey: SortKey, direction: SortDirection) {
  if (sortKey === 'status') {
    return compareSortValues(left, right, direction);
  }

  return compareSortValues(left, right, direction);
}

function MobileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-500">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-zinc-100">{value}</p>
    </div>
  );
}

type WorkoutOverviewListProps<T extends WorkoutOverviewRow> = {
  rows: T[];
  onRowClick: (row: T) => void;
  renderRowActions?: (row: T) => ReactNode;
  emptyActionLabel?: string;
};

export function WorkoutOverviewList<T extends WorkoutOverviewRow>({
  rows,
  onRowClick,
  renderRowActions,
  emptyActionLabel = 'Open workout',
}: WorkoutOverviewListProps<T>) {
  const { sortedRows, sortState, setSort, setSortKey, toggleDirection } = useSortableRows({
    rows,
    initialSort: { key: 'date', direction: 'desc' },
    getValue: getWorkoutOverviewSortValue,
    compareValues: compareWorkoutOverviewValues,
    tieBreaker: (left, right) => left.title.localeCompare(right.title, undefined, { sensitivity: 'base' }),
  });

  const handleRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, row: T) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    onRowClick(row);
  };

  const SortHeader = ({ sort, children }: { sort: SortKey; children: ReactNode }) => (
    <SortableColumnHeader sortKey={sort} sortState={sortState} onSort={setSort}>
      {children}
    </SortableColumnHeader>
  );

  return (
    <>
      <Card className="border-zinc-800 bg-zinc-900/60 p-3 md:hidden">
        <MobileSortControl
          id="workout-sort-key"
          options={SORT_OPTIONS}
          sortState={sortState}
          onSortKeyChange={setSortKey}
          onToggleDirection={toggleDirection}
          className=""
        />
      </Card>

      <Card className="hidden overflow-hidden border-zinc-800 bg-zinc-900/60 md:block">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-zinc-900/90 text-left text-zinc-400">
              <tr>
                <SortHeader sort="workout">Workout</SortHeader>
                <SortHeader sort="date">Date</SortHeader>
                <SortHeader sort="status">Status</SortHeader>
                <SortHeader sort="distance">Distance</SortHeader>
                <SortHeader sort="time">Time</SortHeader>
                <SortHeader sort="pace">Avg Pace</SortHeader>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => (
                <tr
                  key={row.id}
                  className="cursor-pointer border-t border-zinc-800/80 transition-colors hover:bg-zinc-800/45"
                  onClick={() => onRowClick(row)}
                >
                  <td className="px-4 py-3 font-medium text-zinc-100">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 flex-1 truncate">{row.title}</span>
                      {renderRowActions ? (
                        <span
                          className="shrink-0"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {renderRowActions(row)}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-zinc-300" dir="ltr">{formatAppDate(row.date) || EMPTY_WORKOUT_METRIC}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${getWorkoutOverviewStatusClass(row.status)}`}>
                      {getWorkoutOverviewStatusLabel(row.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-300">{formatWorkoutOverviewDistance(row)}</td>
                  <td className="px-4 py-3 text-zinc-300">{formatWorkoutOverviewTime(row)}</td>
                  <td className="px-4 py-3 text-zinc-300">{formatWorkoutOverviewPace(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="space-y-2 md:hidden">
        {sortedRows.map((row) => (
          <div
            key={row.id}
            onClick={() => onRowClick(row)}
            onKeyDown={(event) => handleRowKeyDown(event, row)}
            role="button"
            tabIndex={0}
            className="w-full min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-left transition-colors hover:border-zinc-700 hover:bg-zinc-900"
          >
            <div className="grid min-w-0 grid-cols-[1fr_auto] items-start gap-3">
              <MobileField label="Workout" value={row.title} />
              <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${getWorkoutOverviewStatusClass(row.status)}`}>
                {getWorkoutOverviewStatusLabel(row.status)}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
              <MobileField label="Date" value={formatAppDate(row.date) || EMPTY_WORKOUT_METRIC} />
              <MobileField label="Status" value={getWorkoutOverviewStatusLabel(row.status)} />
              <MobileField label="Distance" value={formatWorkoutOverviewDistance(row)} />
              <MobileField label="Time" value={formatWorkoutOverviewTime(row)} />
              <div className="col-span-2 min-w-0 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                  Avg Pace
                </div>
                <p className="mt-2 text-sm font-semibold text-white">{formatWorkoutOverviewPace(row)}</p>
              </div>
            </div>

            {renderRowActions ? (
              <div
                className="mt-3 flex items-center justify-end"
                onClick={(event) => event.stopPropagation()}
              >
                {renderRowActions(row)}
              </div>
            ) : (
              <p className="mt-3 text-right text-xs font-medium text-zinc-500">{emptyActionLabel}</p>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
