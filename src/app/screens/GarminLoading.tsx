import { Loader2, Shield, AlertCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { toApiError } from '../api/client';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { LoadingState } from '../components/LoadingState';
import { useSession } from '../session-provider';
import { APP_NAME } from '../brand';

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

    if (status.status === 'connected' || status.status === 'syncing') {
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
    return <LoadingState />;
  }

  if (!athleteEmail) {
    return (
      <GarminScreenFrame>
        <section className="g-solid g-card g-pad-lg flex min-w-0 flex-col items-center gap-4 text-center" role="alert">
          <GarminStateIcon tone="missed"><AlertCircle /></GarminStateIcon>
          <h1 className="g-h2 m-0">Please sign in again</h1>
          <p className="g-sub m-0">Sign in to {APP_NAME}, then connect Garmin again.</p>
          <button type="button" onClick={() => navigate('/login')} className="g-btn g-btn-accent">
            Back to login
          </button>
        </section>
      </GarminScreenFrame>
    );
  }

  const steps = ['Establishing secure connection', 'Verifying Garmin authorization', 'Saving your connection'];

  return (
    <GarminScreenFrame>
      <section className="g-solid g-card g-pad-lg flex min-w-0 flex-col items-center gap-5 text-center" aria-labelledby="garmin-loading-title" aria-busy="true">
        <GarminStateIcon tone="planned" size={80}><Loader2 className="animate-spin" /></GarminStateIcon>
        <div className="flex flex-col gap-2">
          <h1 id="garmin-loading-title" className="g-h1">Connecting to Garmin</h1>
          <p className="g-sub m-0">We&apos;re confirming your Garmin connection with the app.</p>
        </div>

        <ol className="m-0 flex w-full max-w-sm list-none flex-col gap-3 p-0 text-left" aria-label="Connection progress">
          {steps.map((label, index) => {
            const reached = progress >= index;
            const current = progress === index;
            return (
              <li key={label} className="flex items-center gap-3 text-sm" aria-current={current ? 'step' : undefined}>
                <span
                  className={`h-2 w-2 shrink-0 rounded-full transition-colors duration-300 ${current ? 'animate-pulse' : ''}`}
                  style={{ background: reached ? 'var(--g-planned)' : 'var(--g-hair-strong)' }}
                  aria-hidden="true"
                />
                <span className={reached ? 'text-g-text-2' : 'text-g-muted'}>{label}</span>
              </li>
            );
          })}
        </ol>

        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {(status?.status === 'connected' || status?.status === 'syncing') && (
            <p className="g-small g-muted m-0">Connection confirmed. You can continue to the app.</p>
          )}
          {error && (
            <p className="m-0 text-xs text-[var(--g-negative)]">{error}</p>
          )}
        </div>

        <span className="g-badge g-badge-neutral g-badge-plain">
          <Shield className="h-3 w-3 text-planned" aria-hidden="true" />
          Secure Garmin connection
        </span>
      </section>
    </GarminScreenFrame>
  );
}
