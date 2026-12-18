// The workout description the builder writes for the coach: why the workout is run, what the main part is and how it
// starts and ends, in plain sentences the athlete reads. The coach can rewrite it; a text the coach wrote is never replaced.

import { t, tn } from '../../i18n/i18n.ts';
import { paceClock } from './workout-catalog.ts';
import { normalizeWorkoutType } from './workout-code.ts';
import type { BlockLength, BlockRest, BlockTarget, LadderBlock, WorkBlock, WorkoutBlock } from './workout-blocks.ts';
import { stepsToBlocks, warmupStrideReps } from './workout-blocks.ts';
import type { WorkoutStep } from '../../api/planning-contracts.ts';

const PURPOSE: Readonly<Record<string, string>> = {
  runwalk: 'Running and walking in turns. The walks are part of the workout, not a break: they let you keep going longer and come back fresh.',
  easy: 'An easy run at a pace you can talk at. It builds the aerobic base without tiring the body, so keep it relaxed even when you feel great.',
  recovery: 'A short, calm recovery run. The goal is to get blood flowing to the legs after a hard day, not to train, so slower is better.',
  repetitions: 'Short, fast repeats to sharpen speed, form and running economy. Run fast but loose, and rest enough for every repeat to be a good one.',
  intervals: 'Intervals to raise your VO2max, the most oxygen your body can use. The effort is hard but controlled, and the recoveries matter as much as the repeats.',
  fartlek: 'A fartlek, playing with pace. Switch between faster and calmer stretches by feel, without staring at the watch.',
  progression: 'A Progression run. Start calm and pick up the pace bit by bit, so the last part is the fastest of the day.',
  long: 'The long run. It builds endurance, strengthens the legs and teaches the body to run on fat. Keep it calm, the distance does the work.',
  hills: 'A hill workout. It builds strength and power without the pounding of fast running on the flat. Drive up the hill and come down slowly.',
  strides: 'Strides: short, relaxed accelerations, close to a sprint but never all-out. They improve form and wake up the legs.',
  test: 'A test run. Give it your best to get a fresh picture of your fitness, so your training paces stay accurate.',
  race: 'Race day. The work is already done, now run your plan and enjoy it.',
};

const TEMPO_PURPOSE: Readonly<Record<string, string>> = {
  T: 'A threshold run at a comfortably hard pace. It teaches the body to clear lactate and hold a strong pace for longer.',
  M: 'A run at marathon pace. It rehearses race-day pace and builds the confidence that you can hold it.',
  HM: 'A run at half-marathon pace. It rehearses race pace and builds the endurance to hold it to the finish.',
};

const ANCHOR_WORDS: Readonly<Record<string, string>> = {
  E: 'at easy pace (E)',
  M: 'at marathon pace (M)',
  HM: 'at half-marathon pace (HM)',
  T: 'at threshold pace (T)',
  '10K': 'at 10K pace',
  '5K': 'at 5K pace',
  I: 'at interval pace (I)',
  '3K': 'at repetition pace (R)',
};

