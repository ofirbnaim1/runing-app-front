import { AlertTriangle, ChevronRight, Star } from 'lucide-react';
import { Link } from 'react-router';
import type { CoachDayAthlete, CoachDayUnplannedRun, CoachDayWorkout } from '../../api/day-report-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { formatRpeLabel } from '../../utils/athleteFeedback.ts';
import { readCompliancePercent } from '../../utils/coachGlass.ts';
import {
  describeDeviation,
  describeFlag,
  formatDeviation,
  getDayStatusLabel,
  getDeviationTone,
  isRunUnseen,
  isWorkoutUnseen,
  toExecutionStatus,
} from '../../utils/dayReport.ts';
import { EMPTY_METRIC, formatDuration, formatPace } from '../../utils/formatters.ts';
import { GlassAvatar, GlassCard, StatusBadge, StatusGlyph, ToneBadge } from '../glass';
import { PainPointChips } from '../body/PainPointChips';
import { FitOneLine } from '../brand/FitOneLine';

export type DayCardAction =
  | { kind: 'workout'; athlete: CoachDayAthlete; workout: CoachDayWorkout }
  | { kind: 'run'; athlete: CoachDayAthlete; run: CoachDayUnplannedRun };

type DayAthleteCardProps = {
  athlete: CoachDayAthlete;
  athleteLink: string;
  onOpen: (action: DayCardAction) => void;
};

