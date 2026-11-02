// Primary navigation items shared by the mobile nav dock (BottomNav) and the desktop side rail.
// Pure module (no React) so the role rules and active-route rules are unit-tested.
//
// Labels are shown under the icons, so each one is a short word (8 characters at most).
//   Athlete: Home · Workouts · Progress · Messages · You   (Workouts holds the week, the month and the history;
//            Messages sits next to You, as Chats does in WhatsApp)
//   Coach:   Today · Athletes · Schedule · Assign · Library · You
//   Owner:   You   (system management is a row inside You, not a nav item)

import { GLOSSARY } from '../copy/glossary.ts';
import { t } from '../i18n/i18n.ts';

export type PrimaryNavKey =
  | 'home'
  | 'workouts'
  | 'progress'
  | 'messages'
  | 'coach'
  | 'today'
  | 'athletes'
  | 'schedule'
  | 'library'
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
  /** isGlobalOwner(authContext). Kept for callers; the owner has no nav item (it is a row in "You"). */
  showOwner: boolean;
};

export const PRIMARY_NAV_LABEL_MAX = 8;

/** The athlete's conversations with the coach (the Messages tab). */
export const MESSAGES_PATH = '/messages';

export function normalizeNavRole(role: string | null | undefined): string {
  return (role || '').trim().toLowerCase();
}

// Functions, not constants: the labels are translated when read, so they follow the language.
const athleteItems = (): PrimaryNavItem[] => [
  { key: 'home', label: t('Home'), title: t('Home'), path: '/' },
  { key: 'workouts', label: t('Workouts'), title: t('Workouts'), path: '/workouts' },
  { key: 'progress', label: t('Progress'), title: t('Progress: compare runs and weeks'), path: '/progress' },
];

// Always right before You, as Chats sits by You in WhatsApp (after the Coach entry when there is one).
const messagesItem = (): PrimaryNavItem => ({ key: 'messages', label: t('Messages'), title: t('Messages from the coach'), path: MESSAGES_PATH });

const coachItems = (): PrimaryNavItem[] => [
  { key: 'today', label: GLOSSARY.today, title: t('Today: who needs you'), path: '/planning' },
  { key: 'athletes', label: GLOSSARY.athletes, title: t('Athletes and groups'), path: '/planning/athletes' },
  { key: 'schedule', label: GLOSSARY.calendar, title: GLOSSARY.calendar, path: '/planning/assignments' },
  { key: 'library', label: GLOSSARY.library, title: t('Library: your reusable workouts'), path: '/planning/templates' },
  // Payments live in the Athletes screen ("Payments" tab, coach only); no nav item and no athlete link.
];

const youItem = (): PrimaryNavItem => ({ key: 'you', label: t('You'), title: t('Your profile and settings'), path: '/me' });
// An athlete who also has a coach workspace keeps one way into it.
const coachEntryItem = (): PrimaryNavItem => ({ key: 'coach', label: t('Coach'), title: t('Coach workspace'), path: '/planning' });

/** Items in display order. "You" (settings and profile) is always last. */
export function buildPrimaryNavItems({ isAthlete, showCoach }: PrimaryNavAccess): PrimaryNavItem[] {
  const items: PrimaryNavItem[] = [];
  if (isAthlete) {
    items.push(...athleteItems());
    if (showCoach) {
      items.push(coachEntryItem());
    }
    items.push(messagesItem());
  } else if (showCoach) {
    items.push(...coachItems());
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
    case '/workouts':
      // The old Calendar and "My week" links redirect into Workouts.
      return pathname === path || isWorkoutPage(pathname) || pathname === '/calendar' || pathname === '/week';
    case '/progress':
      // Progress holds Weekly, Compare runs and Fitness.
      return pathname === path || pathname === '/compare' || pathname === '/weekly';
    case '/me':
      return pathname === path || pathname === '/settings' || pathname === '/profile' || pathname === '/change-password' || pathname === '/owner' || pathname.startsWith('/owner/')
        // The coach tools of the Me screen.
        || pathname === '/planning/race-calculator' || pathname === '/planning/race-forecasts';
    case '/planning':
      if (showWorkouts) {
        // The athlete's single "Coach" entry covers the whole coach workspace.
        return pathname === path || pathname.startsWith('/planning/') || pathname === '/coach' || pathname.startsWith('/coach/');
      }
      return pathname === path || pathname === '/' || pathname === '/dashboard' || pathname === '/coach' || pathname === '/planning/day'
        // The inbox and next week's proposal are reached from Today.
        || pathname === '/planning/conversations' || pathname === '/planning/proposal';
    case '/planning/athletes':
      return pathname === path
        || pathname === '/planning/athlete-view'
        || pathname === '/planning/members'
        || pathname === '/planning/health-declarations'
        || pathname === '/planning/groups'
        || pathname.startsWith('/coach/')
        // A coach opens a run from an athlete's overview.
        || (!showWorkouts && isWorkoutPage(pathname));
    case '/planning/assignments':
      return pathname === path;
    case '/planning/templates':
      // The assign flow starts from the Library.
      return pathname === path || pathname === '/planning/assign';
    default:
      return pathname === path;
  }
}

/** Unread counts on the nav: the athlete's Messages tab, the coach's conversations (on "Today", where the inbox is). */
export type NavBadges = { messages?: number; conversations?: number };

export function navBadge(key: PrimaryNavKey, badges: NavBadges): number {
  if (key === 'messages') return badges.messages ?? 0;
  if (key === 'today' || key === 'coach') return badges.conversations ?? 0;
  return 0;
}
