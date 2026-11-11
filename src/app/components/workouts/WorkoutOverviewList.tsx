import { getLocale, t } from '../../i18n/i18n.ts';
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
import type { AthleteFeedbackDto } from '../../api/contracts';
import { FeedbackChips } from './AthleteFeedback';
import { formatAppDateShortYear, formatDistance, formatDuration } from '../../utils/formatters';
import { AVG_PACE_LABEL, RUN_PACE_LABEL, formatAvgPace } from '../../utils/paceMetrics';
import { getRunOriginLabel, type RunOrigin } from '../../utils/runningActivities';
import { getStatusTone } from '../../utils/statusTone';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { EMPTY_WORKOUT_METRIC, formatWorkoutOverviewRunPace, getWorkoutOverviewRunPaceSeconds } from './workout-overview-metrics';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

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
  /** Coach views only: the planned workout's short code, shown as a chip under the title. */
  code?: string;
};

type SortKey = 'workout' | 'date' | 'status' | 'distance' | 'time' | 'pace' | 'runPace' | 'hr';

const STATUS_SORT_ORDER: Record<WorkoutOverviewStatus, number> = {
  scheduled: 0,
  completed: 1,
  cancelled: 2,
};

export function getWorkoutOverviewStatusLabel(status: WorkoutOverviewStatus) {
  if (status === 'completed') return t('Completed');
  if (status === 'cancelled') return t('Cancelled');
  return t('Scheduled');
}

/** Badge tone class by meaning (utils/statusTone): completed good, scheduled planned, cancelled neutral. */
export function getWorkoutOverviewStatusClass(status: WorkoutOverviewStatus) {
  if (status === 'completed') return getStatusTone('good').badgeClass;
  if (status === 'cancelled') return getStatusTone('neutral').badgeClass;
  return getStatusTone('planned').badgeClass;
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
  return row.hasActualMetrics && row.avgHr && row.avgHr > 0 ? `${Math.round(row.avgHr)} ${t('bpm')}` : EMPTY_WORKOUT_METRIC;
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
    tieBreaker: (left, right) => left.title.localeCompare(right.title, getLocale(), { sensitivity: 'base' }),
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
      <div className="g-glass w-full min-w-0 max-w-full overflow-hidden rounded-g-lg">
        <p className="border-b border-g-hair-soft px-3 py-2 t-caption text-g-muted sm:hidden">
          {t('Swipe horizontally to view all workout metrics.')}
        </p>
        <div className="relative w-full min-w-0 max-w-full overflow-hidden">
          <div
            className="w-full max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x]"
            role="region"
            aria-label={t('Workout table')}
            tabIndex={0}
          >
          <table className={`w-full text-sm md:min-w-full ${showAverageHeartRate ? (showRunAveragePace ? 'min-w-[900px]' : 'min-w-[780px]') : showRunAveragePace ? 'min-w-[800px]' : 'min-w-[680px]'}`}>
            <thead className="bg-[var(--g-well)] text-start text-g-muted shadow-[0_1px_0_rgba(255,255,255,0.08)]">
              <tr>
                <SortHeader sort="date">{t('Date')}</SortHeader>
                <SortHeader sort="workout">{t('Workout')}</SortHeader>
                <SortHeader sort="status">{t('Status')}</SortHeader>
                <SortHeader sort="distance">{t('Distance')}</SortHeader>
                <SortHeader sort="time">{t('Duration')}</SortHeader>
                <SortHeader sort="pace">{t(AVG_PACE_LABEL)}</SortHeader>
                {showRunAveragePace ? <SortHeader sort="runPace">{t(RUN_PACE_LABEL)}</SortHeader> : null}
                {showAverageHeartRate ? <SortHeader sort="hr">{t('Avg HR')}</SortHeader> : null}
                {renderRowActions ? (
                  <th scope="col" className="w-20 px-2.5 py-2.5 text-center sm:px-4 sm:py-3">
                    <span className="sr-only">{t('Row actions')}</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => (
                <Fragment key={row.id}>
                <tr
                  className="cursor-pointer border-t border-g-hair-soft transition-colors hover:bg-white/[0.06]"
                  onClick={() => onRowClick(row)}
                  onKeyDown={(event) => handleRowKeyDown(event, row)}
                  tabIndex={0}
                >
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-g-text-2 sm:px-4 sm:py-3" dir="ltr">{formatAppDateShortYear(row.date) || EMPTY_WORKOUT_METRIC}</td>
                  <td className="min-w-44 px-2.5 py-2.5 text-sm font-medium leading-5 text-g-text sm:px-4 sm:py-3">
                    <FitOneLine minPx={11} dir="auto">{breakAtJoints(row.title)}</FitOneLine>
                    {row.code ? <WorkoutCodeChip code={row.code} className="mt-1 h-5 px-2 t-caption" /> : null}
                    {row.status === 'completed' && row.origin && row.showOrigin !== false ? (
                      <span className="g-badge g-badge-neutral g-badge-plain mt-1 h-5 px-2 t-caption">
                        {getRunOriginLabel(row.origin)}
                      </span>
                    ) : null}
                    {row.athleteFeedback ? (
                      <span className="mt-1.5 flex min-w-0 flex-col gap-1" data-testid="overview-feedback">
                        <FeedbackChips feedback={row.athleteFeedback} />
                        {row.athleteFeedback.note ? (
                          <span className="block max-w-[22rem] truncate text-xs font-normal text-g-muted" title={row.athleteFeedback.note}>{row.athleteFeedback.note}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2.5 sm:px-4 sm:py-3">
                    {row.showStatus !== false ? (
                      <span className={`g-badge whitespace-nowrap text-xs ${row.statusLabel ? 'g-badge-neutral' : getWorkoutOverviewStatusClass(row.status)}`}>
                        {row.statusLabel ?? getWorkoutOverviewStatusLabel(row.status)}
                      </span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-g-text-2 sm:px-4 sm:py-3">{formatWorkoutOverviewDistance(row)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-g-text-2 sm:px-4 sm:py-3">{formatWorkoutOverviewTime(row)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-g-text-2 sm:px-4 sm:py-3">{formatWorkoutOverviewPace(row)}</td>
                  {showRunAveragePace ? (
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-g-text-2 sm:px-4 sm:py-3">{formatWorkoutOverviewRunPace(row)}</td>
                  ) : null}
                  {showAverageHeartRate ? (
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-g-text-2 sm:px-4 sm:py-3">{formatWorkoutOverviewHeartRate(row)}</td>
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
                  <tr className="border-t border-g-hair-soft bg-black/30">
                    <td colSpan={(renderRowActions ? 7 : 6) + (showRunAveragePace ? 1 : 0) + (showAverageHeartRate ? 1 : 0)} className="px-3 py-4 sm:px-5">
                      <div className="g-tile p-3 sm:p-4">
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
      </div>
  );
}
