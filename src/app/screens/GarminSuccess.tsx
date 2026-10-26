import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { GarminVerifying } from '../components/auth/GarminScreenFrame';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';

/** Home reads this navigation state and shows a short "Garmin connected" toast. */
export const GARMIN_CONNECTED_STATE = { garminConnected: true } as const;

/**
 * No separate success screen: once Garmin reports the link, the athlete goes straight Home with a short toast.
 * A failed or missing link goes to the error screen.
 */
export function GarminSuccess() {
  const navigate = useNavigate();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      // On a direct page load the session is still loading; the effect runs again once it has.
      if (sessionLoading) {
        return;
      }

      if (!athleteEmail) {
        navigate('/login', { replace: true });
        return;
      }

      try {
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (cancelled) {
          return;
        }

        if (next.status === 'connected' || next.status === 'syncing') {
          updateGarminStatus(next);
          navigate('/', { replace: true, state: GARMIN_CONNECTED_STATE });
          return;
        }

        navigate('/garmin-error', { replace: true });
      } catch (err) {
        if (!cancelled) {
          console.error(toApiError(err).message);
          navigate('/garmin-error', { replace: true });
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, navigate, sessionLoading, updateGarminStatus]);

  return <GarminVerifying />;
}
