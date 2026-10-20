import { Loader2, Shield, AlertCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { toApiError } from '../api/client';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { LoadingState } from '../components/LoadingState';
import { GlassCard } from '../components/glass';
import { useSession } from '../session-provider';
import { appName } from '../brand';
import { t, tk } from '../i18n/i18n.ts';
import {
  GARMIN_CONNECT_TIMEOUT_CODE,
  GARMIN_POLL_INTERVAL_MS,
  classifyGarminConnectionStatus,
  garminErrorPath,
  resolveGarminWaitPhase,
  type GarminWaitPhase,
} from '../utils/garminConnectWait';

export function GarminLoading() {
  const navigate = useNavigate();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();
  const [status, setStatus] = useState<GarminConnectionStatusDto | null>(null);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<GarminWaitPhase>('waiting');
  const [attempt, setAttempt] = useState(0);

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

    // Polling stops on the first answer, on unmount, on Try again (a new attempt) and after the timeout.
    let stopped = false;
    let interval = 0;
    const startedAt = Date.now();
    setPhase('waiting');

    const stop = () => {
      stopped = true;
      window.clearInterval(interval);
    };

    const poll = async () => {
      try {
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (stopped) {
          return;
        }

        stop();
        setStatus(next);
        updateGarminStatus(next);
        setError('');
        navigate(classifyGarminConnectionStatus(next.status) === 'connected' ? '/garmin-success' : '/garmin-error', { replace: true });
      } catch (err) {
        if (!stopped) {
          stop();
          setError(toApiError(err).message);
          navigate('/garmin-error', { replace: true });
        }
      }
    };

    const tick = () => {
      const nextPhase = resolveGarminWaitPhase(Date.now() - startedAt);
      if (nextPhase === 'timed_out') {
        stop();
        navigate(garminErrorPath(GARMIN_CONNECT_TIMEOUT_CODE), { replace: true });
        return;
      }

      setPhase(nextPhase);
      void poll();
    };

    void poll();
    interval = window.setInterval(tick, GARMIN_POLL_INTERVAL_MS);

    return stop;
  }, [athleteEmail, attempt, navigate, sessionLoading, updateGarminStatus]);

  if (sessionLoading) {
    return <LoadingState />;
  }

  if (!athleteEmail) {
    return (
      <GarminScreenFrame>
        <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col items-center gap-4 text-center" role="alert">
          <GarminStateIcon tone="missed"><AlertCircle /></GarminStateIcon>
          <h1 className="g-h2 m-0">{t('Please sign in again')}</h1>
          <p className="g-sub m-0">{t('Sign in to {app}, then connect Garmin again.', { app: appName() })}</p>
          <button type="button" onClick={() => navigate('/login')} className="g-btn g-btn-accent">
            {t('Back to login')}
          </button>
        </GlassCard>
      </GarminScreenFrame>
    );
  }

  const steps = [tk('Opening a secure connection'), tk('Checking your Garmin permissions'), tk('Saving your connection')];

  return (
    <GarminScreenFrame step={2}>
      <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col items-center gap-5 text-center" aria-labelledby="garmin-loading-title" aria-busy="true">
        <GarminStateIcon tone="planned" size={80}><Loader2 className="animate-spin" /></GarminStateIcon>
        <div className="flex flex-col gap-2">
          <h1 id="garmin-loading-title" className="g-h1">{t('Connecting to Garmin')}</h1>
          <p className="g-sub m-0">{t("We're confirming your Garmin connection with the app.")}</p>
        </div>

        <ol className="m-0 flex w-full max-w-sm list-none flex-col gap-3 p-0 text-start" aria-label={t('Connection progress')}>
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
                <span className={reached ? 'text-g-text-2' : 'text-g-muted'}>{t(label)}</span>
              </li>
            );
          })}
        </ol>

        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {(status?.status === 'connected' || status?.status === 'syncing') && (
            <p className="g-small g-muted m-0">{t('Connection confirmed. You can continue to the app.')}</p>
          )}
          {error && (
            <p className="m-0 text-xs text-[var(--g-negative)]">{error}</p>
          )}
          {phase === 'slow' && <p className="g-sub m-0">{t('Still waiting for Garmin…')}</p>}
        </div>

        {phase === 'slow' ? (
          <div className="flex w-full max-w-sm flex-col gap-2.5 sm:flex-row">
            <button type="button" onClick={() => setAttempt((count) => count + 1)} className="g-btn g-btn-accent flex-1">
              {t('Try again')}
            </button>
            <button type="button" onClick={() => navigate('/')} className="g-btn flex-1">
              {t('Back to Home')}
            </button>
          </div>
        ) : null}

        <span className="g-badge g-badge-neutral g-badge-plain">
          <Shield className="h-3 w-3 text-planned" aria-hidden="true" />
          {t('Secure Garmin connection')}
        </span>
      </GlassCard>
    </GarminScreenFrame>
  );
}
