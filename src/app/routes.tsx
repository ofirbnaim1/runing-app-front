import { createBrowserRouter, Navigate, useLocation } from "react-router";
import { Home } from "./screens/Home";
import { Workouts } from "./screens/Workouts";
import { WorkoutComparison } from "./screens/WorkoutComparison";
import { WorkoutDetails } from "./screens/WorkoutDetails";
import { ScheduledWorkoutDetails } from "./screens/ScheduledWorkoutDetails";
import { Coach } from "./screens/Coach";
import { CoachAthletes } from "./screens/CoachAthletes";
import { PlanningDashboard } from "./screens/PlanningDashboard";
import { PlanningAthletes } from "./screens/PlanningAthletes";
import { PlanningGroups } from "./screens/PlanningGroups";
import { PlanningTemplates } from "./screens/PlanningTemplates";
import { PlanningPlannedWorkouts } from "./screens/PlanningPlannedWorkouts";
import { PlanningAssignments } from "./screens/PlanningAssignments";
import { PlanningAthleteView } from "./screens/PlanningAthleteView";
import { WeeklyComparison } from "./screens/WeeklyComparison";
import { Welcome } from "./screens/Welcome";
import { Login } from "./screens/Login";
import { ConnectGarmin } from "./screens/ConnectGarmin";
import { GarminLoading } from "./screens/GarminLoading";
import { GarminSuccess } from "./screens/GarminSuccess";
import { GarminError } from "./screens/GarminError";
import { DevTools } from "./screens/DevTools";
import { Profile } from "./screens/Profile";
import { Settings } from "./screens/Settings";
import { ChangePassword } from "./screens/ChangePassword";
import { ClubMembers } from "./screens/ClubMembers";
import { OwnerDashboard } from "./screens/OwnerDashboard";
import { TrainingCalendar } from "./screens/TrainingCalendar";
import { WorkoutComparisonTablePoc } from "./screens/WorkoutComparisonTablePoc";
import { WorkoutDetailsV2Poc } from "./screens/WorkoutDetailsV2Poc";
import { LoadingState } from "./components/LoadingState";
import { Card } from "./components/ui/card";
import { BottomNav } from "./components/BottomNav";
import { UserRoleHeader } from "./components/UserRoleHeader";
import { hasCoachWorkspace, isGlobalOwner, resolveAuthenticatedRoute, resolveCoachOwnerRoleLabel, shouldUseOwnerDashboardAsDefault, useSession } from "./session-provider";
import { usePlanningAuth } from "./planning-auth-provider";

function AppShell({ children, showBottomNav = true }: { children: React.ReactNode; showBottomNav?: boolean }) {
  const location = useLocation();
  const { authContext } = useSession();
  const roleLabel = resolveCoachOwnerRoleLabel(authContext, location.pathname);
  const headerName = authContext?.user?.fullName?.trim()
    || authContext?.user?.displayName?.trim()
    || authContext?.user?.email?.trim()
    || '';
  const headerEmail = authContext?.user?.email?.trim() || '';
  const headerImageUrl = authContext?.user?.profileImageUrl?.trim() || '';

  return (
    <div className={`app-shell ${showBottomNav ? 'app-shell-with-bottom-nav' : ''}`}>
      {roleLabel ? (
        <UserRoleHeader
          name={headerName}
          email={headerEmail}
          profileImageUrl={headerImageUrl}
          role={roleLabel}
        />
      ) : null}
      {children}
      {showBottomNav ? <BottomNav /> : null}
    </div>
  );
}

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, garmin, authContext } = useSession();
  const location = useLocation();
  console.info('[owner-debug] current path', location.pathname);

  if (loading) {
    return <LoadingState />;
  }

  if (!authenticated) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  if (authContext?.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  const target = resolveAuthenticatedRoute(authContext, garmin);
  if (target !== "/" && location.pathname !== '/change-password' && location.pathname !== target) {
    if (['/settings', '/profile'].includes(location.pathname)) {
      return <AppShell>{children}</AppShell>;
    }

    if (target === '/planning' && (location.pathname.startsWith('/workout/') || location.pathname.startsWith('/workouts/scheduled/'))) {
      return <AppShell>{children}</AppShell>;
    }

    if (target === '/calendar' && location.pathname !== '/') {
      return <AppShell>{children}</AppShell>;
    }

    return <Navigate to={target} replace />;
  }

  const isForcedPasswordChange = location.pathname === '/change-password' && Boolean(authContext?.mustChangePassword);

  return <AppShell showBottomNav={!isForcedPasswordChange}>{children}</AppShell>;
}

function PublicEntryRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, authContext, garmin } = useSession();

  if (loading) {
    return <>{children}</>;
  }

  if (!authenticated) {
    return <>{children}</>;
  }

  if (authContext?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  return <Navigate to={resolveAuthenticatedRoute(authContext, garmin)} replace />;
}

function CoachRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, error, canReadPlanning, context } = usePlanningAuth();
  const { authContext } = useSession();
  if (shouldUseOwnerDashboardAsDefault(authContext)) {
    console.info('[owner-debug] current path', '/coach');
    console.info('[owner-debug] redirect target', '/owner');
    return <Navigate to="/owner" replace />;
  }
  const role = (authContext?.role || '').trim().toLowerCase();
  const isCoachRole = role === 'owner' || role === 'admin' || role === 'coach';

  if (loading) {
    return <LoadingState />;
  }

  if (!authenticated) {
    if (!isCoachRole) {
      return <Navigate to="/" replace />;
    }
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <p className="text-sm text-zinc-300">
            {!canReadPlanning
              ? 'Your account does not have Planning access for this club.'
              : !context.clubId
                ? 'Your account is not assigned to a club. Contact support.'
                : 'Please sign in to load your club context.'}
          </p>
          {error ? <p className="text-xs text-red-300 mt-2">{error}</p> : null}
        </Card>
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}

function OwnerRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, authContext, garmin } = useSession();
  const location = useLocation();
  console.info('[owner-debug] current path', location.pathname);

  if (loading) {
    return <LoadingState />;
  }

  if (!authenticated) {
    return <Navigate to="/login" replace />;
  }

  if (authContext?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (!isGlobalOwner(authContext)) {
    console.info('[owner-debug] redirect target', resolveAuthenticatedRoute(authContext, garmin));
    return <Navigate to={resolveAuthenticatedRoute(authContext, garmin)} replace />;
  }

  console.info('[owner-debug] hasCoachWorkspace', hasCoachWorkspace(authContext));

  return <AppShell>{children}</AppShell>;
}

export const router = createBrowserRouter([
  // Dev tools (for testing)
  {
    path: "/dev",
    Component: DevTools,
  },
  {
    path: "/dev/workout-comparison-table-poc",
    element: import.meta.env.DEV ? <WorkoutComparisonTablePoc /> : <Navigate to="/" replace />,
  },
  {
    path: "/dev/workout-details-v2",
    element: import.meta.env.DEV ? <WorkoutDetailsV2Poc /> : <Navigate to="/" replace />,
  },
  // Auth flow routes
  {
    path: "/welcome",
    element: <PublicEntryRoute><Welcome /></PublicEntryRoute>,
  },
  {
    path: "/login",
    element: <PublicEntryRoute><Login /></PublicEntryRoute>,
  },
  {
    path: "/connect-garmin",
    Component: ConnectGarmin,
  },
  {
    path: "/garmin-loading",
    Component: GarminLoading,
  },
  {
    path: "/garmin-success",
    Component: GarminSuccess,
  },
  {
    path: "/garmin-error",
    Component: GarminError,
  },
  // Protected app routes
  {
    path: "/",
    element: <ProtectedRoute><Home /></ProtectedRoute>,
  },
  {
    path: "/dashboard",
    element: <ProtectedRoute><Home /></ProtectedRoute>,
  },
  {
    path: "/workouts",
    element: <ProtectedRoute><Workouts /></ProtectedRoute>,
  },
  {
    path: "/calendar",
    element: <ProtectedRoute><TrainingCalendar /></ProtectedRoute>,
  },
  {
    path: "/compare",
    element: <ProtectedRoute><WorkoutComparison /></ProtectedRoute>,
  },
  {
    path: "/weekly",
    element: <ProtectedRoute><WeeklyComparison /></ProtectedRoute>,
  },
  {
    path: "/workout/:id",
    element: <ProtectedRoute><WorkoutDetails /></ProtectedRoute>,
  },
  {
    path: "/workouts/scheduled/:assignedWorkoutId",
    element: <ProtectedRoute><ScheduledWorkoutDetails /></ProtectedRoute>,
  },
  {
    path: "/profile",
    element: <ProtectedRoute><Profile /></ProtectedRoute>,
  },
  {
    path: "/settings",
    element: <ProtectedRoute><Settings /></ProtectedRoute>,
  },
  {
    path: "/change-password",
    element: <ProtectedRoute><ChangePassword /></ProtectedRoute>,
  },
  {
    path: "/owner",
    element: <OwnerRoute><OwnerDashboard /></OwnerRoute>,
  },
  {
    path: "/coach",
    element: <CoachRoute><Coach /></CoachRoute>,
  },
  {
    path: "/coach/athletes",
    element: <CoachRoute><CoachAthletes /></CoachRoute>,
  },
  {
    path: "/planning",
    element: <CoachRoute><PlanningDashboard /></CoachRoute>,
  },
  {
    path: "/planning/athletes",
    element: <CoachRoute><PlanningAthletes /></CoachRoute>,
  },
  {
    path: "/planning/members",
    element: <CoachRoute><ClubMembers /></CoachRoute>,
  },
  {
    path: "/planning/groups",
    element: <CoachRoute><PlanningGroups /></CoachRoute>,
  },
  {
    path: "/planning/templates",
    element: <CoachRoute><PlanningTemplates /></CoachRoute>,
  },
  {
    path: "/planning/planned-workouts",
    element: <CoachRoute><PlanningPlannedWorkouts /></CoachRoute>,
  },
  {
    path: "/planning/assignments",
    element: <CoachRoute><PlanningAssignments /></CoachRoute>,
  },
  {
    path: "/planning/athlete-view",
    element: <CoachRoute><PlanningAthleteView /></CoachRoute>,
  },
]);
