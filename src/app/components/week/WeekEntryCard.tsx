import { Check, ChevronLeft } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { StatusBadge, ToneBadge } from '../glass';
import { KeySessionBadge } from '../planning/KeySessionBadge';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { buildWorkoutStructureSegments, condenseStructureSegments, findMainTargetPace, structureBarGap, type StructureSegmentKind } from '../planning/workout-structure';
import { isKeySession } from '../planning/key-session';
import { cn } from '../ui/utils';
import { formatDistanceValue, formatDuration, formatPace, formatPaceText } from '../../utils/formatters';
import { typeAccentVar, workoutTypeLabel, type WeekEntry } from '../../utils/athleteWeek';
import { t } from '../../i18n/i18n.ts';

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

function StateBadge({ entry }: { entry: WeekEntry }) {
  switch (entry.state) {
    case 'done': return <StatusBadge status="completed" label={t('Done')} />;
    case 'partial': return <StatusBadge status="partial" />;
    case 'missed': return <StatusBadge status="missed" />;
    case 'cancelled': return <StatusBadge status="cancelled" />;
    case 'today': return <ToneBadge tone="brand">{t('Today')}</ToneBadge>;
    case 'upcoming': return <StatusBadge status="planned" />;
    case 'extra': return <ToneBadge tone="neutral" plain>{t('Unplanned')}</ToneBadge>;
    default: return <ToneBadge tone="neutral" plain>{t('Not recorded')}</ToneBadge>;
  }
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
  const typeLabel = workoutTypeLabel(detail?.workoutType);
  const notes = cleanText(detail?.description) || cleanText(detail?.notes);
  const plannedKm = entry.plannedKm ?? (detail?.estimatedDistanceMeters ? detail.estimatedDistanceMeters / 1000 : null);
  const plannedSeconds = entry.plannedSeconds ?? detail?.estimatedDurationSeconds ?? null;
  const planFacts = [
    plannedKm && plannedKm > 0 ? `${formatDistanceValue(plannedKm)} ${t('km')}` : '',
    plannedSeconds && plannedSeconds > 0 ? `~${formatDuration(plannedSeconds)}` : '',
  ].filter(Boolean);
  const muted = entry.state === 'cancelled';
  const isPlan = Boolean(entry.assignedWorkoutId);
  const actual = entry.actual;

  return (
    <article
      className={cn('g-glass g-card relative flex min-w-0 flex-col gap-3 overflow-hidden p-4', muted && 'opacity-60', entry.state === 'today' && 'ring-1 ring-[var(--g-accent)]')}
      data-testid="week-entry"
      data-state={entry.state}
      aria-label={entry.title}
    >
      <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1" style={{ background: typeAccentVar(detail?.workoutType) }} />

      <div className="flex min-w-0 items-start justify-between gap-3 ps-1.5">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className={cn('g-h3 m-0 break-words', muted && 'line-through')}>{entry.title}</h3>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {typeLabel ? <ToneBadge tone="neutral" plain>{typeLabel}</ToneBadge> : null}
            {keySession ? <KeySessionBadge /> : null}
            <WorkoutCodeChip code={detail?.code} />
          </div>
        </div>
        <div className="shrink-0"><StateBadge entry={entry} /></div>
      </div>

      {isPlan && planFacts.length > 0 ? (
        <p className="g-body m-0 ps-1.5 font-medium text-g-text" data-testid="week-entry-plan">
          <Ltr>{planFacts.join(' · ')}</Ltr>
        </p>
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
                <button
                  type="button"
                  className="g-link ms-auto min-h-[44px] bg-transparent p-0 text-[13px]"
                  onClick={() => onOpenRun(entry, run.activityId)}
                  aria-label={`${t('Workout details')}: ${entry.title} (${index + 1}/${all.length})`}
                >
                  {t('Workout details')}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
        </div>
      ) : null}

      {/* One quiet link per card. A run page already shows the plan beside the result, so a plan with a
          linked run opens the run; a plan that has not happened yet opens the plan. */}
      {actual || isPlan ? (
        <div className="flex min-w-0 items-center ps-1.5">
          <button
            type="button"
            className="g-btn g-btn-sm min-h-[44px]"
            onClick={() => (actual ? onOpenRun(entry) : onOpenPlan(entry))}
            aria-label={`${t('Workout details')}: ${entry.title}`}
          >
            {t('Workout details')}
            <ChevronLeft aria-hidden="true" className="ltr:rotate-180" />
          </button>
        </div>
      ) : null}
    </article>
  );
}

