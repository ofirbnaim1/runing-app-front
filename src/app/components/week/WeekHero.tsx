import { CalendarClock, Flag, Star, Timer } from 'lucide-react';
import { GlassCard, ProgressBar, ToneBadge } from '../glass';
import { formatDistanceValue, formatDuration } from '../../utils/formatters';
import {
  buildWeekHeadline,
  formatGoalCountdown,
  formatWeekRange,
  formatWeekTitle,
  type AthleteWeek,
  type WeekGoal,
} from '../../utils/athleteWeek';
import { t, tn } from '../../i18n/i18n.ts';

export type WeekKeySession = { id: string; title: string; dayKey: string; dayLabel: string };

type WeekHeroProps = {
  week: AthleteWeek;
  todayKey: string;
  offset: number;
  /** The athlete's weekly running target in km; null when none is set. */
  targetKm: number | null;
  goal: WeekGoal | null;
  keySessions: WeekKeySession[];
  onJumpToDay: (dayKey: string) => void;
};

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="g-num">{children}</bdi>;
}

/** The week at a glance: planned km and time, sessions, progress, key sessions and the race countdown. */
export function WeekHero({ week, todayKey, offset, targetKm, goal, keySessions, onJumpToDay }: WeekHeroProps) {
  const { totals } = week;
  const headline = buildWeekHeadline(week, offset);
  const showProgress = week.hasPlan && offset <= 0 && totals.plannedKm > 0;
  const kmValue = totals.plannedKm > 0 ? String(Math.round(totals.plannedKm * 10) / 10) : '';

  return (
    <GlassCard as="section" aria-labelledby="week-hero-title" className="flex min-w-0 flex-col gap-4" data-testid="week-hero">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="g-label" id="week-hero-title">{formatWeekTitle(week.weekStart, todayKey)}</span>
          <p className="g-h2 m-0 break-words" data-testid="week-headline">{headline}</p>
        </div>
        <span className="g-small g-muted shrink-0"><bdi dir="ltr">{formatWeekRange(week.weekStart)}</bdi></span>
      </div>

      {week.hasPlan ? (
        <div className="grid min-w-0 grid-cols-3 gap-2.5" data-testid="week-totals">
          <div className="g-tile flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
            <span className="g-small g-muted">{t('Planned distance')}</span>
            <span className="text-[22px] font-semibold leading-tight text-g-text">
              {kmValue ? <Ltr>{kmValue}</Ltr> : '—'}
              {kmValue ? <span className="g-unit"> {t('km')}</span> : null}
            </span>
          </div>
          <div className="g-tile flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
            <span className="g-small g-muted">{t('Planned time')}</span>
            <span className="text-[22px] font-semibold leading-tight text-g-text">
              {totals.plannedSeconds > 0 ? <Ltr>{`~${formatDuration(totals.plannedSeconds)}`}</Ltr> : '—'}
            </span>
          </div>
          <div className="g-tile flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
            <span className="g-small g-muted">{t('Workouts')}</span>
            <span className="text-[22px] font-semibold leading-tight text-g-text">
              <Ltr>{String(totals.sessions)}</Ltr>
            </span>
          </div>
        </div>
      ) : null}

      {showProgress ? (
        <ProgressBar
          value={totals.doneKm}
          max={totals.plannedKm}
          tone="actual"
          label={t('Ran so far')}
          valueLabel={<Ltr>{`${formatDistanceValue(totals.doneKm)} / ${formatDistanceValue(totals.plannedKm)} ${t('km')}`}</Ltr>}
          ariaLabel={t('Distance run against the planned distance this week')}
        />
      ) : null}

      {targetKm && targetKm > 0 && week.hasPlan ? (
        <p className="g-small g-sub m-0" data-testid="week-target-line">
          <Timer aria-hidden="true" className="me-1.5 inline h-3.5 w-3.5 align-[-2px]" />
          {t('Your weekly target is {km} km', { km: Math.round(targetKm * 10) / 10 })}
        </p>
      ) : null}

      {keySessions.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-2" data-testid="week-key-sessions">
          <span className="g-label inline-flex items-center gap-1.5">
            <Star aria-hidden="true" className="h-3.5 w-3.5 fill-current" />
            {tn(keySessions.length, 'Key session this week', 'Key sessions this week')}
          </span>
          <div className="flex min-w-0 flex-wrap gap-2">
            {keySessions.map((session) => (
              <button
                key={session.id}
                type="button"
                className="g-btn g-btn-sm min-h-[44px] max-w-full"
                onClick={() => onJumpToDay(session.dayKey)}
              >
                <span className="truncate">{session.title}</span>
                <span className="g-muted shrink-0">· {session.dayLabel}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {goal ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="week-goal">
          <ToneBadge tone="brand">
            <Flag aria-hidden="true" className="h-3 w-3" />
            {formatGoalCountdown(goal.days)}
          </ToneBadge>
          {goal.name ? <span className="g-small g-sub min-w-0 break-words">{goal.name}</span> : null}
        </div>
      ) : null}

      {!week.hasPlan && week.hasAnything ? (
        <p className="g-small g-sub m-0 inline-flex items-center gap-1.5">
          <CalendarClock aria-hidden="true" className="h-4 w-4" />
          {t('Your coach has not planned this week yet, but your runs are here.')}
        </p>
      ) : null}
    </GlassCard>
  );
}
