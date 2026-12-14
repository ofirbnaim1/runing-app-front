import { lazy, Suspense, useEffect, useState } from "react";
import { createBrowserRouter, Link, Navigate, Outlet, ScrollRestoration, useLocation, type ScrollRestorationProps } from "react-router";
import { ProposalRedirect } from "./navigation/ProposalRedirect";
import { NotificationsPrompt } from "./components/me/NotificationsPrompt";
import { lazyScreen } from "./navigation/lazyScreen";
import { prefetchScreens, preloadScreen, screenChunks, screenForPath, screensForRole } from "./navigation/routeChunks.ts";
import { ONBOARDING_PATH } from "./utils/onboarding.ts";
import { INTAKE_PATH } from "./utils/intake.ts";
import { PAST_RUNS_PATH } from "./utils/historyImport";
import { LoadingState } from "./components/LoadingState";
import { PageViewReporter } from "./components/PageViewReporter";
import { GlassEmptyState } from "./components/glass";
import { ScreenError } from "./components/ScreenError";
import { describeCoachAccessProblem } from "./navigation/coachAccessCopy.ts";
import { BottomNav } from "./components/BottomNav";
import { UserRoleHeader } from "./components/UserRoleHeader";
import { useAthleteUnreadMessages } from "./components/shell/useAthleteUnreadMessages";
import { useCoachUnreadConversations } from "./components/shell/useCoachUnreadConversations";
import { SideRail } from "./components/shell/SideRail";
import { ShellTopbarSlotProvider } from "./components/shell/ShellSlots";
import { normalizeNavRole } from "./navigation/primaryNavigation.ts";
import { loginRedirectState } from "./navigation/postLoginRedirect.ts";
import { NavigationMemory } from "./navigation/NavigationMemory";
import { LegacyRedirect } from "./navigation/LegacyRedirect";
import { useShellScroll } from "./navigation/pageScroll.ts";
import { ME_PATH, wiredLegacyRoutes } from "./navigation/legacyRoutes.ts";
import { isGlobalOwner, resolveAuthenticatedRoute, resolveCoachOwnerRoleLabel, shouldUseOwnerDashboardAsDefault, useSession } from "./session-provider";
import { usePlanningAuth } from "./planning-auth-provider";
import { COACH_HEALTH_DECLARATIONS_PATH, HEALTH_DECLARATION_PATH, isOnForcedScreen, resolveGateRedirect } from "./utils/healthDeclaration.ts";

// Screens load on demand (navigation/routeChunks.ts); the guards and the shell below stay in the app chunk.
const Home = lazyScreen(screenChunks.home, "Home");
const TrainingCalendar = lazyScreen(screenChunks.trainingCalendar, "TrainingCalendar");
const Workouts = lazyScreen(screenChunks.workouts, "Workouts");
const WorkoutComparison = lazyScreen(screenChunks.workoutComparison, "WorkoutComparison");
const WorkoutDetails = lazyScreen(screenChunks.workoutDetails, "WorkoutDetails");
const ScheduledWorkoutDetails = lazyScreen(screenChunks.scheduledWorkoutDetails, "ScheduledWorkoutDetails");
const Progress = lazyScreen(screenChunks.progress, "Progress");
const Messages = lazyScreen(screenChunks.messages, "Messages");
const Me = lazyScreen(screenChunks.me, "Me");
const ChangePassword = lazyScreen(screenChunks.changePassword, "ChangePassword");
const HealthDeclaration = lazyScreen(screenChunks.healthDeclaration, "HealthDeclaration");
const Onboarding = lazyScreen(screenChunks.onboarding, "Onboarding");
const Intake = lazyScreen(screenChunks.intake, "Intake");
const Strength = lazyScreen(screenChunks.strength, "Strength");
const StrengthWorkoutScreen = lazyScreen(screenChunks.strengthWorkout, "StrengthWorkoutScreen");
const Tips = lazyScreen(screenChunks.tips, "Tips");
const More = lazyScreen(screenChunks.more, "More");
const PastRuns = lazyScreen(screenChunks.pastRuns, "PastRuns");
const PlanningDashboard = lazyScreen(screenChunks.planningDashboard, "PlanningDashboard");
const PlanningConversations = lazyScreen(screenChunks.planningConversations, "PlanningConversations");
const PlanningAthletes = lazyScreen(screenChunks.planningAthletes, "PlanningAthletes");
const PlanningTemplates = lazyScreen(screenChunks.planningTemplates, "PlanningTemplates");
const PlanningAssignments = lazyScreen(screenChunks.planningAssignments, "PlanningAssignments");
const PlanningAthleteView = lazyScreen(screenChunks.planningAthleteView, "PlanningAthleteView");
const PlanningRaceCalculator = lazyScreen(screenChunks.planningRaceCalculator, "PlanningRaceCalculator");
const RaceForecastAccuracy = lazyScreen(screenChunks.raceForecastAccuracy, "RaceForecastAccuracy");
const ProposalReview = lazyScreen(screenChunks.proposalReview, "ProposalReview");
const PlanningHealthDeclarations = lazyScreen(screenChunks.planningHealthDeclarations, "PlanningHealthDeclarations");
const OwnerDashboard = lazyScreen(screenChunks.ownerDashboard, "OwnerDashboard");
const Welcome = lazyScreen(screenChunks.welcome, "Welcome");
const Login = lazyScreen(screenChunks.login, "Login");
const Terms = lazyScreen(screenChunks.terms, "Terms");
const Privacy = lazyScreen(screenChunks.privacy, "Privacy");
const ConnectGarmin = lazyScreen(screenChunks.connectGarmin, "ConnectGarmin");
const GarminLoading = lazyScreen(screenChunks.garminLoading, "GarminLoading");
const GarminSuccess = lazyScreen(screenChunks.garminSuccess, "GarminSuccess");
const GarminError = lazyScreen(screenChunks.garminError, "GarminError");

