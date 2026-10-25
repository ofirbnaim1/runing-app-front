// The club's own fartlek shapes ("שלי"): a pattern of fast / float parts the coach types ("3′/1′ · 2′/1′ · 30″/1′") or
// builds with chips, its round summary and the whole rounds the matrix offers, and the pattern of a fartlek already
// built ("שמור כצורה"). Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { clubShapeRounds } from './workout-catalog-quality.ts';

export type ShapeSegment = { fastSeconds: number; floatSeconds: number };

export const SHAPE_SEGMENT_LIMIT = 24;
export const SHAPE_NAME_LIMIT = 40;
export const SHAPE_MIN_FAST = 5;
export const SHAPE_MAX_PART = 30 * 60;
/** The lengths a part picks from, before "אחר". */
export const SHAPE_PART_SECONDS = [15, 30, 45, 60, 90, 120, 180, 240, 300];

/** 30″, 3′, 1′30″. */
export function partText(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  if (minutes === 0) return `${rest}″`;
  return rest ? `${minutes}′${rest}″` : `${minutes}′`;
}

/** The pattern as the coach types it: "3′/1′ · 2′/1′ · 30″". A part with no float has no "/". */
export function patternText(segments: ReadonlyArray<ShapeSegment>): string {
  return segments.map((one) => (one.floatSeconds > 0 ? `${partText(one.fastSeconds)}/${partText(one.floatSeconds)}` : partText(one.fastSeconds))).join(' · ');
}

/** One length: 3′, 3', 3, 1.5′, 1′30″, 90″, 90s, 1:30. A bare number up to 30 is minutes, above it seconds. */
export function parsePart(text: string): number | null {
  const value = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!value) return null;
  const clock = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const minutes = /^(\d+(?:\.\d+)?)(?:['′]|m|min|דק['׳]?|דקות)(?:(\d+)(?:["″]|s|sec|ש['׳]?|שניות)?)?$/.exec(value);
  if (minutes) return Math.round(Number(minutes[1]) * 60) + (minutes[2] ? Number(minutes[2]) : 0);
  const secs = /^(\d+)(?:["″]|s|sec|ש['׳]?|שניות)$/.exec(value);
  if (secs) return Number(secs[1]);
  const bare = /^(\d+(?:\.\d+)?)$/.exec(value);
  if (bare) return Number(bare[1]) > 30 ? Math.round(Number(bare[1])) : Math.round(Number(bare[1]) * 60);
  return null;
}

/**
 * The typed pattern back to parts: separated by "·", "," or ";", each "fast/float" or "fast" alone. Null when a part
 * does not read or is out of range, so the chips keep the last good pattern while the coach is typing.
 */
export function parsePattern(text: string): ShapeSegment[] | null {
  const pieces = text.split(/[·,;]+/).map((piece) => piece.trim()).filter(Boolean);
  if (pieces.length === 0 || pieces.length > SHAPE_SEGMENT_LIMIT) return null;
  const segments: ShapeSegment[] = [];
  for (const piece of pieces) {
    const [fastText, floatText, extra] = piece.split('/');
    if (extra !== undefined) return null;
    const fast = parsePart(fastText);
    const float = floatText === undefined || floatText.trim() === '' ? 0 : parsePart(floatText);
    if (fast == null || float == null) return null;
    if (fast < SHAPE_MIN_FAST || fast > SHAPE_MAX_PART || float < 0 || float > SHAPE_MAX_PART) return null;
    segments.push({ fastSeconds: fast, floatSeconds: float });
  }
  return segments;
}

/** One round of the pattern: its length, the fast time and the float time (seconds). */
export function roundSummary(segments: ReadonlyArray<ShapeSegment>): { round: number; fast: number; float: number } {
  const fast = segments.reduce((sum, one) => sum + one.fastSeconds, 0);
  const float = segments.reduce((sum, one) => sum + one.floatSeconds, 0);
  return { round: fast + float, fast, float };
}

/** The durations the matrix offers for the pattern: whole rounds only. */
export function shapeScale(segments: ReadonlyArray<ShapeSegment>): Array<{ rounds: number; seconds: number }> {
  const { round } = roundSummary(segments);
  if (round <= 0) return [];
  return clubShapeRounds(round).map((rounds) => ({ rounds, seconds: rounds * round }));
}

/** A new part: the same as the last one, or 1′ / 1′ for the first. */
export function nextSegment(segments: ReadonlyArray<ShapeSegment>): ShapeSegment {
  const last = segments.at(-1);
  return last ? { ...last } : { fastSeconds: 60, floatSeconds: 60 };
}

const seconds = (step: WorkoutStep): number | null => {
  const value = Number(step.durationValue);
  if (!(value > 0)) return null;
  if (step.durationUnit === 'minutes') return Math.round(value * 60);
  if (step.durationUnit === 'seconds') return Math.round(value);
  return null;
};

const isEasy = (step: WorkoutStep) => /^E\b|קל|easy/i.test((step.plannedNotes ?? '').trim());

/**
 * The pattern of a fartlek already built ("שמור כצורה"): one round of its main part, each fast run with the float
 * after it. Null when a part is measured by distance or there is no fast part.
 */
export function segmentsFromSteps(steps: ReadonlyArray<WorkoutStep> | null | undefined): ShapeSegment[] | null {
  const all = steps ?? [];
  let main = all.filter((step) => step.stepType !== 'warmup' && step.stepType !== 'cooldown');
  // The Strides after the warm-up are not part of the shape.
  if (all[0]?.stepType === 'warmup' && main[0]?.stepType === 'repeat' && main.length > 1) main = main.slice(1);
  const flat = main.flatMap((step) => (step.stepType === 'repeat' ? step.children ?? [] : [step]));
  const segments: ShapeSegment[] = [];
  for (const step of flat) {
    const length = seconds(step);
    if (length == null) return null;
    const fast = (step.stepType === 'run' || step.stepType === 'active') && !isEasy(step);
    if (fast) segments.push({ fastSeconds: length, floatSeconds: 0 });
    else if (segments.length) segments[segments.length - 1].floatSeconds += length;
  }
  if (segments.length === 0 || segments.length > SHAPE_SEGMENT_LIMIT) return null;
  return segments.every((one) => one.fastSeconds >= SHAPE_MIN_FAST && one.fastSeconds <= SHAPE_MAX_PART && one.floatSeconds <= SHAPE_MAX_PART)
    ? segments
    : null;
}

/** Club shapes first by how often their workouts were scheduled, then the catalog's in their own order. */
export function byUseFirst<T extends { uses: number; custom: boolean }>(list: ReadonlyArray<T>): T[] {
  const custom = list.filter((one) => one.custom).sort((x, y) => y.uses - x.uses);
  return [...custom, ...list.filter((one) => !one.custom)];
}
