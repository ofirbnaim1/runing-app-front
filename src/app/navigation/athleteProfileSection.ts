// The profile tab of the coach's athlete view has four sections behind chips. The URL remembers the section
// (?section=…) next to ?tab=profile, so a reload or Back lands on the same one.

export type AthleteProfileSection = 'goals' | 'paces' | 'metrics' | 'details';

export const ATHLETE_PROFILE_SECTIONS: readonly AthleteProfileSection[] = ['goals', 'paces', 'metrics', 'details'];
export const DEFAULT_ATHLETE_PROFILE_SECTION: AthleteProfileSection = 'goals';

const ALIASES: Record<string, AthleteProfileSection> = {
  goals: 'goals',
  races: 'goals',
  paces: 'paces',
  bests: 'paces',
  vdot: 'paces',
  metrics: 'metrics',
  zones: 'metrics',
  details: 'details',
  payment: 'details',
  payments: 'details',
  health: 'details',
};

/** The section named by a query string; the goals when absent or unknown. */
export function readAthleteProfileSection(search: string): AthleteProfileSection {
  const raw = new URLSearchParams(search).get('section')?.trim().toLowerCase() ?? '';
  return ALIASES[raw] ?? DEFAULT_ATHLETE_PROFILE_SECTION;
}

/** The query string with the section set (the default is left out), keeping other parameters. */
export function athleteProfileSectionSearch(section: AthleteProfileSection, currentSearch = ''): string {
  const params = new URLSearchParams(currentSearch);
  if (section === DEFAULT_ATHLETE_PROFILE_SECTION) params.delete('section');
  else params.set('section', section);
  const query = params.toString();
  return query ? `?${query}` : '';
}
