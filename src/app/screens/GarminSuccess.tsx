import { CheckCircle2, Activity, TrendingUp, Sparkles, ChevronRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { useEffect, useRef, useState } from 'react';
import { GarminSyncProgress } from '../components/auth/GarminSyncProgress';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { GlassCard } from '../components/glass';
import { PushNotificationsCard } from '../components/PushNotificationsCard';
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
    return <LoadingState />;
  }

  const features = [
    { title: t('Workout analysis'), body: t('New completed workouts will be available for details and comparisons.'), icon: Activity, color: 'var(--g-actual)' },
    { title: t('Progress tracking'), body: t('Your synced runs appear on Home and in Workouts.'), icon: TrendingUp, color: 'var(--g-planned)' },
    { title: t('Automatic sync'), body: t('New runs from your Garmin watch sync automatically.'), icon: Sparkles, color: 'var(--g-partial)' },
  ];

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
              {t('Your Garmin account is linked. New workouts sent to your Garmin and completed activities from now on will appear in the app.')}
            </p>
          </div>
        </div>

        <GarminSyncProgress phase={syncPhase} />

        <ul className="m-0 flex list-none flex-col gap-2.5 p-0 [@media(max-height:760px)]:hidden">
          {features.map(({ title, body, icon: Icon, color }) => (
            <li key={title} className="g-tile flex min-w-0 items-start gap-3 p-4">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="g-h3 m-0">{title}</h2>
                <p className="g-small g-muted m-0 mt-1">{body}</p>
              </div>
            </li>
          ))}
        </ul>

        <button type="button" onClick={handleStart} className="g-btn g-btn-accent g-btn-block h-[52px] text-[15px]">
          {t('Continue to dashboard')}
          <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
        </button>

        <PushNotificationsCard audience="athlete" collapsible />

        <p className="t-small g-muted m-0 text-center" role="status">
          {t('Connection confirmed.')}{' '}
          {t('You can disconnect any time from')}{' '}
          <Link to="/profile" className="g-link">{t('You · Connections')}</Link>.
        </p>
      </GlassCard>
    </GarminScreenFrame>
  );
}
