import { CheckCircle2, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { GarminScreenFrame, GarminStateIcon, GarminVerifying } from '../components/auth/GarminScreenFrame';
import { useEffect, useRef, useState } from 'react';
import { GarminSyncProgress } from '../components/auth/GarminSyncProgress';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { toApiError } from '../api/client';

import { GlassCard } from '../components/glass';
import { useSession } from '../session-provider';
import { t } from '../i18n/i18n.ts';
import { GARMIN_SYNC_POLL_INTERVAL_MS, isGarminInitialSyncRunning, resolveGarminSyncPhase } from '../utils/garminSyncState';

export function GarminSuccess() {
  const navigate = useNavigate();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();
  const [showContent, setShowContent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<GarminConnectionStatusDto | null>(null);
  // The first-sync watch gives up after a while; elapsed time is measured from when this screen appeared.
  const shownAt = useRef(Date.now());
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      // On a direct page load the session is still loading; the effect runs again once it has.
      if (sessionLoading) {
        return;
      }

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

  const syncPhase = resolveGarminSyncPhase(status, elapsedMs);
  const watchingSync = syncPhase === 'syncing';

  // While the first sync runs, re-check the connection status until it reports a finished sync.
  useEffect(() => {
    if (!athleteEmail || !watchingSync) {
      return;
    }

    let cancelled = false;
    const timer = window.setInterval(async () => {
      setElapsedMs(Date.now() - shownAt.current);
      try {
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (!cancelled) {
          setStatus(next);
          updateGarminStatus(next);
        }
      } catch {
        // A failed check keeps the last known state; the next tick tries again.
      }
    }, GARMIN_SYNC_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [athleteEmail, updateGarminStatus, watchingSync]);

  const handleStart = () => {
    navigate('/');
  };

  if (sessionLoading || loading || !status) {
    return <GarminVerifying />;
  }

  return (
    <GarminScreenFrame step={3}>
      <GlassCard
        as="section"
        padding="lg"
        className={`flex min-w-0 flex-col gap-6 transition-all duration-500 motion-reduce:transition-none ${showContent ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}
        aria-labelledby="garmin-success-title"
      >
        <div className="flex min-w-0 flex-col items-center gap-4 text-center">
          <GarminStateIcon tone="accent" size={80}><CheckCircle2 /></GarminStateIcon>
          <div className="flex flex-col gap-2">
            <h1 id="garmin-success-title" className="g-h1">{t('Garmin connected')}</h1>
            <p className="g-sub m-0 leading-relaxed">
              {t('From today, every new run shows up here on its own.')}
            </p>
          </div>
        </div>

        <GarminSyncProgress phase={syncPhase} />


        <button type="button" onClick={handleStart} className="g-btn g-btn-accent g-btn-block h-[52px] text-[15px]">
          {t('Continue to Home')}
          <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
        </button>

      </GlassCard>
    </GarminScreenFrame>
  );
}
