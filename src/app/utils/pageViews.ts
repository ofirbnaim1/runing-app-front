// App usage: which athlete screen a URL is, and the name the coach reads for it.
// The page keys are stored by the backend (PageViewService), so a key never changes once it is in use.
import type { CoachPageViewRow, PageView } from '../api/page-views.ts';
import { workoutById } from '../components/strength/strength-workouts.ts';
import { t } from '../i18n/i18n.ts';

const EXACT: Record<string, string> = {
  '/': 'home',
  '/workouts': 'workouts',
  '/compare': 'compare',
  '/progress': 'progress',
  '/strength': 'strength',
  '/messages': 'messages',
  '/me': 'me',
  '/past-runs': 'past-runs',
  '/tips': 'tips',
};

/** The athlete screen behind a path, or null for a screen that is not counted (sign-in, onboarding, coach screens). */
export function pageViewOf(pathname: string): PageView | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const exact = EXACT[path];
  if (exact) return { page: exact };

  const strength = /^\/strength\/([A-Za-z0-9_-]{1,40})$/.exec(path);
  if (strength) return { page: 'strength-workout', item: strength[1] };
  if (/^\/workouts\/scheduled\/[^/]+$/.test(path)) return { page: 'planned-workout' };
  if (/^\/workout\/[^/]+$/.test(path)) return { page: 'run' };
  return null;
}

const LABELS: Record<string, () => string> = {
  home: () => t('Home'),
  workouts: () => t('Workouts'),
  'planned-workout': () => t('Planned workout page'),
  run: () => t('Run page'),
  compare: () => t('Compare'),
  progress: () => t('Progress screen'),
  strength: () => t('Strength workouts'),
  messages: () => t('Messages'),
  me: () => t('Profile screen'),
  'past-runs': () => t('Past runs screen'),
  tips: () => t('Tips corner'),
};

/** The screen's name for the coach. A key this version does not know shows as it is. */
export function pageViewLabel(row: Pick<CoachPageViewRow, 'page' | 'item'>): string {
  if (row.page === 'strength-workout') {
    const name = workoutById(row.item)?.name ?? row.item;
    return name ? t('Strength · {name}', { name }) : t('Strength workouts');
  }
  return LABELS[row.page]?.() ?? row.page;
}

/** Share of the club's athletes who opened the screen, 0 to 1. */
export function pageViewReach(row: Pick<CoachPageViewRow, 'athletes'>, athleteCount: number): number {
  return athleteCount > 0 ? Math.min(1, row.athletes.length / athleteCount) : 0;
}
