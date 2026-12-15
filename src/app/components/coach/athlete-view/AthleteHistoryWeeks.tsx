import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronUp } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { kmVsPlan } from '../../../utils/kmVsPlan';
import { ProgressBar } from '../../glass';
import { WorkoutCodeChip } from '../../planning/WorkoutCodeChip';
import { currentCodeForm } from '../../planning/workout-code';
import { typeColor } from '../../coach-board/mobile-board';
import { formatShortDay } from '../../../utils/coachGlass';
import { formatWeekRange, groupHistoryByWeek, type HistoryFilter, type HistoryRowLike, type HistoryWeek } from '../../../utils/athleteHistory';
import {
  EMPTY_WORKOUT_METRIC,
  formatWorkoutOverviewDistance,
  formatWorkoutOverviewRunPace,
  type WorkoutOverviewRow,
} from '../../workouts/WorkoutOverviewList';
import { breakAtJoints, FitOneLine } from '../../brand/FitOneLine';

/** Rows shown per week on the phone before "N more workouts". */
export const WEEK_PREVIEW_ROWS = 3;

export const HISTORY_FILTERS: ReadonlyArray<{ value: HistoryFilter; label: () => string }> = [
  { value: 'all', label: () => t('All') },
  { value: 'coach', label: () => t('History filter coach') },
  { value: 'garmin', label: () => t('Unplanned') },
];

const IMPORTED_FILTER = { value: 'imported' as const, label: () => t('Imported runs filter') };

/** The filter chips: All (default), coach, unplanned, and "imported" when a past-runs import added runs. */
export function HistoryFilterChips({ value, onChange, showImported = false }: { value: HistoryFilter; onChange: (value: HistoryFilter) => void; showImported?: boolean }) {
  const filters = showImported ? [...HISTORY_FILTERS, IMPORTED_FILTER] : HISTORY_FILTERS;
  return (
    <div role="group" aria-label={t('History source filter')} className="flex flex-wrap gap-2" data-testid="history-filter-chips">
      {filters.map((item) => (
        <button
          key={item.value}
          type="button"
          className={`g-chip${value === item.value ? ' is-on' : ''}`}
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.label()}
        </button>
      ))}
    </div>
  );
}

type Row = WorkoutOverviewRow & HistoryRowLike;

type Props<T extends Row> = {
  rows: T[];
  onRowClick: (row: T) => void;
  isRowExpanded: (row: T) => boolean;
  renderExpandedRow: (row: T) => ReactNode;
  renderRowActions: (row: T) => ReactNode;
};

/**
 * Only "done" / "not done" for a coach workout; an unplanned run says so instead, and a run a past-runs import added
 * says "imported" (one tag, never both).
 */
export function historyRowTag(row: Pick<Row, 'origin' | 'status' | 'date' | 'historyImportId'>, todayIso?: string): { label: string; tone: 'good' | 'neutral' | 'bad' } | null {
  if (row.origin === 'garmin') return { label: row.historyImportId ? t('Imported') : t('Unplanned'), tone: 'neutral' };
  if (row.status === 'completed') return { label: t('Completed'), tone: 'good' };
  if (row.status === 'scheduled' && (!todayIso || row.date.slice(0, 10) < todayIso)) return { label: t('Not done'), tone: 'bad' };
  return null;
}

const TAG_CLASS = { good: 'g-badge-actual', neutral: 'g-badge-neutral', bad: 'g-badge-missed' } as const;

function weekNumbers(week: HistoryWeek<Row>) {
  return week.plannedKm != null
    ? kmVsPlan(week.doneKm, week.plannedKm)
    : t('{done} km', { done: week.doneKm.toFixed(0) });
}

function WeekProgress({ week }: { week: HistoryWeek<Row> }) {
  const useKm = week.plannedKm != null && week.plannedKm > 0;
  return (
    <ProgressBar
      value={useKm ? week.doneKm : week.doneCount}
      max={useKm ? week.plannedKm ?? 1 : Math.max(week.plannedCount, 1)}
      tone={week.plannedCount > 0 && week.doneCount < week.plannedCount ? 'partial' : 'actual'}
      ariaLabel={weekNumbers(week)}
    />
  );
}

