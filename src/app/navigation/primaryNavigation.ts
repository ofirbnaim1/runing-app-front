// Primary navigation items shared by the mobile nav dock (BottomNav) and the desktop side rail.
// Pure module (no React) so the role rules and active-route rules are unit-tested.
//
// Labels are shown under the icons, so each one is a short word (8 characters at most).
//   Athlete: Home · Calendar · Workouts · Progress · You
//   Coach:   Today · Athletes · Schedule · Library · Payments · You   (+ Owner for a global owner)
//   Owner:   Owner · You

import { GLOSSARY } from '../copy/glossary.ts';
import { t } from '../i18n/i18n.ts';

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
  | 'payments'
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

// Functions, not constants: the labels are translated when read, so they follow the language.
const athleteItems = (): PrimaryNavItem[] => [
  { key: 'home', label: t('Home'), title: t('Home'), path: '/' },
  { key: 'calendar', label: t('Calendar'), title: t('Calendar'), path: '/calendar' },
  { key: 'workouts', label: t('Workouts'), title: t('Workouts'), path: '/workouts' },
  { key: 'progress', label: t('Progress'), title: t('Progress: compare runs and weeks'), path: '/progress' },
];

const coachItems = (): PrimaryNavItem[] => [
  { key: 'today', label: GLOSSARY.today, title: t('Today: who needs you'), path: '/planning' },
  { key: 'athletes', label: GLOSSARY.athletes, title: t('Athletes and groups'), path: '/planning/athletes' },
  { key: 'schedule', label: GLOSSARY.calendar, title: GLOSSARY.calendar, path: '/planning/assignments' },
  { key: 'library', label: GLOSSARY.library, title: t('Library: your reusable workouts'), path: '/planning/templates' },
  // S10-01: coach side only. No athlete item ever links to payments.
  { key: 'payments', label: t('Payments'), title: t('Payments: who paid'), path: '/planning/payments' },
];

const ownerItem = (): PrimaryNavItem => ({ key: 'owner', label: t('Owner'), title: t('Owner dashboard'), path: '/owner' });
const youItem = (): PrimaryNavItem => ({ key: 'you', label: t('You'), title: t('Your profile and settings'), path: '/me' });
// An athlete who also has a coach workspace keeps one way into it.
const coachEntryItem = (): PrimaryNavItem => ({ key: 'coach', label: t('Coach'), title: t('Coach workspace'), path: '/planning' });

/** Items in display order. "You" (settings and profile) is always last. */
export function buildPrimaryNavItems({ isAthlete, showCoach, showOwner }: PrimaryNavAccess): PrimaryNavItem[] {
  const items: PrimaryNavItem[] = [];
  if (isAthlete) {
    items.push(...athleteItems());
    if (showCoach) {
      items.push(coachEntryItem());
    }
  } else if (showCoach) {
    items.push(...coachItems());
  }
  if (showOwner) {
    items.push(ownerItem());
  }
  items.push(youItem());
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
      // "My week" is the weekly view of the plan, so it lives under Calendar.
      return pathname === path || pathname === '/week';
    case '/progress':
      // Progress holds Weekly, Compare runs and Fitness.
      return pathname === path || pathname === '/compare' || pathname === '/weekly';
    case '/me':
      return pathname === path || pathname === '/settings' || pathname === '/profile' || pathname === '/change-password';
    case '/planning':
      if (showWorkouts) {
        // The athlete's single "Coach" entry covers the whole coach workspace.
        return pathname === path || pathname.startsWith('/planning/') || pathname === '/coach' || pathname.startsWith('/coach/');
      }
      return pathname === path || pathname === '/' || pathname === '/dashboard' || pathname === '/coach' || pathname === '/planning/day';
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
