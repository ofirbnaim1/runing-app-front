import { routePath } from './backNavigation.ts';

// Route guards send a signed-out visitor to /login with the page they asked for, and Login
// returns them there after signing in.
export type LoginRedirectState = { from: string };

type LocationLike = { pathname: string; search?: string; hash?: string };

// Never return to these: the sign-in pages would bounce straight back to sign-in, and You is where
// people sign out, so returning there would open the app on You instead of Home.
const SIGN_IN_PATHS = new Set(['/login', '/welcome', '/me']);

export function loginRedirectState(location: LocationLike): LoginRedirectState {
  return { from: `${location.pathname}${location.search ?? ''}${location.hash ?? ''}` };
}

function readFrom(state: unknown): string | null {
  if (!state || typeof state !== 'object' || !('from' in state)) {
    return null;
  }

  const from = (state as { from?: unknown }).from;
  return typeof from === 'string' ? from : null;
}

/** Internal path (with its search and hash) to open after sign-in, or null when it isn't safe. */
export function safeReturnPath(from: string | null | undefined): string | null {
  if (!from) {
    return null;
  }

  const path = routePath(from);
  // Route matching ignores case and a trailing slash, so this check does too.
  if (!path || SIGN_IN_PATHS.has(path.toLowerCase().replace(/\/+$/, '') || '/')) {
    return null;
  }

  return from;
}

/** Where to go after sign-in: the page the router saved in location.state.from, else the role default. */
export function resolvePostLoginTarget(state: unknown, roleDefault: string): string {
  return safeReturnPath(readFrom(state)) ?? roleDefault;
}