function HistoryRowItem<T extends Row>({ row, onRowClick, isRowExpanded, renderExpandedRow, renderRowActions }: Props<T> & { row: T }) {
  const tag = historyRowTag(row);
  const expanded = isRowExpanded(row);
  const pace = formatWorkoutOverviewRunPace(row);
  const showCode = Boolean(row.code) && row.code !== row.title;
  return (
    <li className="min-w-0" data-testid="history-row">
      <div className="flex min-w-0 items-stretch gap-2.5 py-2">
        <span className="g-mboard-stripe shrink-0" style={{ '--type': typeColor(row.plannedDetails?.workoutType) } as CSSProperties} aria-hidden="true" />
        <button type="button" className="flex min-w-0 flex-1 flex-col gap-0.5 bg-transparent p-0 text-start" onClick={() => onRowClick(row)}>
          <span className="flex min-w-0 items-center gap-2">
            <span className="g-small g-sub g-num shrink-0">{formatShortDay(row.date.slice(0, 10))}</span>
            <FitOneLine minPx={11} dir="auto" className="t-body flex-1 font-medium text-g-text">{breakAtJoints(row.title)}</FitOneLine>
            {tag ? <span className={`g-badge shrink-0 ${TAG_CLASS[tag.tone]}`}>{tag.label}</span> : null}
          </span>
          <span className="g-small g-sub flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            {showCode ? <WorkoutCodeChip code={row.code} className="h-5 px-2 t-caption" /> : null}
            <span className="g-num" dir="ltr">{formatWorkoutOverviewDistance(row)}</span>
            {pace !== EMPTY_WORKOUT_METRIC ? <span className="g-num" dir="ltr">{pace}</span> : null}
          </span>
        </button>
        <span className="flex shrink-0 items-center">{renderRowActions(row)}</span>
      </div>
      {expanded ? <div className="g-tile mb-2 p-3">{renderExpandedRow(row)}</div> : null}
    </li>
  );
}

/**
 * The previous weeks grouped by week (Sunday to Saturday). Phone: a header per week with its numbers and the
 * first rows ("N more workouts" opens the rest). Computer: one table of weeks; a click opens the week's workouts.
 */
export function AthleteHistoryWeeks<T extends Row>(props: Props<T>) {
  const weeks = groupHistoryByWeek(props.rows) as Array<HistoryWeek<T>>;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (weekStart: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(weekStart)) next.delete(weekStart); else next.add(weekStart);
    return next;
  });

  return (
    // The table needs 760 px of its own room for seven columns; in a narrower column (a phone, a small laptop
    // window beside the side panel) the weeks are cards. The switch follows the room, not the window.
    <div className="@container flex min-w-0 flex-col gap-3" data-testid="history-weeks">
      <div className="flex min-w-0 flex-col gap-3 @[760px]:hidden">
        {weeks.map((week) => {
          const expanded = open.has(week.weekStart);
          const shown = expanded ? week.rows : week.rows.slice(0, WEEK_PREVIEW_ROWS);
          const hidden = week.rows.length - shown.length;
          return (
            <section key={week.weekStart} className="g-glass flex min-w-0 flex-col gap-1 rounded-g-lg p-3" aria-label={t('Week {range}', { range: formatWeekRange(week.weekStart, week.weekEnd) })} data-testid="history-week">
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <h3 className="g-label m-0 g-num" dir="ltr">{formatWeekRange(week.weekStart, week.weekEnd)}</h3>
                <span className="g-small g-sub g-num flex flex-wrap justify-end gap-x-2">
                  <span>{weekNumbers(week)}</span>
                  {week.plannedCount > 0 ? <span>{'·'} {t('{done} of {planned} sessions', { done: week.doneCount, planned: week.plannedCount })}</span> : null}
                </span>
              </div>
              <WeekProgress week={week} />
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--g-hair-soft,rgba(255,255,255,0.08))] p-0">
                {shown.map((row) => <HistoryRowItem key={row.id} {...props} row={row} />)}
              </ul>
              {week.rows.length > WEEK_PREVIEW_ROWS ? (
                <button type="button" className="g-link g-small flex w-fit items-center gap-1 self-start bg-transparent p-0" aria-expanded={expanded} onClick={() => toggle(week.weekStart)}>
                  {expanded ? t('Show fewer workouts') : t('{count} more workouts', { count: hidden })}
                  {expanded ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              ) : null}
            </section>
          );
        })}
      </div>

      <div className="g-glass hidden min-w-0 overflow-hidden rounded-g-lg @[760px]:block">
        {/* Fixed columns: the table never grows past its card, so the long-run column is always in view
            (owner 2026-12-12: two long quality codes pushed it out of the card). The codes take the free room. */}
        <table className="g-table w-full table-fixed" data-testid="history-table">
          <colgroup>
            <col className="w-[112px]" />
            <col className="w-[15%]" />
            <col className="w-[112px]" />
            <col />
            <col className="w-[17%]" />
            <col className="w-[76px]" />
            <col className="w-[60px]" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t('History week column')}</th>
              <th scope="col">{t('History planned vs done')}</th>
              <th scope="col">{t('History workouts column')}</th>
              <th scope="col">{t('History quality column')}</th>
              <th scope="col">{t('History long run column')}</th>
              <th scope="col">{t('History notes column')}</th>
              <th scope="col"><span className="sr-only">{t('Expand week')}</span></th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <WeekTableRows key={week.weekStart} week={week} expanded={open.has(week.weekStart)} onToggle={() => toggle(week.weekStart)}>
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--g-hair-soft,rgba(255,255,255,0.08))] p-0">
                  {week.rows.map((row) => <HistoryRowItem key={row.id} {...props} row={row} />)}
                </ul>
              </WeekTableRows>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The codes of a week cell, one chip per workout, one under the other. A code longer than its column wraps at its
 * joints (› · +) inside the chip; it is never cut with "…" and never pushes the table wider.
 */
