import type { SeasonLongSegment, WorkoutStep } from '../../api/planning-contracts.ts';
import { segmentKind } from '../../utils/longSegments.ts';
import { ANCHOR_NOTES, a, catalogCell, d, easy, formTitle, n, recovery, repeat, run, s as sec, stepsSignature, strides as stridesStep, type CatalogCell, type CatalogParams, type Pace } from '../planning/workout-catalog.ts';
import { easyByHeartRate } from '../planning/workout-catalog-endurance.ts';
import { catalogForm } from '../planning/workout-catalog-forms.ts';
import { generateWorkoutCode, nominalWorkoutKm } from '../planning/workout-code.ts';
import type { CatalogCandidate } from './week-proposal-catalog.ts';

// The season plan's long run shape as a Library form (2026-11-21): each shape and pace has its family in the Library,
// and the week's km and fast km pick the cell. Built on demand; every cell built can be resolved back by its id.

export const LONG_SHAPE_PICK_PREFIX = 'catalog:';

export type LongShapeInput = { shape: string | null | undefined; pace: string | null | undefined; km: number; fastKm: number | null | undefined; strides?: boolean };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const meters = (km: number) => d(Math.round(km * 1000 / 100) * 100);

/** The Library form and its parameters for a shape; null for "other" (the coach's own words). */
export function longShapeForm(input: LongShapeInput): { formId: string; params: CatalogParams } | null {
  const { shape, pace, km } = input;
  const distance = meters(km);
  const fast = Math.max(1, input.fastKm ?? Math.round(km * 0.25));
  switch (shape) {
    case 'easy':
      return input.strides ? { formId: 'lng-strides', params: { distance, strides: n(6) } } : { formId: 'lng-dist', params: { distance, strides: n(0) } };
    case 'fast_finish':
      if (pace === 'M_HM') return { formId: 'lng-finish-two', params: { distance, finish: meters(Math.max(1, fast - 2)), fast: d(2000) } };
      if (pace === 'M' || pace === 'HM' || pace === 'T') return { formId: `lng-finish-${pace.toLowerCase()}`, params: { distance, finish: meters(fast) } };
      return null;
    case 'progressive':
      return { formId: 'lng-thirds', params: { distance } };
    case 'middle_block':
      if (pace === 'M_T') return { formId: 'lng-m-t-finish', params: { distance, block: meters(Math.max(1, fast - 2)) } };
      if (pace === 'M') return { formId: 'lng-sandwich', params: { distance, block: meters(fast) } };
      return null;
    case 'repeats_inside':
      if (pace === 'M') {
        return fast >= 10
          ? { formId: 'lng-m-5k', params: { distance, blocks: n(clamp(Math.round(fast / 5), 2, 4)), rest: d(1000) } }
          : { formId: 'lng-m-3k', params: { distance, blocks: n(clamp(Math.round(fast / 3), 2, 4)), rest: d(1000) } };
      }
      if (pace === 'HM') {
        const block = fast > 8 ? 3000 : 2000;
        return { formId: 'lng-hm-blocks', params: { distance, blocks: n(clamp(Math.round(fast * 1000 / block), 2, 4)), block: d(block) } };
      }
      if (pace === 'T') {
        const block = fast > 6 ? 1600 : 1000;
        return { formId: 'lng-t-reps', params: { distance, blocks: n(clamp(Math.round(fast * 1000 / block), 3, 6)), block: d(block) } };
      }
      return null;
    case 'surges':
      if (pace === 'M' || pace === 'HM') return { formId: 'lng-alternating', params: { distance, block: meters(fast * 2), pace: a(pace) } };
      if (pace === 'every_km') return { formId: 'lng-surges', params: { distance, block: meters(fast) } };
      if (pace === 'hills') return { formId: 'lng-hilly', params: { distance, hills: n(6) } };
      return null;
    default:
      return null;
  }
}

/** The Library family name of a shape and pace ("Long run, finish at HM"): what the coach finds it as. */
export function longShapeLibraryName(input: Omit<LongShapeInput, 'km'> & { km?: number }): string {
  const found = longShapeForm({ ...input, km: input.km ?? 18 });
  const form = found ? catalogForm(found.formId) : null;
  return form ? formTitle(form) : '';
}

const built = new Map<string, CatalogCandidate>();

