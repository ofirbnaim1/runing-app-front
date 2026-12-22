import { Check, Flag } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { CardFooter, CardHeaderAction, ReviewedMark, StatusChip } from '../glass';
import { KeySessionBadge } from '../planning/KeySessionBadge';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { buildWorkoutStructureSegments, condenseStructureSegments, findMainTargetPace, structureBarGap, type StructureSegmentKind } from '../planning/workout-structure';
import { isKeySession, isLongSession } from '../planning/key-session';
import { cn } from '../ui/utils';
import { formatDistanceValue, formatDuration, formatPace, formatPaceText } from '../../utils/formatters';
import { typeAccentVar, workoutTypeLabel, type WeekEntry } from '../../utils/athleteWeek';
import { getEntryStatus } from '../training-calendar/calendar-week-model.ts';
import { getEntryTitle } from '../training-calendar/TrainingCalendarCell';
import { t } from '../../i18n/i18n.ts';
import { PlannedForLine } from './MovedWorkout';

const SEGMENT_CLASS: Record<StructureSegmentKind, string> = {
  easy: 'bg-planned/45',
  recovery: 'bg-planned/25',
  work: 'bg-partial',
};

function cleanText(value: string | null | undefined) {
  const text = (value || '').replace(/\r\n/g, '\n').trim().replace(/\n{2,}/g, '\n');
  return text.toLowerCase() === 'empty' ? '' : text;
}

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="g-num">{children}</bdi>;
}

export type WeekEntryCardProps = {
  entry: WeekEntry;
  /** Planned-workout detail (steps, notes, paces); undefined until it loads or when it failed. */
  detail?: AssignedWorkout | null;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
};

/**
 * One workout of a day: name, type colour, structure bar, target paces, coach notes, and what the
 * athlete ran. The plan facts come from the list at once; the detail fills in structure and notes.
 */
