// Primary navigation items shared by the mobile nav dock (BottomNav) and the desktop side rail.
// Pure module (no React) so the role rules and active-route rules are unit-tested.

export type PrimaryNavKey = 'home' | 'calendar' | 'workouts' | 'compare' | 'coach' | 'owner' | 'settings';

export type PrimaryNavItem = {
  key: PrimaryNavKey;
  label: string;
  path: string;
};

export type PrimaryNavAccess = {
  /** Normalised role is exactly "athlete". */
  isAthlete: boolean;
  /** hasCoachWorkspace(authContext). */
  showCoach: boolean;
  /** isGlobalOwner(authContext). */
  showOwner: boolean;
};

export function normalizeNavRole(role: string | null | undefined): string {
  return (role || '').trim().toLowerCase();
}

/** Items in display order. Athletes get Home / Calendar / Workouts / Compare; Settings is always last. */
export function buildPrimaryNavItems({ isAthlete, showCoach, showOwner }: PrimaryNavAccess): PrimaryNavItem[] {
  return [
    ...(isAthlete ? [{ key: 'home' as const, label: 'Home', path: '/' }] : []),
    ...(isAthlete ? [{ key: 'calendar' as const, label: 'Calendar', path: '/calendar' }] : []),
    ...(isAthlete ? [{ key: 'workouts' as const, label: 'Workouts', path: '/workouts' }] : []),
    ...(isAthlete ? [{ key: 'compare' as const, label: 'Compare', path: '/compare' }] : []),
    ...(showCoach ? [{ key: 'coach' as const, label: 'Coach', path: '/coach' }] : []),
    ...(showOwner ? [{ key: 'owner' as const, label: 'Owner', path: '/owner' }] : []),
    { key: 'settings', label: 'Settings', path: '/settings' },
  ];
}

/** Whether a nav item is the current section, including its nested routes. */
export function isPrimaryNavItemActive(path: string, pathname: string, showWorkouts: boolean): boolean {
  switch (path) {
    case '/':
      return pathname === path || pathname === '/dashboard';
    case '/owner':
      return pathname === path || pathname.startsWith('/owner/');
    case '/dashboard':
      return pathname === '/' || pathname === path;
    case '/workouts':
      return pathname === path || pathname.startsWith('/workout/') || pathname.startsWith('/workouts/scheduled/');
    case '/calendar':
      return pathname === path;
    case '/settings':
      return pathname === path || pathname === '/profile' || pathname === '/change-password';
    case '/coach':
      return pathname === '/'
        || pathname === '/dashboard'
        || pathname === path
        || pathname.startsWith('/coach/')
        || pathname === '/planning'
        || pathname.startsWith('/planning/')
        || (!showWorkouts && (pathname.startsWith('/workout/') || pathname.startsWith('/workouts/scheduled/')));
    default:
      return pathname === path;
  }
}
