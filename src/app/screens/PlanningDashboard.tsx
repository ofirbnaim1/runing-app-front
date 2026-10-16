import type { ComponentType } from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  Dumbbell,
  Plus,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react';
import { Link } from 'react-router';
import { t, tk, tn } from '../i18n/i18n.ts';
import { getCoachDashboard, getCoachPlanningSummary } from '../api/coach';
import { NEW_LIBRARY_WORKOUT_STATE } from '../components/planning/assign-athlete-link';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import type { CoachDashboardResponse } from '../api/planning-contracts';
import { CoachTodayInbox } from '../components/coach/CoachTodayInbox';
import { WeekNavigator } from '../components/coach/WeekNavigator';
import {
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  Ring,
  StatusBadge,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { PlanScoresInline } from '../components/PlanScores';
import { buildPlanScores, doneWord } from '../utils/planScores';
import { getPlanningSession } from '../planning-session';
import { withBackNavigation } from '../navigation/backNavigation';
import {
  formatShortDay,
  formatWeekRange,
  getWeekStart,
  isEndpointUnavailable,
  toLocalIsoDay,
} from '../utils/coachGlass';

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
    title: tk('Club Members'),
    description: tk('View owner, coaches, and athletes in one hierarchy.'),
    path: '/planning/members',
    icon: Users,
  },
  {
    key: 'athletes',
    title: tk('Athletes'),
    description: tk('Manage athlete profiles and training inputs.'),
    path: '/planning/athletes',
    icon: Users,
  },
  {
    key: 'groups',
    title: tk('Groups'),
    description: tk('Organize athletes into coach-managed groups.'),
    path: '/planning/groups',
    icon: UsersRound,
  },
  {
    key: 'templates',
    title: tk('Workout Library'),
    description: tk('Build workouts once and schedule them for anyone.'),
    path: '/planning/templates',
    icon: Dumbbell,
  },
  {
    key: 'assignments',
    title: tk('Scheduled Workouts'),
    description: tk('The count is this week. Move workouts and copy weeks.'),
    path: '/planning/assignments',
    icon: Workflow,
  },
  {
    key: 'athleteView',
    title: tk('Athlete Workouts'),
    description: tk('Scheduled and completed workouts, athlete by athlete.'),
    path: '/planning/athlete-view',
    icon: CalendarDays,
  },
];

/** `title`/`description` are English keys: render with t(). */
// "New workout" opens the Library builder. The old planned-workout list is not a coach
// destination any more (its route stays for old links).
const QUICK_ACTIONS = [
  { key: 'new', label: tk('New workout'), path: '/planning/templates', state: NEW_LIBRARY_WORKOUT_STATE, icon: Plus, accent: true },
  { key: 'library', label: tk('Library'), path: '/planning/templates', state: undefined, icon: Dumbbell, accent: false },
  { key: 'scheduled', label: tk('Scheduled'), path: '/planning/assignments', state: undefined, icon: CalendarDays, accent: false },
  { key: 'groups', label: tk('Groups'), path: '/planning/groups', state: undefined, icon: UsersRound, accent: false },
] as const;

type DashboardState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDashboardResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

const hubBack = () => ({ to: '/planning', label: t('Planning') });