// The opening screen downloads alongside the session check instead of after it.
if (typeof window !== "undefined") {
  const opening = screenForPath(window.location.pathname);
  if (opening) preloadScreen(opening);
}

// Dev-only screen. The dynamic import sits behind import.meta.env.DEV, so production builds
// drop it entirely (no DevTools chunk is emitted) and /dev redirects home.
const DevTools = import.meta.env.DEV
  ? lazy(() => import("./screens/DevTools").then((module) => ({ default: module.DevTools })))
  : null;

// Glass app shell. Desktop (1024px+): floating side rail + glass top bar + glass main panel.
// Mobile / tablet: coach / owner header + floating bottom nav dock. Presentation only: the
// route guards below decide who gets here and whether navigation is shown.
function AppShell({ children, showBottomNav = true }: { children: React.ReactNode; showBottomNav?: boolean }) {
  const location = useLocation();
  const { authContext, athleteEmail } = useSession();
  const [topbarActions, setTopbarActions] = useState<HTMLDivElement | null>(null);
  useShellScroll();
  const roleLabel = resolveCoachOwnerRoleLabel(authContext, location.pathname);
  // Coach / owner keep their header on every width. Athletes get no top bar at any width: every
  // athlete screen carries its own PageHeader (Home greets by name), so a shell greeting would repeat it.
  const identityRole = roleLabel;
  const headerName = authContext?.user?.fullName?.trim()
    || authContext?.user?.displayName?.trim()
    || authContext?.user?.email?.trim()
    || '';
  const headerEmail = authContext?.user?.email?.trim() || '';
  const headerImageUrl = authContext?.user?.profileImageUrl?.trim() || '';
  const isAthleteNav = normalizeNavRole(authContext?.role) === 'athlete';
  const unreadMessages = useAthleteUnreadMessages(showBottomNav && isAthleteNav ? athleteEmail : null);
  // The coach's conversations with an unread athlete message, on the "Today" item where the inbox lives.
  const unreadConversations = useCoachUnreadConversations(showBottomNav && Boolean(roleLabel));
  const navBadges = { messages: unreadMessages, conversations: unreadConversations };
  const shellClassName = [
    'app-shell g-shell',
    showBottomNav ? 'app-shell-with-bottom-nav' : 'g-shell-no-rail',
    identityRole ? '' : 'g-shell-no-topbar',
  ].filter(Boolean).join(' ');

  return (
    <div className={shellClassName}>
      {identityRole ? (
        <UserRoleHeader
          name={headerName}
          email={headerEmail}
          profileImageUrl={headerImageUrl}
          role={identityRole}
          showOnMobile={Boolean(roleLabel)}
          actionsRef={setTopbarActions}
        />
      ) : null}
      {showBottomNav ? <SideRail badges={navBadges} /> : null}
      <ShellTopbarSlotProvider value={topbarActions}>
        <div className="g-shell-main" id="main-content">
          {children}
        </div>
      </ShellTopbarSlotProvider>
      {showBottomNav ? <BottomNav badges={navBadges} /> : null}
      {showBottomNav ? <NotificationsPrompt /> : null}
    </div>
  );
}

