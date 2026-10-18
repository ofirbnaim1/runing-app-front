import { CalendarDays, ChevronLeft, Flag, MoonStar, Timer } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { getLocale, t } from '../../i18n/i18n.ts';
import { formatGoalCountdown, type AthleteWeek, type WeekDay, type WeekEntry, type WeekGoal } from '../../utils/athleteWeek.ts';
import { ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { WeekEntryCard } from '../week/WeekEntryCard';
import { formatDayCount, formatWeekKm, weekProgressFraction } from './calendar-week-model.ts';
import { getSelectedDayEmptyMessage } from './calendar-utils.ts';

function parseKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "Thursday, 15 October" for the day heading. */
export function formatDayHeading(dayKey: string): string {
  const date = parseKey(dayKey);
  if (Number.isNaN(date.getTime())) return dayKey;
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

/**
 * Heading of a day, week and month alike: the date, "Today" when it is today, and "2 workouts" in the
 * language of the app when the day has several. Start-aligned (right in Hebrew); one line of text.
 */
export function DayHeading({ dayKey, isToday, count, id, as: Tag = 'h2' }: { dayKey: string; isToday: boolean; count: number; id?: string; as?: 'h2' | 'h3' }) {
  const countLabel = formatDayCount(count);
  return (
    <Tag className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-start" id={id} data-day-heading>
      <span className={cn('g-h3', isToday && 'text-g-accent')}>{formatDayHeading(dayKey)}</span>
      {isToday ? <ToneBadge tone="brand">{t('Today')}</ToneBadge> : null}
      {countLabel ? <span className="g-small g-muted" data-day-count>{countLabel}</span> : null}
    </Tag>
  );
}

type WeekSummaryProps = {
  week: AthleteWeek;
  /** The athlete's weekly running target in km; null when none is set. */
  targetKm?: number | null;
  goal?: WeekGoal | null;
  /** Month on a phone: a link to the week view ("Week details"). */
  onOpenWeek?: () => void;
  className?: string;
};

/** The week's one summary row: "21 of 48 km", a thin progress bar, and (when known) the target and race countdown. */
export function WeekSummary({ week, targetKm = null, goal = null, onOpenWeek, className }: WeekSummaryProps) {
  const km = formatWeekKm(week.totals);
  const fraction = weekProgressFraction(week.totals);
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)} data-week-summary-row>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p className="g-small m-0 flex min-w-0 flex-wrap items-baseline gap-x-2 text-g-sub">
          <span className="g-muted">{t('Week')}</span>
          <span className="g-num font-semibold text-g-text" data-week-km>{km || t('Nothing planned')}</span>
        </p>
        {onOpenWeek ? (
          <button type="button" className="g-link inline-flex min-h-[44px] shrink-0 items-center gap-1 bg-transparent p-0 t-small" onClick={onOpenWeek}>
            {t('Week details')}
            <ChevronLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
          </button>
        ) : null}
      </div>
      {week.totals.plannedKm > 0 ? (
        <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-white/10">
          <span className="block h-full rounded-full" style={{ width: `${Math.round(fraction * 100)}%`, background: 'var(--g-good)' }} />
        </span>
      ) : null}
      {targetKm && targetKm > 0 && week.hasPlan ? (
        <p className="g-small g-sub m-0" data-testid="week-target-line">
          <Timer aria-hidden="true" className="me-1.5 inline h-3.5 w-3.5 align-[-2px]" />
          {t('Your weekly target is {km} km', { km: Math.round(targetKm * 10) / 10 })}
        </p>
      ) : null}
      {goal ? (
        <p className="g-small g-sub m-0 flex min-w-0 flex-wrap items-center gap-2" data-testid="week-goal">
          <ToneBadge tone="brand">
            <Flag aria-hidden="true" className="h-3 w-3" />
            {formatGoalCountdown(goal.days)}
          </ToneBadge>
          {goal.name ? <span className="min-w-0 break-words">{goal.name}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

type DayEntriesProps = {
  day: WeekDay | undefined;
  details: Record<string, AssignedWorkout>;
  periodHasWorkouts: boolean;
  /** While the range loads (or failed) the day shows no empty message, only the screen's loader or error. */
  loading?: boolean;
  error?: boolean;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
};

/** The workouts of one day as cards (structure, paces, notes, what was run), or the day's empty line. */
export function DayEntries({ day, details, periodHasWorkouts, loading = false, error = false, onOpenPlan, onOpenRun }: DayEntriesProps) {
  const entries = day?.entries ?? [];
  if (entries.length === 0) {
    const message = getSelectedDayEmptyMessage({ loading, error, dayCount: 0, periodHasWorkouts });
    if (!message) return null;
    return (
      <p className="g-small g-sub m-0 inline-flex items-center gap-2 py-1" data-testid="calendar-empty-day">
        {periodHasWorkouts ? <MoonStar aria-hidden="true" className="h-4 w-4" /> : <CalendarDays aria-hidden="true" className="h-4 w-4" />}
        {message}
      </p>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2.5" data-testid="calendar-day-entries">
      {entries.map((entry) => (
        <WeekEntryCard
          key={entry.id}
          entry={entry}
          detail={entry.assignedWorkoutId ? details[entry.assignedWorkoutId] : undefined}
          onOpenPlan={onOpenPlan}
          onOpenRun={onOpenRun}
        />
      ))}
    </div>
  );
}

type CalendarDayPanelProps = DayEntriesProps & {
  dayKey: string;
  className?: string;
};

/** The selected day, opened below the month grid (and in the desktop side column): heading plus its workouts. */
export function CalendarDayPanel({ dayKey, day, className, ...entries }: CalendarDayPanelProps) {
  return (
    <section className={cn('g-glass g-card flex min-w-0 flex-col gap-3 p-[18px] lg:p-[22px]', className)} aria-labelledby="calendar-selected-day" data-testid="calendar-day-panel">
      <DayHeading dayKey={dayKey} isToday={Boolean(day?.isToday)} count={day?.entries.length ?? 0} id="calendar-selected-day" />
      <DayEntries day={day} {...entries} />
    </section>
  );
}
