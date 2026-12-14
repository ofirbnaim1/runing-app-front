import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { recordPageView } from '../api/page-views';
import { normalizeNavRole } from '../navigation/primaryNavigation';
import { useSession } from '../session-provider';
import { pageViewOf } from '../utils/pageViews';

/**
 * Counts each athlete screen that opens, for the coach's "שימוש באפליקציה" card on Today. Athletes only: a coach's
 * own screens are never counted. Silent: a failed report changes nothing on screen. Renders nothing.
 */
export function PageViewReporter() {
  const { authenticated, authContext } = useSession();
  const location = useLocation();
  const isAthlete = authenticated && normalizeNavRole(authContext?.role) === 'athlete';
  // One report per history entry, also when the effect runs twice.
  const reported = useRef<string | null>(null);

  useEffect(() => {
    if (!isAthlete) return;
    const view = pageViewOf(location.pathname);
    const entry = `${location.key}|${location.pathname}`;
    if (!view || reported.current === entry) return;
    reported.current = entry;
    recordPageView(view).catch(() => undefined);
  }, [isAthlete, location.key, location.pathname]);

  return null;
}