// Protected route wrapper
/** /workouts: the athlete's אימונים screen (week, month and history); other roles keep the runs list. */
function WorkoutsRoute() {
  const { authContext } = useSession();
  return normalizeNavRole(authContext?.role) === 'athlete' ? <TrainingCalendar /> : <Workouts />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, garmin, authContext } = useSession();
  const location = useLocation();

  if (loading) {
    return <LoadingState />;
  }

  if (!authenticated) {
    return <Navigate to="/login" replace state={loginRedirectState(location)} />;
  }

  // Forced screens first: a temporary password, then (athletes, once enforcement is on) the health declaration.
  const gateRedirect = resolveGateRedirect(authContext, location.pathname);
  if (gateRedirect) {
    return <Navigate to={gateRedirect} replace />;
  }

  const target = resolveAuthenticatedRoute(authContext, garmin);
  if (target !== "/" && location.pathname !== '/change-password' && location.pathname !== HEALTH_DECLARATION_PATH && location.pathname !== ONBOARDING_PATH && location.pathname !== target) {
    if (location.pathname === ME_PATH) {
      return <AppShell>{children}</AppShell>;
    }

    if (target === '/planning' && (location.pathname.startsWith('/workout/') || location.pathname.startsWith('/workouts/scheduled/'))) {
      return <AppShell>{children}</AppShell>;
    }

    if (target === '/workouts' && location.pathname !== '/') {
      return <AppShell>{children}</AppShell>;
    }

    return <Navigate to={target} replace />;
  }

  const isForcedScreen = isOnForcedScreen(authContext, location.pathname);

  return <AppShell showBottomNav={!isForcedScreen}>{children}</AppShell>;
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
  const { authenticated: signedIn, authContext } = useSession();
  const location = useLocation();
  if (shouldUseOwnerDashboardAsDefault(authContext)) {
    return <Navigate to="/owner" replace />;
  }
  const role = (authContext?.role || '').trim().toLowerCase();
  const isCoachRole = role === 'owner' || role === 'admin' || role === 'coach';

  if (loading) {
    return <LoadingState />;
  }

  if (!authenticated) {
    if (!signedIn) {
      return <Navigate to="/login" replace state={loginRedirectState(location)} />;
    }
    if (!isCoachRole) {
      return <Navigate to="/" replace />;
    }
    const problem = describeCoachAccessProblem({ canReadPlanning, clubId: context.clubId || '' });
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <GlassEmptyState
          className="w-full max-w-md"
          title={problem.title}
          description={problem.description}
          action={(
            <>
              {problem.action.to
                ? <Link className="g-btn g-btn-accent" to={problem.action.to}>{problem.action.label}</Link>
                : <button type="button" className="g-btn g-btn-accent" onClick={() => window.location.reload()}>{problem.action.label}</button>}
              {error ? <p className="g-small g-muted m-0 w-full">{error}</p> : null}
            </>
          )}
        />
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}