function WeekCodes({ codes }: { codes: string[] }) {
  const shown = codes.map((code) => currentCodeForm(code)).filter(Boolean);
  if (shown.length === 0) return <span className="g-muted">{EMPTY_WORKOUT_METRIC}</span>;
  return (
    <span className="flex min-w-0 flex-col items-start gap-1.5">
      {shown.map((code, index) => (
        <span
          key={`${index}-${code}`}
          className="g-badge g-badge-plain g-num h-auto min-h-6 max-w-full shrink whitespace-normal rounded-lg py-1 leading-snug"
          data-testid="workout-code-chip"
          title={t('Workout code')}
        >
          <bdi dir="ltr" className="min-w-0 [overflow-wrap:anywhere]">{breakAtJoints(code)}</bdi>
        </span>
      ))}
    </span>
  );
}

function WeekTableRows({ week, expanded, onToggle, children }: { week: HistoryWeek<Row>; expanded: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <>
      <tr className="cursor-pointer transition-colors hover:bg-white/[0.06]" onClick={onToggle} data-testid="history-week-row">
        <td className="whitespace-nowrap font-medium text-g-text g-num" dir="ltr">{formatWeekRange(week.weekStart, week.weekEnd)}</td>
        <td>
          <div className="flex min-w-0 flex-col gap-1">
            <WeekProgress week={week} />
            <span className="g-small g-sub g-num">{weekNumbers(week)}</span>
          </div>
        </td>
        <td className="g-num">
          <span className="block whitespace-nowrap">{t('{done} of {planned} sessions', { done: week.doneCount, planned: week.plannedCount })}</span>
          {week.unplannedCount > 0 ? <span className="g-small g-muted block whitespace-nowrap">{t('{count} not planned', { count: week.unplannedCount })}</span> : null}
        </td>
        <td data-testid="history-week-quality"><WeekCodes codes={week.qualityCodes} /></td>
        <td data-testid="history-week-long"><WeekCodes codes={week.longCode ? [week.longCode] : []} /></td>
        <td>{week.hasPain ? <span className="g-badge g-badge-missed">{t('Pain chip')}</span> : <span className="g-muted">{EMPTY_WORKOUT_METRIC}</span>}</td>
        <td>
          <button type="button" className="g-icon-btn" aria-expanded={expanded} aria-label={t('Expand week')} onClick={(event) => { event.stopPropagation(); onToggle(); }}>
            {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          </button>
        </td>
      </tr>
      {expanded ? <tr><td colSpan={7} className="bg-black/20 px-4 py-2">{children}</td></tr> : null}
    </>
  );
}
