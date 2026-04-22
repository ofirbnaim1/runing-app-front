import { Loader2, Shield, AlertCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { toApiError } from '../api/client';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { useSession } from '../session-provider';

const POLL_INTERVAL_MS = 2500;

export function GarminLoading() {
  const navigate = useNavigate();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();
  const [status, setStatus] = useState<GarminConnectionStatusDto | null>(null);
  const [error, setError] = useState('');

  const progress = useMemo(() => {
    if (!status) {
      return 0;
    }

    if (status.status === 'syncing') {
      return 2;
    }

    if (status.status === 'connected') {
      return 3;
    }

    return 1;
  }, [status]);

  useEffect(() => {
    if (sessionLoading || !athleteEmail) {
      return;
    }

    let cancelled = false;

    const poll = async () => {
      try {
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (cancelled) {
          return;
        }

        setStatus(next);
        updateGarminStatus(next);
        setError('');

        if (next.status === 'connected' || next.status === 'syncing') {
          navigate('/garmin-success', { replace: true });
          return;
        }

        if (
          next.status === 'never_connected' ||
          next.status === 'disconnected' ||
          next.status === 'reconnect_required' ||
          next.status === 'error'
        ) {
          navigate('/garmin-error', { replace: true });
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
          navigate('/garmin-error', { replace: true });
        }
      }
    };

    poll();
    const interval = window.setInterval(poll, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [athleteEmail, navigate, sessionLoading, updateGarminStatus]);

  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
          <p className="text-sm text-zinc-300">Loading session state...</p>
        </Card>
      </div>
    );
  }

  if (!athleteEmail) {
    return (
      <div
        className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6"
        style={{
          background: 'radial-gradient(circle at center, rgb(59, 130, 246, 0.05) 0%, rgb(9, 9, 11) 50%)'
        }}
      >
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <h2 className="text-xl font-semibold mb-2">Missing athlete context</h2>
          <p className="text-sm text-zinc-400 mb-4">Go back to login before starting the Garmin connection flow.</p>
          <button
            onClick={() => navigate('/login')}
            className="px-4 py-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors"
          >
            Back to login
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6"
      style={{
        background: 'radial-gradient(circle at center, rgb(59, 130, 246, 0.05) 0%, rgb(9, 9, 11) 50%)'
      }}
    >
      <div className="max-w-md w-full text-center">
        <div className="mb-8 flex justify-center">
          <div className="relative">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-2xl shadow-blue-500/30 animate-pulse">
              <Loader2 className="w-10 h-10 text-white animate-spin" />
            </div>
            <div className="absolute inset-0 w-20 h-20 rounded-full border-4 border-blue-500/20 animate-ping" />
          </div>
        </div>

        <h2 className="text-2xl font-bold mb-2">Connecting to Garmin</h2>
        <p className="text-zinc-400 mb-8">
          We&apos;re checking your Garmin connection and waiting for the backend to confirm the final state.
        </p>

        <div className="space-y-3 mb-8">
          <div className="flex items-center gap-3 text-sm">
            <div className={`w-2 h-2 rounded-full transition-all duration-300 ${progress >= 0 ? 'bg-blue-500' : 'bg-zinc-700'} ${progress === 0 ? 'animate-pulse' : ''}`} />
            <span className={`transition-colors duration-300 ${progress >= 0 ? 'text-zinc-300' : 'text-zinc-600'}`}>Establishing secure connection</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className={`w-2 h-2 rounded-full transition-all duration-300 ${progress >= 1 ? 'bg-blue-500' : 'bg-zinc-700'} ${progress === 1 ? 'animate-pulse' : ''}`} />
            <span className={`transition-colors duration-300 ${progress >= 1 ? 'text-zinc-300' : 'text-zinc-600'}`}>Verifying stored Garmin credentials</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className={`w-2 h-2 rounded-full transition-all duration-300 ${progress >= 2 ? 'bg-blue-500' : 'bg-zinc-700'} ${progress === 2 ? 'animate-pulse' : ''}`} />
            <span className={`transition-colors duration-300 ${progress >= 2 ? 'text-zinc-300' : 'text-zinc-600'}`}>Syncing your activities</span>
          </div>
        </div>

        {status?.status === 'syncing' && (
          <p className="text-xs text-zinc-500 mb-6">Connection confirmed. Initial backfill is still running.</p>
        )}

        {error && (
          <p className="text-xs text-red-400 mb-6">{error}</p>
        )}

        <div className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-900/50 border border-zinc-800 rounded-full text-xs text-zinc-400">
          <Shield className="w-3 h-3 text-emerald-400" />
          <span>Secure OAuth 2.0 Connection</span>
        </div>
      </div>
    </div>
  );
}
