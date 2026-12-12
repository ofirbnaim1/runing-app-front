import { useId, type Ref } from 'react';
import { cn } from '../ui/utils';
import { isSealDevice } from './sealAudience';
import { SEAL_OFIR_PATH, SEAL_RUNNING_CLUB_PATH } from './sealOutlines';

// Geometry of the 1024 drawing the app icon was designed on; the viewBox crops it to the stopwatch and its shadow.
const CX = 512;
const CY = 566;
const SLICE_R = 262;
const HAND_R = 236;

const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [+(CX + r * Math.sin(a)).toFixed(1), +(CY - r * Math.cos(a)).toFixed(1)] as const;
};

/** The filled time slice from 12 o'clock clockwise, for progress 0..1 (empty below a hair, never a closed loop). */
export function clubMarkSlice(progress: number) {
  const deg = Math.max(0, Math.min(359.9, progress * 360));
  if (deg < 0.5) return '';
  const [x, y] = point(deg, SLICE_R);
  return `M${CX} ${CY} L${CX} ${CY - SLICE_R} A${SLICE_R} ${SLICE_R} 0 ${deg > 180 ? 1 : 0} 1 ${x} ${y} Z`;
}

export function clubMarkHand(progress: number) {
  return point(Math.max(0, Math.min(359.9, progress * 360)), HAND_R);
}

const CROWN = 'M472 186 h80 a20 20 0 0 1 20 20 v6 a20 20 0 0 1 -20 20 h-80 a20 20 0 0 1 -20 -20 v-6 a20 20 0 0 1 20 -20 Z';

// The seal's ORC letters on its 512 grid: the box the splash fills from left to right.
const SEAL_LETTERS_X = 105;
const SEAL_LETTERS_Y = 178;
const SEAL_LETTERS_H = 136;
export const SEAL_LETTERS_W = 302;

/** Width of the filled part of the seal letters, for progress 0..1. */
export function clubSealFill(progress: number) {
  return +(SEAL_LETTERS_W * Math.max(0, Math.min(1, progress))).toFixed(1);
}

function SealLetters() {
  return (
    <>
      <g fill="none" stroke="currentColor" strokeWidth="31">
        <rect x="122.5" y="195.5" width="51" height="101" rx="25.5" />
        <path d="M230.5 180 V312" />
        <path d="M230.5 195.5 H259.4 A22.1 22.1 0 0 1 259.4 239.7 H230.5" />
        <path d="M389.5 232.8 V221 A25.5 25.5 0 0 0 338.5 221 V271 A25.5 25.5 0 0 0 389.5 271 V259.2" />
      </g>
      <path d="M246.2 251.2 H278.4 L297 312 H262.9 Z" fill="currentColor" />
    </>
  );
}

/**
 * The club seal: one ring, ORC with a thin rule between the letters, OFIR above and RUNNING CLUB below.
 * Drawn in the text colour with no disc behind it. With `fillRef` the letters start as a faint trace and the
 * reveal animation fills them from left to right.
 */
function SealMark({ className, fillRef }: { className?: string; fillRef?: Ref<SVGRectElement> }) {
  const id = `rc-s-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className={cn('rc-mark rc-mark--seal', className)} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <circle cx="256" cy="256" r="238" fill="none" stroke="currentColor" strokeWidth="8" />
      <path d={SEAL_OFIR_PATH} fill="currentColor" />
      <path d={SEAL_RUNNING_CLUB_PATH} fill="currentColor" />
      <rect x="199" y="180" width="6" height="132" fill="currentColor" />
      <rect x="307" y="180" width="6" height="132" fill="currentColor" />
      {fillRef ? (
        <>
          <defs>
            <clipPath id={id}>
              <rect ref={fillRef} x={SEAL_LETTERS_X} y={SEAL_LETTERS_Y} width="0" height={SEAL_LETTERS_H} />
            </clipPath>
          </defs>
          <g opacity="0.16"><SealLetters /></g>
          <g clipPath={`url(#${id})`}><SealLetters /></g>
        </>
      ) : <SealLetters />}
    </svg>
  );
}

function StopwatchMark({ progress, className, sliceRef, handRef }: {
  progress: number;
  className?: string;
  sliceRef?: Ref<SVGPathElement>;
  handRef?: Ref<SVGLineElement>;
}) {
  const id = `rc-m-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [hx, hy] = clubMarkHand(progress);
  return (
    <svg className={cn('rc-mark', className)} viewBox="172 168 680 720" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#efd6ff" stopOpacity="0.4" />
          <stop offset="0.55" stopColor="#efd6ff" stopOpacity="0.14" />
          <stop offset="1" stopColor="#efd6ff" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={`${id}-r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="0.5" stopColor="#efd6ff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#efd6ff" stopOpacity="0.4" />
        </linearGradient>
        <radialGradient id={`${id}-h`} cx="0.32" cy="0.18" r="0.6">
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3caff" />
          <stop offset="1" stopColor="#c77dff" />
        </linearGradient>
        <filter id={`${id}-sh`} x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="18" />
        </filter>
      </defs>
      <ellipse cx="512" cy="872" rx="230" ry="22" fill="#000" opacity="0.6" filter={`url(#${id}-sh)`} />
      <circle cx={CX} cy={CY} r="300" fill={`url(#${id}-b)`} />
      <circle cx={CX} cy={CY} r="300" fill={`url(#${id}-h)`} />
      <circle cx={CX} cy={CY} r="296" fill="none" stroke={`url(#${id}-r)`} strokeWidth="8" />
      <path d="M269.3 447.6 A270 270 0 0 1 474.4 298.6" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="12" strokeLinecap="round" />
      <path d={CROWN} fill={`url(#${id}-b)`} />
      <path d={CROWN} fill={`url(#${id}-h)`} />
      <path d={CROWN} fill="none" stroke={`url(#${id}-r)`} strokeWidth="8" />
      <rect x="499" y="232" width="26" height="34" rx="6" fill="#efd6ff" opacity="0.45" />
      <path ref={sliceRef} d={clubMarkSlice(progress)} fill={`url(#${id}-s)`} opacity="0.62" />
      <line ref={handRef} x1={CX} y1={CY} x2={hx} y2={hy} stroke="#f6dcff" strokeWidth="44" strokeLinecap="round" />
      <circle cx={CX} cy={CY} r="34" fill="#f6dcff" />
    </svg>
  );
}

/**
 * The in-app logo. For everyone: the all-glass stopwatch of the app icon, without the tile, whose time slice fills
 * inside (`progress` is the filled share of the dial). On a device the owner signed in on: the new club seal, which
 * he is trying before it opens to everyone (sealAudience.ts). The reveal animation drives either one through the
 * refs.
 */
export function ClubMark({ progress = 0.36, className, sliceRef, handRef, fillRef }: {
  progress?: number;
  className?: string;
  sliceRef?: Ref<SVGPathElement>;
  handRef?: Ref<SVGLineElement>;
  fillRef?: Ref<SVGRectElement>;
}) {
  if (isSealDevice()) return <SealMark className={className} fillRef={fillRef} />;
  return <StopwatchMark progress={progress} className={className} sliceRef={sliceRef} handRef={handRef} />;
}
