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
import { Card } from "./components/ui/card";
import { Loader2 } from "lucide-react";
import { BottomNav } from "./components/BottomNav";
import { hasCoachWorkspace, isGlobalOwner, resolveAuthenticatedRoute, shouldUseOwnerDashboardAsDefault, useSession } from "./session-provider";
import { usePlanningAuth } from "./planning-auth-provider";

function AppShell({ children, showBottomNav = true }: { children: React.ReactNode; showBottomNav?: boolean }) {
  return (
    <>
      {children}
      {showBottomNav ? <BottomNav /> : null}
    </>
  );
}

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, garmin, authContext } = useSession();
  const location = useLocation();
  console.info('[owner-debug] current path', location.pathname);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
          <p className="text-sm text-zinc-300">Loading session...</p>
        </Card>
      </div>
    );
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
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
          <p className="text-sm text-zinc-300">Loading planning access context...</p>
        </Card>
      </div>
    );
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
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
          <p className="text-sm text-zinc-300">Loading owner access...</p>
        </Card>
      </div>
    );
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
