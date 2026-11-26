import { AlertTriangle, ChevronRight, Star } from 'lucide-react';
import { Link } from 'react-router';
import type { CoachDayAthlete, CoachDayStatus, CoachDayUnplannedRun, CoachDayWorkout } from '../../api/day-report-contracts';
import { t } from '../../i18n/i18n.ts';
import { readCompliancePercent } from '../../utils/coachGlass.ts';
import { describeFlag, describePlannedFor, getDayStatusLabel, isRunUnseen, isWorkoutUnseen, toExecutionStatus } from '../../utils/dayReport.ts';
import { EMPTY_METRIC, formatPace } from '../../utils/formatters.ts';
import { GlassAvatar, StatusBadge, ToneBadge } from '../glass';
import { FitOneLine } from '../brand/FitOneLine';

/** What a row opens: the workout (run page or plan preview) or the unplanned run. */
export type DayCardAction =
  | { kind: 'workout'; athlete: CoachDayAthlete; workout: CoachDayWorkout }
  | { kind: 'run'; athlete: CoachDayAthlete; run: CoachDayUnplannedRun };

type Entry = {
  key: string;
  athlete: CoachDayAthlete;
  status: CoachDayStatus;
  name: string;
  isKey: boolean;
  unseen: boolean;
  /** "Planned for 25.11" when it was run on another day than planned. */
  plannedFor: string | null;
  plannedKm: number | null;
  actualKm: number | null;
  pace: number | null;
  score: number | null;
  pain: boolean;
  action: DayCardAction | null;
};

const WORKOUT_STATUS: Record<string, CoachDayStatus> = { completed: 'completed', partial: 'partial', missed: 'missed', planned: 'pending' };

const kmText = (value: number | null) => (value != null && Number.isFinite(value) ? value.toFixed(1) : null);

/** One entry per planned workout and per unplanned run; an athlete with neither is one rest entry. */
function toEntries(athlete: CoachDayAthlete): Entry[] {
  const workouts = athlete.workouts.map((workout): Entry => {
    const status = WORKOUT_STATUS[workout.executionStatus] ?? 'pending';
    const done = status === 'completed' || status === 'partial';
    return {
      key: `w:${workout.assignedWorkoutId}`,
      athlete,
      status,
      name: workout.name || t('Workout'),
      isKey: workout.isKeySession,
      unseen: isWorkoutUnseen(workout),
      plannedFor: describePlannedFor(workout),
      plannedKm: workout.plannedDistanceKm,
      actualKm: done ? workout.actualDistanceKm : null,
      pace: done ? workout.actualAvgPaceSecondsPerKm : workout.plannedAvgPaceSecondsPerKm,
      score: done ? readCompliancePercent(workout.compliance) : null,
      pain: Boolean(workout.feedback?.pain),
      action: { kind: 'workout', athlete, workout },
    };
  });
  const runs = athlete.unplannedRuns.map((run): Entry => ({
    key: `r:${run.activityId}`,
    athlete,
    status: 'completed',
    name: t('Unplanned'),
    isKey: false,
    unseen: isRunUnseen(run),
    plannedFor: null,
    plannedKm: null,
    actualKm: run.distanceKm,
    pace: run.avgPaceSecondsPerKm,
    score: null,
    pain: Boolean(run.feedback?.pain),
    action: { kind: 'run', athlete, run },
  }));
  const entries = [...workouts, ...runs];
  if (entries.length) return entries;
  return [{
    key: `rest:${athlete.athleteId}`, athlete, status: 'rest', name: t('No workout planned and no run recorded.'), isKey: false, unseen: false, plannedFor: null,
    plannedKm: null, actualKm: null, pace: null, score: null, pain: false, action: null,
  }];
}

