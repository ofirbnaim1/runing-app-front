import { useEffect, useRef, useState } from 'react';
import { useSession } from '../../session-provider';
import { useAppName } from '../../useAppName';
import { t } from '../../i18n/i18n.ts';
import { BrandNameReveal } from './BrandNameReveal';

// The splash stays until the seal's letters have filled and rested a moment, so they are always seen filling
// (owner 2026-12-12): the reveal's 220ms appear + 1100ms fill, then 380ms on the full seal.
const VISIBLE_MS = 1700;
const FADE_MS = 250;

type Phase = 'wait' | 'show' | 'finish' | 'leave' | 'done';

/**
 * P3, the boot splash, on every start of the app: it shows at once, stays for the whole fill of the seal's letters
 * (and longer while the first session check still runs), completes the name (200ms at most), then fades out.
 */
export function BrandSplash() {
  const { loading } = useSession();
  const name = useAppName();
  const [phase, setPhase] = useState<Phase>(() => (loading ? 'wait' : 'done'));
  const shownAt = useRef(0);

  useEffect(() => {
    if (phase !== 'wait') return undefined;
    if (!loading) { setPhase('done'); return undefined; }
    const id = window.setTimeout(() => { shownAt.current = performance.now(); setPhase('show'); }, 0);
    return () => window.clearTimeout(id);
  }, [phase, loading]);

  useEffect(() => {
    if (phase !== 'show' || loading) return undefined;
    const id = window.setTimeout(() => setPhase('finish'), Math.max(0, VISIBLE_MS - (performance.now() - shownAt.current)));
    return () => window.clearTimeout(id);
  }, [phase, loading]);

  useEffect(() => {
    if (phase !== 'leave') return undefined;
    const id = window.setTimeout(() => setPhase('done'), FADE_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  if (phase === 'wait' || phase === 'done') return null;
  return (
    <div className="rc-splash" data-leaving={phase === 'leave'} role="status" aria-live="polite" aria-label={t('Loading {app}', { app: name })} data-testid="brand-splash">
      <BrandNameReveal name={name} finishing={phase !== 'show'} onFinished={() => setPhase('leave')} />
    </div>
  );
}
