import { XCircle, RefreshCw, HelpCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { Card } from '../components/ui/card';
import { useEffect, useMemo, useState } from 'react';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { useSession } from '../session-provider';

export function GarminError() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<GarminConnectionStatusDto | null>(null);
  const [transportError, setTransportError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (sessionLoading) {
        return;
      }

      if (!athleteEmail) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (cancelled) {
          return;
        }

        if (next.status === 'connected' || next.status === 'syncing') {
          updateGarminStatus(next);
          navigate('/garmin-success', { replace: true });
          return;
        }

        setStatus(next);
        updateGarminStatus(next);
        setTransportError('');
      } catch (err) {
        if (!cancelled) {
          setStatus(null);
          setTransportError(toApiError(err).message);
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

  const handleTryAgain = () => {
    navigate('/connect-garmin');
  };

  const handleGoBack = () => {
    navigate(athleteEmail ? '/' : '/welcome');
  };

  const content = useMemo(() => {
    // The callback "message" parameter is not shown: it is technical and could carry arbitrary text.
    const callbackErrorCode = searchParams.get('errorCode')?.trim() || '';
    if (callbackErrorCode === 'GARMIN_ACCOUNT_ALREADY_CONNECTED') {
      return {
        title: 'Garmin account already connected',
        description: 'This Garmin account is already linked to another RunCompare account.',
        buttonLabel: 'Try again',
        helpItems: [
          'Sign out of Garmin in this browser before reconnecting',
          'Use the correct Garmin account for this athlete',
          'If needed, retry in a private or incognito window',
        ],
      };
    }

    if (transportError) {
      return {
        title: 'Could not check your Garmin connection',
        description: 'We could not reach RunCompare to check your Garmin connection. Please try again in a moment.',
        buttonLabel: 'Try again',
        helpItems: [
          'Check your internet connection',
          'Wait a few seconds and try again',
          'If it keeps happening, try again later',
        ],
      };
    }

    switch (status?.status) {
      case 'reconnect_required':
        return {
          title: 'Reconnect Garmin',
          description: 'Garmin needs you to sign in again before your runs can keep syncing. Runs that already synced are safe.',
          buttonLabel: 'Reconnect Garmin',
          helpItems: [
            'Your Garmin sign-in has expired',
            'Reconnect the same Garmin account you used before',
            'New runs start syncing again right after you reconnect',
          ],
        };
      case 'disconnected':
      case 'never_connected':
        return {
          title: 'Garmin is not connected',
          description: 'Your account is not connected to Garmin yet. Connect it to start syncing your runs.',
          buttonLabel: 'Connect Garmin',
          helpItems: [
            'Make sure you finished the Garmin sign-in and approved access',
            'If the page was refreshed during sign-in, start again',
            'Stay signed in to the same RunCompare account from start to finish',
          ],
        };
      case 'error':
        return {
          title: 'Something went wrong with your Garmin connection',
          description: 'We could not finish setting up your Garmin connection. Connecting again usually fixes this.',
          buttonLabel: 'Try again',
          helpItems: [
            'Start the Garmin connection again',
            'Approve access on the Garmin page when asked',
            'If it keeps failing, let your coach know',
          ],
        };
      default:
        return {
          title: 'Connection failed',
          description: 'We could not confirm your Garmin connection.',
          buttonLabel: 'Try again',
          helpItems: [
            'Check your internet connection',
            'Make sure you approved access on the Garmin page',
            'Start the connection again from the beginning',
          ],
        };
    }
  }, [searchParams, status, transportError]);

  if (sessionLoading || loading) {
    return <LoadingState />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
      <div className="max-w-md w-full">
        <div className="mb-8 flex justify-center">
          <div className="w-24 h-24 rounded-full bg-gradient-to-br from-red-500/20 to-red-600/20 border-2 border-red-500/30 flex items-center justify-center shadow-xl shadow-red-500/20">
            <XCircle className="w-14 h-14 text-red-400" strokeWidth={2} />
          </div>
        </div>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-3">{content.title}</h1>
          <p className="text-zinc-400 leading-relaxed">{content.description}</p>
          {status?.errorCode && (
            <p className="mt-3 text-xs text-zinc-500">Reference code: {status.errorCode}</p>
          )}
        </div>

        <Card className="p-4 bg-zinc-900/50 border-zinc-800 mb-6">
          <div className="flex items-start gap-3 mb-3">
            <HelpCircle className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-medium mb-2">What to check:</h3>
              <ul className="text-xs text-zinc-400 space-y-1.5">
                {content.helpItems.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-blue-400 mt-1">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>

        <div className="space-y-3">
          <button
            onClick={handleTryAgain}
            className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 transition-all duration-200 flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-5 h-5" />
            {content.buttonLabel}
          </button>

          <button
            onClick={handleGoBack}
            className="w-full py-3 px-6 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 rounded-xl font-medium text-white transition-all duration-200 flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-5 h-5" />
            Go to dashboard
          </button>
        </div>

        {/* A "Contact support" action is intentionally not shown until a real support channel exists. */}
      </div>
    </div>
  );
}
