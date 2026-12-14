import type { CSSProperties } from 'react';
import { cn } from '../ui/utils';
import { SEAL_OFIR_PATH, SEAL_RUNNING_CLUB_PATH } from './sealOutlines';

// The seal's ORC letters on its 512 grid: the box the splash fills from left to right.
const SEAL_LETTERS_X = 105;
const SEAL_LETTERS_Y = 178;
const SEAL_LETTERS_W = 302;
const SEAL_LETTERS_H = 136;
const pct = (value: number) => `${((value / 512) * 100).toFixed(3)}%`;

/** Where the letters' box sits on the seal, as a share of the seal's own box (the reveal lays its wipe there). */
export const SEAL_LETTERS_BOX: CSSProperties = {
  left: pct(SEAL_LETTERS_X), top: pct(SEAL_LETTERS_Y), width: pct(SEAL_LETTERS_W), height: pct(SEAL_LETTERS_H),
};

/** The seal's ORC letters alone, drawn to fill the letters' box (the full layer of the reveal). */
export function SealLettersFill() {
  return (
    <svg className="rc-mark" viewBox={`${SEAL_LETTERS_X} ${SEAL_LETTERS_Y} ${SEAL_LETTERS_W} ${SEAL_LETTERS_H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <SealLetters />
    </svg>
  );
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
 * The in-app logo, the club seal (owner 2026-12-12, in place of the glass stopwatch): one ring, ORC with a thin
 * rule between the letters, OFIR above and RUNNING CLUB below. Drawn in the text colour with no disc behind it;
 * the app icon is the same seal in black on the paper tile (public/icons). With `faintLetters` the letters are only a
 * faint trace, and the reveal lays SealLettersFill over them and wipes it in from left to right.
 */
export function ClubMark({ className, faintLetters = false }: { className?: string; faintLetters?: boolean }) {
  return (
    <svg className={cn('rc-mark rc-mark--seal', className)} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <circle cx="256" cy="256" r="238" fill="none" stroke="currentColor" strokeWidth="8" />
      <path d={SEAL_OFIR_PATH} fill="currentColor" />
      <path d={SEAL_RUNNING_CLUB_PATH} fill="currentColor" />
      <rect x="199" y="180" width="6" height="132" fill="currentColor" />
      <rect x="307" y="180" width="6" height="132" fill="currentColor" />
      {faintLetters ? <g opacity="0.16"><SealLetters /></g> : <SealLetters />}
    </svg>
  );
}
