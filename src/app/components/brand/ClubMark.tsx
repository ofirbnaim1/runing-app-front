import { useId, type Ref } from 'react';
import { cn } from '../ui/utils';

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

/**
 * The in-app logo: the all-glass stopwatch of the app icon, without the tile, whose time slice fills inside.
 * `progress` is the filled share of the dial; the reveal animation drives the slice and hand through the refs.
 */
export function ClubMark({ progress = 0.36, className, sliceRef, handRef }: {
  progress?: number;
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
