import { Fragment, type ReactNode } from 'react';
import {
  SortableColumnHeader,
  compareSortValues,
  parseDateSortValue,
  parsePaceSortValue,
  useSortableRows,
  type SortDirection,
  type SortState,
  type SortValue,
} from '../table/sorting';
import { Card } from '../ui/card';
import type { AthleteFeedbackDto } from '../../api/contracts';
import { FeedbackChips } from './AthleteFeedback';
import { formatAppDateShortYear, formatDistance, formatDuration } from '../../utils/formatters';
import { AVG_PACE_LABEL, RUN_PACE_LABEL, formatAvgPace } from '../../utils/paceMetrics';
import { getRunOriginLabel, type RunOrigin } from '../../utils/runningActivities';
import { EMPTY_WORKOUT_METRIC, formatWorkoutOverviewRunPace, getWorkoutOverviewRunPaceSeconds } from './workout-overview-metrics';

export { EMPTY_WORKOUT_METRIC, formatWorkoutOverviewRunPace, getWorkoutOverviewRunPaceSeconds } from './workout-overview-metrics';

export type WorkoutOverviewStatus = 'completed' | 'scheduled' | 'cancelled';

export type WorkoutOverviewRow = {
  id: string;
  title: string;
  date: string;
  status: WorkoutOverviewStatus;
  distanceMeters: number | null;
  durationSeconds: number | null;
  avgPace: string;
  actualRunAvgPaceSecondsPerKm?: number | null;
  avgHr?: number | null;
  hasActualMetrics: boolean;
  origin?: RunOrigin;
  showStatus?: boolean;
  showOrigin?: boolean;
  statusLabel?: string;
  /** B14-lite: the athlete's feedback on the run, shown read-only under the title. */
  athleteFeedback?: AthleteFeedbackDto | null;
};

type SortKey = 'workout' | 'date' | 'status' | 'distance' | 'time' | 'pace' | 'runPace' | 'hr';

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

  return formatDistance(row.distanceMeters / 1000);
}

export function formatWorkoutOverviewTime(row: WorkoutOverviewRow) {
  if (!row.hasActualMetrics || !row.durationSeconds || row.durationSeconds <= 0) {
    return EMPTY_WORKOUT_METRIC;
  }

  return formatDuration(row.durationSeconds);
}

export function formatWorkoutOverviewHeartRate(row: WorkoutOverviewRow) {
  return row.hasActualMetrics && row.avgHr && row.avgHr > 0 ? `${Math.round(row.avgHr)} bpm` : EMPTY_WORKOUT_METRIC;
}

export function formatWorkoutOverviewPace(row: WorkoutOverviewRow) {
  return row.hasActualMetrics ? formatAvgPace(row.avgPace) : EMPTY_WORKOUT_METRIC;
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

  if (key === 'runPace') {
    return getWorkoutOverviewRunPaceSeconds(row);
  }

  if (key === 'hr') {
    return row.avgHr && row.avgHr > 0 ? row.avgHr : null;
  }

  return row.avgPace.trim() ? parsePaceSortValue(row.avgPace) : null;
}

function compareWorkoutOverviewValues(left: SortValue, right: SortValue, sortKey: SortKey, direction: SortDirection) {
  if (sortKey === 'status') {
    return compareSortValues(left, right, direction);
  }

  return compareSortValues(left, right, direction);
}

type WorkoutOverviewListProps<T extends WorkoutOverviewRow> = {
  rows: T[];
  onRowClick: (row: T) => void;
  renderRowActions?: (row: T) => ReactNode;
  isRowExpanded?: (row: T) => boolean;
  renderExpandedRow?: (row: T) => ReactNode;
  showRunAveragePace?: boolean;
  showAverageHeartRate?: boolean;
};