/** The Library cell of a week's long run; null for "other", a form not found, or a cell beyond Daniels' caps. */
export function longShapeCell(input: LongShapeInput): CatalogCell | null {
  const found = longShapeForm(input);
  const form = found ? catalogForm(found.formId) : null;
  if (!found || !form) return null;
  const cell = catalogCell(form, found.params);
  if (cell.cap || cell.km <= 0) return null;
  const templateId = `${LONG_SHAPE_PICK_PREFIX}${cell.key}`;
  if (!built.has(templateId)) built.set(templateId, { templateId, name: cell.code, code: cell.code, workoutType: 'long', steps: cell.steps });
  return cell;
}

/** Every long run built from a shape so far: a catalog pick resolves to its steps on approval. */
export function builtLongShapes(): CatalogCandidate[] {
  return [...built.values()];
}

// ── The long run the coach set segment by segment (2026-11-28) ──

/** Meters a surge covers, about 4 m a second: taken off the easy running that follows it. */
const SURGE_METERS_PER_SECOND = 4;

function segmentStep(km: number, pace: string, paceSec: number | null | undefined): WorkoutStep {
  if (paceSec) return run(meters(km), `p${Math.round(paceSec)}` as Pace);
  if (pace === 'S') return { ...easy(meters(km)), plannedNotes: `${ANCHOR_NOTES.E}-15s` };
  return run(meters(km), (pace === 'M' || pace === 'HM' || pace === 'T' ? pace : 'E') as Pace);
}

/** The week's segments (sized) as workout steps: no warm-up, as every long run; Strides at the end of an easy one. */
export function longSegmentsSteps(sized: readonly SeasonLongSegment[], strides = false): WorkoutStep[] {
  const steps = sized.filter((segment) => (segment.km > 0 || segmentKind(segment) === 'surges')).map((segment): WorkoutStep => {
    const reps = Math.max(1, segment.reps ?? 1);
    switch (segmentKind(segment)) {
      case 'repeats': {
        const rest = segment.restKm && segment.restKm > 0
          ? segment.restPaceSec || (segment.restPace && segment.restPace !== 'E') ? segmentStep(segment.restKm, segment.restPace ?? 'E', segment.restPaceSec) : recovery(meters(segment.restKm))
          : null;
        return repeat(reps, [segmentStep(segment.km, segment.pace, segment.paceSec), rest]);
      }
      case 'surges': {
        const surge = Math.max(5, segment.surgeSec ?? 30);
        const after = Math.max(100, Math.round(((segment.restKm ?? 1) * 1000 - surge * SURGE_METERS_PER_SECOND) / 100) * 100);
        const work = segment.paceSec ? run(sec(surge), `p${Math.round(segment.paceSec)}` as Pace) : run(sec(surge), (segment.pace === 'M' || segment.pace === 'HM' || segment.pace === 'T' ? segment.pace : 'T') as Pace);
        return repeat(reps, [work, easy(d(after))]);
      }
      default:
        return segmentStep(segment.km, segment.pace, segment.paceSec);
    }
  });
  return easyByHeartRate(strides ? [...steps, stridesStep(6)] : steps);
}

/** The code the segments' workout gets: what the Library is searched by, and the new workout's name. */
export function longSegmentsCode(sized: readonly SeasonLongSegment[], strides = false): string {
  return generateWorkoutCode('long', longSegmentsSteps(sized, strides));
}

function hash(text: string): string {
  let value = 5381;
  for (let i = 0; i < text.length; i++) value = ((value << 5) + value + text.charCodeAt(i)) | 0;
  return (value >>> 0).toString(36);
}

/** The week's segments as a workout to propose; resolved back by its id on approval as every built long run. */
export function longSegmentsCandidate(sized: readonly SeasonLongSegment[], strides = false): CatalogCandidate & { km: number } {
  const steps = longSegmentsSteps(sized, strides);
  const code = generateWorkoutCode('long', steps);
  const templateId = `${LONG_SHAPE_PICK_PREFIX}segments-${hash(stepsSignature(steps))}`;
  const candidate = { templateId, name: code, code, workoutType: 'long', steps };
  if (!built.has(templateId)) built.set(templateId, candidate);
  return { ...candidate, km: nominalWorkoutKm(steps) };
}
