// Primary navigation items shared by the mobile nav dock (BottomNav) and the desktop side rail.
// Pure module (no React) so the role rules and active-route rules are unit-tested.
//
// Labels are shown under the icons, so each one is a short word (8 characters at most).
//   Athlete: Home · Workouts · Progress · Messages · You   (Workouts holds the week, the month and the history;
//            Messages sits next to You, as Chats does in WhatsApp)
//   Coach:   Today · Athletes · Schedule · Library · You
//   Owner:   You   (system management is a row inside You, not a nav item)

import { GLOSSARY } from '../copy/glossary.ts';
import { t } from '../i18n/i18n.ts';

export type PrimaryNavKey =
  | 'home'
  | 'workouts'
  | 'progress'
  | 'messages'
  | 'more'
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
  /** The athlete has the "עוד" tab (the extras: strength, and tips for the tips audience). Every athlete since 2026-12-22. */
  showMore?: boolean;
  /** The tips are behind "עוד" too. For now: the tips audience only. */
  showTips?: boolean;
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

export const MORE_PATH = '/more';
// The last tab of the phone dock, as the leading apps do it: everything else, the account included.
const moreItem = (showTips?: boolean): PrimaryNavItem => ({
  key: 'more',
  label: 'עוד',
  title: showTips ? 'עוד: טיפים, אימוני כוח והפרופיל שלי' : 'עוד: אימוני כוח והפרופיל שלי',
  path: MORE_PATH,
});

/** Items in display order. "You" (settings and profile) is always last. */
export function buildPrimaryNavItems({ isAthlete, showCoach, showMore, showTips }: PrimaryNavAccess): PrimaryNavItem[] {
  const items: PrimaryNavItem[] = [];
  if (isAthlete) {
    items.push(...athleteItems());
    if (showCoach) {
      items.push(coachEntryItem());
    }
    items.push(messagesItem());
    if (showMore) items.push(moreItem(showTips));
  } else if (showCoach) {
    items.push(...coachItems());
  }
  items.push(youItem());
  return items;
}

/** The phone dock: with the "עוד" tab the account is its first row, so "You" leaves the dock. */
export function buildDockItems(access: PrimaryNavAccess): PrimaryNavItem[] {
  const items = buildPrimaryNavItems(access);
  return items.some((item) => item.key === 'more') ? items.filter((item) => item.key !== 'you') : items;
}

/** Whether a dock item is lit: "עוד" also covers the account screens it leads to. */
export function isDockItemActive(item: PrimaryNavItem, pathname: string, isAthlete: boolean): boolean {
  return isPrimaryNavItemActive(item.path, pathname, isAthlete)
    || (item.key === 'more' && isPrimaryNavItemActive('/me', pathname, isAthlete));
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
    case '/more':
      return pathname === path || pathname === '/tips' || pathname === '/strength' || pathname.startsWith('/strength/');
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
        || pathname === '/planning/conversations' || pathname === '/planning/proposal' || pathname === '/planning/proposal-review';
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
export type NavBadges = {
  messages?: number;
  conversations?: number;
  /** The desktop sidebar has a Conversations item of its own, so "Today" does not repeat the count. */
  conversationsOnOwnItem?: boolean;
};

export function navBadge(key: PrimaryNavKey | SideNavExtraKey, badges: NavBadges): number {
  if (key === 'messages') return badges.messages ?? 0;
  if (key === 'conversations') return badges.conversations ?? 0;
  if (key === 'today') return badges.conversationsOnOwnItem ? 0 : badges.conversations ?? 0;
  if (key === 'coach') return badges.conversations ?? 0;
  return 0;
}

// ---------------------------------------------------------------------------------------------------------
// Desktop sidebar (1024px+). The phone dock has room for five items, so the coach's conversations and tools
// live inside Today and You there. The sidebar has the room: each of them gets a place of its own, under the
// same name it has on its screen. "You" is not a list item on desktop: it is the account row at the bottom.
// ---------------------------------------------------------------------------------------------------------

export type SideNavExtraKey = 'conversations' | 'raceCalculator' | 'raceForecasts' | 'proposalReview' | 'tips' | 'strength';

export type SideNavItem = Omit<PrimaryNavItem, 'key'> & { key: PrimaryNavKey | SideNavExtraKey };

export type SideNav = {
  main: SideNavItem[];
  /** Under a heading ("Tools" for the coach, "עוד" for the athlete); empty when there is nothing to list. */
  tools: SideNavItem[];
  /** The heading above the tools when it is not "Tools". */
  toolsLabel?: string;
  you: PrimaryNavItem;
};

export function buildSideNav(access: PrimaryNavAccess): SideNav {
  const primary = buildPrimaryNavItems(access);
  const you = primary[primary.length - 1];
  const main: SideNavItem[] = primary.slice(0, -1).filter((item) => item.key !== 'more');
  // An athlete who also coaches keeps the single "Coach" entry; the coach's own list is for the coach role.
  // The sidebar has the room: what the phone keeps behind "עוד" is listed here by name.
  if (access.isAthlete && access.showMore) {
    return {
      main,
      tools: [
        ...(access.showTips ? [{ key: 'tips' as const, label: 'טיפים', title: 'טיפים', path: '/tips' }] : []),
        { key: 'strength', label: 'אימוני כוח', title: 'אימוני כוח', path: '/strength' },
      ],
      toolsLabel: 'עוד',
      you,
    };
  }
  if (access.isAthlete || !access.showCoach) return { main, tools: [], you };
  main.push({ key: 'conversations', label: t('Conversations'), title: t('Conversations'), path: '/planning/conversations' });
  return {
    main,
    tools: [
      { key: 'raceCalculator', label: t('Race calculator'), title: t('Race calculator'), path: '/planning/race-calculator' },
      { key: 'raceForecasts', label: t('Forecast accuracy'), title: t('Forecast accuracy'), path: '/planning/race-forecasts' },
      { key: 'proposalReview', label: t('Proposal review'), title: t('Proposal review'), path: '/planning/proposal-review' },
    ],
    you,
  };
}

/** The path of the one sidebar item that is current: an item of its own wins over the phone's grouping. */
export function activeSideNavPath(nav: SideNav, pathname: string, isAthlete: boolean): string | null {
  const own = [...nav.main, ...nav.tools].find((item) => !isPrimaryKey(item.key)
    && (item.path === pathname || (item.key === 'strength' && pathname.startsWith('/strength/'))));
  if (own) return own.path;
  const primary = [...nav.main, nav.you].find((item) => isPrimaryNavItemActive(item.path, pathname, isAthlete));
  return primary?.path ?? null;
}

function isPrimaryKey(key: SideNavItem['key']): key is PrimaryNavKey {
  return key !== 'conversations' && key !== 'raceCalculator' && key !== 'raceForecasts' && key !== 'proposalReview' && key !== 'tips' && key !== 'strength';
}
