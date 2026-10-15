// Primary navigation items shared by the mobile nav dock (BottomNav) and the desktop side rail.
// Pure module (no React) so the role rules and active-route rules are unit-tested.
//
// Labels are shown under the icons, so each one is a short word (8 characters at most).
//   Athlete: Home · Calendar · Workouts · Progress · You
//   Coach:   Today · Athletes · Schedule · Library · You   (+ Owner for a global owner)
//   Owner:   Owner · You

import { GLOSSARY } from '../copy/glossary.ts';

export type PrimaryNavKey =
  | 'home'
  | 'calendar'
  | 'workouts'
  | 'progress'
  | 'coach'
  | 'today'
  | 'athletes'
  | 'schedule'
  | 'library'
  | 'owner'
  | 'you';

export type PrimaryNavItem = {
  key: PrimaryNavKey;
  label: string;
  /** The fuller name for the tooltip and screen readers. */
  title: string;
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

export const PRIMARY_NAV_LABEL_MAX = 8;

export function normalizeNavRole(role: string | null | undefined): string {
  return (role || '').trim().toLowerCase();
}

const ATHLETE_ITEMS: PrimaryNavItem[] = [
  { key: 'home', label: 'Home', title: 'Home', path: '/' },
  { key: 'calendar', label: 'Calendar', title: 'Calendar', path: '/calendar' },
  { key: 'workouts', label: 'Workouts', title: 'Workouts', path: '/workouts' },
  { key: 'progress', label: 'Progress', title: 'Progress: compare runs and weeks', path: '/compare' },
];

const COACH_ITEMS: PrimaryNavItem[] = [
  { key: 'today', label: GLOSSARY.today, title: 'Today: who needs you', path: '/planning' },
  { key: 'athletes', label: GLOSSARY.athletes, title: 'Athletes and groups', path: '/planning/athletes' },
  { key: 'schedule', label: GLOSSARY.schedule, title: GLOSSARY.scheduledWorkouts, path: '/planning/assignments' },
  { key: 'library', label: GLOSSARY.library, title: 'Library: your reusable workouts', path: '/planning/templates' },
];

const OWNER_ITEM: PrimaryNavItem = { key: 'owner', label: 'Owner', title: 'Owner dashboard', path: '/owner' };
const YOU_ITEM: PrimaryNavItem = { key: 'you', label: 'You', title: 'Your profile and settings', path: '/settings' };
// An athlete who also has a coach workspace keeps one way into it.
const COACH_ENTRY_ITEM: PrimaryNavItem = { key: 'coach', label: 'Coach', title: 'Coach workspace', path: '/planning' };

/** Items in display order. "You" (settings and profile) is always last. */
export function buildPrimaryNavItems({ isAthlete, showCoach, showOwner }: PrimaryNavAccess): PrimaryNavItem[] {
  const items: PrimaryNavItem[] = [];
  if (isAthlete) {
    items.push(...ATHLETE_ITEMS);
    if (showCoach) {
      items.push(COACH_ENTRY_ITEM);
    }
  } else if (showCoach) {
    items.push(...COACH_ITEMS);
  }
  if (showOwner) {
    items.push(OWNER_ITEM);
  }
  items.push(YOU_ITEM);
  return items;
}

const isWorkoutPage = (pathname: string) => pathname.startsWith('/workout/') || pathname.startsWith('/workouts/scheduled/');

/** Whether a nav item is the current section, including its nested routes. */
export function isPrimaryNavItemActive(path: string, pathname: string, showWorkouts: boolean): boolean {
  switch (path) {
    case '/':
      return pathname === path || pathname === '/dashboard';
    case '/owner':
      return pathname === path || pathname.startsWith('/owner/');
    case '/workouts':
      return pathname === path || isWorkoutPage(pathname);
    case '/calendar':
      return pathname === path;
    case '/compare':
      return pathname === path || pathname === '/weekly';
    case '/settings':
      return pathname === path || pathname === '/profile' || pathname === '/change-password';
    case '/planning':
      if (showWorkouts) {
        // The athlete's single "Coach" entry covers the whole coach workspace.
        return pathname === path || pathname.startsWith('/planning/') || pathname === '/coach' || pathname.startsWith('/coach/');
      }
      return pathname === path || pathname === '/' || pathname === '/dashboard' || pathname === '/coach';
    case '/planning/athletes':
      return pathname === path
        || pathname === '/planning/athlete-view'
        || pathname === '/planning/members'
        || pathname === '/planning/groups'
        || pathname.startsWith('/coach/')
        // A coach opens a run from an athlete's overview.
        || (!showWorkouts && isWorkoutPage(pathname));
    case '/planning/assignments':
      return pathname === path;
    case '/planning/templates':
      return pathname === path || pathname === '/planning/planned-workouts';
    default:
      return pathname === path;
  }
}
