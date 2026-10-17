import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Link2, Link2Off, Pencil, Repeat, Watch } from 'lucide-react';
import type { AssignedWorkout } from '../api/planning-contracts';
import type { WorkoutSummaryListItemDto } from '../api/contracts';
import type { UnifiedWorkoutPreviewState } from './scheduledWorkoutTypes';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { fetchWorkouts, linkMyPlannedWorkoutActivity, unlinkMyPlannedWorkoutActivity } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import { buildAthleteWorkoutStepItems, type AthleteWorkoutStepItem } from '../components/planning/workout-preview';
import {
  buildWorkoutStructureSegments,
  condenseStructureSegments,
  countExpandedSteps,
  findMainTargetPace,
  structureBarGap,
  type StructureSegmentKind,
} from '../components/planning/workout-structure';
import { GlassCard, GlassLoadingState, PageHeader, Ring, StatTile, StatusBadge, ToneBadge } from '../components/glass';
import { GarminDeliveryStatus } from '../components/planning/GarminDeliveryStatus';
import { KeySessionBadge } from '../components/planning/KeySessionBadge';
import { CustomizedBadge, TargetsRefreshedBadge, WorkoutCodeChip } from '../components/planning/WorkoutCodeChip';
import { AssignmentContentEditor, type AssignmentContentSaved } from '../components/planning/AssignmentContentEditor';
import { canEditAssignmentContent } from '../components/planning/assignment-edit';
import { getPlanningSession } from '../planning-session';
import { isKeySession } from '../components/planning/key-session';
import { cn } from '../components/ui/utils';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { useSession } from '../session-provider';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { PlanningNotice } from '../components/planning/WorkoutStructureBar';
import { withBackNavigation } from '../navigation/backNavigation';
import { formatAppDate, formatDistanceValue, formatDuration, formatPace, formatPaceClock } from '../utils/formatters';
import { isRunningWorkoutSummary } from '../utils/runningActivities';
import { resolveDeliveryStatusUi } from '../utils/garminDelivery';
import { GLOSSARY } from '../copy/glossary';
import { buildEnteredByLine } from '../utils/enteredBy';
import { t, tn, tk } from '../i18n/i18n.ts';

const SEGMENT_CLASS: Record<StructureSegmentKind, string> = {
  easy: 'bg-planned/45',
  recovery: 'bg-planned/25',
  work: 'bg-partial',
};

// Screens that may open this one and get Back to return to them.
const BACK_ORIGINS = [
  { to: '/', label: tk('Home') },
  { to: '/calendar', label: tk('Calendar') },
  { to: '/week', label: tk('My week') },
  { to: '/planning/athlete-view', label: GLOSSARY.athlete },
  { to: '/planning/assignments', label: GLOSSARY.scheduledWorkouts },
];

function normalizeBlockText(value: string | null | undefined) {
  const normalized = (value || '').replace(/\r\n/g, '\n').trim().replace(/\n{2,}/g, '\n');
  return normalized.toLowerCase() === 'empty' ? '' : normalized;
}

function StepRow({ item, index }: { item: AthleteWorkoutStepItem; index: number | null }) {
  return (
    <div className="flex min-w-0 items-center gap-3 py-1">
      {index !== null ? <span className="g-num g-small g-muted w-5 shrink-0 text-center">{index}</span> : null}
      <div className="min-w-0 flex-1">
        <p className="g-h3 m-0 break-words">{item.title}</p>
        {item.details ? <p className="g-small g-sub m-0 mt-0.5 break-words">{item.details}</p> : null}
      </div>
    </div>
  );
}

function StructureStep({ item, index }: { item: AthleteWorkoutStepItem; index: number }) {
  if (item.isRepeat) {
    return (
      <section aria-label={item.title} className="g-tile flex min-w-0 flex-col gap-2 border-partial/50 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge tone="partial">
            <Repeat aria-hidden="true" className="h-3 w-3" />
            {item.title}
          </ToneBadge>
          <span className="g-small g-muted">{t('Main set')}</span>
        </div>
        {item.children.map((child, childIndex) => (
          <StepRow key={`${child.stepKey}-${childIndex}`} item={child} index={null} />
        ))}
      </section>
    );
  }

  return (
    <div className="g-tile min-w-0 p-3.5">
      <StepRow item={item} index={index} />
    </div>
  );
}

function formatMatchSource(source: string | null | undefined) {
  if (source === 'fit_workout') return t('Linked from your watch workout');
  if (source === 'manual') return t('Linked manually');
  return t('Linked run');
}

