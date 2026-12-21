import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getCoachDayReport } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import type { CoachDayAthlete, CoachDayReportResponse } from '../../../api/day-report-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { withBackNavigation } from '../../../navigation/backNavigation';
import { isEndpointUnavailable } from '../../../utils/coachGlass';
import { describeAttendance, describeSkippedPlan, getAttendanceState, sortAttendance, type AttendanceState } from '../../../utils/coachMorning';
import { describePlannedFor } from '../../../utils/dayReport.ts';
import { FitOneLine } from '../../brand/FitOneLine';
import { GlassAvatar, GlassErrorState, GlassSkeleton } from '../../glass';

type BackTarget = { to: string; label: string };

/** Under the 10 minutes the server signs a photo for, so a return never shows an expired one. */
export const TODAY_REFRESH_AFTER_MS = 5 * 60 * 1000;

type GridState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDayReportResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

const STATE_LABEL: Record<AttendanceState, string> = {
  completed: 'Completed',
  missed: 'Missed',
  planned: 'Planned',
  unplanned: 'Unplanned',
  rest: 'Rest',
};

const LEGEND: readonly AttendanceState[] = ['completed', 'missed', 'planned', 'unplanned'];

const athletePage = (athlete: CoachDayAthlete) => `/planning/athlete-view?athleteId=${encodeURIComponent(athlete.athleteId)}`;

/**
 * Where an avatar goes: the run, else the planned workout, else the athlete. Two runs or more today
 * (owner 2026-12-07: three runs, the avatar opened only the first) → the athlete page, which lists them all.
 */