export function WeekEntryCard({ entry, detail, onOpenPlan, onOpenRun }: WeekEntryCardProps) {
  const steps = detail?.resolvedSteps ?? [];
  const segments = buildWorkoutStructureSegments(steps);
  const barSegments = condenseStructureSegments(segments);
  const mainPace = findMainTargetPace(steps);
  const keySession = isKeySession(detail);
  const isRace = (detail?.workoutType || '').trim().toLowerCase() === 'race';
  // A key long run already says "Long run" on its tag: the type is not written twice.
  const typeLabel = isRace || (keySession && isLongSession(detail)) ? '' : workoutTypeLabel(detail?.workoutType);
  const notes = cleanText(detail?.description) || cleanText(detail?.notes);
  const plannedKm = entry.plannedKm ?? (detail?.estimatedDistanceMeters ? detail.estimatedDistanceMeters / 1000 : null);
  const plannedSeconds = entry.plannedSeconds ?? detail?.estimatedDurationSeconds ?? null;
  const planFacts = [
    plannedKm && plannedKm > 0 ? <span key="km"><Ltr>{formatDistanceValue(plannedKm)}</Ltr> {t('km')}</span> : null,
    plannedSeconds && plannedSeconds > 0 ? <Ltr key="time">{`~${formatDuration(plannedSeconds)}`}</Ltr> : null,
  ].filter(Boolean);
  const muted = entry.state === 'cancelled';
  const isPlan = Boolean(entry.assignedWorkoutId);
  const actual = entry.actual;
  const title = getEntryTitle(entry);
  // An unnamed unplanned run is already named "Unplanned": no second tag.
  const showChip = !(entry.state === 'extra' && title === t('Unplanned'));

  // One corner link per card, in the card footer (the shared card-level action). A card with
  // several runs gives each run its own corner link instead, so the header one would only repeat the first.
  const multiRun = Boolean(actual) && entry.moreRuns.length > 0;
  const footerLink = !multiRun && (actual || isPlan) ? (
    <CardHeaderAction
      onClick={() => (actual ? onOpenRun(entry) : onOpenPlan(entry))}
      aria-label={`${t('Workout details')}: ${title}`}
    >
      {t('Workout details')}
    </CardHeaderAction>
  ) : null;

  return (
    <article
      className={cn('g-tile relative flex min-w-0 flex-col gap-2.5 overflow-hidden p-3.5', muted && 'opacity-60')}
      data-testid="week-entry"
      data-state={entry.state}
      aria-label={title}
    >
      <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1" style={{ background: typeAccentVar(detail?.workoutType) }} />

      <div className="flex min-w-0 items-start justify-between gap-3 ps-1.5">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className={cn('g-h3 m-0 flex min-w-0 items-center gap-1.5 break-words', muted && 'line-through')}>
            {isRace ? <Flag aria-label={t('Race')} className="h-4 w-4 shrink-0 text-partial" /> : null}
            <span className="min-w-0 break-words">{title}</span>
          </h3>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {typeLabel ? <span className="g-small g-muted">{typeLabel}</span> : null}
            {keySession ? <KeySessionBadge workout={detail} /> : null}
            <WorkoutCodeChip code={detail?.code} />
          </div>
          <PlannedForLine entry={entry} />
        </div>
        {showChip ? (
          <div className="-mt-2.5 -mb-2 flex shrink-0 items-center gap-2 self-start">
            <StatusChip status={getEntryStatus(entry)} />
            {entry.reviewed ? <ReviewedMark /> : null}
          </div>
        ) : null}
      </div>

      {isPlan && planFacts.length > 0 ? (
        <div className="flex min-w-0 items-center ps-1.5">
          <p className="g-body m-0 font-medium text-g-text" data-testid="week-entry-plan">
            {planFacts.map((fact, index) => <span key={index}>{index > 0 ? ' · ' : ''}{fact}</span>)}
          </p>
        </div>
      ) : null}

      {segments.length > 0 ? (
        <div
          className="flex h-3 min-w-0 max-w-full overflow-hidden ps-1.5"
          style={{ gap: structureBarGap(barSegments.length) }}
          role="img"
          aria-label={t('Structure: {steps}', { steps: segments.map((segment) => segment.label).join(', ') })}
          data-testid="week-entry-structure"
        >
          {barSegments.map((segment) => (
            <span key={segment.key} className={cn('min-w-[2px] rounded-[4px]', SEGMENT_CLASS[segment.kind])} style={{ flexGrow: segment.weight, flexBasis: 0 }} />
          ))}
        </div>
      ) : entry.targetSummary ? (
        <p className="g-small g-sub m-0 ps-1.5 break-words">{entry.targetSummary}</p>
      ) : null}

      {mainPace ? (
        <p className="g-small g-sub m-0 ps-1.5" data-testid="week-entry-pace">
          {t('Target pace')} <span className="font-semibold text-g-text">{formatPace(mainPace.paceSecondsPerKm)}</span>
          {mainPace.label ? <span className="g-muted"> · {mainPace.label}</span> : null}
          {mainPace.easyPaceSecondsPerKm ? <span className="g-muted"> · {t('easy parts')} {formatPace(mainPace.easyPaceSecondsPerKm)}</span> : null}
        </p>
      ) : detail?.estimatedAvgPaceSecondsPerKm ? (
        <p className="g-small g-sub m-0 ps-1.5" data-testid="week-entry-pace">
          {t('Estimated average pace')} <span className="font-semibold text-g-text">{formatPace(detail.estimatedAvgPaceSecondsPerKm)}</span>
        </p>
      ) : null}

      {notes ? (
        <p className="g-small m-0 ms-1.5 line-clamp-3 whitespace-pre-line break-words border-s-2 border-g-hair ps-3 text-g-text-2" data-testid="week-entry-notes">
          {notes}
        </p>
      ) : null}

      {actual ? (
        <div className="flex min-w-0 flex-col gap-1.5 ms-1.5" data-testid="week-entry-runs">
          {[actual, ...entry.moreRuns].map((run, index, all) => (
            <div
              key={run.activityId}
              className="g-tile flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
              data-testid={index === 0 ? 'week-entry-actual' : 'week-entry-more-run'}
              data-activity-id={run.activityId}
            >
              <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-actual" />
              <span className="g-small font-medium text-g-text">
                {all.length > 1 ? t('Run {n} of {total}', { n: index + 1, total: all.length }) : t('You ran')}
              </span>
              <span className="g-small">
                <Ltr>{`${formatDistanceValue(run.km)} ${t('km')}`}</Ltr>
                {run.pace ? <span className="g-sub"> · {formatPaceText(run.pace)}</span> : null}
              </span>
              {run.compliancePercent !== null && isPlan && index === 0 ? (
                <span className="g-small g-sub"><Ltr>{`${run.compliancePercent}%`}</Ltr> {t('on target')}</span>
              ) : null}
              {all.length > 1 ? (
                <CardFooter className="basis-full">
                  <CardHeaderAction
                    onClick={() => onOpenRun(entry, run.activityId)}
                    aria-label={`${t('Workout details')}: ${title} (${index + 1}/${all.length})`}
                  >
                    {t('Workout details')}
                  </CardHeaderAction>
                </CardFooter>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {footerLink ? <CardFooter>{footerLink}</CardFooter> : null}
    </article>
  );
}

