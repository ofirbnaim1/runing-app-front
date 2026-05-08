import { createBrowserRouter, Navigate } from "react-router";
import { Home } from "./screens/Home";
import { Workouts } from "./screens/Workouts";
import { WorkoutComparison } from "./screens/WorkoutComparison";
import { WorkoutDetails } from "./screens/WorkoutDetails";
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
import { Card } from "./components/ui/card";
import { Loader2 } from "lucide-react";
import { resolveAuthenticatedRoute, useSession } from "./session-provider";

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, garmin } = useSession();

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
    return <Navigate to="/welcome" replace />;
  }

  const target = resolveAuthenticatedRoute(garmin);
  if (target !== "/") {
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
}

function PublicEntryRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, garmin } = useSession();

  if (loading) {
    return <>{children}</>;
  }

  if (!authenticated) {
    return <>{children}</>;
  }

  return <Navigate to={resolveAuthenticatedRoute(garmin)} replace />;
}

function CoachRoute({ children }: { children: React.ReactNode }) {
  // Coach flows are intentionally local-first in Phase 1 and bypass Garmin gating.
  return <>{children}</>;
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
    path: "/workouts",
    element: <ProtectedRoute><Workouts /></ProtectedRoute>,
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
