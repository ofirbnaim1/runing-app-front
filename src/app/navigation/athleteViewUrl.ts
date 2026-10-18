// The coach's athlete overview keeps who and how it is viewing in the URL, so Back from a workout,
// a reload or a shared link lands on the same athlete or group:
//   /planning/athlete-view?athleteId=…            (default "View by: Athlete")
//   /planning/athlete-view?view=group&groupId=…

export type AthleteViewMode = 'athlete' | 'group';

export type AthleteViewUrlState = {
  view: AthleteViewMode;
  athleteId: string;
  groupId: string;
};

export function readAthleteViewParams(search: string): AthleteViewUrlState {
  const params = new URLSearchParams(search);
  return {
    view: params.get('view') === 'group' ? 'group' : 'athlete',
    athleteId: params.get('athleteId')?.trim() || '',
    groupId: params.get('groupId')?.trim() || '',
  };
}

function setOrDelete(params: URLSearchParams, name: string, value: string) {
  if (value) {
    params.set(name, value);
  } else {
    params.delete(name);
  }
}

/** The query string for a view, keeping unrelated parameters. The athlete view is the default. */
export function athleteViewSearch(state: AthleteViewUrlState, currentSearch = ''): string {
  const params = new URLSearchParams(currentSearch);
  setOrDelete(params, 'view', state.view === 'group' ? 'group' : '');
  setOrDelete(params, 'athleteId', state.athleteId.trim());
  setOrDelete(params, 'groupId', state.view === 'group' ? state.groupId.trim() : '');
  const query = params.toString();
  return query ? `?${query}` : '';
}

// ---------------------------------------------------------------------------------------------
// Tabs of the athlete view: board · performance · conversations · profile. The URL remembers the tab
// (?tab=…). Old links used other words for the same places, so they still land on the right tab.

export type AthleteViewTab = 'board' | 'performance' | 'conversations' | 'profile';

export const ATHLETE_VIEW_TABS: readonly AthleteViewTab[] = ['board', 'performance', 'conversations', 'profile'];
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
