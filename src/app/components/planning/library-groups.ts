// The library tree: each workout type splits into sub-groups (intervals by rep length or time, tempo by shape,
// long runs by what they carry…). Derived from the code and the steps, never stored. Pure, no React.

import { tk } from '../../i18n/i18n.ts';
import type { OfferedWorkoutType } from './workout-code.ts';

export type TypeGroup = { id: string; label: string };

/** Workouts that fit no sub-group of their type. */
export const MIXED_GROUP = 'mixed';

const mixed: TypeGroup = { id: MIXED_GROUP, label: tk('Combined') };

/** Every type's sub-groups, in the order of the tree. */
export const TYPE_GROUPS: Readonly<Record<OfferedWorkoutType, ReadonlyArray<TypeGroup>>> = {
  intervals: [
    { id: 'd200', label: tk('200 m') },
    { id: 'd400', label: tk('400 m') },
    { id: 'd600', label: tk('600 m') },
    { id: 'd800', label: tk('800 m') },
    { id: 'd1000', label: tk('1000 m') },
    { id: 'd1200', label: tk('1200–1400 m') },
    { id: 'd1500', label: tk('1500 m and up') },
    { id: 't60', label: tk('Up to 1′') },
    { id: 't120', label: tk('75″–2′') },
    { id: 't180', label: tk('3′') },
    { id: 't300', label: tk('4′–5′') },
    { id: 't360', label: tk('6′ and up') },
    mixed,
  ],
  tempo: [
    { id: 'continuous', label: tk('Continuous') },
    { id: 'cruise', label: tk('Cruise reps') },
    { id: 'combined', label: tk('Combined paces') },
  ],
  repetitions: [
    { id: 'r200', label: tk('150–200 m') },
    { id: 'r300', label: tk('300 m') },
    { id: 'r400', label: tk('400 m') },
    { id: 'r600', label: tk('600 m and up') },
    mixed,
  ],
  fartlek: [
    { id: 'fixed', label: tk('Fixed on/off') },
    { id: 'ladder', label: tk('Ladder and pyramid') },
    { id: 'named', label: tk('Named sessions') },
    { id: 'free', label: tk('Free by time') },
  ],
  long: [
    { id: 'easy', label: tk('Easy only') },
    { id: 'finish', label: tk('Fast finish') },
    { id: 'reps', label: tk('With pace blocks') },
  ],
  progression: [
    { id: 'M', label: tk('Ends at M') },
    { id: 'T', label: tk('Ends at T') },
    { id: 'I', label: tk('Ends at I') },
    { id: 'gradual', label: tk('Gradual') },
  ],
  easy: [
    { id: 'plain', label: tk('Easy run') },
    { id: 'strides', label: tk('With Strides') },
    { id: 'extras', label: tk('With touches') },
  ],
  recovery: [
    { id: 'plain', label: tk('Recovery run') },
    { id: 'walk', label: tk('With walk breaks') },
    { id: 'extras', label: tk('With touches') },
  ],
  runwalk: [
    { id: 'ratio', label: tk('Run/walk ratio') },
    { id: 'pyramid', label: tk('Ladder and pyramid') },
    { id: 'distance', label: tk('By distance') },
  ],
  hills: [
    { id: 'short', label: tk('Up to 20″') },
    { id: 'mid', label: tk('30″–90″') },
    { id: 'long', label: tk('2′ and up') },
    { id: 'continuous', label: tk('Continuous and circuits') },
  ],
  strides: [
    { id: 'flat', label: tk('Flat') },
    { id: 'hill', label: tk('Uphill') },
    { id: 'sets', label: tk('Sets and ladders') },
  ],
  test: [
    { id: 'distance', label: tk('Time trial by distance') },
    { id: 'time', label: tk('Time trial by time') },
    { id: 'field', label: tk('Field tests') },
  ],
  race: [
    { id: 'short', label: tk('Up to 3K') },
    { id: 'mid', label: tk('5K to 16K') },
    { id: 'long', label: tk('Half marathon and up') },
  ],
};

/** Interval sub-group by rep distance: 200/400/600/800/1000/1200–1400/1500+. */
export function intervalGroupOfMeters(meters: number): string {
  if (meters <= 300) return 'd200';
  if (meters <= 500) return 'd400';
  if (meters <= 700) return 'd600';
  if (meters <= 900) return 'd800';
  if (meters <= 1100) return 'd1000';
  if (meters <= 1400) return 'd1200';
  return 'd1500';
}

/** Interval sub-group by rep time: ≤1′ / 75″–2′ / 3′ / 4′–5′ / 6′+. */
export function intervalGroupOfSeconds(seconds: number): string {
  if (seconds <= 60) return 't60';
  if (seconds <= 150) return 't120';
  if (seconds <= 210) return 't180';
  if (seconds <= 330) return 't300';
  return 't360';
}

/** Repetition sub-group by rep distance: 150–200 / 300 / 400 / 600+. */
export function repsGroupOfMeters(meters: number): string {
  if (meters <= 250) return 'r200';
  if (meters <= 350) return 'r300';
  if (meters <= 500) return 'r400';
  return 'r600';
}

/** Hill sub-group by rep time: ≤20″ / 30–90″ / 2′+. */
export function hillGroupOfSeconds(seconds: number): string {
  if (seconds <= 20) return 'short';
  if (seconds <= 90) return 'mid';
  return 'long';
}

/** Race sub-group by distance. */
export function raceGroupOfMeters(meters: number): string {
  if (meters <= 3300) return 'short';
  if (meters <= 16100) return 'mid';
  return 'long';
}