function athleteTarget(athlete: CoachDayAthlete): string {
  const runs = new Set([
    ...athlete.workouts.map((workout) => workout.activityId).filter(Boolean),
    ...athlete.unplannedRuns.map((run) => run.activityId),
  ]);
  if (runs.size > 1) return athletePage(athlete);
  const done = athlete.workouts.find((workout) => workout.activityId);
  if (done?.activityId) return `/workout/${encodeURIComponent(done.activityId)}`;
  const run = athlete.unplannedRuns[0];
  if (run) return `/workout/${encodeURIComponent(run.activityId)}`;
  const planned = athlete.workouts[0];
  if (planned) return `/workouts/scheduled/${encodeURIComponent(planned.assignedWorkoutId)}?athleteEmail=${encodeURIComponent(athlete.email)}`;
  return athletePage(athlete);
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

function GridSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-3" aria-busy="true" aria-label={t('Loading the training day...')}>
      <GlassSkeleton height={18} width="40%" />
      <ul className="g-cm-att m-0 list-none p-0">
        {Array.from({ length: 12 }, (_, index) => (
          <li key={index} className="g-cm-att-cell">
            <GlassSkeleton height={40} width={40} pill />
            <GlassSkeleton height={10} width="70%" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Today": done of planned in large type, one bar of done / missed / still to run, one avatar per athlete
 * with a ring in the status colour (problems first), and the way into the day page (?tab=day).
 */
export function TodayAttendanceGrid({ back, allLink, onReport }: {
  back: BackTarget;
  /** The day page (DayReportPanel), e.g. "?tab=day". */
  allLink: string;
  onReport?: (report: CoachDayReportResponse | null) => void;
}) {
  const [state, setState] = useState<GridState>({ status: 'loading' });
  const [reload, setReload] = useState({ key: 0, silent: false });
  const loadedAt = useRef(0);

  // Back in the app after a while: load the day again without the skeleton. The photos are signed for 10 minutes;
  // a phone that kept the home open asked for them again later, got 403 and fell back to initials (owner
  // 2026-12-21: "I see only the letters"). The rings get the runs done meanwhile too.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !loadedAt.current) return;
      if (Date.now() - loadedAt.current < TODAY_REFRESH_AFTER_MS) return;
      setReload((value) => ({ key: value.key + 1, silent: true }));
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!reload.silent) setState({ status: 'loading' });
    getCoachDayReport()
      .then((data) => {
        if (cancelled) return;
        loadedAt.current = Date.now();
        setState({ status: 'ready', data });
        onReport?.(data);
      })
      .catch((error) => {
        if (cancelled) return;
        // A silent refresh that fails keeps the day already shown.
        if (reload.silent) return;
        onReport?.(null);
        setState(isEndpointUnavailable(error)
          ? { status: 'unavailable' }
          : { status: 'error', message: toApiError(error).message || t('Check your connection and try again.') });
      });
    return () => {
      cancelled = true;
    };
    // onReport is a state setter of the hub; reloading follows the retry key only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);

  if (state.status === 'unavailable') return null;

  return (
    <section aria-labelledby="cm-today" className="g-glass g-card flex min-w-0 flex-col gap-3" data-section="today">
      {state.status === 'loading' ? <GridSkeleton /> : state.status === 'error' ? (
        <GlassErrorState
          variant="inline"
          title={t('Could not load the training day')}
          description={state.message}
          onRetry={() => setReload((value) => ({ key: value.key + 1, silent: false }))}
        />
      ) : (
        <TodayGridBody data={state.data} back={back} allLink={allLink} />
      )}
    </section>
  );
}

export function TodayGridBody({ data, back, allLink }: { data: CoachDayReportResponse; back: BackTarget; allLink: string }) {
  const { summary } = data;
  const athletes = sortAttendance(data.athletes);
  // Counted from the rings, so a green ring is always in "done" (a workout of another day run today, while the day's
  // own workout is still to run, is pending on the server).
  const states = data.athletes.map((athlete) => getAttendanceState(athlete));
  const done = states.filter((state) => state === 'completed').length;
  const unplanned = states.filter((state) => state === 'unplanned').length;

  const pending = Math.max(0, summary.athletesPlanned - done - summary.missed);
  const bar = [
    { key: 'completed', count: done, label: t('{count} completed', { count: done }) },
    { key: 'missed', count: summary.missed, label: t('{count} missed', { count: summary.missed }) },
    { key: 'upcoming', count: pending, label: t('{count} expected', { count: pending }) },
  ].filter((segment) => segment.count > 0);

  return (
    <>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 id="cm-today" className="g-label m-0">{t('Today')}</h2>
        <Link className="g-small g-link shrink-0" to={allLink}>{t("All of today's workouts")}</Link>
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <p className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="g-cm-big g-num" dir="ltr">{done}/{summary.athletesPlanned}</span>
          <span className="g-small g-sub">
            {t('ran as planned')}
            {unplanned ? <span className="g-muted"> · {tn(unplanned, '{count} unplanned', '{count} unplanned')}</span> : null}
          </span>
        </p>
        {bar.length ? (
          <div className="g-cm-stack" role="img" aria-label={bar.map((segment) => segment.label).join(', ')}>
            {bar.map((segment) => <span key={segment.key} data-seg={segment.key} style={{ flexGrow: segment.count }} />)}
          </div>
        ) : null}
      </div>

      {athletes.length ? (
        <ul className="g-cm-att m-0 list-none p-0" aria-label={t('Athletes')}>
          {athletes.map((athlete) => {
            const attendance = getAttendanceState(athlete);
            const plannedFor = athlete.workouts.map(describePlannedFor).find(Boolean);
            const line = describeAttendance(athlete);
            const skipped = describeSkippedPlan(athlete);
            const note = [skipped, plannedFor].filter(Boolean).join(' · ');
            const spoken = [line, note].filter(Boolean).join(' · ');
            return (
              <li key={athlete.athleteId} className="min-w-0" data-attendance={attendance}>
                <Link
                  className="g-cm-att-cell"
                  to={athleteTarget(athlete)}
                  state={withBackNavigation({ athleteEmail: athlete.email, source: 'coach-day-report' }, back)}
                  aria-label={`${athlete.displayName} · ${t(STATE_LABEL[attendance])}${spoken ? ` · ${spoken}` : ''}`}
                  title={note ? `${athlete.displayName} · ${note}` : athlete.displayName}
                >
                  <span className="g-cm-att-ring" data-state={attendance}>
                    <GlassAvatar name={athlete.displayName} email={athlete.email} imageUrl={athlete.profileImageUrl || undefined} size="sm" />
                  </span>
                  <FitOneLine lines={2} className="g-cm-att-name" dir="auto">{firstName(athlete.displayName)}</FitOneLine>
                  {/* Computer (2026-11-23 redesign): a row per athlete — full name, the line, the status as a tag. */}
                  <FitOneLine className="g-cm-att-full" minPx={11} dir="auto">{athlete.displayName}</FitOneLine>
                  <span className="g-cm-att-tag" data-state={attendance} aria-hidden="true">{t(STATE_LABEL[attendance])}</span>
                  {/* The computer row adds what the phone's avatar cell has no room for: the workout not run, the day it was planned for. */}
                  <span className="g-cm-att-sub g-num" dir={note ? 'auto' : 'ltr'}>{line || ' '}{note ? <span className="g-cm-att-when">{line ? ' · ' : ''}{note}</span> : null}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="g-small g-muted m-0">{t('No athletes in the club yet')}</p>
      )}

      <ul className="g-cm-legend m-0 list-none p-0" aria-hidden="true">
        {LEGEND.map((key) => (
          <li key={key}><span className="g-cm-att-dot" data-state={key} />{t(STATE_LABEL[key])}</li>
        ))}
      </ul>
    </>
  );
}
