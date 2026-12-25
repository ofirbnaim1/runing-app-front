// 2026-12-25, the coach: "beside the name on the board, a mark that shows who has no season plan". The server's
// proposal readiness already says, per athlete, approved / draft / none (one call for the whole club). A draft is not
// a season plan the week proposal builds from (the server lists it as a gap too), so it gets the mark, with its own words.

export type SeasonPlanMark = 'none' | 'draft';

/** The mark beside an athlete's name: none for an approved plan or a state this client does not know. */
export function seasonPlanMark(state: string | null | undefined): SeasonPlanMark | null {
  if (state === 'none') return 'none';
  if (state === 'draft') return 'draft';
  return null;
}

/** The coach's athlete page; the board passes itself (this exact week) as the place its Back returns to. */
export function boardAthletePagePath(athleteId: string): string {
  return `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
}
