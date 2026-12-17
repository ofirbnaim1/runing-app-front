// App usage (backend: api/me/page-views, api/coach/page-views). The athlete app reports each screen it opens;
// the coach reads, per screen, the opens and which athletes opened it.
import { apiClient } from './client';

export type PageView = { page: string; item?: string };

export type CoachPageViewAthlete = { athleteId: string; name: string; opens: number; lastOpenedOn: string };
/** An athlete who did not open a screen (or the app) in the period. */
export type CoachPageViewAbsent = { athleteId: string; name: string };
export type CoachPageViewRow = {
  page: string;
  item: string;
  opens: number;
  athletes: CoachPageViewAthlete[];
  /** Who did not open it in the period, by name. Missing from a server older than this list. */
  notOpened?: CoachPageViewAbsent[];
};
export type CoachPageViews = {
  days: number;
  fromDate: string;
  toDate: string;
  /** Every athlete of the club: the denominator of "N of M athletes". */
  athleteCount: number;
  /** Athletes who opened no screen at all in the period, by name. Missing from an older server. */
  notOpenedApp?: CoachPageViewAbsent[];
  /** Most opened first. */
  pages: CoachPageViewRow[];
};

export async function recordPageView(view: PageView): Promise<void> {
  await apiClient.post('/api/me/page-views', view);
}

export async function fetchCoachPageViews(days: number): Promise<CoachPageViews> {
  const response = await apiClient.get<CoachPageViews>('/api/coach/page-views', { params: { days } });
  return response.data;
}
