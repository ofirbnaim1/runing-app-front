import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, RefreshCw, Shield, Watch } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { requestGarminAuthorizationUrl } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { resolveAuthenticatedRoute, useSession } from '../session-provider';
import { isExplicitGarminReconnect, isGarminWorkoutImportBlocked, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';
import { t, tk } from '../i18n/i18n.ts';

const ACCESS_ITEMS: { label: string; hint?: string }[] = [
  { label: tk('Workout activities and splits') },
  { label: tk('Heart rate and performance data') },
  { label: tk('Training metrics') },
  { label: tk("Your coach's workouts, sent to your watch"), hint: tk("Keep 'Workout import' turned on so they arrive.") },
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
  const stayWhileConnected = workoutImportBlocked || explicitReconnect;
  const reconnecting = resolveGarminConnectionUi(garmin).kind === 'reconnect' || stayWhileConnected;

  useEffect(() => {
    if (sessionLoading) {
      return;
    }

    if (!authenticated) {
      navigate('/login', { replace: true });
      return;
    }

    if (normalizedRole === 'owner' || normalizedRole === 'admin' || normalizedRole === 'coach') {
      navigate('/', { replace: true });
      return;
    }

    if ((garmin?.status === 'connected' || garmin?.status === 'syncing') && !stayWhileConnected) {
      navigate(resolveAuthenticatedRoute(authContext, garmin), { replace: true });
    }
  }, [authenticated, authContext, garmin, navigate, normalizedRole, sessionLoading, stayWhileConnected]);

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
        <p className="m-0 flex items-start gap-3 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3.5 text-sm text-g-text" role="status">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-partial)]" aria-hidden="true" />
          {t('Your Garmin access expired. Runs that already synced are still here.')}
        </p>
      ) : null}

      <section className="g-solid g-card g-pad-lg flex min-w-0 flex-col gap-6" aria-labelledby="connect-garmin-title">
        <div className="flex min-w-0 flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-start">
          <GarminStateIcon tone="accent" size={64}><Watch /></GarminStateIcon>
          <div className="flex min-w-0 flex-col gap-2">
            <h1 id="connect-garmin-title" className="g-h1">{t('Connect your Garmin account')}</h1>
            <p className="g-sub m-0 leading-relaxed">
              {t('Link Garmin to receive workouts from your coach and sync completed activities back to the app.')}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="g-label m-0">{t("What we'll access")}</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {ACCESS_ITEMS.map(({ label, hint }) => (
              <li key={label} className="g-tile flex min-w-0 items-start gap-3 px-4 py-3 text-sm text-g-text">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  {t(label)}
                  {hint ? <span className="g-small g-muted">{t(hint)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start gap-3 rounded-g-md border border-g-hair bg-[rgba(147,164,255,0.06)] p-4">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="m-0 text-sm font-semibold text-g-text">{t('Your data is secure')}</h3>
            <p className="g-small g-sub m-0 mt-1 leading-relaxed">
              {t('We use your Garmin data only for workout analysis and coaching insights.')}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={handleConnect}
            disabled={!selectedEmail.email || isConnecting}
            className="g-btn g-btn-accent g-btn-block h-[52px] text-[15px]"
          >
            {isConnecting ? t('Redirecting to Garmin...') : reconnecting ? t('Reconnect Garmin') : t('Connect to Garmin')}
          </button>

          {connectError && (
            <div className="flex items-start gap-3 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-missed)]" aria-hidden="true" />
              <p className="m-0 min-w-0 text-sm text-[var(--g-negative)]">{connectError}</p>
            </div>
          )}
        </div>

        <p className="g-small g-muted m-0 text-center">
          {t('By connecting, you agree to our')}{' '}
          <Link to="/terms" className="g-link inline-flex min-h-11 items-center">{t('Terms of Service')}</Link>
          {' '}{t('and')}{' '}
          <Link to="/privacy" className="g-link inline-flex min-h-11 items-center">{t('Privacy Policy')}</Link>
        </p>
      </section>
    </GarminScreenFrame>
  );
}
