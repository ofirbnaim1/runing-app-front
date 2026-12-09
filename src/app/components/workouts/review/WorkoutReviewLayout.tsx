// The completed-workout review page body (approved sketch v2, 2026-10-19). Replaces the planned-vs-actual
// layout of WorkoutDetails for a planned run with steps. Desktop: two columns (1.45fr / 1fr); phone: summary first.
import { useMemo, useState } from 'react';
import type { WorkoutDetailsDto, WorkoutComplianceStepDto, WorkoutStepGroupDto } from '../../../api/contracts';
import type { StreamState } from '../useWorkoutStream';
import { buildStepBlocks } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import { getComplianceScorePercent } from '../../../utils/workoutCompliance';
import { buildInsights, buildRecommendation, buildReviewPillars, estimatePlannedSeconds, isProgressionRun } from '../../../utils/workoutReview';
import { WorkoutStreamsSection } from '../WorkoutStreamsSection';
import { WorkoutThreadSection } from '../WorkoutThreadSection';
import { ACTIVITY_SECTION_IDS } from '../activity-anchors';
import { GlassCard } from '../../glass';
import { ExecutionProfile } from './ExecutionProfile';
import { ReviewSummaryCard } from './ReviewSummaryCard';
import { TreadmillPaces, type TreadmillState } from '../TreadmillPacesEditor';
import { extraAfterWorkout } from './segment-ladder';
import { CoachNoteCard, CoachRecommendationCard, InsightsCard, SegmentsTable } from './ReviewCards';
import { t } from '../../../i18n/i18n.ts';

type Props = {
  workout: WorkoutDetailsDto;
  groups: WorkoutStepGroupDto[];
  complianceSteps: ReadonlyMap<number, WorkoutComplianceStepDto>;
  planSpans?: PlanStepSpan[];
  streamState: StreamState;
  onRetryStream: () => void;
  athleteEmail: string;
  isAthlete: boolean;
  progression: boolean;
  /** Feedback chip (athlete) or read-only feedback card (coach). */
  onEditFeedback?: () => void;
  threadReloadKey?: number;
  onUnreadChange: (count: number) => void;
  /** A coach sent the recommendation: the run counts as reviewed. */
  onRecommendationSent: () => void;
  /** A treadmill run: typed paces (athlete) or the treadmill / watch switch (coach). */
  treadmill?: TreadmillState | null;
};

function positiveSum(values: Array<number | null | undefined>) {
  const total = values.reduce<number>((sum, value) => sum + (typeof value === 'number' && value > 0 ? value : 0), 0);
  return total > 0 ? total : null;
}

export function WorkoutReviewLayout({ workout, groups, complianceSteps, planSpans, streamState, onRetryStream, athleteEmail, isAthlete, progression, onEditFeedback, threadReloadKey, onUnreadChange, onRecommendationSent, treadmill }: Props) {
  const stream = streamState.status === 'ready' ? streamState.stream : null;
  const blocks = useMemo(() => buildStepBlocks(groups, complianceSteps), [groups, complianceSteps]);
  const treadmillApplied = Boolean(treadmill && workout.manualSplits?.applied && workout.manualSplits.laps.length > 0);
  const extra = useMemo(() => extraAfterWorkout(workout.plannedVsActual), [workout.plannedVsActual]);
  const progressionRun = useMemo(() => isProgressionRun(blocks, progression), [blocks, progression]);
  const pillars = useMemo(() => buildReviewPillars(workout.compliance, blocks, progressionRun), [workout.compliance, blocks, progressionRun]);
  const plannedKm = workout.compliance?.plannedDistanceKm ?? positiveSum(groups.map((group) => group.plannedDistanceKm));
  const planned = useMemo(() => estimatePlannedSeconds(blocks), [blocks]);
  const insights = useMemo(
    () => buildInsights({ blocks, spans: planSpans, points: stream?.points, zones: stream?.zones, pillars, plannedKm, actualKm: workout.totalDistanceKm }),
    [blocks, planSpans, stream, pillars, plannedKm, workout.totalDistanceKm],
  );
  const recommendation = useMemo(() => buildRecommendation(insights, blocks), [insights, blocks]);
  const runStats = useMemo(() => {
    const points = stream?.points ?? [];
    let maxHr = 0;
    for (const point of points) {
      if (typeof point.hr === 'number' && point.hr > maxHr) maxHr = point.hr;
    }
    return { maxHr: maxHr > 0 ? maxHr : null };
  }, [stream]);
  const [threadVersion, setThreadVersion] = useState(0);
  const avgPaceSeconds = workout.totalDistanceKm > 0 && workout.totalTimeSeconds > 0 ? workout.totalTimeSeconds / workout.totalDistanceKm : null;

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start lg:gap-5" data-testid="workout-review-layout">
      <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-4" data-testid="workout-review-side">
        <section id={ACTIVITY_SECTION_IDS.summary} className="order-1 flex min-w-0 scroll-mt-28 flex-col gap-4" aria-label={t('Summary')} data-testid="workout-summary">
          <ReviewSummaryCard
            score={getComplianceScorePercent(workout.compliance)}
            blocks={blocks}
            pillars={pillars}
            plannedKm={plannedKm}
            actualKm={workout.totalDistanceKm}
            planned={planned}
            actualSeconds={workout.totalTimeSeconds}
            avgHr={workout.avgHr > 0 ? workout.avgHr : null}
            maxHr={runStats.maxHr}
            avgPaceSeconds={avgPaceSeconds}
            treadmill={treadmillApplied}
          />
          {isAthlete ? <CoachNoteCard key={threadVersion} activityId={workout.activityId} athleteEmail={athleteEmail} /> : (
            <CoachRecommendationCard
              activityId={workout.activityId}
              athleteEmail={athleteEmail}
              suggestion={recommendation}
              onSent={() => { setThreadVersion((value) => value + 1); onRecommendationSent(); }}
            />
          )}
        </section>
        <div className="order-4 min-w-0">
          <WorkoutThreadSection key={threadVersion} kind="activity" id={workout.activityId} athleteEmail={athleteEmail} onUnreadChange={onUnreadChange} onEditFeedback={onEditFeedback} reloadKey={threadReloadKey} />
        </div>
      </div>

      <div className="order-2 flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1" data-testid="workout-review-main">
        <GlassCard as="section" id="planned-vs-actual" padding="md" className="flex min-w-0 scroll-mt-28 flex-col gap-4" aria-labelledby="review-execution-heading" data-testid="review-execution">
          <h2 id="review-execution-heading" className="g-h3 m-0">{t('Plan vs execution')}</h2>
          <ExecutionProfile blocks={blocks} spans={planSpans} points={stream?.points} zones={stream?.zones} />
        </GlassCard>
        <InsightsCard insights={insights} />
        {/* No cadence/climb tiles (owner 2026-11-30): both already show in the charts and the segments table. */}
        <SegmentsTable
          blocks={blocks}
          spans={planSpans}
          stream={stream}
          sectionId={ACTIVITY_SECTION_IDS.segments}
          extra={extra}
          headerExtra={treadmill ? <TreadmillPaces state={treadmill} blocks={blocks} /> : null}
          manualSplits={treadmillApplied ? workout.manualSplits : null}
        />
        {/* The athlete reads the run from the plan-vs-execution card; the map and the five-series chart stay for the coach. */}
        <WorkoutStreamsSection state={streamState} onRetry={onRetryStream} plan={planSpans} progression={progression} hideSplits />
      </div>
    </div>
  );
}
