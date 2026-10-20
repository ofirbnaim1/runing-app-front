import { useEffect } from 'react';
import { useSession } from '../../session-provider';
import { fetchClubBranding } from '../../api/runcompare';
import { setAppName } from '../../brand';

/** After sign-in, applies the app name the club owner chose (and caches it for the next boot splash). */
export function AppNameSync() {
  const { authenticated, authContext } = useSession();
  const clubId = authContext?.club?.clubId || '';
  useEffect(() => {
    if (!authenticated || !clubId) return undefined;
    let alive = true;
    fetchClubBranding().then((branding) => { if (alive) setAppName(branding.appName); }).catch(() => { /* keep the cached name */ });
    return () => { alive = false; };
  }, [authenticated, clubId]);
  return null;
}
