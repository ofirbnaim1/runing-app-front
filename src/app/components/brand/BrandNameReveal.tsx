import { useEffect, useRef } from 'react';
import { cn } from '../ui/utils';
import { ClubMark, clubMarkHand, clubMarkSlice, clubSealFill } from './ClubMark';
import { useFitOneLine } from './FitOneLine';

const isRtlText = (text: string) => /[֐-׿]/.test(text);
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - Math.cos(Math.PI * x) / 2);
const APPEAR_S = 0.22;
const FILL_S = 1.1;
const FINISH_S = 0.2;
const LOOP_S = 2.92;
const LOOP_FADE_S = 0.45;

/**
 * The glass stopwatch fills its slice while the app name is revealed under it at the same pace, so half a slice
 * shows half the name. Where the club seal replaces the stopwatch, its letters fill from left to right instead. The name is live text, so any name in any language works; Hebrew names are revealed right
 * to left.
 * - boot (default): fills once and holds full. When `finishing` turns true it completes within 200ms and calls
 *   onFinished.
 * - loop: replays forever (settings preview).
 */
export function BrandNameReveal({ name, loop = false, finishing = false, onFinished, className }: {
  name: string;
  loop?: boolean;
  finishing?: boolean;
  onFinished?: () => void;
  className?: string;
}) {
  const rtl = isRtlText(name);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const nameRef = useRef<HTMLSpanElement | null>(null);
  useFitOneLine(nameRef, name);
  const sliceRef = useRef<SVGPathElement | null>(null);
  const handRef = useRef<SVGLineElement | null>(null);
  const fillRef = useRef<SVGRectElement | null>(null);
  const finishingRef = useRef(finishing);
  finishingRef.current = finishing;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let finishFrom: { t: number; p: number } | null = null;
    let reported = false;
    let raf = 0;

    const apply = (p: number, appear: number, opacity: number) => {
      sliceRef.current?.setAttribute('d', clubMarkSlice(p));
      const [x, y] = clubMarkHand(p);
      handRef.current?.setAttribute('x2', String(x));
      handRef.current?.setAttribute('y2', String(y));
      fillRef.current?.setAttribute('width', String(clubSealFill(p)));
      if (markRef.current) {
        markRef.current.style.opacity = String(appear);
        markRef.current.style.transform = `scale(${0.94 + 0.06 * appear})`;
      }
      const cut = `${((1 - p) * 100).toFixed(2)}%`;
      if (nameRef.current) nameRef.current.style.clipPath = rtl ? `inset(-0.2em 0 -0.2em ${cut})` : `inset(-0.2em ${cut} -0.2em 0)`;
      if (rootRef.current) rootRef.current.style.opacity = String(opacity);
    };

    const frame = (now: number) => {
      const t = (now - start) / 1000;
      let p: number;
      let appear = 1;
      let opacity = 1;
      if (loop) {
        const c = t % LOOP_S;
        appear = reduce ? 1 : Math.min(1, c / APPEAR_S);
        p = reduce ? 1 : ease((c - APPEAR_S) / FILL_S);
        if (!reduce && c > LOOP_S - LOOP_FADE_S) opacity = 1 - (c - (LOOP_S - LOOP_FADE_S)) / LOOP_FADE_S;
      } else {
        appear = reduce ? 1 : Math.min(1, t / APPEAR_S);
        const natural = reduce ? 1 : ease((t - APPEAR_S) / FILL_S);
        if (finishingRef.current && !finishFrom) finishFrom = { t, p: natural };
        p = finishFrom ? Math.min(1, finishFrom.p + (1 - finishFrom.p) * ((t - finishFrom.t) / FINISH_S)) : natural;
        if (finishFrom) appear = 1;
      }
      apply(p, appear, opacity);
      if (finishFrom && p >= 1 && !reported) {
        reported = true;
        onFinishedRef.current?.();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [loop, rtl]);

  return (
    <div ref={rootRef} className={cn('rc-reveal', className)} role="img" aria-label={name}>
      <div ref={markRef} className="rc-reveal-mark" style={{ opacity: 0 }}>
        <ClubMark progress={0} sliceRef={sliceRef} handRef={handRef} fillRef={fillRef} />
      </div>
      <span ref={nameRef} className="rc-reveal-name" dir={rtl ? 'rtl' : 'ltr'} aria-hidden="true" style={{ clipPath: rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }}>
        {name}
      </span>
    </div>
  );
}