function RowBody({ entry }: { entry: Entry }) {
  const status = toExecutionStatus(entry.status);
  const actual = kmText(entry.actualKm);
  const planned = kmText(entry.plannedKm);
  const flags = entry.athlete.flags.map(describeFlag).filter(Boolean);
  return (
    <>
      <span className="g-day-who">
        <span className="g-cm-att-ring" data-state={entry.status === 'pending' ? 'planned' : entry.status === 'partial' ? 'completed' : entry.action?.kind === 'run' ? 'unplanned' : entry.status}>
          <GlassAvatar name={entry.athlete.displayName} email={entry.athlete.email} size="sm" />
        </span>
        <span className="flex min-w-0 flex-col">
          <FitOneLine className="t-body text-g-text">{entry.athlete.displayName}</FitOneLine>
          <span className="g-small g-muted flex min-w-0 items-center gap-1.5">
            {entry.isKey ? <Star className="h-3 w-3 shrink-0" style={{ color: 'var(--g-partial)' }} aria-label={t('Key session')} /> : null}
            <span className="min-w-0 truncate" dir="auto">{entry.name}</span>
            {entry.plannedFor ? <span className="shrink-0" data-planned-for>· {entry.plannedFor}</span> : null}
            {entry.unseen ? <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-g-accent" role="img" aria-label={t('Not seen')} /> : null}
          </span>
          {flags.length ? <span className="g-small g-warn min-w-0 truncate">{flags.join(' · ')}</span> : null}
        </span>
      </span>
      <span className="g-day-km g-num" dir="ltr">
        {actual || planned ? (
          <>
            <span className="text-g-text">{actual ?? EMPTY_METRIC}</span>
            {planned ? <span className="g-muted">/{planned}</span> : null}
            <span className="g-muted"> {t('km')}</span>
          </>
        ) : EMPTY_METRIC}
      </span>
      <span className="g-day-pace g-num g-sub" dir="ltr">{entry.pace ? formatPace(entry.pace) : EMPTY_METRIC}</span>
      <span className="g-day-score g-num" dir="ltr" data-tone={entry.score == null ? undefined : entry.score >= 80 ? 'good' : entry.score >= 60 ? 'partial' : 'bad'}>
        {entry.score != null ? `${entry.score}%` : EMPTY_METRIC}
      </span>
      <span className="g-day-status">
        {entry.pain ? (
          <ToneBadge tone="bad" plain><AlertTriangle className="h-3 w-3" aria-hidden="true" />{t('Pain')}</ToneBadge>
        ) : status ? (
          <StatusBadge status={status} label={getDayStatusLabel(entry.status)} />
        ) : (
          <ToneBadge tone="neutral" plain>{getDayStatusLabel('rest')}</ToneBadge>
        )}
      </span>
      <ChevronRight className="g-day-go h-4 w-4 text-g-muted rtl:rotate-180" aria-hidden="true" />
    </>
  );
}

/**
 * The day page list: one compact row per workout or unplanned run. A phone reads it as a list (who and what,
 * km and status at the end); a computer shows the same rows as a table with column headings.
 */
export function DayAthleteRows({ athletes, athleteLink, onOpen }: {
  athletes: CoachDayAthlete[];
  athleteLink: (athleteId: string) => string;
  onOpen: (action: DayCardAction) => void;
}) {
  const entries = athletes.flatMap(toEntries);
  return (
    <div className="g-day-table" role="table" aria-label={t('Athletes')}>
      <div className="g-day-head" role="row">
        <span role="columnheader">{t('Athlete')}</span>
        <span role="columnheader">{t('km')}</span>
        <span role="columnheader">{t('Pace')}</span>
        <span role="columnheader">{t('Compliance')}</span>
        <span role="columnheader">{t('Status')}</span>
        <span aria-hidden="true" />
      </div>
      <ul className="m-0 list-none p-0" role="rowgroup">
        {entries.map((entry) => (
          <li key={entry.key} role="row" data-day-status={entry.status}>
            {entry.action ? (
              <button
                type="button"
                className="g-day-row"
                onClick={() => onOpen(entry.action!)}
                aria-label={t('Open {name} of {athlete}', { name: entry.name, athlete: entry.athlete.displayName })}
              >
                <RowBody entry={entry} />
              </button>
            ) : (
              <Link className="g-day-row" data-rest="true" to={athleteLink(entry.athlete.athleteId)} aria-label={t('Open {athlete}', { athlete: entry.athlete.displayName })}>
                <RowBody entry={entry} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
