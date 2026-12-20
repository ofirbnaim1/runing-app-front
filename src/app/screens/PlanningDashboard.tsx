import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { t } from '../i18n/i18n.ts';
import { getCoachDashboard } from '../api/coach';
import { fetchCoachMetricProposals, type MetricProposalDto } from '../api/athlete-metrics';
import { NEW_LIBRARY_WORKOUT_STATE } from '../components/planning/assign-athlete-link';
import { toApiError } from '../api/client';
import type { CoachDashboardResponse } from '../api/planning-contracts';
import { CoachTodayInbox } from '../components/coach/CoachTodayInbox';
import { RaceGoalSuggestions } from '../components/coach/race-forecast/RaceGoalSuggestions';
import { WeekProposalCard } from '../components/coach-board/WeekProposalCard';
import { ProposalNotesReportLead } from '../components/coach/proposal-review/ProposalNotesReport';
import { ProposalBuildRunLead } from '../components/coach/proposal-review/ProposalBuildRun';
import { DayReportPanel } from '../components/coach/DayReportPanel';
import { CoachQuickActions, CoachTodayActions } from '../components/coach/morning/CoachQuickActions';
import { TodayAttendanceGrid } from '../components/coach/morning/TodayAttendanceGrid';
import type { CoachDayReportResponse } from '../api/day-report-contracts';
import { fetchCoachConversationUnreadCount } from '../api/workout-threads';
import { fetchLatePayments, type LatePaymentItemDto } from '../api/payments';
import {
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { isEndpointUnavailable } from '../utils/coachGlass';
import type { MetricProposalDecision } from '../utils/athleteMetrics';
import { addDaysToKey } from '../utils/athleteWeek';
import { formatGreeting } from '../utils/coachMorning';
import { useSession } from '../session-provider';
import { CoachBirthdaysCard } from '../components/birthday/CoachBirthdaysCard';
import { AppUsageCard } from '../components/coach/usage/AppUsageCard';

type DashboardState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDashboardResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

const hubBack = () => ({ to: '/planning', label: t('Today') });

/**
 * Coach "Today": the greeting, then three surfaces with one look - today (who ran, the avatars), what needs
 * you (one grouped list: week proposal and race goals first, then the athlete rows by severity) and the
 * group's week. Phone: one column, today first. Desktop (1024px+): what needs you wide | today and week.
 * "?tab=day" is its own page: the full list of today's workouts with a back link; /planning/day redirects there.
 */
export function PlanningDashboard() {
  const [searchParams] = useSearchParams();
  const dayPage = searchParams.get('tab') === 'day';
  const [reloadKey, setReloadKey] = useState(0);
  const [dashboard, setDashboard] = useState<DashboardState>({ status: 'loading' });
  const [proposals, setProposals] = useState<MetricProposalDto[]>([]);
  const [proposalsError, setProposalsError] = useState(false);
  const [ranToday, setRanToday] = useState<{ done: number; total: number } | null>(null);
  // The inbox cards show the athletes' photos; the day report already carries them (signed URLs).
  const [photos, setPhotos] = useState<ReadonlyMap<string, string>>(() => new Map());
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

  // Late payments: one row per athlete in "Needs you". Coach-only data; a failure just leaves the rows out.
  const [latePayments, setLatePayments] = useState<LatePaymentItemDto[]>([]);
  const [paymentsKey, setPaymentsKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetchLatePayments()
      .then((result) => {
        if (!cancelled) setLatePayments(result.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setLatePayments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, paymentsKey]);
  const onPaymentsChanged = useCallback(() => setPaymentsKey((value) => value + 1), []);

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

  // The today card loads the day report once; the inbox's "all clear" line reads who ran from it.
  const onTodayReport = useCallback((report: CoachDayReportResponse | null) => {
    if (!report) return;
    setRanToday({ done: report.summary.completed + report.summary.partial, total: report.summary.athletesPlanned });
    setPhotos(new Map(report.athletes.filter((athlete) => athlete.profileImageUrl).map((athlete) => [athlete.athleteId, athlete.profileImageUrl as string])));
  }, []);

  const onProposalDecided = useCallback((decision: MetricProposalDecision) => {
    setProposals((current) => current.filter((item) => item.proposalId !== decision.proposal.proposalId));
  }, []);

  const data = dashboard.status === 'ready' ? dashboard.data : null;
  const draftsLink = data?.weekStart ? `/planning/assignments?week=${addDaysToKey(data.weekStart, 7)}` : undefined;

  const inbox = dashboard.status === 'loading' ? (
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
      draftsNextWeek={data.draftsNextWeek}
      draftsLink={draftsLink}
      ranToday={ranToday}
      canMarkHandled={data.isCurrentWeek !== false}
      back={hubBack()}
      lead={<><WeekProposalCard /><ProposalNotesReportLead /><ProposalBuildRunLead /><RaceGoalSuggestions embedded /></>}
      latePayments={latePayments}
      onPaymentsChanged={onPaymentsChanged}
      photos={photos}
    />
  ) : null;

  const topbar = (
    <ShellTopbarActions>
      <Link className="g-btn g-btn-accent g-btn-sm" to="/planning/templates" state={NEW_LIBRARY_WORKOUT_STATE}>{t('New workout')}</Link>
      <CoachQuickActions unread={unread} withNew={false} />
    </ShellTopbarActions>
  );

  if (dayPage) {
    return (
      <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-4 lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
        {topbar}
        <DayReportPanel />
      </div>
    );
  }

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-4 lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      {topbar}

      {/* On a desktop the top bar holds the actions; on a phone a chat icon and "+" sit beside the greeting. */}
      <PageHeader
        title={formatGreeting(now, authContext?.user?.firstName)}
        actions={<CoachTodayActions unread={unread} className="lg:hidden" />}
      />

      <CoachBirthdaysCard />

      {/* Phone: today, then what needs you. Desktop: what needs you on the wide start column, today beside it.
          The group's week card left the screen (owner 2026-12-20: not interesting). */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
          <TodayAttendanceGrid back={hubBack()} allLink="/planning?tab=day" onReport={onTodayReport} />
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {inbox}
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2">
          <AppUsageCard />
        </div>
      </div>
    </div>
  );
}
