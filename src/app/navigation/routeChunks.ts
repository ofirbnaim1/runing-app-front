// Each screen's code loads only when it is needed, so opening the app parses the shell and one screen instead
// of every screen. The lazy routes (routes.tsx) and the prefetch below share these loaders: one import() and
// one chunk per screen.
//
// Pure module (no React): the role and path rules are unit-tested.

export const screenChunks = {
  // Athlete
  home: () => import('../screens/Home'),
  trainingCalendar: () => import('../screens/TrainingCalendar'),
  workoutDetails: () => import('../screens/WorkoutDetails'),
  scheduledWorkoutDetails: () => import('../screens/ScheduledWorkoutDetails'),
  progress: () => import('../screens/Progress'),
  workoutComparison: () => import('../screens/WorkoutComparison'),
  messages: () => import('../screens/Messages'),
  // Everyone
  me: () => import('../screens/Me'),
  workouts: () => import('../screens/Workouts'),
  changePassword: () => import('../screens/ChangePassword'),
  healthDeclaration: () => import('../screens/HealthDeclaration'),
  onboarding: () => import('../screens/Onboarding'),
  intake: () => import('../screens/Intake'),
  strength: () => import('../screens/Strength'),
  strengthWorkout: () => import('../screens/Strength'),
  tips: () => import('../screens/Tips'),
  more: () => import('../screens/More'),
  pastRuns: () => import('../screens/PastRuns'),
  // Coach
  planningDashboard: () => import('../screens/PlanningDashboard'),
  planningConversations: () => import('../screens/PlanningConversations'),
  planningAthletes: () => import('../screens/PlanningAthletes'),
  planningTemplates: () => import('../screens/PlanningTemplates'),
  planningAssignments: () => import('../screens/PlanningAssignments'),
  planningAthleteView: () => import('../screens/PlanningAthleteView'),
  planningRaceCalculator: () => import('../screens/PlanningRaceCalculator'),
  raceForecastAccuracy: () => import('../screens/RaceForecastAccuracy'),
  proposalReview: () => import('../screens/ProposalReview'),
  planningHealthDeclarations: () => import('../screens/PlanningHealthDeclarations'),
  // Owner
  ownerDashboard: () => import('../screens/OwnerDashboard'),
  // Signed out, legal and Garmin connection
  welcome: () => import('../screens/Welcome'),
  login: () => import('../screens/Login'),
  terms: () => import('../screens/legal/Terms'),
  privacy: () => import('../screens/legal/Privacy'),
  connectGarmin: () => import('../screens/ConnectGarmin'),
  garminLoading: () => import('../screens/GarminLoading'),
  garminSuccess: () => import('../screens/GarminSuccess'),
  garminError: () => import('../screens/GarminError'),
};

export type ScreenChunk = keyof typeof screenChunks;

// The screens each role moves between, most used first. An athlete never downloads a coach screen
// unless they open it.
const athleteScreens: ScreenChunk[] = ['home', 'trainingCalendar', 'workoutDetails', 'messages', 'progress', 'me', 'scheduledWorkoutDetails', 'workoutComparison'];
const coachScreens: ScreenChunk[] = ['planningDashboard', 'planningAthletes', 'planningAssignments', 'planningTemplates', 'planningConversations', 'workoutDetails', 'scheduledWorkoutDetails', 'me', 'planningAthleteView'];
const ownerScreens: ScreenChunk[] = ['ownerDashboard', 'me'];
const COACH_ROLES = new Set(['owner', 'admin', 'coach']);

export function screensForRole(role: string | null | undefined, globalOwner: boolean): ScreenChunk[] {
  const normalized = (role || '').trim().toLowerCase();
  const screens = [
    ...(globalOwner ? ownerScreens : []),
    ...(normalized === 'athlete' ? athleteScreens : []),
    ...(COACH_ROLES.has(normalized) ? coachScreens : []),
  ];
  return [...new Set(screens)];
}

// The screen a cold start opens, read from the address before the session is known, so its code downloads
// alongside the session check. Only addresses that open the same screen for every role are listed
// (/workouts depends on the role).
const bootScreens: Array<[RegExp, ScreenChunk]> = [
  [/^\/(dashboard)?$/, 'home'],
  [/^\/workout\/[^/]+$/, 'workoutDetails'],
  [/^\/workouts\/scheduled\/[^/]+$/, 'scheduledWorkoutDetails'],
  [/^\/messages$/, 'messages'],
  [/^\/progress$/, 'progress'],
  [/^\/me$/, 'me'],
  [/^\/planning$/, 'planningDashboard'],
  [/^\/planning\/conversations$/, 'planningConversations'],
  [/^\/planning\/athletes$/, 'planningAthletes'],
  [/^\/planning\/(assignments|assign)$/, 'planningAssignments'],
  [/^\/planning\/templates$/, 'planningTemplates'],
  [/^\/owner$/, 'ownerDashboard'],
  [/^\/login$/, 'login'],
  [/^\/welcome$/, 'welcome'],
];

export function screenForPath(pathname: string): ScreenChunk | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return bootScreens.find(([pattern]) => pattern.test(path))?.[1] ?? null;
}

const started = new Set<ScreenChunk>();

/** Starts a screen's download now (a failure is left to the route that renders it). */
export function preloadScreen(screen: ScreenChunk) {
  if (started.has(screen)) return;
  started.add(screen);
  screenChunks[screen]().catch(() => started.delete(screen));
}

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/**
 * Downloads the screens one at a time while the page is idle, so the prefetch never competes with what the
 * person is doing. Returns a cancel for the screens not started yet.
 */
export function prefetchScreens(screens: ScreenChunk[]): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const idle = window as IdleWindow;
  const queue = screens.filter((screen) => !started.has(screen));
  let handle: number | null = null;
  let cancelled = false;

  const schedule = () => {
    if (cancelled || queue.length === 0) return;
    handle = idle.requestIdleCallback
      ? idle.requestIdleCallback(next, { timeout: 4000 })
      : window.setTimeout(next, 300);
  };
  function next() {
    handle = null;
    const screen = queue.shift();
    if (!screen || cancelled) return;
    if (started.has(screen)) { schedule(); return; }
    started.add(screen);
    // The next screen waits for this one, so at most one prefetch is in flight.
    screenChunks[screen]().catch(() => started.delete(screen)).finally(schedule);
  }

  schedule();
  return () => {
    cancelled = true;
    if (handle === null) return;
    if (idle.cancelIdleCallback && idle.requestIdleCallback) idle.cancelIdleCallback(handle);
    else window.clearTimeout(handle);
  };
}
