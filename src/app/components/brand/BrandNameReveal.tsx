import { useRef, type CSSProperties } from 'react';
import { cn } from '../ui/utils';
import { ClubMark, SEAL_LETTERS_BOX, SealLettersFill } from './ClubMark';
import { useFitOneLine } from './FitOneLine';

const isRtlText = (text: string) => /[֐-׿]/.test(text);
// Seconds. The motion itself is CSS (.rc-reveal in styles/index.css), so the browser runs it off the main thread:
// the fill no longer froze while the first screen was built under the splash (owner 2026-12-13).
const APPEAR_S = 0.22;
const FILL_S = 1.1;
// The loop's keyframes in index.css are laid out on this cycle: appear 0-7.53%, fill to 45.21%, fade out from 84.59%.
const LOOP_S = 2.92;

/**
 * The letters of the club seal fill from left to right while the app name is revealed under it at the same pace,
 * so half the letters show half the name. The name is live text, so any name in any language works; Hebrew names are
 * revealed right to left. Both are wiped in by two opposite moves (the window slides in, its content slides back), the
 * one kind of motion a browser can run while the page is busy.
 * - boot (default): fills once and holds full. `elapsedMs` starts it part way, for a splash that carries on after a
 *   reload under it.
 * - loop: replays forever (settings preview, the Garmin check).
 */
export function BrandNameReveal({ name, loop = false, elapsedMs = 0, className }: {
  name: string;
  loop?: boolean;
  elapsedMs?: number;
  className?: string;
}) {
  const rtl = isRtlText(name);
  const nameRef = useRef<HTMLSpanElement | null>(null);
  useFitOneLine(nameRef, name);
  const timing = {
    '--rc-appear': `${APPEAR_S}s`,
    '--rc-fill': `${FILL_S}s`,
    '--rc-loop': `${LOOP_S}s`,
    '--rc-shift': `${-Math.max(0, Math.round(elapsedMs))}ms`,
  } as CSSProperties;

  return (
    <div className={cn('rc-reveal', className)} data-loop={loop || undefined} style={timing} role="img" aria-label={name}>
      <div className="rc-reveal-mark">
        <ClubMark faintLetters />
        <span className="rc-wipe rc-wipe--mark" style={SEAL_LETTERS_BOX} aria-hidden="true">
          <span className="rc-wipe-in"><SealLettersFill /></span>
        </span>
      </div>
      <span className="rc-wipe rc-wipe--name" data-dir={rtl ? 'rtl' : 'ltr'} aria-hidden="true">
        <span className="rc-wipe-in">
          <span ref={nameRef} className="rc-reveal-name" dir={rtl ? 'rtl' : 'ltr'}>{name}</span>
        </span>
      </span>
    </div>
  );
}
