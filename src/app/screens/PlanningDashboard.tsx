import type { ComponentType } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ClipboardList, Dumbbell, Loader2, Users, UsersRound, Workflow } from 'lucide-react';
import { Link } from 'react-router';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import {
  getPlanningAthletes,
  getPlanningGroups,
  getPlannedWorkouts,
  getWorkoutTemplates,
  listCoachAssignments,
} from '../api/coach';
import { toApiError } from '../api/client';
import { getPlanningSession } from '../planning-session';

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

export function PlanningDashboard() {
  const { clubId } = getPlanningSession();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState('');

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

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Planning</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Club-scoped coach workflow hub for athletes, groups, workouts, and assignment distribution.
        </p>
        <p className="mt-1 text-xs text-zinc-500">Active club context: {clubId}</p>
      </div>

      <div className="app-content space-y-4 px-4">
        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-zinc-200">Planning Overview</h2>
            {loadingCounts ? (
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading counts
              </span>
            ) : null}
          </div>
          {countsError ? <p className="mt-2 text-xs text-amber-300">{countsError}</p> : null}
        </Card>

        <div className="grid grid-cols-1 gap-3">
          {cards.map((card) => {
            const Icon = card.icon;
            const hasCount = typeof card.count === 'number';

            return (
              <Link key={card.key} to={card.path}>
                <Card className="border-zinc-800 bg-zinc-900/60 p-4 transition-colors hover:border-zinc-700 hover:bg-zinc-900/80">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4 text-blue-400" />
                        <h3 className="text-sm font-semibold text-zinc-100">{card.title}</h3>
                      </div>
                      <p className="mt-2 text-xs text-zinc-400">{card.description}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-zinc-500">Count</p>
                      <p className="text-lg font-semibold text-zinc-100">{hasCount ? card.count : '-'}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-blue-300">Open {card.title}</p>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