const km = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)} ${t('km')}` : EMPTY_METRIC;

/** 0..1 accuracy -> whole percent; a value already above 1 is read as a percent. */
function toAccuracyPercent(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value <= 1 ? value * 100 : value);
}

function DeviationChip({ percent, status, label }: { percent: number | null | undefined; status?: string; label: string }) {
  const text = formatDeviation(percent);
  if (!text) return null;
  const tone = getDeviationTone(percent, status);
  return (
    <ToneBadge tone={tone} title={`${label}: ${describeDeviation(percent)}`} className="shrink-0">
      <span className="g-num" dir="ltr">{text}</span>
      <span className="sr-only"> {label}: {describeDeviation(percent)}</span>
    </ToneBadge>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="g-small g-muted">{label}</span>
      <span className="g-num text-sm font-medium text-g-text">{value}</span>
      {sub ? <span className="g-small g-muted g-num">{sub}</span> : null}
    </div>
  );
}

/** Small dot: a finished run the coach has not opened yet. */
function UnseenDot() {
  return (
    <span
      role="img"
      aria-label={t('Not seen')}
      title={t('Not seen')}
      data-unseen-dot
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-g-accent"
    />
  );
}

function WorkoutBlock({ athlete, workout, onOpen }: { athlete: CoachDayAthlete; workout: CoachDayWorkout; onOpen: DayAthleteCardProps['onOpen'] }) {
  const done = workout.executionStatus === 'completed' || workout.executionStatus === 'partial';
  const missed = workout.executionStatus === 'missed';
  const score = readCompliancePercent(workout.compliance);
  const pace = toAccuracyPercent(workout.compliance?.paceAccuracy);
  const feedback = workout.feedback;
  const plannedDuration = workout.plannedDurationSeconds ? formatDuration(workout.plannedDurationSeconds) : EMPTY_METRIC;
  const actualDuration = done && workout.actualDurationSeconds != null ? formatDuration(workout.actualDurationSeconds) : EMPTY_METRIC;

  return (
    <button
      type="button"
      className="g-tile flex w-full min-w-0 flex-col gap-2.5 p-3 text-start transition-colors hover:border-g-hair-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent"
      onClick={() => onOpen({ kind: 'workout', athlete, workout })}
      aria-label={t('Open {name} of {athlete}', { name: workout.name, athlete: athlete.displayName })}
    >
      <span className="flex min-w-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {workout.isKeySession ? <Star className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--g-partial)' }} aria-label={t("Key session")} /> : null}
          <span className="truncate text-sm font-semibold text-g-text">{workout.name || t('Workout')}</span>
          {isWorkoutUnseen(workout) ? <UnseenDot /> : null}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {missed || workout.executionStatus === 'planned' ? (
            <StatusBadge
              status={missed ? 'missed' : 'planned'}
              label={missed ? t('Missed') : t('Pending')}
            />
          ) : (
            <DeviationChip percent={workout.distanceDeviationPercent} label={t('Distance vs plan')} />
          )}
          <ChevronRight className="h-4 w-4 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </span>
      </span>

      <span className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2.5">
        <Metric label={t('Planned')} value={km(workout.plannedDistanceKm)} sub={plannedDuration} />
        <Metric
          label={t('Actual')}
          value={done ? km(workout.actualDistanceKm) : EMPTY_METRIC}
          sub={done ? actualDuration : undefined}
        />
        {done ? (
          <>
            <Metric label={t('Avg pace')} value={formatPace(workout.actualAvgPaceSecondsPerKm)} sub={workout.plannedAvgPaceSecondsPerKm ? `${t('Plan')} ${formatPace(workout.plannedAvgPaceSecondsPerKm)}` : undefined} />
            <Metric label={t('Avg HR')} value={workout.actualAvgHr ? `${workout.actualAvgHr} ${t('bpm')}` : EMPTY_METRIC} />
          </>
        ) : null}
      </span>

      {done || feedback ? (
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {done && workout.durationDeviationPercent != null ? (
            <DeviationChip percent={workout.durationDeviationPercent} label={t('Time vs plan')} />
          ) : null}
          {score != null ? (
            <ToneBadge tone={score >= 80 ? 'good' : score >= 60 ? 'partial' : 'bad'} plain>
              {t('Compliance')} <span className="g-num" dir="ltr">{score}%</span>
            </ToneBadge>
          ) : null}
          {pace != null ? (
            <ToneBadge tone={pace >= 80 ? 'good' : pace >= 60 ? 'partial' : 'bad'} plain>
              {t('Pace accuracy')} <span className="g-num" dir="ltr">{pace}%</span>
            </ToneBadge>
          ) : null}
          {feedback ? <ToneBadge tone="neutral" plain>{formatRpeLabel(feedback.rpe)}</ToneBadge> : null}
          {feedback?.pain ? (
            <ToneBadge tone="bad">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {t('Pain')}
              {feedback.painNote ? `: ${feedback.painNote}` : ''}
            </ToneBadge>
          ) : null}
          {feedback?.pain ? <PainPointChips points={feedback.painPoints} /> : null}
        </span>
      ) : null}
    </button>
  );
}

function RunBlock({ athlete, run, onOpen }: { athlete: CoachDayAthlete; run: CoachDayUnplannedRun; onOpen: DayAthleteCardProps['onOpen'] }) {
  return (
    <button
      type="button"
      className="g-tile flex w-full min-w-0 items-center justify-between gap-3 border-dashed p-3 text-start hover:border-g-hair-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent"
      onClick={() => onOpen({ kind: 'run', athlete, run })}
      aria-label={t('Open unplanned run of {athlete}', { athlete: athlete.displayName })}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="g-small g-sub flex items-center gap-1.5">{t('Unplanned run')}{isRunUnseen(run) ? <UnseenDot /> : null}</span>
        <span className="g-num text-sm font-medium text-g-text">
          {km(run.distanceKm)} · {formatDuration(run.durationSeconds)}
          {run.avgPaceSecondsPerKm ? ` · ${formatPace(run.avgPaceSecondsPerKm)}` : ''}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {run.feedback ? <ToneBadge tone={run.feedback.pain ? 'bad' : 'neutral'} plain>{run.feedback.pain ? t('Pain') : formatRpeLabel(run.feedback.rpe)}</ToneBadge> : null}
        <ChevronRight className="h-4 w-4 text-g-muted rtl:rotate-180" aria-hidden="true" />
      </span>
    </button>
  );
}

/** One athlete's day: who they are, how the day went, then planned-vs-actual per workout. */
export function DayAthleteCard({ athlete, athleteLink, onOpen }: DayAthleteCardProps) {
  const status = toExecutionStatus(athlete.status);
  const flags = athlete.flags.map(describeFlag).filter(Boolean);
  const isRest = athlete.status === 'rest';
  const total = athlete.workouts.length;
  const subline = [athlete.groupName, total > 1 ? tn(total, '{count} workout', '{count} workouts') : ''].filter(Boolean).join(' · ');

  return (
    <GlassCard as="li" padding="sm" className="flex min-w-0 list-none flex-col gap-3" data-day-status={athlete.status}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <Link to={athleteLink} className="flex min-w-0 items-center gap-3 no-underline" aria-label={t('Open {athlete}', { athlete: athlete.displayName })}>
          <GlassAvatar name={athlete.displayName} email={athlete.email} size="sm" />
          <span className="flex min-w-0 flex-col">
            <FitOneLine className="text-sm font-semibold text-g-text">{athlete.displayName}</FitOneLine>
            {subline ? <span className="g-small g-muted truncate">{subline}</span> : null}
          </span>
        </Link>
        {status ? (
          <StatusBadge status={status} label={getDayStatusLabel(athlete.status)} className="shrink-0" />
        ) : (
          <ToneBadge tone="neutral" plain className="shrink-0">{getDayStatusLabel('rest')}</ToneBadge>
        )}
      </div>

      {flags.length > 0 ? (
        <ul className="m-0 flex min-w-0 list-none flex-wrap gap-1.5 p-0" aria-label={t('Needs a look')}>
          {athlete.flags.map((flag) => {
            const label = describeFlag(flag);
            return label ? (
              <li key={flag}>
                <ToneBadge tone={flag === 'large_deviation' || flag === 'easy_too_fast' ? 'partial' : 'bad'} plain>
                  <StatusGlyph tone={flag === 'large_deviation' || flag === 'easy_too_fast' ? 'partial' : 'bad'} size={10} />
                  {label}
                </ToneBadge>
              </li>
            ) : null;
          })}
        </ul>
      ) : null}

      {athlete.workouts.map((workout) => (
        <WorkoutBlock key={workout.assignedWorkoutId} athlete={athlete} workout={workout} onOpen={onOpen} />
      ))}
      {athlete.unplannedRuns.map((run) => (
        <RunBlock key={run.activityId} athlete={athlete} run={run} onOpen={onOpen} />
      ))}
      {isRest && athlete.unplannedRuns.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No workout planned and no run recorded.')}</p>
      ) : null}
    </GlassCard>
  );
}