function athleteViewLink(athleteId: string) {
  return `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
}

function DeviceRing({ label, value, total, tone }: { label: string; value: number; total: number; tone: 'actual' | 'partial' | 'missed' }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <Ring value={value} max={Math.max(total, 1)} size={64} strokeWidth={6} tone={tone} label={String(value)} ariaLabel={t('{value} of {total} athletes {label}', { value, total, label })} />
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
          : { status: 'error', message: toApiError(error).message || t('Could not load the team overview.') });
      });
    return () => {
      cancelled = true;
    };
  }, [currentWeekStart, weekStart, reloadKey]);

  // One small request for the card counts (it used to download four full lists just to count them).
  useEffect(() => {
    let cancelled = false;
    setLoadingCounts(true);
    setCountsError('');
    getCoachPlanningSummary()
      .then((summary) => {
        if (cancelled) return;
        setCounts({
          athletes: summary.athletes,
          groups: summary.groups,
          templates: summary.templates,
          assignments: summary.scheduledThisWeek,
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setCounts({});
        setCountsError(isEndpointUnavailable(error)
          ? t('Counts are not available yet.')
          : toApiError(error).message || t('Some dashboard counts are temporarily unavailable.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingCounts(false);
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
  const upcomingDays = (data?.upcoming ?? []).filter((day) => Array.isArray(day.items));
  const upcomingCount = upcomingDays.reduce((sum, day) => sum + day.items.length, 0);
  const subtitle = [
    t('Week of {range}', { range: formatWeekRange(weekStart) }),
    typeof data?.athleteCount === 'number' ? tn(data.athleteCount, '{count} athlete', '{count} athletes') : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-4 lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <ShellTopbarActions>
        <Link className="g-btn g-btn-accent g-btn-sm" to="/planning/templates" state={NEW_LIBRARY_WORKOUT_STATE}>{t('New workout')}</Link>
      </ShellTopbarActions>

      <PageHeader
        title={t('Today')}
        subtitle={subtitle}
        actions={<WeekNavigator label={t('Team week')} weekStart={weekStart} currentWeekStart={currentWeekStart} onChange={setWeekStart} />}
      />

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
        <>
          {/* "Who needs me today" first: the inbox, with what is coming up next to it. */}
          <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-4">
            <CoachTodayInbox
              needsAttention={data.needsAttention}
              upcoming={data.upcoming}
              canMarkHandled={data.isCurrentWeek !== false}
              back={hubBack()}
            />

            <GlassCard as="section" aria-labelledby="hub-upcoming" className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <h2 className="g-label m-0" id="hub-upcoming">{t('Upcoming · next 3 days')}</h2>
                <Link className="g-link g-small" to="/planning/assignments">{t('Scheduled')}</Link>
              </div>
              {upcomingCount === 0 ? (
                <p className="g-small g-muted m-0 py-3">{t('No workouts scheduled for the next 3 days.')}</p>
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
                            state={withBackNavigation({}, hubBack())}
                          >
                            {item.athleteName?.trim() || t('Athlete')}
                            {typeof item.plannedDistanceKm === 'number' ? ` · ${item.plannedDistanceKm.toFixed(1)} ${t('km')}` : ''}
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

          <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <GlassCard as="section" aria-labelledby="hub-plan" className="flex min-w-0 flex-col gap-3">
              <h2 className="g-label m-0" id="hub-plan">{t('Team plan')}</h2>
              {teamScores.adherence || teamScores.execution ? (
                <div className="flex min-w-0 flex-col items-center gap-3 xl:flex-row xl:gap-5">
                  {teamScores.adherence ? (
                    <Ring
                      value={teamScores.adherence.percent}
                      size={104}
                      strokeWidth={9}
                      label={`${teamScores.adherence.percent}%`}
                      sub={doneWord(2)}
                      ariaLabel={t('Team: {label}', { label: teamScores.adherence.ariaLabel })}
                    />
                  ) : null}
                  <PlanScoresInline scores={teamScores} className="justify-center xl:flex-col xl:items-start" />
                </div>
              ) : (
                <p className="g-small g-muted m-0">{t('Nothing due yet this week.')}</p>
              )}
            </GlassCard>

            <GlassCard as="section" aria-labelledby="hub-week" className="flex min-w-0 flex-col gap-2">
              <h2 className="g-label m-0" id="hub-week">{data.isCurrentWeek === false ? t('That week') : t('This week')}</h2>
              <span className="g-mid g-num">
                {data.plannedCount ?? 0}
                <span className="g-unit"> {t('planned')}</span>
              </span>
              <ul className="g-small m-0 flex list-none flex-col gap-1 p-0">
                <li className="g-sub"><span className="g-num text-g-text">{data.doneCount ?? 0}</span> {doneWord(data.doneCount ?? 0)}</li>
                <li className="text-partial"><span className="g-num">{data.partialCount ?? 0}</span> {t('partial')}</li>
                <li className="text-missed"><span className="g-num">{data.missedCount ?? 0}</span> {t('missed')}</li>
                <li className="g-sub"><span className="g-num">{data.upcomingCount ?? 0}</span> {t('still planned')}</li>
                {typeof data.distanceKm === 'number' ? (
                  <li className="g-sub"><span className="g-num">{data.distanceKm.toFixed(1)}</span> {t('km run')}</li>
                ) : null}
              </ul>
            </GlassCard>

            {showDevices && devices ? (
              <GlassCard as="section" aria-labelledby="hub-devices" className="col-span-2 flex min-w-0 flex-col gap-3 lg:col-span-1">
                <h2 className="g-label m-0" id="hub-devices">{t('Devices synced')}</h2>
                <div className="grid grid-cols-3 gap-2">
                  <DeviceRing label={t('connected')} value={devices.connected ?? 0} total={deviceTotal} tone="actual" />
                  <DeviceRing label={t('reconnect')} value={devices.needsReconnect ?? 0} total={deviceTotal} tone="partial" />
                  <DeviceRing label={t('not linked')} value={devices.notConnected ?? 0} total={deviceTotal} tone="missed" />
                </div>
              </GlassCard>
            ) : null}

            <GlassCard as="section" aria-labelledby="hub-actions" className={`col-span-2 flex min-w-0 flex-col gap-3 ${showDevices ? 'lg:col-span-1' : 'lg:col-span-2'}`}>
              <h2 className="g-label m-0" id="hub-actions">{t('Quick actions')}</h2>
              <div className="grid grid-cols-4 gap-2">
                {QUICK_ACTIONS.map((action) => {
                  const Icon = action.icon;
                  return (
                    <Link key={action.key} to={action.path} state={action.state} className="flex min-h-11 min-w-0 flex-col items-center gap-2 rounded-g-md p-1 text-center no-underline">
                      <span className={`g-icon-btn ${action.accent ? 'g-btn-accent' : ''}`} aria-hidden="true">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="g-small break-words text-g-text">{t(action.label)}</span>
                    </Link>
                  );
                })}
              </div>
            </GlassCard>
          </div>
        </>
      ) : null}

      <section aria-labelledby="hub-tools" className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2 className="g-label m-0" id="hub-tools">{t('Planning tools')}</h2>
          {loadingCounts ? <GlassLoadingState variant="inline" label={t('Loading counts...')} /> : null}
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
                  ? withBackNavigation({}, hubBack())
                  : undefined}
              >
                <GlassCard padding="sm" className="flex h-full min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                      <h3 className="g-h3 m-0 truncate">{t(card.title)}</h3>
                    </div>
                    <p className="g-small g-muted m-0 mt-1.5">{t(card.description)}</p>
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
