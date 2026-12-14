// Content of the Library guide (the info button in the Library header). Data only, so a section or a row can be
// added later without touching the component. Every visible sentence is an English key for the Hebrew
// dictionary (src/app/i18n/he/library-guide.ts); symbols and examples are notation and are never translated.

import { tk } from '../../i18n/i18n.ts';
import { DEFAULT_WORKOUT_TYPE_PREFIX, WORKOUT_TYPE_VALUES, type OfferedWorkoutType } from './workout-code.ts';
import { VDOT_ZONE_BY_TARGET } from './builder-structure.ts';
import { VDOT_TARGET_OPTIONS, type VdotTarget } from './vdot-targets.ts';

/** What each of the workout types includes. */
export const GUIDE_TYPE_DESCRIPTIONS: Readonly<Record<OfferedWorkoutType, string>> = {
  runwalk: tk('Alternating running and walking, to build endurance step by step or to return from injury.'),
  easy: tk('Continuous easy running at conversation pace; the base of the training week.'),
  recovery: tk('A short, very slow run after a hard session or a race.'),
  long: tk('The long continuous run of the week at an easy pace, sometimes with a faster finish.'),
  tempo: tk('Comfortably hard work: one continuous run or long blocks with short recoveries, at threshold (@T) or at a race pace (@15K, @HM, @M).'),
  intervals: tk('Fast repeats at 10K, interval or repetition pace with recovery, usually 400 to 2000 meters each.'),
  repetitions: tk('Short fast repeats at 1500 or 3K pace with a full recovery, for speed and running economy.'),
  fartlek: tk('A run with free or structured changes of pace by time, for example one fast minute and one easy minute.'),
  progression: tk('A run that gets faster step by step, each part quicker than the one before.'),
  hills: tk('Short or long uphill repeats with a jog or walk down to recover.'),
  strides: tk('Short fast repeats of about 100 meters with full recovery, for form and speed.'),
  test: tk('A fitness test or time trial, used to measure the athlete and update the VDOT.'),
  race: tk('A race or competition, including its warm-up and cool-down.'),
};

/** The order of the type chips. */
export const GUIDE_TYPE_ORDER: ReadonlyArray<OfferedWorkoutType> = WORKOUT_TYPE_VALUES;

/** The built-in four-letter code of a type (the coach may have changed it in the prefix settings). */
export function guideTypeCode(type: OfferedWorkoutType): string {
  return DEFAULT_WORKOUT_TYPE_PREFIX[type];
}

export const GUIDE_NAMING_RULES: ReadonlyArray<string> = [
  tk('An automatic name has three parts joined by dots: TYPE·main block@pace·total.'),
  tk('The type is a four-letter code, one per workout type.'),
  tk('The main block is the central set of the workout, never the warm-up or the cool-down.'),
  tk('The total is the whole session in KM with one decimal.'),
  tk('A ~ before the total means it is an estimate, because some step is timed. No ~ means every step is measured by distance.'),
  tk('A + after the total means some step ends with the lap button, so the session is longer than the total.'),
  tk('The total is left out when it only repeats a plain distance, for example LONG·18K.'),
  tk('After @ comes the race pace of the main block, so the purpose is clear: 5×1K@5K is not 5×1K@T.'),
];

export const GUIDE_NAMING_EXAMPLE = 'INTV·5×(1.5K+90s)@10K·~12.5KM';

export type GuideGrammarRow = {
  /** The notation itself; never translated. */
  symbol: string;
  meaning: string;
  example: string;
};

export const GUIDE_GRAMMAR: ReadonlyArray<GuideGrammarRow> = [
  { symbol: 'K', meaning: tk('Kilometers'), example: '1.5K' },
  { symbol: '400', meaning: tk('A bare number is meters'), example: '800' },
  { symbol: 'm', meaning: tk('Minutes'), example: '10m' },
  { symbol: 's', meaning: tk('Seconds'), example: '90s · 2m30s' },
  { symbol: 'N×(...)', meaning: tk('Repeat the part in brackets N times'), example: '5×(1.5K+90s)' },
  { symbol: '+', meaning: tk('Recovery that follows the effort'), example: '(1K+90s)' },
  { symbol: 'W', meaning: tk('Walk, written after the size'), example: '2mW' },
  { symbol: 'S', meaning: tk('Standing rest, written after the size'), example: '30sS' },
  { symbol: '@', meaning: tk('The race pace of the block (1500 3K 5K 10K 15K HM M T)'), example: '5×(1K+2m)@5K' },
  { symbol: '/', meaning: tk('Fartlek: a running float, not a rest'), example: '10×(1m/1m)' },
  { symbol: '↓', meaning: tk('Hills: jog back down to recover'), example: '10×(60s+90s↓)' },
  { symbol: '›', meaning: tk('Then: the next part at another pace'), example: '18K›6K@M' },
  { symbol: 'KM+', meaning: tk('At least this total: a step ends with the lap button'), example: '·20.0KM+' },
  { symbol: '+N strides', meaning: tk('Strides at the end of an easy run'), example: 'EASY·8K+6 strides' },
  { symbol: '→', meaning: tk('Continuous change of pace inside one step'), example: '3K@E→T' },
  { symbol: '[...]', meaning: tk('A set of repeats, with a recovery between the sets'), example: '2×[4×(400+200)]+3m' },
];

export type GuideIntensityRow = {
  target: VdotTarget;
  /** Letter shown in the Daniels table and in the step chips. */
  code: string;
  zone: number;
  label: string;
  hint: string;
};

const INTENSITY_HINTS: Readonly<Record<VdotTarget, string>> = {
  vdot_easy: tk('Easy, conversational running.'),
  vdot_marathon: tk('The pace of a marathon.'),
  vdot_half: tk('The pace of a half marathon, between marathon and threshold pace.'),
  vdot_threshold: tk('A comfortably hard pace the athlete can hold for about an hour.'),
  vdot_10k: tk('The pace of a 10K race, between threshold and interval pace.'),
  vdot_5k: tk('The pace of a 5K race, between 10K and interval pace.'),
  vdot_interval: tk('Hard repeats of up to five minutes, close to the maximal aerobic effort.'),
  vdot_repetition: tk('Fast, short repeats with long recoveries, for speed and form.'),
};

/** The intensity legend, from slow to fast, built from the same table the step editor uses. */
export const GUIDE_INTENSITIES: ReadonlyArray<GuideIntensityRow> = VDOT_TARGET_OPTIONS.map((option) => ({
  target: option.value,
  code: VDOT_ZONE_BY_TARGET[option.value].code,
  zone: VDOT_ZONE_BY_TARGET[option.value].zone,
  label: option.label,
  hint: INTENSITY_HINTS[option.value],
}));

export const GUIDE_SECTION_TITLES = {
  types: tk('Workout types'),
  naming: tk('How names are built'),
  grammar: tk('Notation'),
  intensity: tk('Intensity legend'),
} as const;
