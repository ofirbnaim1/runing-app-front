import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, RefreshCw, Watch } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { requestGarminAuthorizationUrl } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { GlassCard } from '../components/glass';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { resolveAuthenticatedRoute, useSession } from '../session-provider';
import { isExplicitGarminReconnect, isGarminAppMoveNeeded, isGarminWorkoutImportBlocked, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';
import { loginRedirectState } from '../navigation/postLoginRedirect.ts';
import { t, tk } from '../i18n/i18n.ts';

// The Garmin permission toggles, named exactly as Garmin shows them.
const GARMIN_TOGGLES: { name: string; hint: string; key?: boolean }[] = [
  { name: 'Activities', hint: tk('Your runs') },
  { name: 'Workout import', hint: tk('Workouts for your watch'), key: true },
  { name: 'Daily health stats', hint: tk('Resting heart rate') },
];

export function ConnectGarmin() {
  const navigate = useNavigate();
  const location = useLocation();
  const { athleteEmail, authenticated, authContext, garmin, loading: sessionLoading, logout } = useSession();
  const [connectError, setConnectError] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const normalizedRole = (authContext?.role || '').trim().toLowerCase();
  // A connected athlete who turned off "Workout import", or who was sent here by an explicit
  // "Reconnect Garmin" (?reconnect=1, e.g. after Garmin rejected a push with 401/403), stays here.
  const workoutImportBlocked = isGarminWorkoutImportBlocked(garmin);
  const explicitReconnect = isExplicitGarminReconnect(location.search);
  // Asked by the server to move to the club's own Garmin app: connected, and still has to log in again.
  const appMoveNeeded = isGarminAppMoveNeeded(garmin);
  const stayWhileConnected = workoutImportBlocked || explicitReconnect || appMoveNeeded;
  const reconnecting = resolveGarminConnectionUi(garmin).kind === 'reconnect' || stayWhileConnected;

  useEffect(() => {
    if (sessionLoading) {
      return;
    }

    if (!authenticated) {
      navigate('/login', { replace: true, state: loginRedirectState(location) });
      return;
    }

    if (normalizedRole === 'owner' || normalizedRole === 'admin' || normalizedRole === 'coach') {
      navigate('/', { replace: true });
      return;
    }

    if ((garmin?.status === 'connected' || garmin?.status === 'syncing') && !stayWhileConnected) {
      navigate(resolveAuthenticatedRoute(authContext, garmin), { replace: true });
    }
  }, [authenticated, authContext, garmin, location, navigate, normalizedRole, sessionLoading, stayWhileConnected]);

  const selectedEmail = useMemo(() => {
    const authAthleteEmail = authContext?.athleteEmail?.trim() ?? '';
    if (authAthleteEmail) {
      return { email: authAthleteEmail, source: 'auth.athleteEmail' as const };
    }

    const legacyAthleteEmail = athleteEmail?.trim() ?? '';
    if (legacyAthleteEmail) {
      return { email: legacyAthleteEmail, source: 'session.athleteEmail' as const };
    }

    const authUserEmail = authContext?.user?.email?.trim() ?? '';
    if (normalizedRole === 'athlete' && authUserEmail) {
      return { email: authUserEmail, source: 'auth.user.email' as const };
    }

    if (authenticated) {
      return { email: '', source: 'authenticated-no-email' as const };
    }

    return { email: '', source: 'none' as const };
  }, [athleteEmail, authContext?.athleteEmail, authContext?.user?.email, authenticated, normalizedRole]);

  const handleConnect = async () => {
    if (!selectedEmail.email) {
      setConnectError(t('Please sign in again to connect Garmin.'));
      setTimeout(() => {
        void logout().finally(() => navigate('/login', { replace: true }));
      }, 1200);
      return;
    }

    setConnectError('');
    setIsConnecting(true);

    try {
      const authorizationUrl = await requestGarminAuthorizationUrl(selectedEmail.email);
      window.location.assign(authorizationUrl);
    } catch (error) {
      const message = toApiError(error).message;
      setConnectError(message);
      setIsConnecting(false);
    }
  };

  if (sessionLoading) {
    return <LoadingState />;
  }

  return (
    <GarminScreenFrame
      step={1}
      footerLead={t('By connecting, you agree to the')}
      topAction={(
        // This screen has no app shell, so this is the way out. It must never sign the athlete out.
        <button type="button" onClick={() => navigate('/')} className="g-btn min-h-11 shrink-0">
          {t('Not now')}
        </button>
      )}
    >
      {workoutImportBlocked ? (
        <GarminWorkoutPermissionWarning />
      ) : reconnecting ? (
        <p className="m-0 flex items-start gap-3 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3.5 t-small text-g-text" role="status">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-partial)]" aria-hidden="true" />
          {appMoveNeeded
            ? t('We moved to a new Garmin connection. Runs that already synced are still here.')
            : t('Your Garmin access expired. Runs that already synced are still here.')}
        </p>
      ) : null}

      <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4 [@media(max-height:700px)]:gap-3" aria-labelledby="connect-garmin-title">
        <div className="flex min-w-0 items-center gap-3">
          <GarminStateIcon tone="accent" size={48} className="[@media(max-height:700px)]:!size-10"><Watch /></GarminStateIcon>
          <h1 id="connect-garmin-title" className="g-h2 m-0 min-w-0">{reconnecting ? t('Reconnect Garmin') : t('Connect your Garmin account')}</h1>
        </div>


        <div className="flex min-w-0 flex-col gap-2" data-testid="garmin-toggles">
          <h2 className="g-label m-0">{t('On the Garmin page, keep all of these checked')}</h2>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {GARMIN_TOGGLES.map(({ name, hint, key }) => (
              <li
                key={name}
                className={`g-tile flex min-w-0 items-center justify-between gap-3 px-3 py-2.5 ${key ? 'border border-[rgba(245,199,107,0.5)]' : ''}`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Check className={`h-4 w-4 shrink-0 ${key ? 'text-[var(--g-partial)]' : 'text-g-accent'}`} aria-hidden="true" />
                  <bdi dir="ltr" className="t-body text-g-text">{name}</bdi>
                </span>
                <span className="t-small g-muted shrink-0">{t(hint)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleConnect}
            disabled={!selectedEmail.email || isConnecting}
            className="g-btn g-btn-accent g-btn-block h-[52px] t-lead"
          >
            {isConnecting ? t('Redirecting to Garmin...') : reconnecting ? t('Reconnect Garmin') : t('Connect to Garmin')}
          </button>

          {connectError && (
            <div className="flex items-start gap-2.5 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-2.5" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-missed)]" aria-hidden="true" />
              <p className="t-small m-0 min-w-0 text-[var(--g-negative)]">{connectError}</p>
            </div>
          )}
        </div>

      </GlassCard>
    </GarminScreenFrame>
  );
}