/** "דקה", "דקה וחצי", "3 דקות", "45 שניות". */
function durationWords(seconds: number): string {
  if (seconds < 60) return tn(seconds, '{count} second', '{count} seconds');
  if (seconds % 60 === 0) return tn(seconds / 60, '{count} minute', '{count} minutes');
  if (seconds === 90) return t('a minute and a half');
  if (seconds % 30 === 0) return t('{count} and a half minutes', { count: Math.floor(seconds / 60) });
  return t('{value} minutes', { value: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` });
}

/** "400 מ'", "קילומטר", "1.5 ק"מ", "20 דקות", or the lap button. */
function lengthWords(length: BlockLength): string {
  if (length.kind === 'open') return t('an open stretch you end with the lap button');
  if (length.kind === 'time') return durationWords(length.seconds);
  if (length.meters === 1000) return t('one kilometer');
  return length.meters < 1000 ? t('{value} m', { value: length.meters }) : t('{value} km', { value: Number((length.meters / 1000).toFixed(2)) });
}

function targetWords(target: BlockTarget): string {
  switch (target.kind) {
    case 'anchor': {
      const base = t(ANCHOR_WORDS[target.anchor] ?? '');
      if (target.percent !== 100) return `${base} ${t('({percent}% of its speed)', { percent: target.percent })}`;
      if (target.offsetSeconds < 0) return `${base}, ${tn(-target.offsetSeconds, '{count} second per km faster', '{count} seconds per km faster')}`;
      if (target.offsetSeconds > 0) return `${base}, ${tn(target.offsetSeconds, '{count} second per km slower', '{count} seconds per km slower')}`;
      return base;
    }
    case 'feel':
      return t('by feel');
    case 'hr':
      if (/^hr\s*easy$/i.test(target.text.trim())) return t('at an easy heart rate');
      return t('at heart rate {value}', { value: `⁨${target.text.replace(/^hr\s*/i, '')}⁩` });
    case 'effort':
      return t(target.effort === 'easy' ? 'at an easy effort' : target.effort === 'medium' ? 'at a medium effort' : target.effort === 'fast' ? 'fast' : 'at a walk');
    case 'pace':
      return t('at {pace} per km', { pace: `⁨${paceClock(target.seconds)}⁩` });
    default:
      return '';
  }
}

function restWords(rest: BlockRest): string {
  if (rest.kind === 'none') return '';
  const length = lengthWords(rest.length);
  if (rest.kind === 'pace') return joinWords(length, targetWords(rest.target));
  // "ג'וג עד לחיצה על כפתור ההקפה", not "קטע פתוח שמסיימים בלחיצה… ג'וג".
  if (rest.length.kind === 'open') {
    return t(rest.kind === 'jog' ? 'jogging until the lap button is pressed' : rest.kind === 'walk' ? 'walking until the lap button is pressed' : 'standing until the lap button is pressed');
  }
  return t(rest.kind === 'jog' ? '{length} of jogging' : rest.kind === 'walk' ? '{length} of walking' : '{length} standing', { length });
}

const joinWords = (...parts: string[]) => parts.filter(Boolean).join(' ');

function workWords(block: WorkBlock): string {
  const target = targetWords(block.target);
  const rest = restWords(block.rest);
  const one =
    block.reps > 1
      ? joinWords(tn(block.reps, '{count} repeat of {length}', '{count} repeats of {length}', { length: lengthWords(block.length) }), target) +
        (rest ? `, ${t('with {rest} between repeats', { rest })}` : `, ${t('with no rest between repeats')}`)
      : joinWords(lengthWords(block.length), target);
  if (block.sets <= 1) return one;
  const setRest = restWords(block.setRest);
  return t('{count} sets of {set}', { count: block.sets, set: one }) + (setRest ? `, ${t('with {rest} between sets', { rest: setRest })}` : '');
}

function ladderWords(block: LadderBlock): string {
  const lengths = block.rungs.map((rung) => lengthWords(rung.length));
  const list = (lengths.length > 1 ? t('{items} and {last}', { items: lengths.slice(0, -1).join(', '), last: lengths[lengths.length - 1] }) : lengths[0] ?? '')
    // Hebrew "ו-" takes a hyphen before a number only: "ו-1.2 ק"מ" but "וקילומטר".
    .replace(/ ו-(?=[א-ת])/g, ' ו');
  const rests = new Set(block.rungs.slice(0, -1).map((rung) => restWords(rung.rest)));
  const targets = new Set(block.rungs.map((rung) => targetWords(rung.target)));
  let text = joinWords(t('a ladder of {list}', { list }), targets.size === 1 ? [...targets][0] : '');
  const rest = rests.size === 1 ? [...rests][0] : '';
  if (rest) text += `, ${t('with {rest} between steps', { rest })}`;
  if (block.sets > 1) text = t('{count} sets of {set}', { count: block.sets, set: text });
  return text;
}

function mainWords(blocks: ReadonlyArray<WorkoutBlock>): string {
  let text = '';
  for (const block of blocks) {
    if (block.kind === 'rest') {
      if (text) text += `, ${t('then {rest} to recover', { rest: restWords(block.rest) })}`;
      continue;
    }
    const part = block.kind === 'work' ? workWords(block) : block.kind === 'ladder' ? ladderWords(block) : '';
    if (part) text = text ? `${text}, ${t('and then {part}', { part })}` : part;
  }
  return text ? `${t('The main part: {text}', { text })}.` : '';
}

function edgesWords(blocks: ReadonlyArray<WorkoutBlock>): string {
  const warmup = blocks.find((block) => block.kind === 'warmup');
  const cooldown = blocks.find((block) => block.kind === 'cooldown');
  const parts: string[] = [];
  // An open warm-up or cool-down has no length to name: "חימום קל עד לחיצה על כפתור ההקפה".
  if (warmup?.kind === 'warmup' && warmup.length.kind === 'open') {
    parts.push(warmup.strides
      ? t('Start with an easy warm-up until the lap button is pressed, then Strides {count}×100 m', { count: warmupStrideReps(warmup) })
      : t('Start with an easy warm-up until the lap button is pressed'));
  } else if (warmup?.kind === 'warmup') {
    parts.push(warmup.strides
      ? t('Start with {length} of easy warm-up that ends with Strides {count}×100 m', { length: lengthWords(warmup.length), count: warmupStrideReps(warmup) })
      : t('Start with {length} of easy warm-up', { length: lengthWords(warmup.length) }));
  }
  if (cooldown?.kind === 'cooldown' && cooldown.length.kind === 'open') {
    parts.push(parts.length ? t('and finish with a cool-down until the lap button is pressed') : t('Finish with a cool-down until the lap button is pressed'));
  } else if (cooldown?.kind === 'cooldown') {
    const length = lengthWords(cooldown.length);
    parts.push(parts.length ? t('and finish with {length} of cool-down', { length }) : t('Finish with {length} of cool-down', { length }));
  }
  return parts.length ? `${parts.join(', ')}.` : '';
}

/** The purpose sentence of a workout type; tempo follows its anchor (threshold, marathon or half-marathon pace). */
function purposeWords(stored: string, blocks: ReadonlyArray<WorkoutBlock> | null): string {
  // Older workouts still store threshold / marathon_pace / half_marathon, read as tempo.
  const type = normalizeWorkoutType(stored);
  if (type === 'tempo') {
    const work = blocks?.find((block): block is WorkBlock => block.kind === 'work');
    const anchor = work?.target.kind === 'anchor' ? work.target.anchor : 'T';
    return t(TEMPO_PURPOSE[anchor] ?? TEMPO_PURPOSE.T);
  }
  return PURPOSE[type] ? t(PURPOSE[type]) : '';
}

/** The description the builder suggests for a workout: purpose, main part, warm-up and cool-down. '' when there is nothing to say. */
export function describeWorkout(type: string, blocks: ReadonlyArray<WorkoutBlock> | null): string {
  if (!blocks) return purposeWords(type, null);
  return [purposeWords(type, blocks), mainWords(blocks), edgesWords(blocks)].filter(Boolean).join(' ');
}

/**
 * The description of a workout given as steps (a version made for one athlete, a merged or extended run): it always
 * says what the steps are, so it never keeps the text of the workout it was made from.
 */
export function describeSteps(type: string, steps: ReadonlyArray<WorkoutStep> | null | undefined): string {
  return describeWorkout(type, stepsToBlocks(steps));
}

/** Whether the description may be replaced by a fresh suggestion: it is empty or it is still the last suggestion. */
export function isSuggestedDescription(description: string, lastSuggestion: string): boolean {
  const text = description.trim();
  return text === '' || text === lastSuggestion.trim();
}
