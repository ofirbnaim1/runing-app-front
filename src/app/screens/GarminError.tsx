import { XCircle, RefreshCw, HelpCircle, ArrowLeft } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { useEffect, useMemo, useState } from 'react';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { useSession } from '../session-provider';
import { APP_NAME } from '../brand';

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
        description: `This Garmin account is already linked to another ${APP_NAME} account.`,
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
        description: `We could not reach ${APP_NAME} to check your Garmin connection. Please try again in a moment.`,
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
            `Stay signed in to the same ${APP_NAME} account from start to finish`,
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

  const reconnect = status?.status === 'reconnect_required';

  return (
    <GarminScreenFrame>
      <section className="g-solid g-card g-pad-lg flex min-w-0 flex-col gap-6" aria-labelledby="garmin-error-title">
        <div className="flex min-w-0 flex-col items-center gap-4 text-center" role="alert">
          <GarminStateIcon tone={reconnect ? 'partial' : 'missed'} size={80}>
            {reconnect ? <RefreshCw /> : <XCircle />}
          </GarminStateIcon>
          <div className="flex flex-col gap-2">
            <h1 id="garmin-error-title" className="g-h1">{content.title}</h1>
            <p className="g-sub m-0 leading-relaxed">{content.description}</p>
            {status?.errorCode && (
              <p className="g-small g-muted m-0 mt-1">Reference code: <span className="g-num">{status.errorCode}</span></p>
            )}
          </div>
        </div>

        <div className="g-tile flex min-w-0 items-start gap-3 p-4">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="g-h3 m-0 mb-2">What to check:</h2>
            <ul className="g-small g-sub m-0 flex list-none flex-col gap-1.5 p-0">
              {content.helpItems.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="g-dot mt-[7px] shrink-0" style={{ background: 'var(--g-planned)' }} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button type="button" onClick={handleTryAgain} className="g-btn g-btn-accent h-[52px] flex-1 text-[15px]">
            <RefreshCw aria-hidden="true" />
            {content.buttonLabel}
          </button>

          <button type="button" onClick={handleGoBack} className="g-btn h-[52px] flex-1">
            <ArrowLeft aria-hidden="true" />
            Go to dashboard
          </button>
        </div>

        {/* A "Contact support" action is intentionally not shown until a real support channel exists. */}
      </section>
    </GarminScreenFrame>
  );
}
