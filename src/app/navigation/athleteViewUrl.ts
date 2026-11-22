// The coach's athlete overview keeps who it is viewing in the URL, so Back from a workout,
// a reload or a shared link lands on the same athlete:
//   /planning/athlete-view?athleteId=…
// The old group overview (?view=group&groupId=…) is gone; those links are redirected to the Athletes screen.

export type AthleteViewUrlState = {
  athleteId: string;
};

export function readAthleteViewParams(search: string): AthleteViewUrlState {
  const params = new URLSearchParams(search);
  return { athleteId: params.get('athleteId')?.trim() || '' };
}

function setOrDelete(params: URLSearchParams, name: string, value: string) {
  if (value) {
    params.set(name, value);
  } else {
    params.delete(name);
  }
}

/** The query string for a view, keeping unrelated parameters. */
export function athleteViewSearch(state: AthleteViewUrlState, currentSearch = ''): string {
  const params = new URLSearchParams(currentSearch);
  setOrDelete(params, 'view', '');
  setOrDelete(params, 'groupId', '');
  setOrDelete(params, 'athleteId', state.athleteId.trim());
  const query = params.toString();
  return query ? `?${query}` : '';
}

// ---------------------------------------------------------------------------------------------
// Tabs of the athlete view: board · performance · conversations · profile · intake. The URL remembers the tab
// (?tab=…). Old links used other words for the same places, so they still land on the right tab.

export type AthleteViewTab = 'board' | 'performance' | 'conversations' | 'profile' | 'intake';

export const ATHLETE_VIEW_TABS: readonly AthleteViewTab[] = ['board', 'performance', 'conversations', 'profile', 'intake'];
export const DEFAULT_ATHLETE_VIEW_TAB: AthleteViewTab = 'board';

const TAB_ALIASES: Record<string, AthleteViewTab> = {
  board: 'board',
  calendar: 'board',
  week: 'board',
  workouts: 'board',
  performance: 'performance',
  stats: 'performance',
  load: 'performance',
  fitness: 'performance',
  conversations: 'conversations',
  conversation: 'conversations',
  messages: 'conversations',
  threads: 'conversations',
  chat: 'conversations',
  profile: 'profile',
  goals: 'profile',
  details: 'profile',
  intake: 'intake',
  questionnaire: 'intake',
};

/** The tab named by a query string; the board when absent or unknown. */
export function readAthleteViewTab(search: string): AthleteViewTab {
  const raw = new URLSearchParams(search).get('tab')?.trim().toLowerCase() ?? '';
  return TAB_ALIASES[raw] ?? DEFAULT_ATHLETE_VIEW_TAB;
}

/** The query string with the tab set (the default tab is left out), keeping other parameters. */
export function athleteViewTabSearch(tab: AthleteViewTab, currentSearch = ''): string {
  const params = new URLSearchParams(currentSearch);
  setOrDelete(params, 'tab', tab === DEFAULT_ATHLETE_VIEW_TAB ? '' : tab);
  const query = params.toString();
  return query ? `?${query}` : '';
}
