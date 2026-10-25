import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { t } from '../i18n/i18n.ts';
import { getCoachDashboard } from '../api/coach';
import { fetchCoachMetricProposals, type MetricProposalDto } from '../api/athlete-metrics';
import { NEW_LIBRARY_WORKOUT_STATE } from '../components/planning/assign-athlete-link';
import { toApiError } from '../api/client';
import type { CoachDashboardResponse } from '../api/planning-contracts';
import { CoachTodayInbox } from '../components/coach/CoachTodayInbox';
import { DayReportPanel } from '../components/coach/DayReportPanel';
import { CoachQuickActions } from '../components/coach/morning/CoachQuickActions';
import { PulseRow } from '../components/coach/morning/PulseRow';
import { TeamWeekCard } from '../components/coach/morning/TeamWeekCard';
import { TodayAttendanceGrid } from '../components/coach/morning/TodayAttendanceGrid';
import { UpcomingStrip } from '../components/coach/morning/UpcomingStrip';
import type { CoachDayReportResponse } from '../api/day-report-contracts';
import { fetchCoachConversationUnreadCount } from '../api/workout-threads';
import {
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  GlassSkeleton,
  PageHeader,
  SegmentedControl,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { isEndpointUnavailable, toLocalIsoDay } from '../utils/coachGlass';
import type { MetricProposalDecision } from '../utils/athleteMetrics';
import { addDaysToKey } from '../utils/athleteWeek';
import { formatGreeting, formatMorningDate, formatMorningSummary, type MorningGroups } from '../utils/coachMorning';
import { useSession } from '../session-provider';

type DashboardState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDashboardResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

type TodayTab = 'attention' | 'day';

const hubBack = () => ({ to: '/planning', label: t('Today') });

/**
 * Coach "Today" (morning A+): greeting with the date and what waits, quick actions, the team pulse, then
 * the inbox by severity (one card per athlete), today's avatar grid, the group's week and the next 7 days.
 * Phone: one column. Tablet (640px+): inbox | today, week, next. Desktop (1280px+): three columns.
 * The second tab (?tab=day) is the full list of today's workouts; /planning/day redirects there.
 */
export function PlanningDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TodayTab = searchParams.get('tab') === 'day' ? 'day' : 'attention';
  const [reloadKey, setReloadKey] = useState(0);
  const [dashboard, setDashboard] = useState<DashboardState>({ status: 'loading' });
  const [proposals, setProposals] = useState<MetricProposalDto[]>([]);
  const [proposalsError, setProposalsError] = useState(false);
  const [attentionCount, setAttentionCount] = useState<number | null>(null);
  const [dayCount, setDayCount] = useState<number | null>(null);
  const [groups, setGroups] = useState<MorningGroups | null>(null);
  const [ranToday, setRanToday] = useState<{ done: number; total: number } | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const { authContext } = useSession();
  const now = new Date();

  useEffect(() => {
    let cancelled = false;
    setDashboard({ status: 'loading' });
    // "Today" is always now: no weekStart, so the backend uses the athlete-local current week.
    getCoachDashboard()
      .then((data) => {
        if (!cancelled) setDashboard({ status: 'ready', data });
      })
      .catch((error) => {
        if (cancelled) return;
        setDashboard(isEndpointUnavailable(error)
          ? { status: 'unavailable' }
          : { status: 'error', message: toApiError(error).message || t('Could not load the team overview.') });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Metric and race proposals wait in the same list as the attention rows.
  useEffect(() => {
    let cancelled = false;
    setProposalsError(false);
    fetchCoachMetricProposals({ status: 'pending' })
      .then((result) => {
        if (!cancelled) setProposals(result.items ?? []);
      })
      .catch((error) => {
        if (cancelled) return;
        setProposals([]);
        setProposalsError(!isEndpointUnavailable(error));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // The unread badge of "Conversations"; without it the action still works.
  useEffect(() => {
    let cancelled = false;
    fetchCoachConversationUnreadCount()
      .then((result) => {
        if (!cancelled) setUnread(result.unreadConversations ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // The grid loads today's report once; the header and the tab count read it.
  const onTodayReport = useCallback((report: CoachDayReportResponse | null) => {
    if (!report) return;
    setRanToday({ done: report.summary.completed + report.summary.partial, total: report.summary.athletesPlanned });
    setDayCount(report.summary.workoutsPlanned);
  }, []);

  const onProposalDecided = useCallback((decision: MetricProposalDecision) => {
    setProposals((current) => current.filter((item) => item.proposalId !== decision.proposal.proposalId));
  }, []);

  const setTab = (next: TodayTab) => {
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next === 'day') params.set('tab', 'day');
      else params.delete('tab');
      return params;
    }, { replace: true });
  };

  const data = dashboard.status === 'ready' ? dashboard.data : null;
  const draftsLink = data?.weekStart ? `/planning/assignments?week=${addDaysToKey(data.weekStart, 7)}` : undefined;

  const withCount = (label: string, count: number | null) => (
    <>
      {label}
      {count != null ? <span className="g-num opacity-70" dir="ltr">{count}</span> : null}
    </>
  );

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-4 lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <ShellTopbarActions>
        <Link className="g-btn g-btn-accent g-btn-sm" to="/planning/templates" state={NEW_LIBRARY_WORKOUT_STATE}>{t('New workout')}</Link>
        <CoachQuickActions unread={unread} withNew={false} />
      </ShellTopbarActions>

      <PageHeader
        eyebrow={formatMorningDate(now)}
        title={formatGreeting(now, authContext?.user?.firstName)}
        subtitle={groups ? <span role="status">{formatMorningSummary(groups, ranToday)}</span> : null}
      />

      {/* On a desktop the top bar holds the actions. */}
      <CoachQuickActions unread={unread} className="lg:hidden" />

      {data?.pulse ? <PulseRow pulse={data.pulse} back={hubBack()} /> : null}

      <SegmentedControl<TodayTab>
        ariaLabel={t('Choose a view')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'attention', label: withCount(t('To handle'), attentionCount) },
          { value: 'day', label: withCount(t("Today's workouts"), dayCount) },
        ]}
      />

      {tab === 'day' ? (
        <GlassCard as="section" aria-label={t("Today's workouts")} className="min-w-0">
          <DayReportPanel onCountChange={setDayCount} onTodaySummary={setRanToday} />
        </GlassCard>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 sm:items-start xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            {dashboard.status === 'loading' ? (
              <GlassLoadingState label={t('Loading team overview...')} />
            ) : dashboard.status === 'unavailable' ? (
              <GlassEmptyState
                title={t('Team overview is not available yet')}
                description={t('Weekly team totals will appear here once the coach dashboard is enabled. Your planning tools below still work.')}
              />
            ) : dashboard.status === 'error' ? (
              <GlassEmptyState
                title={t('Could not load the team overview')}
                description={dashboard.message}
                action={<button type="button" className="g-btn g-btn-sm" onClick={() => setReloadKey((value) => value + 1)}>{t('Try again')}</button>}
              />
            ) : data ? (
              <CoachTodayInbox
                needsAttention={data.needsAttention}
                proposals={proposals}
                proposalsError={proposalsError}
                onProposalDecided={onProposalDecided}
                onCountChange={setAttentionCount}
                onGroupsChange={setGroups}
                draftsNextWeek={data.draftsNextWeek}
                draftsLink={draftsLink}
                ranToday={ranToday}
                canMarkHandled={data.isCurrentWeek !== false}
                back={hubBack()}
              />
            ) : null}
          </div>

          {/* Tablet: one column of today, week and next. Desktop: today | week and next. */}
          <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,4fr)_minmax(0,3fr)] xl:items-start">
            <TodayAttendanceGrid back={hubBack()} allLink="/planning?tab=day" onReport={onTodayReport} />
            <div className="flex min-w-0 flex-col gap-4">
              {data ? (
                <>
                  <TeamWeekCard data={data} />
                  <UpcomingStrip upcoming={data.upcoming} today={toLocalIsoDay(now)} />
                </>
              ) : dashboard.status === 'loading' ? (
                <>
                  <GlassSkeleton height={212} style={{ borderRadius: 'var(--g-card-radius)' }} />
                  <GlassSkeleton height={118} style={{ borderRadius: 'var(--g-card-radius)' }} />
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
