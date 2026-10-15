import type { ComponentType } from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  Plus,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react';
import { Link } from 'react-router';
import {
  getCoachDashboard,
  getPlanningAthletes,
  getPlanningGroups,
  getPlannedWorkouts,
  getWorkoutTemplates,
  listCoachAssignments,
} from '../api/coach';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import type { CoachDashboardResponse } from '../api/planning-contracts';
import { WeekNavigator } from '../components/coach/WeekNavigator';
import {
  GlassAvatar,
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  Ring,
  StatusBadge,
  ToneBadge,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { PlanScoresInline } from '../components/PlanScores';
import { buildPlanScores } from '../utils/planScores';
import { getPlanningSession } from '../planning-session';
import { withBackNavigation } from '../navigation/backNavigation';
import {
  formatShortDay,
  formatWeekRange,
  getWeekStart,
  isEndpointUnavailable,
  toLocalIsoDay,
} from '../utils/coachGlass';
import {
  formatAttentionReason,
  getAttentionLink,
  getAttentionReasonInfo,
  sortByAttention,
  sortReasonsByUrgency,
} from '../utils/needsAttention';

type PlanningMetric = {
  key: string;
  title: string;
  description: string;
  path: string;
  icon: ComponentType<{ className?: string }>;
  count?: number;
};

const baseCards: Omit<PlanningMetric, 'count'>[] = [
  {
    key: 'members',
    title: 'Club Members',
    description: 'View owner, coaches, and athletes in one hierarchy.',
    path: '/planning/members',
    icon: Users,
  },
  {
    key: 'athletes',
    title: 'Athletes',
    description: 'Manage athlete profiles and training inputs.',
    path: '/planning/athletes',
    icon: Users,
  },
  {
    key: 'groups',
    title: 'Groups',
    description: 'Organize athletes into coach-managed groups.',
    path: '/planning/groups',
    icon: UsersRound,
  },
  {
    key: 'templates',
    title: 'Workout Library',
    description: 'Build reusable workouts for future planning.',
    path: '/planning/templates',
    icon: Dumbbell,
  },
  {
    key: 'plannedWorkouts',
    title: 'Planned Workouts',
    description: 'Prepare workouts for future distribution.',
    path: '/planning/planned-workouts',
    icon: ClipboardList,
  },
  {
    key: 'assignments',
    title: 'Scheduled Workouts',
    description: 'Schedule planned workouts and track status changes.',
    path: '/planning/assignments',
    icon: Workflow,
  },
  {
    key: 'athleteView',
    title: 'Athlete Planned View',
    description: 'Review assigned planned workouts by athlete.',
    path: '/planning/athlete-view',
    icon: CalendarDays,
  },
];

const QUICK_ACTIONS = [
  { key: 'new', label: 'New workout', path: '/planning/planned-workouts', icon: Plus, accent: true },
  { key: 'library', label: 'Library', path: '/planning/templates', icon: Dumbbell, accent: false },
  { key: 'scheduled', label: 'Scheduled', path: '/planning/assignments', icon: CalendarDays, accent: false },
  { key: 'groups', label: 'Groups', path: '/planning/groups', icon: UsersRound, accent: false },
] as const;

type DashboardState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDashboardResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

const HUB_BACK = { to: '/planning', label: 'Planning' };

function athleteViewLink(athleteId: string) {
  return `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
}

function DeviceRing({ label, value, total, tone }: { label: string; value: number; total: number; tone: 'actual' | 'partial' | 'missed' }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <Ring value={value} max={Math.max(total, 1)} size={64} strokeWidth={6} tone={tone} label={String(value)} ariaLabel={`${value} of ${total} athletes ${label}`} />
      <span className="g-small g-sub">{label}</span>
    </div>
  );
}

export function PlanningDashboard() {
  const { clubId } = getPlanningSession();
  const currentWeekStart = useMemo(() => getWeekStart(toLocalIsoDay()), []);
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [reloadKey, setReloadKey] = useState(0);
  const [dashboard, setDashboard] = useState<DashboardState>({ status: 'loading' });
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setDashboard({ status: 'loading' });
    // The current week is requested without weekStart so the backend uses the athlete-local week.
    getCoachDashboard(weekStart === currentWeekStart ? undefined : weekStart)
      .then((data) => {
        if (!cancelled) setDashboard({ status: 'ready', data });
      })
      .catch((error) => {
        if (cancelled) return;
        setDashboard(isEndpointUnavailable(error)
          ? { status: 'unavailable' }
          : { status: 'error', message: toApiError(error).message || 'Could not load the team overview.' });
      });
    return () => {
      cancelled = true;
    };
  }, [currentWeekStart, weekStart, reloadKey]);

  useEffect(() => {
    let cancelled = false;

    const loadCounts = async () => {
      setLoadingCounts(true);
      setCountsError('');

      const [athletes, groups, templates, plannedWorkouts, assignments] = await Promise.allSettled([
        getPlanningAthletes(clubId),
        getPlanningGroups(clubId),
        getWorkoutTemplates(clubId),
        getPlannedWorkouts(clubId),
        listCoachAssignments({ clubId }),
      ]);

      if (cancelled) {
        return;
      }

      const nextCounts: Record<string, number> = {};
      let hasError = false;

      if (athletes.status === 'fulfilled') nextCounts.athletes = athletes.value.items.length;
      else hasError = true;

      if (groups.status === 'fulfilled') nextCounts.groups = groups.value.items.length;
      else hasError = true;

      if (templates.status === 'fulfilled') nextCounts.templates = templates.value.items.length;
      else hasError = true;

      if (plannedWorkouts.status === 'fulfilled') nextCounts.plannedWorkouts = plannedWorkouts.value.items.length;
      else hasError = true;

      if (assignments.status === 'fulfilled') nextCounts.assignments = assignments.value.items.length;
      else hasError = true;

      setCounts(nextCounts);
      if (hasError) {
        setCountsError('Some dashboard counts are temporarily unavailable.');
      }
      setLoadingCounts(false);
    };

    void loadCounts().catch((error) => {
      if (cancelled) {
        return;
      }

      setCountsError(toApiError(error).message || 'Could not load planning counts.');
      setLoadingCounts(false);
    });

    return () => {
      cancelled = true;
    };
  }, [clubId]);

  const cards = useMemo<PlanningMetric[]>(
    () =>
      baseCards.map((card) => ({
        ...card,
        count: counts[card.key],
      })),
    [counts],
  );

  const data = dashboard.status === 'ready' ? dashboard.data : null;
  // Team adherence (done of due) and execution (how well the done runs hit their targets), never blended.
  const teamScores = buildPlanScores({
    doneCount: data?.doneCount,
    dueCount: data?.dueCount,
    missedCount: data?.missedCount,
    adherenceRate: data?.teamAdherence,
    executionScore: data?.teamCompliance,
  });
  const devices = data?.devices;
  const deviceTotal = (devices?.connected ?? 0) + (devices?.needsReconnect ?? 0) + (devices?.notConnected ?? 0);
  const showDevices = Boolean(devices) && deviceTotal > 0;
  // Most urgent reason first (a workout that never reached Garmin before everything else), then most reasons.
  const needsAttention = sortByAttention(data?.needsAttention ?? [], (item) => item.reasons, (item) => item.displayName?.trim() || '');
  const upcomingDays = (data?.upcoming ?? []).filter((day) => Array.isArray(day.items));
  const upcomingCount = upcomingDays.reduce((sum, day) => sum + day.items.length, 0);
  const subtitle = [
    `Week of ${formatWeekRange(weekStart)}`,
    typeof data?.athleteCount === 'number' ? `${data.athleteCount} ${data.athleteCount === 1 ? 'athlete' : 'athletes'}` : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-4 lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <ShellTopbarActions>
        <Link className="g-btn g-btn-accent g-btn-sm" to="/planning/planned-workouts">New workout</Link>
      </ShellTopbarActions>

      <PageHeader
        title="Coach Planning Hub"
        subtitle={subtitle}
        actions={<WeekNavigator label="Team week" weekStart={weekStart} currentWeekStart={currentWeekStart} onChange={setWeekStart} />}
      />

      {dashboard.status === 'loading' ? (
        <GlassLoadingState label="Loading team overview..." />
      ) : dashboard.status === 'unavailable' ? (
        <GlassEmptyState
          title="Team overview is not available yet"
          description="Weekly team totals will appear here once the coach dashboard is enabled. Your planning tools below still work."
        />
      ) : dashboard.status === 'error' ? (
        <GlassEmptyState
          title="Could not load the team overview"
          description={dashboard.message}
          action={<button type="button" className="g-btn g-btn-sm" onClick={() => setReloadKey((value) => value + 1)}>Try again</button>}
        />
      ) : data ? (
        <>
          <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <GlassCard as="section" aria-labelledby="hub-plan" className="flex min-w-0 flex-col gap-3">
              <h2 className="g-label m-0" id="hub-plan">Team plan</h2>
              {teamScores.adherence || teamScores.execution ? (
                <div className="flex min-w-0 flex-col items-center gap-3 xl:flex-row xl:gap-5">
                  {teamScores.adherence ? (
                    <Ring
                      value={teamScores.adherence.percent}
                      size={104}
                      strokeWidth={9}
                      label={`${teamScores.adherence.percent}%`}
                      sub="done"
                      ariaLabel={`Team: ${teamScores.adherence.ariaLabel}`}
                    />
                  ) : null}
                  <PlanScoresInline scores={teamScores} className="justify-center xl:flex-col xl:items-start" />
                </div>
              ) : (
                <p className="g-small g-muted m-0">Nothing due yet this week.</p>
              )}
            </GlassCard>

            <GlassCard as="section" aria-labelledby="hub-week" className="flex min-w-0 flex-col gap-2">
              <h2 className="g-label m-0" id="hub-week">{data.isCurrentWeek === false ? 'That week' : 'This week'}</h2>
              <span className="g-mid g-num">
                {data.plannedCount ?? 0}
                <span className="g-unit"> planned</span>
              </span>
              <ul className="g-small m-0 flex list-none flex-col gap-1 p-0">
                <li className="g-sub"><span className="g-num text-g-text">{data.doneCount ?? 0}</span> done</li>
                <li className="text-partial"><span className="g-num">{data.partialCount ?? 0}</span> partial</li>
                <li className="text-missed"><span className="g-num">{data.missedCount ?? 0}</span> missed</li>
                <li className="g-sub"><span className="g-num">{data.upcomingCount ?? 0}</span> still planned</li>
                {typeof data.distanceKm === 'number' ? (
                  <li className="g-sub"><span className="g-num">{data.distanceKm.toFixed(1)}</span> km run</li>
                ) : null}
              </ul>
            </GlassCard>

            {showDevices && devices ? (
              <GlassCard as="section" aria-labelledby="hub-devices" className="col-span-2 flex min-w-0 flex-col gap-3 lg:col-span-1">
                <h2 className="g-label m-0" id="hub-devices">Devices synced</h2>
                <div className="grid grid-cols-3 gap-2">
                  <DeviceRing label="connected" value={devices.connected ?? 0} total={deviceTotal} tone="actual" />
                  <DeviceRing label="reconnect" value={devices.needsReconnect ?? 0} total={deviceTotal} tone="partial" />
                  <DeviceRing label="not linked" value={devices.notConnected ?? 0} total={deviceTotal} tone="missed" />
                </div>
              </GlassCard>
            ) : null}

            <GlassCard as="section" aria-labelledby="hub-actions" className={`col-span-2 flex min-w-0 flex-col gap-3 ${showDevices ? 'lg:col-span-1' : 'lg:col-span-2'}`}>
              <h2 className="g-label m-0" id="hub-actions">Quick actions</h2>
              <div className="grid grid-cols-4 gap-2">
                {QUICK_ACTIONS.map((action) => {
                  const Icon = action.icon;
                  return (
                    <Link key={action.key} to={action.path} className="flex min-h-11 min-w-0 flex-col items-center gap-2 rounded-g-md p-1 text-center no-underline">
                      <span className={`g-icon-btn ${action.accent ? 'g-btn-accent' : ''}`} aria-hidden="true">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="g-small break-words text-g-text">{action.label}</span>
                    </Link>
                  );
                })}
              </div>
            </GlassCard>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
            <GlassCard as="section" aria-labelledby="hub-attention" className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <h2 className="g-label m-0" id="hub-attention">Needs attention</h2>
                {needsAttention.length > 0 ? <ToneBadge tone="missed">{needsAttention.length}</ToneBadge> : null}
                <Link className="g-link g-small ml-auto" to="/planning/athletes">All athletes</Link>
              </div>
              {needsAttention.length === 0 ? (
                <p className="g-small g-muted m-0 py-3">Nobody needs attention this week.</p>
              ) : (
                <ul className="g-list m-0 list-none p-0">
                  {needsAttention.map((item) => {
                    const name = item.displayName?.trim() || 'Athlete';
                    const [primary, ...others] = sortReasonsByUrgency(item.reasons);
                    const info = primary ? getAttentionReasonInfo(primary) : null;
                    const link = getAttentionLink(primary, item.athleteId);
                    return (
                      <li key={item.athleteId} className="flex min-w-0 items-center gap-3">
                        <GlassAvatar name={name} size="sm" />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="truncate text-sm text-g-text">{name}</span>
                          {info ? (
                            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <ToneBadge tone={info.tone} className="max-w-full whitespace-normal text-left">{formatAttentionReason(primary, item)}</ToneBadge>
                              {others.length > 0 ? (
                                <span className="g-small g-muted">{others.map((reason) => formatAttentionReason(reason, item)).join(' · ')}</span>
                              ) : null}
                            </span>
                          ) : null}
                          {info ? <span className="g-small text-g-accent">{info.action}</span> : null}
                        </div>
                        <Link
                          className="g-btn shrink-0"
                          to={link.to}
                          state={withBackNavigation({}, HUB_BACK)}
                          aria-label={`${link.label} ${name}${info ? `: ${info.action.toLowerCase()}` : ''}`}
                        >
                          {link.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </GlassCard>

            <GlassCard as="section" aria-labelledby="hub-upcoming" className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <h2 className="g-label m-0" id="hub-upcoming">Upcoming · next 3 days</h2>
                <Link className="g-link g-small" to="/planning/assignments">Scheduled</Link>
              </div>
              {upcomingCount === 0 ? (
                <p className="g-small g-muted m-0 py-3">No workouts scheduled for the next 3 days.</p>
              ) : (
                <ul className="g-list m-0 list-none p-0">
                  {upcomingDays.flatMap((day) => day.items.map((item) => {
                    const status = readExecutionStatus(item);
                    return (
                      <li key={item.assignedWorkoutId} className="flex min-w-0 items-center gap-3">
                        <span className="g-small g-sub w-14 shrink-0">{formatShortDay(item.scheduledDate || day.date)}</span>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm text-g-text">{item.name}</span>
                          <Link
                            className="g-small g-muted truncate no-underline hover:underline"
                            to={athleteViewLink(item.athleteId)}
                            state={withBackNavigation({}, HUB_BACK)}
                          >
                            {item.athleteName?.trim() || 'Athlete'}
                            {typeof item.plannedDistanceKm === 'number' ? ` · ${item.plannedDistanceKm.toFixed(1)} km` : ''}
                          </Link>
                        </div>
                        {status ? <StatusBadge status={status} className="shrink-0" /> : null}
                      </li>
                    );
                  }))}
                </ul>
              )}
            </GlassCard>
          </div>
        </>
      ) : null}

      <section aria-labelledby="hub-tools" className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2 className="g-label m-0" id="hub-tools">Planning tools</h2>
          {loadingCounts ? <GlassLoadingState variant="inline" label="Loading counts..." /> : null}
        </div>
        {countsError ? <p className="g-small g-warn m-0">{countsError}</p> : null}
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;
            const hasCount = typeof card.count === 'number';

            return (
              <Link
                key={card.key}
                to={card.path}
                className="min-w-0 no-underline"
                state={card.key === 'athleteView'
                  ? withBackNavigation({}, { to: '/planning', label: 'Planning' })
                  : undefined}
              >
                <GlassCard padding="sm" className="flex h-full min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                      <h3 className="g-h3 m-0 truncate">{card.title}</h3>
                    </div>
                    <p className="g-small g-muted m-0 mt-1.5">{card.description}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="g-num text-lg text-g-text">{hasCount ? card.count : '-'}</span>
                    <ChevronRight className="h-4 w-4 text-g-muted rtl:rotate-180" aria-hidden="true" />
                  </div>
                </GlassCard>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
