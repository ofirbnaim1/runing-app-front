import { createBrowserRouter, Navigate } from "react-router";
import { Home } from "./screens/Home";
import { Workouts } from "./screens/Workouts";
import { WorkoutComparison } from "./screens/WorkoutComparison";
import { WorkoutDetails } from "./screens/WorkoutDetails";
import { Coach } from "./screens/Coach";
import { WeeklyComparison } from "./screens/WeeklyComparison";
import { Welcome } from "./screens/Welcome";
import { Login } from "./screens/Login";
import { ConnectGarmin } from "./screens/ConnectGarmin";
import { GarminLoading } from "./screens/GarminLoading";
import { GarminSuccess } from "./screens/GarminSuccess";
import { GarminError } from "./screens/GarminError";
import { DevTools } from "./screens/DevTools";
import { isFrontendAuthenticated } from "./session";

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  return isFrontendAuthenticated() ? <>{children}</> : <Navigate to="/welcome" replace />;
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
    Component: Welcome,
  },
  {
    path: "/login",
    Component: Login,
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
    element: <ProtectedRoute><Coach /></ProtectedRoute>,
  },
]);
