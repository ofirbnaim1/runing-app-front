export type BackNavigationTarget = {
  to: string;
  label: string;
};

export type BackNavigationState = {
  backNavigation?: BackNavigationTarget;
};

// The coach Today screen (/planning, day tab = ?tab=day). Detail screens a coach opens from it must list it
// as an allowed origin, or Back falls to their fallback instead.
export const COACH_TODAY_ORIGIN: BackNavigationTarget = { to: '/planning', label: 'Today' };
export const COACH_ROSTER_ORIGIN: BackNavigationTarget = { to: '/planning/athletes', label: 'Athletes' };
export const COACH_CONVERSATIONS_ORIGIN: BackNavigationTarget = { to: '/planning/conversations', label: 'Conversations' };

/**
 * Back from a workout a coach reached with no known origin (a push, a shared link): the page of the athlete it belongs
 * to, or the roster until that athlete is known. Never the bare athlete page: it has no athlete to show.
 */
export function coachWorkoutBackFallback(athleteId: string | null | undefined): BackNavigationTarget {
  const id = athleteId?.trim() || '';
  return id ? { to: `/planning/athlete-view?athleteId=${encodeURIComponent(id)}`, label: 'Athlete' } : COACH_ROSTER_ORIGIN;
}

const APP_ORIGIN = 'https://runcompare.local';

// The app's own-route check: a relative path on this origin, never "//host" or a backslash trick.
export function routePath(to: string): string | null {
  if (!to.startsWith('/') || to.startsWith('//') || to.includes('\\')) {
    return null;
  }

  try {
    const url = new URL(to, APP_ORIGIN);
    return url.origin === APP_ORIGIN ? url.pathname : null;
  } catch {
    return null;
  }
}

function readBackNavigation(state: unknown): BackNavigationTarget | null {
  if (!state || typeof state !== 'object' || !('backNavigation' in state)) {
    return null;
  }

  const candidate = (state as BackNavigationState).backNavigation;
  if (!candidate || typeof candidate.to !== 'string' || typeof candidate.label !== 'string') {
    return null;
  }

  return candidate;
}

/**
 * The workout that sent the coach to its athlete, as an allowed origin of the athlete page. Workout routes carry an id,
 * so a fixed origin list cannot name them: only a real workout route passes, whichever workout it is.
 */
export function workoutBackOrigin(state: unknown): BackNavigationTarget[] {
  const to = readBackNavigation(state)?.to ?? '';
  return /^[/](workout|workouts[/]scheduled)[/][^/]+$/.test(routePath(to) ?? '') ? [{ to, label: 'Workout' }] : [];
}

export function withBackNavigation<T extends Record<string, unknown>>(
  state: T,
  backNavigation: BackNavigationTarget,
): T & BackNavigationState {
  return { ...state, backNavigation };
}

export function resolveBackNavigation(
  state: unknown,
  fallback: BackNavigationTarget,
  allowedOrigins: BackNavigationTarget[] = [],
): BackNavigationTarget {
  const fallbackPath = routePath(fallback.to);
  if (!fallbackPath) {
    throw new Error('Back navigation fallback must be an internal application route.');
  }

  const candidate = readBackNavigation(state);
  const candidatePath = candidate ? routePath(candidate.to) : null;
  if (!candidate || !candidatePath) {
    return fallback;
  }

  const matchedOrigin = [fallback, ...allowedOrigins].find((origin) => routePath(origin.to) === candidatePath);
  if (!matchedOrigin) {
    return fallback;
  }

  return {
    to: candidate.to,
    label: matchedOrigin.label,
  };
}
