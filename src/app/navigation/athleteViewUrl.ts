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
