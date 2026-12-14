import { useEffect, useState } from 'react';
import { useSession } from '../../session-provider';
import { useAppName } from '../../useAppName';
import { t } from '../../i18n/i18n.ts';
import { BrandNameReveal } from './BrandNameReveal';
import { splashEnded, splashStartedAt, splashStillHeight } from './bootSplash';

// The splash stays until the seal's letters have filled and rested a moment, so they are always seen filling
// (owner 2026-12-12): the reveal's 220ms appear + 1100ms fill, then 380ms on the full seal.
const VISIBLE_MS = 1700;
const FADE_MS = 250;

type Phase = 'show' | 'leave' | 'done';

/**
 * P3, the boot splash, once on every start of the app (owner 2026-12-13: it must not play twice). It is in the very
 * first frame, so no frame of the page shows before it; it stays for the whole fill of the seal's letters (and longer
 * while the first session check still runs), then fades out. A reload under it (a new version taking over) carries on
 * from the same moment of the fill instead of starting again (bootSplash.ts).
 */
export function BrandSplash() {
  const { loading } = useSession();
  const name = useAppName();
  const [startedAt] = useState(() => (loading ? splashStartedAt() : 0));
  const [elapsedMs] = useState(() => (startedAt ? Math.max(0, Date.now() - startedAt) : 0));
  const [phase, setPhase] = useState<Phase>(() => (loading ? 'show' : 'done'));
  // Installed iPhone app: as tall as the screen, so the logo stays put when the window's height changes under it.
  const [stillHeight] = useState(() => splashStillHeight({
    standalone: (window.navigator as Navigator & { standalone?: boolean }).standalone,
    screenHeight: window.screen.height,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  }));

  useEffect(() => {
    if (phase !== 'show' || loading) return undefined;
    const id = window.setTimeout(() => setPhase('leave'), Math.max(0, VISIBLE_MS - (Date.now() - startedAt)));
    return () => window.clearTimeout(id);
  }, [phase, loading, startedAt]);

  useEffect(() => {
    if (phase !== 'leave') return undefined;
    const id = window.setTimeout(() => setPhase('done'), FADE_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    if (phase === 'done') splashEnded();
  }, [phase]);

  if (phase === 'done') return null;
  return (
    <div className="rc-splash" style={stillHeight ? { bottom: 'auto', height: stillHeight } : undefined} data-leaving={phase === 'leave'} role="status" aria-live="polite" aria-label={t('Loading {app}', { app: name })} data-testid="brand-splash">
      <BrandNameReveal name={name} elapsedMs={elapsedMs} />
    </div>
  );
}
