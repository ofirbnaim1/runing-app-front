import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { getCoachDayReport } from '../api/coach';
import { toApiError } from '../api/client';
import type { CoachDayReportResponse } from '../api/day-report-contracts';
import { DayAthleteCard, type DayCardAction } from '../components/coach/DayAthleteCard';
import {
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  ProgressBar,
  Ring,
  StatusGlyph,
  ToneBadge,
} from '../components/glass';
import { getLocale, t } from '../i18n/i18n.ts';
import { withBackNavigation } from '../navigation/backNavigation';
import { getPlanningSession } from '../planning-session';
import { isEndpointUnavailable, toLocalIsoDay } from '../utils/coachGlass';
import {
  DAY_FILTER_LABELS,
  DAY_FILTERS,
  DAY_SORTS,
  buildDayPath,
  countDayFilters,
  describeDayHeadline,
  filterDayRows,
  formatDeviation,
  getCompletionPercent,
  getDayTitle,
  getDeviationTone,
  isDaySort,
  isEveningSummary,
  normalizeDayParam,
  shiftDay,
  sortDayRows,
  type DayFilter,
  type DaySort,
} from '../utils/dayReport';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDayReportResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

function formatFullDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date);
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

function CountStat({ label, value, tone }: { label: string; value: number; tone: 'good' | 'partial' | 'bad' | 'planned' }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="g-num text-xl font-semibold text-g-text" dir="ltr" style={{ textAlign: 'start' }}>{value}</span>
      <span className="g-small g-sub flex items-center gap-1.5">
        <StatusGlyph tone={tone} size={10} />
        {label}
      </span>
    </div>
  );
}

