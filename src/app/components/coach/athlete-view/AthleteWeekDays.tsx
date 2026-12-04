import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { Link2, MoreHorizontal, Plus, Unlink } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { kmVsPlan } from '../../../utils/kmVsPlan';
import type { CalendarEvent } from '../../../api/range-events-contracts.ts';
import type { AthleteWeeklySummaryResponse, WeeklySummaryActivityItem } from '../../../api/planning-contracts';
import { resolveOwnRunName } from '../../../utils/activityHeading';
import { canLinkRun, formatShortDay, groupWeekRowsByDay, type WeekWorkoutRow } from '../../../utils/coachGlass';
import { ProgressBar } from '../../glass';
import { WorkoutCodeChip } from '../../planning/WorkoutCodeChip';
import { CalendarEventChip } from '../../calendar-events/CalendarEventChip';
import { eventsOnDate } from '../../calendar-events/calendar-events';
import { typeColor } from '../../coach-board/mobile-board';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { breakAtJoints, FitOneLine } from '../../brand/FitOneLine';

export type WeekRowMeta = { code?: string; workoutType?: string };

type Props = {
  weekStart: string;
  todayIso: string;
  rows: WeekWorkoutRow[];
  data: AthleteWeeklySummaryResponse | null;
  events: ReadonlyArray<CalendarEvent>;
  addHref: (date: string) => string;
  metaOf?: (assignedWorkoutId: string) => WeekRowMeta | undefined;
  onOpen: (row: WeekWorkoutRow) => void;
  onUnlink: (row: WeekWorkoutRow) => void;
  onLink: (row: WeekWorkoutRow) => void;
  /** Runs of the week not linked to any plan: each sits on its day as an "Unplanned" row that opens the run. */
  unplannedRuns?: ReadonlyArray<WeeklySummaryActivityItem>;
  onOpenRun?: (run: WeeklySummaryActivityItem) => void;
};

/** Only "done" / "not done": a future or cancelled workout carries no tag. */
export function weekRowTag(row: Pick<WeekWorkoutRow, 'status' | 'date' | 'activityId'>, todayIso: string): { label: string; className: string } | null {
  if (row.status === 'completed' || row.status === 'partial' || row.activityId) return { label: t('Completed'), className: 'g-badge-actual' };
  if (row.status === 'missed' || (row.status !== 'cancelled' && row.date < todayIso)) return { label: t('Not done'), className: 'g-badge-missed' };
  return null;
}

function WeekHeaderNumbers({ data }: { data: AthleteWeeklySummaryResponse | null }) {
  if (!data) return null;
  const done = data.distanceKm ?? 0;
  const target = data.targetKm && data.targetKm > 0 ? data.targetKm : data.plannedDistanceKm && data.plannedDistanceKm > 0 ? data.plannedDistanceKm : null;
  const kmLine = target != null ? kmVsPlan(done, target, { kind: data.targetKm && data.targetKm > 0 ? 'target' : 'planned' }) : t('{done} km', { done: done.toFixed(0) });
  const planned = data.plannedCount ?? 0;
  const doneCount = data.doneCount ?? data.completedCount ?? 0;
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-testid="athlete-week-numbers">
      <p className="g-small g-sub g-num m-0 flex flex-wrap gap-x-2">
        <span>{kmLine}</span>
        {planned > 0 ? <span>· {t('{done} of {planned} sessions', { done: doneCount, planned })}</span> : null}
      </p>
      {target != null ? <ProgressBar value={done} max={target} tone={done >= target ? 'actual' : 'accent'} ariaLabel={kmLine} /> : null}
    </div>
  );
}

