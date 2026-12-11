import { useEffect } from 'react';
import { reportAppState } from '../api/notifications';
import { useSession } from '../session-provider';
import { maybeReportAppState } from '../utils/appMoveReport';

/** Reports what this device is on coachofir.com (installed? notifications on?), once per state. Renders nothing. */
export function AppMovedReporter() {
  const { authenticated } = useSession();
  useEffect(() => {
    if (authenticated) void maybeReportAppState(reportAppState);
  }, [authenticated]);
  return null;
}
