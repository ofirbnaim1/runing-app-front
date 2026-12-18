import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { CalendarDays, Link2, Link2Off, MessageCircle, Pencil, Watch } from 'lucide-react';
import type { AssignedWorkout, Athlete } from '../api/planning-contracts';
import type { WorkoutSummaryListItemDto } from '../api/contracts';
import type { UnifiedWorkoutPreviewState } from './scheduledWorkoutTypes';
import { getAthletePlannedWorkoutDetail, getPlanningAthletes } from '../api/coach';
import { fetchWorkouts, linkMyPlannedWorkoutActivity, unlinkMyPlannedWorkoutActivity } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import {
  countExpandedSteps,
  findMainTargetPace,
} from '../components/planning/workout-structure';
import { GlassCard, GlassLoadingState, PageHeader, ReviewedMark, Ring, StatTile, StatusChip, ToneBadge } from '../components/glass';
import { GarminDeliveryStatus } from '../components/planning/GarminDeliveryStatus';
import { KeySessionBadge } from '../components/planning/KeySessionBadge';
import { CustomizedBadge, TargetsRefreshedBadge, WorkoutCodeChip } from '../components/planning/WorkoutCodeChip';
import { AssignmentContentEditor, type AssignmentContentSaved } from '../components/planning/AssignmentContentEditor';
import { canEditAssignmentContent } from '../components/planning/assignment-edit';
import { isAthleteShortName } from '../components/planning/workout-builder-state';
import { getPlanningSession } from '../planning-session';
import { athleteDisplayName } from '../utils/coachGlass';
import { isKeySession } from '../components/planning/key-session';
import { cn } from '../components/ui/utils';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { WORKOUT_THREAD_ID } from '../components/workouts/WorkoutThread';
import { useSession } from '../session-provider';
import { COACH_CONVERSATIONS_ORIGIN, COACH_ROSTER_ORIGIN, COACH_TODAY_ORIGIN, coachWorkoutBackFallback } from '../navigation/backNavigation';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { PlanningNotice } from '../components/planning/WorkoutStructureBar';
import { StructureStrip } from '../components/coach-board/StructureStrip';
import { ScheduledStepList } from '../components/planning/ScheduledStepList';
import { DynamicWarmupSheet } from '../components/planning/DynamicWarmup';
import { dynamicWarmupAfter } from '../components/planning/dynamic-warmup.ts';
import { WatchStateChip } from '../components/planning/WatchStateChip';
import { buildStepChapters, findMainPartPace, resolveWatchState } from '../components/planning/scheduled-step-rows';
import { summarizeIntensityShares, type StepIntensity } from '../components/planning/builder-structure';
import { withBackNavigation } from '../navigation/backNavigation';
import { formatAppDate, formatDistanceValue, formatDuration, formatPace, formatPaceClock } from '../utils/formatters';
import { isRunningWorkoutSummary } from '../utils/runningActivities';
import { resolveDeliveryStatusUi } from '../utils/garminDelivery';
import { GLOSSARY } from '../copy/glossary';
import { buildEnteredByLine } from '../utils/enteredBy';
import { t, tn, tk } from '../i18n/i18n.ts';
import { MoveToTodaySection, type MoveToTodayOutcome } from '../components/workouts/MoveToTodaySection';
import { MovedByAthleteChip } from '../components/planning/MovedByAthleteChip';
import { BoardToast, type BoardToastState } from '../components/coach-board/BoardToast';

// Same three tones as the structure profile: easy violet, work amber, recovery periwinkle.
const SEGMENT_CLASS: Record<StepIntensity, string> = {
  easy: 'bg-[var(--g-z2)]',
  recovery: 'bg-[rgba(147,164,255,0.45)]',
  hard: 'bg-partial',
};

const SHARE_LABEL: Record<StepIntensity, string> = {
  easy: tk('Easy'),
  hard: tk('Work effort'),
  recovery: tk('Recovery'),
};

// Scheduled profile: warm-up and cool-down read as easy running, rests as recovery.
const PROFILE_OPTIONS = { warmupCooldownAsEasy: true } as const;

// Screens that may open this one and get Back to return to them.
const BACK_ORIGINS = [
  { to: '/', label: tk('Home') },
  { to: '/workouts', label: tk('Workouts') },
  { to: '/messages', label: tk('Messages') },
  { to: '/planning/athlete-view', label: GLOSSARY.athlete },
  { to: '/planning/assignments', label: GLOSSARY.calendar },
  COACH_TODAY_ORIGIN,
  COACH_ROSTER_ORIGIN,
  COACH_CONVERSATIONS_ORIGIN,
];