function OwnerRoute({ children }: { children: React.ReactNode }) {
  const { loading, authenticated, authContext, garmin } = useSession();
  const location = useLocation();

  if (loading) {
    return <LoadingState />;
  }

  if (!authenticated) {
    return <Navigate to="/login" replace state={loginRedirectState(location)} />;
  }

  if (authContext?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (!isGlobalOwner(authContext)) {
    return <Navigate to={resolveAuthenticatedRoute(authContext, garmin)} replace />;
  }


  return <AppShell>{children}</AppShell>;
}

// Scroll positions are kept per history entry, so Back returns to where the list was.
const scrollKeyByEntry: NonNullable<ScrollRestorationProps["getKey"]> = (location) => location.key;

// Once the session is known, the screens of that role download at idle, so the first tap on each opens at once.
function PrefetchRoleScreens() {
  const { authenticated, authContext } = useSession();
  const role = normalizeNavRole(authContext?.role);
  const globalOwner = isGlobalOwner(authContext);
  useEffect(() => (authenticated ? prefetchScreens(screensForRole(role, globalOwner)) : undefined), [authenticated, role, globalOwner]);
  return null;
}

// Root layout route: every screen renders in the Outlet. NavigationMemory comes after
// ScrollRestoration on purpose (see navigation/NavigationMemory.tsx). The Suspense fallback shows only
// on a cold start: navigations are transitions, so the current screen stays while the next one downloads.
function RootLayout() {
  return (
    <>
      <Suspense fallback={<LoadingState />}>
        <Outlet />
      </Suspense>
      <ScrollRestoration getKey={scrollKeyByEntry} />
      <NavigationMemory />
      <PrefetchRoleScreens />
      <PageViewReporter />
    </>
  );
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <ScreenError />,
    children: [
      // Dev tools (local development only)
      {
        path: "/dev",
        element: DevTools ? <Suspense fallback={<LoadingState />}><DevTools /></Suspense> : <Navigate to="/" replace />,
      },
      // Auth flow routes
      // Landing page for signed-out visitors (linked from the Login logo); "/" still goes to sign-in.
      {
        path: "/welcome",
        element: <PublicEntryRoute><Welcome /></PublicEntryRoute>,
      },
      {
        path: "/login",
        element: <PublicEntryRoute><Login /></PublicEntryRoute>,
      },
      // Public legal pages: open signed in or signed out.
      {
        path: "/terms",
        Component: Terms,
      },
      {
        path: "/privacy",
        Component: Privacy,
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
        element: <ProtectedRoute><WorkoutsRoute /></ProtectedRoute>,
      },
      {
        path: "/compare",
        element: <ProtectedRoute><WorkoutComparison /></ProtectedRoute>,
      },
      {
        path: "/progress",
        element: <ProtectedRoute><Progress /></ProtectedRoute>,
      },
      {
        path: "/strength",
        element: <ProtectedRoute><Strength /></ProtectedRoute>,
      },
      {
        path: "/tips",
        element: <ProtectedRoute><Tips /></ProtectedRoute>,
      },
      {
        path: "/more",
        element: <ProtectedRoute><More /></ProtectedRoute>,
      },
      {
        path: "/strength/:id",
        element: <ProtectedRoute><StrengthWorkoutScreen /></ProtectedRoute>,
      },
      {
        path: PAST_RUNS_PATH,
        element: <ProtectedRoute><PastRuns /></ProtectedRoute>,
      },
      {
        path: "/messages",
        element: <ProtectedRoute><Messages /></ProtectedRoute>,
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
        path: ME_PATH,
        element: <ProtectedRoute><Me /></ProtectedRoute>,
      },
      {
        path: "/change-password",
        element: <ProtectedRoute><ChangePassword /></ProtectedRoute>,
      },
      {
        path: HEALTH_DECLARATION_PATH,
        element: <ProtectedRoute><HealthDeclaration /></ProtectedRoute>,
      },
      {
        path: ONBOARDING_PATH,
        element: <ProtectedRoute><Onboarding /></ProtectedRoute>,
      },
      {
        path: INTAKE_PATH,
        element: <ProtectedRoute><Intake /></ProtectedRoute>,
      },
      {
        path: "/owner",
        element: <OwnerRoute><OwnerDashboard /></OwnerRoute>,
      },
      // Old URLs that already have a new home (navigation/legacyRoutes.ts): /coach, /coach/athletes, /dashboard.
      // The redirect keeps the old link's query and hash.
      ...wiredLegacyRoutes().map((route) => ({ path: route.from, element: <LegacyRedirect to={route.to} /> })),
      {
        path: "/planning",
        element: <CoachRoute><PlanningDashboard /></CoachRoute>,
      },
      {
        path: "/planning/conversations",
        element: <CoachRoute><PlanningConversations /></CoachRoute>,
      },
      {
        path: "/planning/athletes",
        element: <CoachRoute><PlanningAthletes /></CoachRoute>,
      },
      {
        path: "/planning/templates",
        element: <CoachRoute><PlanningTemplates /></CoachRoute>,
      },
      {
        path: "/planning/assignments",
        element: <CoachRoute><PlanningAssignments /></CoachRoute>,
      },
      {
        path: "/planning/assign",
        element: <CoachRoute><PlanningAssignments mode="assign" /></CoachRoute>,
      },
      {
        path: "/planning/athlete-view",
        element: <CoachRoute><PlanningAthleteView /></CoachRoute>,
      },
      {
        path: "/planning/race-calculator",
        element: <CoachRoute><PlanningRaceCalculator /></CoachRoute>,
      },
      {
        path: "/planning/race-forecasts",
        element: <CoachRoute><RaceForecastAccuracy /></CoachRoute>,
      },
      {
        path: "/planning/proposal",
        element: <CoachRoute><ProposalRedirect /></CoachRoute>,
      },
      {
        path: "/planning/proposal-review",
        element: <CoachRoute><ProposalReview /></CoachRoute>,
      },
      {
        path: COACH_HEALTH_DECLARATIONS_PATH,
        element: <CoachRoute><PlanningHealthDeclarations /></CoachRoute>,
      },
    ],
  },
]);