function RowMenu({ row, todayIso, onUnlink, onLink }: { row: WeekWorkoutRow; todayIso: string; onUnlink: Props['onUnlink']; onLink: Props['onLink'] }) {
  const canUnlink = Boolean(row.activityId);
  const canLink = !canUnlink && canLinkRun(row, todayIso);
  if (!canUnlink && !canLink) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-icon-btn shrink-0 !h-8 !w-8 !min-h-0 !min-w-0" aria-label={t('Workout actions')} title={t('Workout actions')}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" dir="rtl" sideOffset={6} className="z-[60] min-w-44">
        {canUnlink ? (
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => onUnlink(row)}>
            <Unlink className="h-4 w-4" aria-hidden="true" />{t('Unlink run')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => onLink(row)}>
            <Link2 className="h-4 w-4" aria-hidden="true" />{t('Link a run')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function kmLine(row: WeekWorkoutRow) {
  const planned = row.plannedDistanceKm !== null ? `${row.plannedDistanceKm.toFixed(1)} ${t('km')}` : null;
  const actual = row.actualDistanceKm !== null ? `${row.actualDistanceKm.toFixed(1)} ${t('km')}` : null;
  return actual && planned && actual !== planned ? `${actual} / ${planned}` : actual ?? planned ?? '';
}

function WorkoutLine({ row, todayIso, meta, showDay, props, stacked = false }: { row: WeekWorkoutRow; todayIso: string; meta?: WeekRowMeta; showDay: boolean; props: Props; stacked?: boolean }) {
  const tag = weekRowTag(row, todayIso);
  const code = meta?.code && meta.code !== row.name ? meta.code : '';
  return (
    <div className={stacked ? 'flex min-w-0 flex-col gap-1.5' : 'flex min-w-0 items-stretch gap-2.5'} data-testid="athlete-week-row">
      <span className={stacked ? 'g-mboard-stripe h-1 shrink-0 !w-full' : 'g-mboard-stripe shrink-0'} style={{ '--type': typeColor(meta?.workoutType) } as CSSProperties} aria-hidden="true" />
      <button
        type="button"
        className="flex min-w-0 flex-1 flex-col gap-0.5 bg-transparent p-0 text-start"
        onClick={() => props.onOpen(row)}
        aria-label={t('Open {name}', { name: row.name })}
      >
        <span className="flex min-w-0 items-center gap-2">
          {showDay ? <span className="g-small g-sub g-num w-12 shrink-0 font-semibold lg:hidden">{formatShortDay(row.date)}</span> : <span className="w-12 shrink-0 lg:hidden" aria-hidden="true" />}
          <FitOneLine minPx={11} dir="auto" className="t-body flex-1 font-medium text-g-text">{breakAtJoints(row.name)}</FitOneLine>
        </span>
        <span className="g-small g-sub flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 lg:ps-0 ps-14">
          {code ? <WorkoutCodeChip code={code} className="h-5 px-2 t-caption" /> : null}
          <span className="g-num" dir="ltr">{kmLine(row)}</span>
          {row.plannedDate !== row.date ? <span className="g-muted" data-testid="athlete-week-planned-for">{t('Planned for {date}', { date: formatShortDay(row.plannedDate) })}</span> : null}
        </span>
      </button>
      <span className={stacked ? 'flex shrink-0 items-center justify-between gap-1' : 'flex shrink-0 items-center justify-end gap-1'}>
        {tag ? <span className={`g-badge ${tag.className}`}>{tag.label}</span> : null}
        <RowMenu row={row} todayIso={todayIso} onUnlink={props.onUnlink} onLink={props.onLink} />
      </span>
    </div>
  );
}

/** An unplanned run on its day: its own name (or the "Unplanned" title), its km, one "Unplanned" tag; opens the run. */
function UnplannedRunLine({ run, showDay, onOpenRun, stacked = false }: { run: WeeklySummaryActivityItem; showDay: boolean; onOpenRun?: Props['onOpenRun']; stacked?: boolean }) {
  const own = resolveOwnRunName(run.name);
  const title = own ?? t('Unplanned');
  const km = typeof run.distanceKm === 'number' && run.distanceKm > 0 ? `${run.distanceKm.toFixed(1)} ${t('km')}` : '';
  return (
    <div className={stacked ? 'flex min-w-0 flex-col gap-1.5' : 'flex min-w-0 items-stretch gap-2.5'} data-testid="athlete-week-unplanned">
      <span className={stacked ? 'g-mboard-stripe h-1 shrink-0 !w-full' : 'g-mboard-stripe shrink-0'} style={{ '--type': typeColor(undefined) } as CSSProperties} aria-hidden="true" />
      <button
        type="button"
        className="flex min-w-0 flex-1 flex-col gap-0.5 bg-transparent p-0 text-start"
        onClick={() => onOpenRun?.(run)}
        disabled={!onOpenRun}
        aria-label={t('Open {name}', { name: title })}
      >
        <span className="flex min-w-0 items-center gap-2">
          {showDay ? <span className="g-small g-sub g-num w-12 shrink-0 font-semibold lg:hidden">{formatShortDay(run.localDate ?? '')}</span> : <span className="w-12 shrink-0 lg:hidden" aria-hidden="true" />}
          <FitOneLine minPx={11} dir="auto" className="t-body flex-1 font-medium text-g-text">{title}</FitOneLine>
        </span>
        {km ? <span className="g-small g-sub lg:ps-0 ps-14"><span className="g-num" dir="ltr">{km}</span></span> : null}
      </button>
      {own ? (
        <span className={stacked ? 'flex shrink-0 items-center gap-1' : 'flex shrink-0 items-center justify-end gap-1'}>
          <span className="g-badge g-badge-neutral">{t('Unplanned')}</span>
        </span>
      ) : null}
    </div>
  );
}

function RestRow({ date, href }: { date: string; href: string }) {
  return (
    <Link
      to={href}
      className="g-small g-muted flex min-w-0 items-center justify-between gap-2 rounded-g-md border border-dashed border-[var(--g-hair-strong,var(--g-hair))] px-3 py-1.5 no-underline"
      aria-label={t('Schedule a workout on {day}', { day: formatShortDay(date) })}
    >
      <span className="flex items-center gap-2"><span className="g-sub g-num w-12 shrink-0 font-semibold lg:hidden">{formatShortDay(date)}</span>{t('Rest day')}</span>
      <span className="flex items-center gap-1 text-g-text-2"><Plus className="h-3.5 w-3.5" aria-hidden="true" />{t('Add a workout')}</span>
    </Link>
  );
}

/** A workout run on another day leaves a faint trace on its planned day: "הוזז ל־ו׳ 27", opening the same workout. */
function MovedTrace({ row, onOpen, stacked = false }: { row: WeekWorkoutRow; onOpen: Props['onOpen']; stacked?: boolean }) {
  return (
    <button
      type="button"
      className={`g-small g-muted flex w-full min-w-0 ${stacked ? 'flex-col items-start gap-1' : 'items-center gap-2'} rounded-g-md border border-dashed border-[var(--g-hair-strong,var(--g-hair))] bg-transparent px-3 py-1.5 text-start`}
      onClick={() => onOpen(row)}
      aria-label={t('Open {name}', { name: row.name })}
      data-testid="athlete-week-moved"
    >
      <FitOneLine minPx={11} dir="auto" className={stacked ? 'w-full' : 'flex-1'}>{breakAtJoints(row.name)}</FitOneLine>
      <span className="shrink-0 whitespace-nowrap">{t('Moved to {date}', { date: formatShortDay(row.date) })}</span>
    </button>
  );
}

/**
 * The selected week as a dense list on the phone and as seven day columns on the computer: the same rows, each
 * one opening its workout; empty days are a dashed row with a "+". A done workout sits on the day it was run; its
 * planned day keeps a faint "moved to" trace.
 */
export function AthleteWeekDays(props: Props) {
  const days = groupWeekRowsByDay(props.weekStart, props.rows);
  const movedFrom = (date: string) => props.rows.filter((row) => row.plannedDate === date && row.date !== date);
  const runsOn = (date: string) => (props.unplannedRuns ?? []).filter((run) => (run.localDate ?? '').slice(0, 10) === date);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="athlete-week-days">
      <WeekHeaderNumbers data={props.data} />

      <ul className="m-0 flex list-none flex-col gap-1.5 p-0 lg:hidden">
        {days.map((day) => {
          const isToday = day.date === props.todayIso;
          const dayEvents = eventsOnDate(props.events, day.date);
          const moved = movedFrom(day.date);
          const runs = runsOn(day.date);
          return (
            <li key={day.date} className="flex min-w-0 flex-col gap-1.5" data-today={isToday ? 'true' : undefined}>
              {dayEvents.map((event) => <CalendarEventChip key={event.eventId} event={event} today={props.todayIso} className="w-fit" />)}
              {day.rows.length === 0 && moved.length > 0 ? (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="g-small g-sub g-num w-12 shrink-0 font-semibold">{formatShortDay(day.date)}</span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">{moved.map((row) => <MovedTrace key={row.assignedWorkoutId} row={row} onOpen={props.onOpen} />)}</div>
                </div>
              ) : null}
              {day.rows.length === 0 && moved.length === 0 ? (runs.length === 0 ? <RestRow date={day.date} href={props.addHref(day.date)} /> : null) : day.rows.map((row, index) => (
                <div key={row.assignedWorkoutId} className={`g-tile p-2.5 ${isToday ? 'ring-1 ring-[var(--g-hair-strong,var(--g-hair))]' : ''}`}>
                  <WorkoutLine row={row} todayIso={props.todayIso} meta={props.metaOf?.(row.assignedWorkoutId)} showDay={index === 0} props={props} />
                </div>
              ))}
              {day.rows.length > 0 && moved.length > 0 ? (
                <div className="flex min-w-0 flex-col gap-1 ps-14">{moved.map((row) => <MovedTrace key={row.assignedWorkoutId} row={row} onOpen={props.onOpen} />)}</div>
              ) : null}
              {runs.map((run, index) => (
                <div key={run.activityId} className={`g-tile p-2.5 ${isToday ? 'ring-1 ring-[var(--g-hair-strong,var(--g-hair))]' : ''}`}>
                  <UnplannedRunLine run={run} showDay={index === 0 && day.rows.length === 0 && moved.length === 0} onOpenRun={props.onOpenRun} />
                </div>
              ))}
            </li>
          );
        })}
      </ul>

      <ul className="m-0 hidden list-none grid-cols-7 gap-2 p-0 lg:grid">
        {days.map((day) => {
          const isToday = day.date === props.todayIso;
          const dayEvents = eventsOnDate(props.events, day.date);
          const moved = movedFrom(day.date);
          const runs = runsOn(day.date);
          const empty = day.rows.length === 0 && moved.length === 0 && runs.length === 0;
          return (
            <li
              key={day.date}
              className={`group flex min-w-0 flex-col gap-2 rounded-g-md p-2 ${day.rows.length === 0 && runs.length === 0 ?'border border-dashed border-[var(--g-hair-strong,var(--g-hair))]' : 'g-tile'} ${isToday ? 'ring-1 ring-[var(--g-accent,var(--g-hair-strong))]' : ''}`}
              data-today={isToday ? 'true' : undefined}
            >
              <span className={`g-small g-num font-semibold ${isToday ? 'text-g-text' : 'g-sub'}`}>{formatShortDay(day.date)}</span>
              {dayEvents.map((event) => <CalendarEventChip key={event.eventId} event={event} today={props.todayIso} compact className="w-fit" />)}
              {day.rows.map((row) => (
                <WorkoutLine key={row.assignedWorkoutId} row={row} todayIso={props.todayIso} meta={props.metaOf?.(row.assignedWorkoutId)} showDay={false} props={props} stacked />
              ))}
              {moved.map((row) => <MovedTrace key={row.assignedWorkoutId} row={row} onOpen={props.onOpen} stacked />)}
              {runs.map((run) => <UnplannedRunLine key={run.activityId} run={run} showDay={false} onOpenRun={props.onOpenRun} stacked />)}
              <Link
                to={props.addHref(day.date)}
                className={`g-small g-muted mt-auto flex items-center justify-center gap-1 no-underline ${empty ? '' : 'opacity-0 transition-opacity group-hover:opacity-100 hover:opacity-100 focus-visible:opacity-100'}`}
                aria-label={t('Schedule a workout on {day}', { day: formatShortDay(day.date) })}
                title={t('Schedule a workout on {day}', { day: formatShortDay(day.date) })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {empty ? <span>{t('Rest day')}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
