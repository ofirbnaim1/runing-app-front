import { useEffect, useRef, useState } from 'react';
import { useSession } from '../../session-provider';
import { useAppName } from '../../useAppName';
import { t } from '../../i18n/i18n.ts';
import { BrandNameReveal } from './BrandNameReveal';
import { isSealDevice } from './sealAudience';

const SHOW_AFTER_MS = 180;
const MIN_VISIBLE_MS = 400;
const FADE_MS = 250;
// Where the club seal is shown (the owner's devices first) the splash always appears and stays until the letters
// have filled and rested a moment: the reveal's 220ms appear + 1100ms fill, then 380ms on the full seal.
const SEAL_VISIBLE_MS = 1700;

/** How long the splash waits before showing, and the least it then stays, in ms. */
export function splashTiming(seal: boolean) {
  return seal ? { showAfter: 0, minVisible: SEAL_VISIBLE_MS } : { showAfter: SHOW_AFTER_MS, minVisible: MIN_VISIBLE_MS };
}

type Phase = 'wait' | 'show' | 'finish' | 'leave' | 'done';

/**
 * P3, the boot splash: only while the first session check runs. Never shown when the app is ready within 180ms;
 * once shown it stays at least 400ms, completes the stopwatch and name (200ms at most), then fades out.
 * With the club seal it shows at once and stays for the whole fill of the letters (splashTiming).
 */
export function BrandSplash() {
  const { loading } = useSession();
  const name = useAppName();
  const [phase, setPhase] = useState<Phase>(() => (loading ? 'wait' : 'done'));
  const shownAt = useRef(0);
  const timing = useRef(splashTiming(isSealDevice())).current;

  useEffect(() => {
    if (phase !== 'wait') return undefined;
    if (!loading) { setPhase('done'); return undefined; }
    const id = window.setTimeout(() => { shownAt.current = performance.now(); setPhase('show'); }, timing.showAfter);
    return () => window.clearTimeout(id);
  }, [phase, loading]);

  useEffect(() => {
    if (phase !== 'show' || loading) return undefined;
    const id = window.setTimeout(() => setPhase('finish'), Math.max(0, timing.minVisible - (performance.now() - shownAt.current)));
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
