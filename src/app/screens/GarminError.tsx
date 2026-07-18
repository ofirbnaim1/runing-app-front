import { XCircle, RefreshCw, HelpCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { Card } from '../components/ui/card';
import { useEffect, useMemo, useState } from 'react';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import { toApiError } from '../api/client';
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
    const callbackErrorCode = searchParams.get('errorCode')?.trim() || '';
    const callbackMessage = searchParams.get('message')?.trim() || '';
    if (callbackErrorCode === 'GARMIN_ACCOUNT_ALREADY_CONNECTED') {
      return {
        title: 'Garmin account already connected',
        description: callbackMessage || 'This Garmin account is already connected to another app user.',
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
        title: 'Could not verify Garmin state',
        description: 'The frontend could not reach the backend connection-status endpoint. Try again in a moment.',
        buttonLabel: 'Try again',
        helpItems: [
          'Check your internet connection',
          'Verify the backend API is reachable',
          'Retry after a few seconds',
        ],
      };
    }

    switch (status?.status) {
      case 'reconnect_required':
        return {
          title: 'Reconnect Garmin',
          description: status.errorMessage || 'Your stored Garmin credentials are no longer valid. Reconnect your account to continue using Garmin features.',
          buttonLabel: 'Reconnect Garmin',
          helpItems: [
            'Your Garmin access token could not be refreshed',
            'Reconnect the same Garmin account to restore Garmin features',
            'After reconnecting, the backend will become the source of truth again',
          ],
        };
      case 'disconnected':
      case 'never_connected':
        return {
          title: 'Garmin is not connected',
          description: 'We could not find an active Garmin connection for this athlete. Connect Garmin to continue.',
          buttonLabel: 'Connect Garmin',
          helpItems: [
            'Make sure you completed the Garmin authorization flow',
            'If you refreshed during onboarding, restart the connection flow',
            'Your athlete email must stay the same throughout the flow',
          ],
        };
      case 'error':
        return {
          title: 'Garmin connection has an issue',
          description: status.errorMessage || 'The backend found an invalid Garmin connection state and could not continue.',
          buttonLabel: 'Try again',
          helpItems: [
            'The stored Garmin connection record may be incomplete',
            'Retry the connection flow to restore a clean state',
            'If the problem persists, inspect the backend connection record',
          ],
        };
      default:
        return {
          title: 'Connection failed',
          description: 'We could not confirm a valid Garmin connection from the backend.',
          buttonLabel: 'Try again',
          helpItems: [
            'Check your internet connection',
            'Make sure you approved the Garmin authorization request',
            'Retry the connection flow from the start',
          ],
        };
    }
  }, [searchParams, status, transportError]);

  if (sessionLoading || loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
        <Card className="max-w-md w-full p-6 bg-zinc-900/50 border-zinc-800 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
          <h2 className="text-xl font-semibold mb-2">Checking Garmin connection state</h2>
          <p className="text-sm text-zinc-400">Loading the latest backend status...</p>
        </Card>
      </div>
    );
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
            <p className="mt-3 text-xs text-zinc-500">Error code: {status.errorCode}</p>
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

        <div className="mt-6 text-center">
          <button className="text-sm text-blue-400 hover:text-blue-300 transition-colors">
            Contact support for help
          </button>
        </div>
      </div>
    </div>
  );
}