export function PlanningDay() {
  const navigate = useNavigate();
  const { clubId } = getPlanningSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayIso = useMemo(() => toLocalIsoDay(), []);
  const date = normalizeDayParam(searchParams.get('date'), todayIso);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<DayFilter>('all');
  const [groupId, setGroupId] = useState('');
  const [sort, setSort] = useState<DaySort>('status');
  const [now, setNow] = useState(() => new Date());

  // Re-read the clock each minute so the "day summary" framing flips at 19:00 without a reload.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    getCoachDayReport(date)
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data });
      })
      .catch((error) => {
        if (cancelled) return;
        setState(isEndpointUnavailable(error)
          ? { status: 'unavailable' }
          : { status: 'error', message: toApiError(error).message || t('Could not load the training day.') });
      });
    return () => {
      cancelled = true;
    };
  }, [date, reloadKey]);

  const goToDate = useCallback((next: string) => {
    setFilter('all');
    setSearchParams(next === todayIso ? {} : { date: next }, { replace: true });
  }, [setSearchParams, todayIso]);

  const data = state.status === 'ready' ? state.data : null;
  const isToday = date === todayIso;
  const evening = isEveningSummary(isToday, now);
  const rows = data?.athletes ?? [];
  const counts = useMemo(() => countDayFilters(rows, groupId), [rows, groupId]);
  const visible = useMemo(() => sortDayRows(filterDayRows(rows, filter, groupId), sort), [rows, filter, groupId, sort]);
  const summary = data?.summary;
  const completionPercent = summary ? getCompletionPercent(summary) : null;
  const here = buildDayPath(date, todayIso);

  const openAction = (action: DayCardAction) => {
    const back = { to: here, label: t('Training day') };
    const common = { clubId, athleteEmail: action.athlete.email, source: 'coach-day-report' };
    if (action.kind === 'run') {
      navigate(`/workout/${action.run.activityId}`, {
        state: withBackNavigation({ ...common, workoutTitle: action.run.name }, back),
      });
      return;
    }
    const { workout } = action;
    if (workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: withBackNavigation({ ...common, workoutTitle: workout.name, plannedWorkoutKey: null, comparisonAvailable: true }, back),
      });
      return;
    }
    navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
      state: withBackNavigation({
        ...common,
        preview: {
          id: workout.assignedWorkoutId,
          title: workout.name,
          date,
          status: 'scheduled',
          type: 'planned',
          distanceMeters: workout.plannedDistanceKm != null ? Math.round(workout.plannedDistanceKm * 1000) : null,
          durationSeconds: workout.plannedDurationSeconds,
          avgPace: null,
          avgHr: null,
          targetSummary: '',
          activityId: null,
          assignedWorkoutId: workout.assignedWorkoutId,
          plannedWorkoutKey: null,
          comparisonAvailable: false,
          source: '',
        },
      }, back),
    });
  };

  const athleteLink = (athleteId: string) => `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
  const plannedKm = summary?.plannedKm ?? 0;
  const deviationText = summary ? formatDeviation(summary.distanceDeviationPercent) : '';

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-4 lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <PageHeader
        eyebrow={isToday ? t('Today') : undefined}
        title={getDayTitle(evening)}
        subtitle={(
          <>
            {formatFullDay(date)}
            {data ? ` · ${describeDayHeadline(data.summary, data.isFuture)}` : ''}
          </>
        )}
        actions={(
          <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={`${t('Day')}: ${formatFullDay(date)}`}>
            <button type="button" className="g-icon-btn" aria-label={t('Previous day')} onClick={() => goToDate(shiftDay(date, -1))}>
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
            <button type="button" className="g-icon-btn" aria-label={t('Next day')} onClick={() => goToDate(shiftDay(date, 1))}>
              <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
            {!isToday ? (
              <button type="button" className="g-btn g-btn-sm" onClick={() => goToDate(todayIso)}>{t('Today')}</button>
            ) : null}
            <button
              type="button"
              className="g-icon-btn"
              aria-label={t('Refresh')}
              disabled={state.status === 'loading'}
              onClick={() => setReloadKey((value) => value + 1)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      />

      {state.status === 'loading' ? (
        <GlassLoadingState label={t('Loading the training day...')} />
      ) : state.status === 'unavailable' ? (
        <GlassEmptyState
          icon={<CalendarCheck className="h-5 w-5" />}
          title={t('The training day is not available yet')}
          description={t('The daily report will appear here once it is enabled for your club.')}
        />
      ) : state.status === 'error' ? (
        <GlassEmptyState
          title={t('Could not load the training day')}
          description={state.message}
          action={<button type="button" className="g-btn g-btn-sm" onClick={() => setReloadKey((value) => value + 1)}>{t('Try again')}</button>}
        />
      ) : data && summary ? (
        <>
          <GlassCard as="section" aria-labelledby="day-hero" className="flex min-w-0 flex-col gap-4">
            <h2 className="sr-only" id="day-hero">{t('Day totals')}</h2>
            <div className="flex min-w-0 items-center gap-4">
              <Ring
                value={summary.completed + summary.partial}
                max={Math.max(summary.athletesPlanned, 1)}
                size={104}
                strokeWidth={9}
                tone={summary.missed > 0 ? 'partial' : 'good'}
                label={<span dir="ltr">{summary.completed + summary.partial}/{summary.athletesPlanned}</span>}
                sub={completionPercent != null ? <span dir="ltr">{completionPercent}%</span> : undefined}
                ariaLabel={t('{done} of {planned} athletes did their workout', { done: summary.completed + summary.partial, planned: summary.athletesPlanned })}
              />
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-3">
                <CountStat label={t('Completed')} value={summary.completed} tone="good" />
                <CountStat label={t('Partial')} value={summary.partial} tone="partial" />
                <CountStat label={t('Missed')} value={summary.missed} tone="bad" />
                <CountStat label={t('Pending')} value={summary.pending} tone="planned" />
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-2 border-t border-g-hair-soft pt-3">
              <ProgressBar
                label={t('Team distance')}
                valueLabel={<span dir="ltr">{summary.actualKm.toFixed(1)} / {plannedKm.toFixed(1)} {t('km')}</span>}
                value={summary.actualKm}
                max={Math.max(plannedKm, summary.actualKm, 0.1)}
                tone="accent"
              />
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {deviationText ? (
                  <ToneBadge tone={getDeviationTone(summary.distanceDeviationPercent)}>
                    <span className="g-num" dir="ltr">{deviationText}</span> {t('vs plan on finished workouts')}
                  </ToneBadge>
                ) : null}
                {summary.avgComplianceScore != null ? (
                  <ToneBadge tone="neutral" plain>
                    {t('Avg compliance')} <span className="g-num" dir="ltr">{Math.round(summary.avgComplianceScore * 100)}%</span>
                  </ToneBadge>
                ) : null}
                {summary.unplannedRunCount > 0 ? (
                  <ToneBadge tone="neutral" plain>
                    {t('Unplanned runs')} <span className="g-num" dir="ltr">{summary.unplannedRunCount}</span>
                  </ToneBadge>
                ) : null}
              </div>
              <p className="g-small g-muted m-0">
                {t('Updated {time}', { time: formatClock(data.generatedAt) })}
                {summary.rest > 0 ? ` · ${t('{count} without a workout', { count: summary.rest })}` : ''}
              </p>
            </div>
          </GlassCard>

          {rows.length > 0 ? (
            <section className="flex min-w-0 flex-col gap-3" aria-label={t('Athletes')}>
              <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={t('Filter by status')}>
                {DAY_FILTERS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="g-chip min-h-11"
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {t(DAY_FILTER_LABELS[key])}
                    <span className="g-num" dir="ltr">{counts[key]}</span>
                  </button>
                ))}
              </div>

              <div className="grid min-w-0 grid-cols-2 gap-2">
                {data.groups.length > 0 ? (
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="g-small g-sub">{t('Group')}</span>
                    <select className="g-input h-11 min-w-0 text-base md:text-[13.5px]" value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                      <option value="">{t('All groups')}</option>
                      {data.groups.map((group) => (
                        <option key={group.groupId} value={group.groupId}>{group.name}</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className={`flex min-w-0 flex-col gap-1 ${data.groups.length > 0 ? '' : 'col-span-2'}`}>
                  <span className="g-small g-sub">{t('Sort')}</span>
                  <select
                    className="g-input h-11 min-w-0 text-base md:text-[13.5px]"
                    value={sort}
                    onChange={(event) => { if (isDaySort(event.target.value)) setSort(event.target.value); }}
                  >
                    {DAY_SORTS.map((option) => (
                      <option key={option.value} value={option.value}>{t(option.label)}</option>
                    ))}
                  </select>
                </label>
              </div>

              {visible.length === 0 ? (
                <GlassEmptyState
                  title={t('No athletes match this filter')}
                  action={<button type="button" className="g-btn g-btn-sm" onClick={() => { setFilter('all'); setGroupId(''); }}>{t('Show everyone')}</button>}
                />
              ) : (
                <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 lg:grid-cols-2 xl:grid-cols-3">
                  {visible.map((athlete) => (
                    <DayAthleteCard key={athlete.athleteId} athlete={athlete} athleteLink={athleteLink(athlete.athleteId)} onOpen={openAction} />
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <GlassEmptyState
              title={t('No athletes in the club yet')}
              description={t('Add athletes and schedule workouts to see their day here.')}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