export function ScheduledWorkoutDetails() {
  const { assignedWorkoutId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { athleteEmail: sessionAthleteEmail, authContext } = useSession();
  const routeState = location.state as (Partial<UnifiedWorkoutPreviewState> & { source?: string; athleteName?: string; backNavigation?: { to: string; label: string } }) | null;
  const clubId = routeState?.clubId?.trim() || authContext?.club?.clubId?.trim() || '';
  // A push notification deep link carries the athlete in the query string (there is no route state).
  const queryAthleteEmail = new URLSearchParams(location.search).get('athleteEmail')?.trim() || '';
  const athleteEmail = routeState?.athleteEmail?.trim() || queryAthleteEmail || sessionAthleteEmail;
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const backFallback = isAthlete
    ? { to: '/workouts', label: tk('Workouts') }
    : { to: '/planning/athlete-view', label: GLOSSARY.athlete };
  const preview = routeState?.preview ?? null;
  const [workout, setWorkout] = useState<AssignedWorkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dayRuns, setDayRuns] = useState<WorkoutSummaryListItemDto[] | null>(null);
  const [runsLoading, setRunsLoading] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');
  // Coach only: "Edit for this workout" opens the builder on this athlete's copy.
  const [editOpen, setEditOpen] = useState(false);
  const [editNotice, setEditNotice] = useState<{ message: string; warning: string } | null>(null);

  useEffect(() => {
    if (!assignedWorkoutId || !athleteEmail || !clubId) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const detail = await getAthletePlannedWorkoutDetail(assignedWorkoutId, {
          clubId,
          athleteEmail,
        });
        if (!cancelled) {
          setWorkout(detail);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [assignedWorkoutId, athleteEmail, clubId]);

  const scheduledDate = workout?.scheduledDate || preview?.date || '';

  // Link picker: the athlete's runs on the scheduled day (D1 "Link picker").
  useEffect(() => {
    if (!pickerOpen || !athleteEmail || !scheduledDate) {
      return;
    }

    let cancelled = false;
    setRunsLoading(true);
    setLinkError('');
    fetchWorkouts({ athleteEmail, date: scheduledDate })
      .then((response) => {
        if (!cancelled) setDayRuns(response.items.filter(isRunningWorkoutSummary));
      })
      .catch((err) => {
        if (!cancelled) {
          setDayRuns([]);
          setLinkError(toApiError(err).message);
        }
      })
      .finally(() => {
        if (!cancelled) setRunsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, pickerOpen, scheduledDate]);

  const steps = workout?.resolvedSteps ?? [];
  const stepItems = useMemo(() => buildAthleteWorkoutStepItems(steps), [steps]);
  const segments = useMemo(() => buildWorkoutStructureSegments(steps), [steps]);
  // Dozens of steps would be wider than a phone: neighbours merge until the bar fits its card.
  const barSegments = useMemo(() => condenseStructureSegments(segments), [segments]);
  const mainPace = useMemo(() => findMainTargetPace(steps), [steps]);
  const stepCount = useMemo(() => countExpandedSteps(steps), [steps]);

  const applyLinkResponse = (response: AssignedWorkout) => {
    setWorkout((current) => (current
      ? { ...current, ...response, resolvedSteps: response.resolvedSteps?.length ? response.resolvedSteps : current.resolvedSteps }
      : response));
  };

  const handleContentSaved = (result: AssignmentContentSaved) => {
    setWorkout((current) => (current ? { ...current, ...result.assignment } : result.assignment));
    setEditNotice({ message: result.message, warning: result.garminWarning });
  };

  const handleLink = async (activityId: string) => {
    if (!workout || linkBusy) return;
    try {
      setLinkBusy(true);
      setLinkError('');
      applyLinkResponse(await linkMyPlannedWorkoutActivity(workout.assignedWorkoutId, activityId));
      setPickerOpen(false);
    } catch (err) {
      setLinkError(toApiError(err).message);
    } finally {
      setLinkBusy(false);
    }
  };

  const handleUnlink = async () => {
    if (!workout || linkBusy) return;
    try {
      setLinkBusy(true);
      setLinkError('');
      applyLinkResponse(await unlinkMyPlannedWorkoutActivity(workout.assignedWorkoutId));
    } catch (err) {
      setLinkError(toApiError(err).message);
    } finally {
      setLinkBusy(false);
    }
  };

  if (!athleteEmail) {
    return (
      <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-4 pb-6 lg:p-0">
        <PageBackNavigation
          fallback={backFallback}
          allowedOrigins={BACK_ORIGINS}
        />
        <GlassCard className="mx-auto w-full max-w-md">
          <p className="g-sub m-0">{t('Missing athlete context.')}</p>
        </GlassCard>
      </div>
    );
  }

  if (loading) {
    return <GlassLoadingState label={t('Loading workout...')} />;
  }

  if (error || !workout) {
    return (
      <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-4 pb-6 lg:p-0">
        <PageBackNavigation
          fallback={backFallback}
          allowedOrigins={BACK_ORIGINS}
        />
        <GlassCard className="mx-auto w-full max-w-md">
          <p className="g-sub m-0">{error || t('Scheduled workout not found.')}</p>
        </GlassCard>
      </div>
    );
  }

  const distanceMeters = workout.estimatedDistanceMeters ?? preview?.distanceMeters ?? null;
  const durationSeconds = workout.estimatedDurationSeconds ?? preview?.durationSeconds ?? null;
  const executionStatus = readExecutionStatus(workout);
  const notes = normalizeBlockText(workout.notes);
  const description = normalizeBlockText(workout.description);
  const canEdit = !isAthlete && canEditAssignmentContent(workout);
  const planningSession = getPlanningSession();
  const coach = workout.createdByCoachEmail?.trim() || workout.coachEmail?.trim() || '';
  const linkedActivityId = workout.garminActivityId?.trim() || '';
  const compliance = workout.compliance ?? null;
  const canManageLink = isAthlete && executionStatus !== 'cancelled' && (workout.status || '').toLowerCase() !== 'cancelled';
  // Garmin delivery: athletes get their own wording and the Connect / Reconnect action; coaches never do.
  const delivery = resolveDeliveryStatusUi(workout, { audience: isAthlete ? 'athlete' : 'coach' });
  const subtitle = [formatAppDate(scheduledDate) || t('Date not set'), buildEnteredByLine(coach, workout.sentAt)].filter(Boolean).join(' · ');
  // The athlete sees the sent time in the subtitle, so the separate "sent" card is hidden for them.
  const showDeliveryCard = Boolean(delivery) && !(isAthlete && delivery?.state === 'sent');

  const openLinkedRun = () => {
    if (!linkedActivityId) return;
    navigate(`/workout/${linkedActivityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.name,
        comparisonAvailable: Boolean(workout.plannedWorkoutKey),
        plannedWorkoutKey: workout.plannedWorkoutKey,
        athleteEmail,
        clubId,
        source: 'scheduled',
      }, routeState?.backNavigation ?? backFallback),
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-4 pb-8 lg:gap-5 lg:p-0" data-screen="scheduled-workout">
      <PageHeader
        leading={(
          <PageBackNavigation
            fallback={backFallback}
            allowedOrigins={BACK_ORIGINS}
          />
        )}
        title={workout.name}
        subtitle={subtitle}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {executionStatus ? <StatusBadge status={executionStatus} /> : null}
            {isKeySession(workout) ? <KeySessionBadge /> : null}
            {!isAthlete && workout.isCustomized ? <CustomizedBadge /> : null}
            <TargetsRefreshedBadge refreshedAt={workout.targetsRefreshedAt} />
            {!isAthlete ? <WorkoutCodeChip code={workout.code} /> : null}
            {canEdit ? (
              <button type="button" className="g-btn" onClick={() => setEditOpen(true)}>
                <Pencil aria-hidden="true" className="h-4 w-4" />
                {t('Edit for this workout')}
              </button>
            ) : null}
            {compliance?.scorePercent != null ? (
              <ToneBadge tone="neutral" plain>{t('{percent}% compliance', { percent: Math.round(compliance.scorePercent) })}</ToneBadge>
            ) : null}
          </div>
        )}
      />

      {editNotice ? (
        <div className="flex min-w-0 flex-col gap-2" data-testid="edit-notice">
          <PlanningNotice tone="success">{editNotice.message}</PlanningNotice>
          {editNotice.warning ? <PlanningNotice tone="error">{editNotice.warning}</PlanningNotice> : null}
        </div>
      ) : null}

      {delivery && showDeliveryCard ? (
        <GarminDeliveryStatus delivery={delivery} onAction={isAthlete ? (path) => navigate(path) : undefined} />
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:order-1">
          {description ? (
            <GlassCard as="section" aria-labelledby="workout-description-title" className="flex flex-col gap-2">
              <h2 className="g-label m-0" id="workout-description-title">{t('About this workout')}</h2>
              <p className="m-0 whitespace-pre-line text-[15px] leading-6 text-g-text">{description}</p>
            </GlassCard>
          ) : null}

          {notes ? (
            <GlassCard as="section" aria-labelledby="coach-note-title" className="flex flex-col gap-2">
              <h2 className="g-label m-0" id="coach-note-title">{t('Coach note')}</h2>
              <p className="m-0 whitespace-pre-line text-[15px] leading-6 text-g-text">{notes}</p>
            </GlassCard>
          ) : null}

          <GlassCard as="section" aria-labelledby="workout-structure-title" className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="g-label m-0" id="workout-structure-title">
                {t('Workout structure')}{stepCount > 0 ? ` · ${tn(stepCount, '{count} step', '{count} steps')}` : ''}
              </h2>
              <span className="g-small g-muted">
                {[distanceMeters && distanceMeters > 0 ? `${formatDistanceValue(distanceMeters / 1000)} ${t('km')}` : '', durationSeconds && durationSeconds > 0 ? `~${formatDuration(durationSeconds)}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>

            {segments.length > 0 ? (
              <div
                className="flex h-9 w-full min-w-0 max-w-full overflow-hidden"
                style={{ gap: structureBarGap(barSegments.length) }}
                role="img"
                aria-label={t('Structure: {steps}', { steps: segments.map((segment) => segment.label).join(', ') })}
                data-testid="scheduled-structure-bar"
              >
                {barSegments.map((segment) => (
                  <span
                    key={segment.key}
                    className={cn('min-w-[2px] rounded-[6px]', SEGMENT_CLASS[segment.kind])}
                    style={{ flexGrow: segment.weight, flexBasis: 0 }}
                  />
                ))}
              </div>
            ) : null}

            {stepItems.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-2.5" aria-label={t('Workout step instructions')}>
                {stepItems.map((item, index) => (
                  <StructureStep key={`${item.stepKey}-${index}`} item={item} index={index + 1} />
                ))}
              </div>
            ) : (
              <p className="g-small g-muted m-0">{t('No planned steps were returned for this scheduled workout.')}</p>
            )}
          </GlassCard>
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:order-2">
          <GlassCard as="section" aria-labelledby="main-target-title" className="flex min-w-0 flex-col items-center gap-4">
            <h2 className="g-label m-0 self-start" id="main-target-title">{t('Main target pace')}</h2>
            {mainPace ? (
              <>
                <Ring
                  value={mainPace.workSharePercent}
                  size={176}
                  strokeWidth={8}
                  tone="partial"
                  label={formatPaceClock(mainPace.paceSecondsPerKm)}
                  sub={[mainPace.label, t('/km')].filter(Boolean).join(' · ')}
                  ariaLabel={t('Main target pace {pace}; {percent} percent of the session at this effort', { pace: `${formatPace(mainPace.paceSecondsPerKm)}${mainPace.label ? `, ${mainPace.label}` : ''}`, percent: mainPace.workSharePercent })}
                />
                <div className="flex flex-wrap justify-center gap-2">
                  {mainPace.easyPaceSecondsPerKm ? <ToneBadge tone="planned" plain>{t('Easy {pace}', { pace: formatPace(mainPace.easyPaceSecondsPerKm) })}</ToneBadge> : null}
                  <ToneBadge tone="partial" plain>{t('Rep {pace}', { pace: formatPace(mainPace.paceSecondsPerKm) })}</ToneBadge>
                </div>
                <p className="g-small g-muted m-0 text-center">{t('Ring: {percent}% of the session at work effort.', { percent: mainPace.workSharePercent })}</p>
              </>
            ) : (
              <p className="g-small g-muted m-0 self-start">{t('This workout has no paced main set.')}</p>
            )}
            <div className="grid w-full grid-cols-3 gap-2.5">
              <StatTile size="sm" label={t('Distance')} value={distanceMeters && distanceMeters > 0 ? formatDistanceValue(distanceMeters / 1000) : '—'} unit={distanceMeters && distanceMeters > 0 ? ` ${t('km')}` : undefined} />
              <StatTile size="sm" label={t(GLOSSARY.duration)} value={durationSeconds && durationSeconds > 0 ? `~${formatDuration(durationSeconds)}` : '—'} />
              <StatTile size="sm" label={t(GLOSSARY.steps)} value={stepCount > 0 ? String(stepCount) : '—'} />
            </div>
          </GlassCard>

          {executionStatus !== 'cancelled' ? <WorkoutThreadSection kind="assignment" id={workout.assignedWorkoutId || assignedWorkoutId || ''} athleteEmail={athleteEmail} /> : null}

          <GlassCard as="section" aria-labelledby="linked-run-title" className="flex min-w-0 flex-col gap-3">
            <h2 className="g-label m-0" id="linked-run-title">{linkedActivityId ? t('Linked run') : t('Your run')}</h2>
            {linkedActivityId ? (
              <>
                <p className="g-sub m-0 flex items-center gap-2">
                  <Link2 aria-hidden="true" className="h-4 w-4 text-g-accent" />
                  {formatMatchSource(workout.activityMatchSource)}
                </p>
                {compliance && (compliance.scorePercent != null || compliance.stepsTotal) ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {compliance.scorePercent != null ? <StatTile size="sm" label={t('Compliance')} value={`${Math.round(compliance.scorePercent)}%`} /> : null}
                    {compliance.stepsTotal ? <StatTile size="sm" label={t('Steps hit')} value={`${compliance.stepsHit ?? 0}/${compliance.stepsTotal}`} /> : null}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openLinkedRun}>{t('View run')}</button>
                  {canManageLink ? (
                    <button type="button" className="g-btn g-btn-sm" onClick={handleUnlink} disabled={linkBusy}>
                      <Link2Off aria-hidden="true" className="h-4 w-4" />
                      {linkBusy ? t('Unlinking...') : t('Unlink')}
                    </button>
                  ) : null}
                </div>
              </>
            ) : canManageLink ? (
              <>
                <p className="g-small g-sub m-0">
                  {t('Ran this workout without the watch plan? Link the run you recorded on {date}.', { date: formatAppDate(scheduledDate) || t('this day') })}
                </p>
                {!pickerOpen ? (
                  <button type="button" className="g-btn g-btn-sm self-start" onClick={() => setPickerOpen(true)}>
                    <Link2 aria-hidden="true" className="h-4 w-4" />
                    {t('Link a run')}
                  </button>
                ) : runsLoading ? (
                  <GlassLoadingState variant="inline" label={t('Loading your runs...')} />
                ) : dayRuns && dayRuns.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label={t('Runs on this day')}>
                    {dayRuns.map((run) => {
                      const runStatus = readExecutionStatus(run);
                      return (
                        <li key={run.activityId} className="g-tile flex min-w-0 items-center gap-3 p-3">
                          <div className="min-w-0 flex-1">
                            <p className="g-h3 m-0 truncate">{run.workoutName || t('Run')}</p>
                            <p className="g-small g-muted m-0">
                              {formatDistanceValue(run.totalDistanceKm)} {t('km')} · {formatDuration(run.totalTimeSeconds)}
                            </p>
                          </div>
                          {runStatus ? <StatusBadge status={runStatus} /> : null}
                          <button
                            type="button"
                            className="g-btn g-btn-accent g-btn-sm"
                            onClick={() => handleLink(run.activityId)}
                            disabled={linkBusy}
                            aria-label={t('Link {name}', { name: run.workoutName || t('run') })}
                          >
                            {t('Link')}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="g-small g-muted m-0">{t('No synced runs on this day yet.')}</p>
                )}
                {pickerOpen && !runsLoading ? (
                  <button type="button" className="g-link self-start text-[13px]" onClick={() => setPickerOpen(false)}>{t('Cancel')}</button>
                ) : null}
              </>
            ) : (
              <p className="g-small g-muted m-0">{t('No run is linked to this workout yet.')}</p>
            )}
            {linkError ? <p role="alert" className="m-0 text-[13px] text-missed">{linkError}</p> : null}
          </GlassCard>

          <div className="g-tile flex items-start gap-2.5 border-dashed p-3.5">
            <Watch aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-g-muted" />
            <p className="g-small g-muted m-0">
              {t('Run it from your Garmin watch when your coach has sent it there; the activity syncs back and links automatically.')}
            </p>
          </div>
        </div>
      </div>
      {canEdit ? (
        <AssignmentContentEditor
          assignment={editOpen ? workout : null}
          athleteName={routeState?.athleteName?.trim() || workout.athleteEmail || ''}
          clubId={clubId || planningSession.clubId}
          coachEmail={planningSession.coachEmail}
          onClose={() => setEditOpen(false)}
          onSaved={handleContentSaved}
        />
      ) : null}
    </div>
  );
}