function normalizeBlockText(value: string | null | undefined) {
  const normalized = (value || '').replace(/\r\n/g, '\n').trim().replace(/\n{2,}/g, '\n');
  return normalized.toLowerCase() === 'empty' ? '' : normalized;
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
  // Unread messages in the (always open) conversation card, shown as a badge on its heading.
  const [threadUnread, setThreadUnread] = useState(0);
  const [editNotice, setEditNotice] = useState<{ message: string; warning: string } | null>(null);
  // A push link or a direct address carries no athlete name or origin: the coach's roster gives the name (the e-mail is
  // the fallback) and the athlete Back returns to.
  const [rosterAthlete, setRosterAthlete] = useState<Athlete | null>(null);
  const rosterName = rosterAthlete ? athleteDisplayName(rosterAthlete) : '';
  const backFallback = isAthlete ? { to: '/workouts', label: tk('Workouts') } : coachWorkoutBackFallback(rosterAthlete?.athleteId);
  useEffect(() => {
    setRosterAthlete(null);
    if (isAthlete || (routeState?.athleteName?.trim() && routeState?.backNavigation) || !athleteEmail || !clubId) return;
    let cancelled = false;
    getPlanningAthletes(clubId)
      .then((res) => {
        const athlete = res.items.find((item) => item.email?.trim().toLowerCase() === athleteEmail.trim().toLowerCase());
        if (!cancelled && athlete) setRosterAthlete(athlete);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [isAthlete, routeState?.athleteName, routeState?.backNavigation, athleteEmail, clubId]);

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
  // The step lit in the step timeline (tap a row).
  const [linkedStep, setLinkedStep] = useState<string | null>(null);
  // The dynamic warm-up drills: a chapter in the step timeline and the player it opens.
  const [drillsOpen, setDrillsOpen] = useState(false);
  const drillsAfter = useMemo(() => dynamicWarmupAfter(steps, buildStepChapters(steps)), [workout]);
  const shares = useMemo(() => summarizeIntensityShares(steps, PROFILE_OPTIONS), [steps]);
  // Quality workouts only: the average pace of the whole main part, rests left out.
  const mainPace = useMemo(() => findMainPartPace(steps), [steps]);
  const easyPace = useMemo(() => findMainTargetPace(steps)?.easyPaceSecondsPerKm ?? null, [steps]);
  const stepCount = useMemo(() => countExpandedSteps(steps), [steps]);

  const applyLinkResponse = (response: AssignedWorkout) => {
    setWorkout((current) => (current
      ? { ...current, ...response, resolvedSteps: response.resolvedSteps?.length ? response.resolvedSteps : current.resolvedSteps }
      : response));
  };

  // The athlete moved the workout to today: the page shows it on its new day; a failed send to the watch offers a retry.
  const [toast, setToast] = useState<BoardToastState | null>(null);
  const handleMoved = (updated: AssignedWorkout, outcome: MoveToTodayOutcome) => {
    applyLinkResponse(updated);
    setToast({
      id: Date.now(),
      message: outcome.message,
      tone: outcome.failed ? 'error' : 'success',
      action: outcome.failed ? { label: t('Try sending again'), onClick: () => { setToast(null); outcome.retry(); } } : undefined,
    });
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
      <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pb-6 lg:p-0">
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
      <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pb-6 lg:p-0">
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
  const enteredBy = buildEnteredByLine(coach, workout.sentAt);
  // The athlete sees the sent time in the subtitle, so the separate "sent" card is hidden for them.
  // The watch chip at the top says not sent / sent / on watch; the card stays only when there is something to explain or fix.
  const watchState = resolveWatchState(workout);
  const showDeliveryCard = Boolean(delivery) && delivery?.state !== 'sent';
  // The ring's arc: the main part's running time as a share of the whole session.
  const mainShare = mainPace && durationSeconds && durationSeconds > 0 ? Math.min(100, Math.round((mainPace.seconds / durationSeconds) * 100)) : 0;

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
    <div className="flex min-w-0 flex-col g-page-stack px-4 pt-safe pb-8 lg:p-0" data-screen="scheduled-workout">
      <PageHeader
        leading={(
          <PageBackNavigation
            fallback={backFallback}
            allowedOrigins={BACK_ORIGINS}
          />
        )}
        oneLineTitle
        title={workout.name}
        subtitle={(
          <span className="flex min-w-0 flex-col gap-2">
            {/* Same rows as the run page: the date alone under the name, the tags at the bottom. */}
            <span className="t-small g-sub inline-flex items-center gap-1.5" data-testid="scheduled-date"><CalendarDays aria-hidden="true" className="h-4 w-4 text-g-muted" />{formatAppDate(scheduledDate) || t('Date not set')}</span>
            {enteredBy ? <span className="t-small g-sub">{enteredBy}</span> : null}
            <span className="flex flex-wrap items-center gap-2 empty:hidden" data-testid="scheduled-tags">
              {executionStatus ? <StatusChip status={executionStatus} /> : null}
              {isAthlete && workout.coachReviewedAtUtc ? <ReviewedMark /> : null}
              {watchState ? <WatchStateChip state={watchState} /> : null}
              {isKeySession(workout) ? <KeySessionBadge /> : null}
              {!isAthlete ? <MovedByAthleteChip assignment={workout} athleteName={routeState?.athleteName?.trim() || rosterName} /> : null}
              {!isAthlete && workout.isCustomized ? <CustomizedBadge /> : null}
              <TargetsRefreshedBadge refreshedAt={workout.targetsRefreshedAt} />
              {/* The athlete's name is the short one; the full code is shown here, inside the workout (owner, 2026-12-15). */}
              {!isAthlete || isAthleteShortName(workout.name, workout.code) ? <WorkoutCodeChip code={workout.code} wrap /> : null}
              {compliance?.scorePercent != null ? (
                <ToneBadge tone="neutral" plain>{t('{percent}% compliance', { percent: Math.round(compliance.scorePercent) })}</ToneBadge>
              ) : null}
            </span>
          </span>
        )}
        actions={canEdit ? (
          <button type="button" className="g-btn g-btn-sm" onClick={() => setEditOpen(true)}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t('Edit for this workout')}
          </button>
        ) : undefined}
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

      <div className="grid min-w-0 grid-cols-1 g-page-stack lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col g-page-stack lg:order-1">
          <GlassCard as="section" aria-labelledby="main-target-title" className="flex min-w-0 flex-col g-card-stack" data-testid="scheduled-summary">
            <h2 className="g-label m-0" id="main-target-title">{mainPace ? t('Main part average pace') : t('About the run')}</h2>
            <div className="flex min-w-0 items-center gap-4">
              {mainPace ? (
                <Ring
                  value={mainShare}
                  size={112}
                  strokeWidth={7}
                  tone="partial"
                  label={formatPaceClock(mainPace.paceSecondsPerKm)}
                  sub={[mainPace.label, t('/km')].filter(Boolean).join(' · ')}
                  ariaLabel={t('Main target pace {pace}; {percent} percent of the session at this effort', { pace: `${formatPace(mainPace.paceSecondsPerKm)}${mainPace.label ? `, ${mainPace.label}` : ''}`, percent: mainShare })}
                />
              ) : null}
              <dl className="m-0 flex min-w-0 max-w-[18rem] flex-1 flex-col divide-y divide-[var(--g-hair)]">
                <div className="flex items-baseline justify-between gap-3 py-1.5">
                  <dt className="g-small g-muted">{t('Distance')}</dt>
                  <dd className="g-num g-h3 m-0">{distanceMeters && distanceMeters > 0 ? <>{formatDistanceValue(distanceMeters / 1000)} <span className="g-small g-muted">{t('km')}</span></> : '—'}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-1.5">
                  <dt className="g-small g-muted">{t(GLOSSARY.duration)}</dt>
                  <dd className="g-num g-h3 m-0">{durationSeconds && durationSeconds > 0 ? `~${formatDuration(durationSeconds)}` : '—'}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-1.5">
                  <dt className="g-small g-muted">{t(GLOSSARY.steps)}</dt>
                  <dd className="g-num g-h3 m-0">{stepCount > 0 ? String(stepCount) : '—'}</dd>
                </div>
              </dl>
            </div>
            {easyPace ? (
              <div className="flex flex-wrap gap-2">
                <ToneBadge tone="planned" plain>{t('Easy {pace}', { pace: formatPace(easyPace) })}</ToneBadge>
              </div>
            ) : null}
            {shares.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-1.5" data-testid="intensity-shares">
                <div className="flex h-1.5 w-full overflow-hidden rounded-full" role="img" aria-label={t('Share of the session by intensity')}>
                  {shares.map((share) => (
                    <span key={share.intensity} className={SEGMENT_CLASS[share.intensity]} style={{ width: `${share.percent}%` }} />
                  ))}
                </div>
                <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-0.5 p-0">
                  {shares.map((share) => (
                    <li key={share.intensity} className="g-small g-muted flex items-center gap-1.5">
                      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', SEGMENT_CLASS[share.intensity])} />
                      <span>{t(SHARE_LABEL[share.intensity])}</span>
                      <span className="g-num text-g-text-2">{share.percent}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </GlassCard>

          <GlassCard as="section" aria-labelledby="workout-structure-title" className="flex min-w-0 flex-col g-card-stack">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="g-label m-0" id="workout-structure-title">
                {t('Workout structure')}{stepCount > 0 ? ` · ${tn(stepCount, '{count} step', '{count} steps')}` : ''}
              </h2>
            </div>

            {steps.length > 0 ? <StructureStrip steps={steps} /> : null}

            {steps.length > 0 ? (
              <ScheduledStepList
                steps={steps}
                activeKey={linkedStep}
                onSelect={setLinkedStep}
                warmup={drillsAfter != null ? { afterChapter: drillsAfter, onOpen: () => setDrillsOpen(true) } : null}
              />
            ) : (
              <p className="g-small g-muted m-0">{t('No planned steps were returned for this scheduled workout.')}</p>
            )}
          </GlassCard>
        </div>

        <div className="flex min-w-0 flex-col g-page-stack lg:order-2">
          {description ? (
            <GlassCard as="section" aria-labelledby="workout-description-title" className="flex flex-col gap-2">
              <h2 className="g-label m-0" id="workout-description-title">{t('About this workout')}</h2>
              <p className="g-body m-0 whitespace-pre-line text-g-text">{description}</p>
            </GlassCard>
          ) : null}

          {notes ? (
            <GlassCard as="section" aria-labelledby="coach-note-title" className="flex flex-col gap-2">
              <h2 className="g-label m-0" id="coach-note-title">{t('Coach note')}</h2>
              <p className="g-body m-0 whitespace-pre-line text-g-text">{notes}</p>
            </GlassCard>
          ) : null}

          {executionStatus !== 'cancelled' ? (
            // One card, always open: the conversation is right there, no tap to reach it.
            <GlassCard as="section" id={WORKOUT_THREAD_ID} aria-labelledby="workout-thread-title" className="flex min-w-0 scroll-mt-4 flex-col gap-2" data-testid="thread-card">
              <div className="flex min-w-0 items-center gap-2">
                <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-g-accent" />
                <h2 className="g-h3 m-0 min-w-0" id="workout-thread-title">{isAthlete ? t('Conversation with your coach') : t('Conversation with the athlete')}</h2>
                {threadUnread > 0 ? (
                  <span className="g-small shrink-0 rounded-full bg-[var(--g-accent)] px-2 font-semibold text-[var(--g-on-accent)]">{t('{count} new', { count: threadUnread })}</span>
                ) : null}
              </div>
              <WorkoutThreadSection embedded kind="assignment" id={workout.assignedWorkoutId || assignedWorkoutId || ''} athleteEmail={athleteEmail} onUnreadChange={setThreadUnread} />
            </GlassCard>
          ) : null}

          <GlassCard as="section" aria-labelledby="linked-run-title" className="flex min-w-0 flex-col g-card-stack">
            <h2 className="g-label m-0" id="linked-run-title">{linkedActivityId ? t('Linked run') : t('Your run')}</h2>
            {isAthlete ? <MoveToTodaySection workout={workout} onMoved={handleMoved} /> : null}
            {linkedActivityId ? (
              <>
                <p className="g-sub m-0 flex items-center gap-2">
                  <Link2 aria-hidden="true" className="h-4 w-4 text-g-accent" />
                  {formatMatchSource(workout.activityMatchSource)}
                </p>
                {compliance?.stepsTotal ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <StatTile size="sm" label={t('Steps hit')} value={`${compliance.stepsHit ?? 0}/${compliance.stepsTotal}`} />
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
                          {runStatus ? <StatusChip status={runStatus} /> : null}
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
                  <button type="button" className="g-link self-start t-small" onClick={() => setPickerOpen(false)}>{t('Cancel')}</button>
                ) : null}
              </>
            ) : (
              <p className="g-small g-muted m-0">{t('No run is linked to this workout yet.')}</p>
            )}
            {linkError ? <p role="alert" className="m-0 t-small text-missed">{linkError}</p> : null}
            {!linkedActivityId ? (
              <p className="g-small g-muted m-0 flex items-start gap-2">
                <Watch aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t('Run it from your Garmin watch when your coach has sent it there; the activity syncs back and links automatically.')}</span>
              </p>
            ) : null}
          </GlassCard>
        </div>
      </div>
      {drillsAfter != null ? <DynamicWarmupSheet open={drillsOpen} onOpenChange={setDrillsOpen} /> : null}
      <BoardToast toast={toast} onDismiss={() => setToast(null)} />      {canEdit ? (
        <AssignmentContentEditor
          assignment={editOpen ? workout : null}
          athleteName={routeState?.athleteName?.trim() || rosterName || workout.athleteEmail || ''}
          clubId={clubId || planningSession.clubId}
          coachEmail={planningSession.coachEmail}
          onClose={() => setEditOpen(false)}
          onSaved={handleContentSaved}
        />
      ) : null}
    </div>
  );
}