export function WorkoutOverviewList<T extends WorkoutOverviewRow>({
  rows,
  onRowClick,
  renderRowActions,
  isRowExpanded,
  renderExpandedRow,
  showRunAveragePace = false,
  showAverageHeartRate = false,
}: WorkoutOverviewListProps<T>) {
  const { sortedRows, sortState, setSort } = useSortableRows({
    rows,
    initialSort: { key: 'date', direction: 'desc' },
    getValue: getWorkoutOverviewSortValue,
    compareValues: compareWorkoutOverviewValues,
    tieBreaker: (left, right) => left.title.localeCompare(right.title, undefined, { sensitivity: 'base' }),
  });

  const handleRowKeyDown = (event: React.KeyboardEvent<HTMLTableRowElement>, row: T) => {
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
      <Card className="w-full min-w-0 max-w-full gap-0 overflow-hidden border-zinc-800 bg-zinc-900/60">
        <p className="border-b border-zinc-800/80 px-3 py-2 text-[11px] text-zinc-500 sm:hidden">
          Swipe horizontally to view all workout metrics.
        </p>
        <div className="relative w-full min-w-0 max-w-full overflow-hidden">
          <div
            className="w-full max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x]"
            role="region"
            aria-label="Workout table"
            tabIndex={0}
          >
          <table className={`w-full text-sm md:min-w-full ${showAverageHeartRate ? (showRunAveragePace ? 'min-w-[900px]' : 'min-w-[780px]') : showRunAveragePace ? 'min-w-[800px]' : 'min-w-[680px]'}`}>
            <thead className="bg-zinc-900 text-left text-zinc-400 shadow-[0_1px_0_rgba(63,63,70,0.8)]">
              <tr>
                <SortHeader sort="date">Date</SortHeader>
                <SortHeader sort="workout">Workout</SortHeader>
                <SortHeader sort="status">Status</SortHeader>
                <SortHeader sort="distance">Distance</SortHeader>
                <SortHeader sort="time">Time</SortHeader>
                <SortHeader sort="pace">{AVG_PACE_LABEL}</SortHeader>
                {showRunAveragePace ? <SortHeader sort="runPace">{RUN_PACE_LABEL}</SortHeader> : null}
                {showAverageHeartRate ? <SortHeader sort="hr">Avg HR</SortHeader> : null}
                {renderRowActions ? (
                  <th scope="col" className="w-20 px-2.5 py-2.5 text-center sm:px-4 sm:py-3">
                    <span className="sr-only">Row actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => (
                <Fragment key={row.id}>
                <tr
                  className="cursor-pointer border-t border-zinc-800/80 transition-colors hover:bg-zinc-800/45"
                  onClick={() => onRowClick(row)}
                  onKeyDown={(event) => handleRowKeyDown(event, row)}
                  tabIndex={0}
                >
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-zinc-300 sm:px-4 sm:py-3" dir="ltr">{formatAppDateShortYear(row.date) || EMPTY_WORKOUT_METRIC}</td>
                  <td className="min-w-44 px-2.5 py-2.5 text-sm font-medium leading-5 text-zinc-100 sm:px-4 sm:py-3">
                    <span className="block truncate">{row.title}</span>
                    {row.status === 'completed' && row.origin && row.showOrigin !== false ? (
                      <span className="mt-1 inline-flex rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                        {getRunOriginLabel(row.origin)}
                      </span>
                    ) : null}
                    {row.athleteFeedback ? (
                      <span className="mt-1.5 flex min-w-0 flex-col gap-1" data-testid="overview-feedback">
                        <FeedbackChips feedback={row.athleteFeedback} />
                        {row.athleteFeedback.note ? (
                          <span className="block max-w-[22rem] truncate text-xs font-normal text-zinc-400" title={row.athleteFeedback.note}>{row.athleteFeedback.note}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2.5 sm:px-4 sm:py-3">
                    {row.showStatus !== false ? (
                      <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-1 text-[10px] font-medium sm:px-2.5 sm:text-xs ${row.statusLabel ? 'border-zinc-700 bg-zinc-900 text-zinc-300' : getWorkoutOverviewStatusClass(row.status)}`}>
                        {row.statusLabel ?? getWorkoutOverviewStatusLabel(row.status)}
                      </span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-zinc-300 sm:px-4 sm:py-3">{formatWorkoutOverviewDistance(row)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-zinc-300 sm:px-4 sm:py-3">{formatWorkoutOverviewTime(row)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-zinc-300 sm:px-4 sm:py-3">{formatWorkoutOverviewPace(row)}</td>
                  {showRunAveragePace ? (
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-zinc-300 sm:px-4 sm:py-3">{formatWorkoutOverviewRunPace(row)}</td>
                  ) : null}
                  {showAverageHeartRate ? (
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-zinc-300 sm:px-4 sm:py-3">{formatWorkoutOverviewHeartRate(row)}</td>
                  ) : null}
                  {renderRowActions ? (
                    <td
                      className="w-20 px-2.5 py-2.5 text-center sm:px-4 sm:py-3"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {renderRowActions(row)}
                    </td>
                  ) : null}
                </tr>
                {isRowExpanded?.(row) && renderExpandedRow ? (
                  <tr className="border-t border-zinc-800/80 bg-zinc-950/70">
                    <td colSpan={(renderRowActions ? 7 : 6) + (showRunAveragePace ? 1 : 0) + (showAverageHeartRate ? 1 : 0)} className="px-3 py-4 sm:px-5">
                      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 sm:p-4">
                        {renderExpandedRow(row)}
                      </div>
                    </td>
                  </tr>
                ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </Card>
  );
}
