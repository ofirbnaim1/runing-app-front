import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Shield, Activity, Heart, TrendingUp, AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { requestGarminAuthorizationUrl } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { resolveAuthenticatedRoute, useSession } from '../session-provider';

// TODO(legal): the Terms of Service and Privacy Policy pages are not published yet. Set
// VITE_TERMS_URL / VITE_PRIVACY_URL once they exist; until then the names render as plain text.
const termsOfServiceUrl = (import.meta.env.VITE_TERMS_URL || '').trim();
const privacyPolicyUrl = (import.meta.env.VITE_PRIVACY_URL || '').trim();

export function ConnectGarmin() {
  const navigate = useNavigate();
  const { athleteEmail, authenticated, authContext, garmin, loading: sessionLoading, logout } = useSession();
  const [connectError, setConnectError] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const normalizedRole = (authContext?.role || '').trim().toLowerCase();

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

    if (garmin?.status === 'connected' || garmin?.status === 'syncing') {
      navigate(resolveAuthenticatedRoute(authContext, garmin), { replace: true });
    }
  }, [authenticated, authContext, garmin, navigate, normalizedRole, sessionLoading]);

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
    console.info('[garmin-connect-debug] connect button clicked');
    console.info('[garmin-connect-debug] auth email exists', Boolean(selectedEmail.email));
    console.info('[garmin-connect-debug] selected email source', selectedEmail.source);

    if (!selectedEmail.email) {
      setConnectError('Cannot start Garmin connection: missing authenticated email context. Please sign in again.');
      setTimeout(() => {
        void logout().finally(() => navigate('/login', { replace: true }));
      }, 1200);
      return;
    }

    setConnectError('');
    setIsConnecting(true);

    try {
      const authorizationUrl = await requestGarminAuthorizationUrl(selectedEmail.email);
      console.info('[garmin-connect-debug] connect/start called', true);
      console.info('[garmin-connect-debug] response type', 'authorizationUrl json');
      window.location.assign(authorizationUrl);
    } catch (error) {
      const message = toApiError(error).message;
      console.error('[garmin-connect-debug] connect/start failed', message);
      setConnectError(message);
      setIsConnecting(false);
    }
  };

  const handleBackToLogin = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (sessionLoading) {
    return <LoadingState />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col">
      {/* Header */}
      <div className="px-4 pt-8 pb-4">
        <button
          type="button"
          onClick={() => void handleBackToLogin()}
          className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm">Back to login</span>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col justify-center px-6 pb-12">
        <div className="max-w-md mx-auto w-full">
          {/* Garmin Logo Placeholder */}
          <div className="mb-8 flex justify-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-xl shadow-blue-600/30">
              <Activity className="w-8 h-8 text-white" strokeWidth={2.5} />
            </div>
          </div>

          {/* Title */}
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-3">Connect your Garmin account</h1>
            <p className="text-zinc-400 leading-relaxed">
              Link Garmin to receive workouts from your coach and sync completed activities back to the app.
            </p>
          </div>

          {/* Why Connect Section */}
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-300 mb-3">What we'll access:</h3>
            <div className="space-y-2">
              <Card className="p-3 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                    <TrendingUp className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="text-sm text-zinc-300">Workout activities and splits</div>
                </div>
              </Card>

              <Card className="p-3 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center flex-shrink-0">
                    <Heart className="w-4 h-4 text-red-400" />
                  </div>
                  <div className="text-sm text-zinc-300">Heart rate and performance data</div>
                </div>
              </Card>

              <Card className="p-3 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                    <Activity className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-sm text-zinc-300">Training metrics</div>
                </div>
              </Card>
            </div>
          </div>

          {/* Trust Message */}
          <Card className="p-4 bg-blue-500/5 border-blue-500/20 mb-6">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-medium text-blue-400 mb-1">Your data is secure</h4>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  We use your Garmin data only for workout analysis and coaching insights.
                </p>
              </div>
            </div>
          </Card>

          {/* Connect Button */}
          <button
            onClick={handleConnect}
            disabled={!selectedEmail.email || isConnecting}
            className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 transition-all duration-200"
          >
            {isConnecting ? 'Redirecting to Garmin...' : 'Connect to Garmin'}
          </button>

          {connectError && (
            <Card className="mt-4 p-4 bg-red-500/5 border-red-500/20">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm text-red-200">{connectError}</p>
                  <button
                    type="button"
                    onClick={() => void handleConnect()}
                    disabled={isConnecting || !selectedEmail.email}
                    className="inline-flex mt-2 text-sm text-blue-400 hover:text-blue-300 transition-colors disabled:opacity-60"
                  >
                    Try Garmin connection again
                  </button>
                </div>
              </div>
            </Card>
          )}

          {/* Privacy Note */}
          <div className="mt-6 text-center">
            <p className="text-xs text-zinc-500">
              By connecting, you agree to our{' '}
              {termsOfServiceUrl ? (
                <a href={termsOfServiceUrl} target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">Terms of Service</a>
              ) : 'Terms of Service'}
              {' '}and{' '}
              {privacyPolicyUrl ? (
                <a href={privacyPolicyUrl} target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">Privacy Policy</a>
              ) : 'Privacy Policy'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
