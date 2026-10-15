import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, RefreshCw, Shield, Watch } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { requestGarminAuthorizationUrl } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { resolveAuthenticatedRoute, useSession } from '../session-provider';
import { isExplicitGarminReconnect, isGarminWorkoutImportBlocked, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';

// TODO(legal): the Terms of Service and Privacy Policy pages are not published yet. Set
// VITE_TERMS_URL / VITE_PRIVACY_URL once they exist; until then the names render as plain text.
const termsOfServiceUrl = (import.meta.env.VITE_TERMS_URL || '').trim();
const privacyPolicyUrl = (import.meta.env.VITE_PRIVACY_URL || '').trim();

const ACCESS_ITEMS: { label: string; hint?: string }[] = [
  { label: 'Workout activities and splits' },
  { label: 'Heart rate and performance data' },
  { label: 'Training metrics' },
  { label: "Your coach's workouts, sent to your watch", hint: "Keep 'Workout import' turned on so they arrive." },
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
      setConnectError('Please sign in again to connect Garmin.');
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
        <button type="button" onClick={() => navigate('/')} className="g-btn shrink-0">
          Not now
        </button>
      )}
    >
      {workoutImportBlocked ? (
        <GarminWorkoutPermissionWarning />
      ) : reconnecting ? (
        <p className="m-0 flex items-start gap-3 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3.5 text-sm text-g-text" role="status">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-partial)]" aria-hidden="true" />
          Your Garmin access expired. Runs that already synced are still here.
        </p>
      ) : null}

      <section className="g-solid g-card g-pad-lg flex min-w-0 flex-col gap-6" aria-labelledby="connect-garmin-title">
        <div className="flex min-w-0 flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left">
          <GarminStateIcon tone="accent" size={64}><Watch /></GarminStateIcon>
          <div className="flex min-w-0 flex-col gap-2">
            <h1 id="connect-garmin-title" className="g-h1">Connect your Garmin account</h1>
            <p className="g-sub m-0 leading-relaxed">
              Link Garmin to receive workouts from your coach and sync completed activities back to the app.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="g-label m-0">What we&apos;ll access</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {ACCESS_ITEMS.map(({ label, hint }) => (
              <li key={label} className="g-tile flex min-w-0 items-start gap-3 px-4 py-3 text-sm text-g-text">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  {label}
                  {hint ? <span className="g-small g-muted">{hint}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start gap-3 rounded-g-md border border-g-hair bg-[rgba(147,164,255,0.06)] p-4">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="m-0 text-sm font-semibold text-g-text">Your data is secure</h3>
            <p className="g-small g-sub m-0 mt-1 leading-relaxed">
              We use your Garmin data only for workout analysis and coaching insights.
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
            {isConnecting ? 'Redirecting to Garmin...' : reconnecting ? 'Reconnect Garmin' : 'Connect to Garmin'}
          </button>

          {connectError && (
            <div className="flex items-start gap-3 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-missed)]" aria-hidden="true" />
              <p className="m-0 min-w-0 text-sm text-[var(--g-negative)]">{connectError}</p>
            </div>
          )}
        </div>

        <p className="g-small g-muted m-0 text-center">
          By connecting, you agree to our{' '}
          {termsOfServiceUrl ? (
            <a href={termsOfServiceUrl} target="_blank" rel="noreferrer" className="g-link">Terms of Service</a>
          ) : 'Terms of Service'}
          {' '}and{' '}
          {privacyPolicyUrl ? (
            <a href={privacyPolicyUrl} target="_blank" rel="noreferrer" className="g-link">Privacy Policy</a>
          ) : 'Privacy Policy'}
        </p>
      </section>
    </GarminScreenFrame>
  );
}
