import { CheckCircle2, Activity, TrendingUp, Sparkles, ChevronRight, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { useEffect, useState } from 'react';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';

export function GarminSuccess() {
  const navigate = useNavigate();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();
  const [showContent, setShowContent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<GarminConnectionStatusDto | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!athleteEmail) {
        navigate('/login', { replace: true });
        return;
      }

      try {
        setLoading(true);
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (cancelled) {
          return;
        }

        if (next.status === 'connected' || next.status === 'syncing') {
          setStatus(next);
          updateGarminStatus(next);
          window.setTimeout(() => setShowContent(true), 100);
          return;
        }

        navigate('/garmin-error', { replace: true });
      } catch (err) {
        if (!cancelled) {
          console.error(toApiError(err).message);
          navigate('/garmin-error', { replace: true });
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, navigate, sessionLoading, updateGarminStatus]);

  const handleStart = () => {
    navigate('/');
  };

  if (sessionLoading || loading || !status) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mx-auto mb-3" />
          <h2 className="text-xl font-semibold mb-2">Confirming Garmin connection</h2>
          <p className="text-sm text-zinc-400">We&apos;re loading the latest connection state from the backend.</p>
        </Card>
      </div>
    );
  }

  const syncing = status.status === 'syncing';

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
      <div className={`max-w-md w-full transition-all duration-500 ${showContent ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
        <div className="mb-8 flex justify-center">
          <div className="relative">
            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center shadow-2xl shadow-emerald-500/30 animate-in zoom-in duration-300">
              <CheckCircle2 className="w-14 h-14 text-white" strokeWidth={2.5} />
            </div>
            <div className="absolute inset-0 w-24 h-24 rounded-full border-4 border-emerald-500/20 animate-ping" />
          </div>
        </div>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-3">{syncing ? 'Garmin connected, sync in progress' : 'Garmin connected!'}</h1>
          <p className="text-zinc-400 leading-relaxed">
            {syncing
              ? 'Your account is linked and the initial Garmin sync is still running. You can continue into the app while the backend finishes processing.'
              : 'Your account is linked and ready. We can now analyze workouts from the backend as the single source of truth.'}
          </p>
        </div>

        <div className="space-y-3 mb-8">
          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                <Activity className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium mb-1">Workout Analysis</h3>
                <p className="text-xs text-zinc-400">Your persisted Garmin workouts are available for details and comparisons.</p>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-cyan-500/10 flex items-center justify-center flex-shrink-0">
                <TrendingUp className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium mb-1">Progress Tracking</h3>
                <p className="text-xs text-zinc-400">Home and Workouts now read the live backend connection state on refresh.</p>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-pink-500/10 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-5 h-5 text-pink-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium mb-1">Reliable connection state</h3>
                <p className="text-xs text-zinc-400">
                  Status source: {status.status}
                  {status.lastSyncAt ? ` • Last sync ${status.lastSyncAt}` : ''}
                </p>
              </div>
            </div>
          </Card>
        </div>

        <button
          onClick={handleStart}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 rounded-xl font-semibold text-white shadow-lg shadow-emerald-500/30 hover:shadow-emerald-500/40 transition-all duration-200 flex items-center justify-center gap-2"
        >
          Continue to dashboard
          <ChevronRight className="w-5 h-5" />
        </button>

        <div className="mt-6 text-center">
          <p className="text-xs text-zinc-500">
            {syncing ? 'Background sync is still running.' : 'Connection confirmed by backend status endpoint.'}
          </p>
        </div>
      </div>
    </div>
  );
}
