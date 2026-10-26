import { useEffect } from 'react';
import { reportAppMoved } from '../api/notifications';
import { useSession } from '../session-provider';
import { maybeReportAppMoved } from '../utils/appMoveReport';

/** Reports once per device that the installed app on coachofir.com has push on. Renders nothing. */
export function AppMovedReporter() {
  const { authenticated } = useSession();
  useEffect(() => {
    if (authenticated) void maybeReportAppMoved(reportAppMoved);
  }, [authenticated]);
  return null;
}
