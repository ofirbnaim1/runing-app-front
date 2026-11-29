import type { SeasonLongSegment } from '../api/planning-contracts.ts';
import { t } from '../i18n/i18n.ts';
import { clock, fallbackFastKm, type LongPaces, type StripLevel, type StripPart } from './longRunShapes.ts';

// The long run segment by segment (2026-11-28), as the server's SeasonLongSegments: each segment has its km and
// pace (an anchor, or the coach's own seconds per km); one easy segment fills what the others leave of the week's
// long, so one list fits every week of the block; a segment can grow across the block's normal weeks.

export const SEGMENT_PACES = ['E', 'S', 'M', 'HM', 'T'] as const;
export type SegmentPace = (typeof SEGMENT_PACES)[number];
export const SURGE_SECONDS = [20, 30, 45, 60] as const;
export const MIN_FILL_KM = 2;
export const MIN_PACE_SEC = 150;
export const MAX_PACE_SEC = 900;
/** Upper easy runs this much faster than easy. */
export const UPPER_EASY_OFFSET = 15;

const half = (value: number) => Math.round(value * 2) / 2;
const tenth = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export const segmentKind = (segment: SeasonLongSegment) => segment.kind ?? 'run';

/** Km the segment covers: repeats with the rest between them, surges by their stretch, plain by its km. */
export function segmentKm(segment: SeasonLongSegment): number {
  const reps = segment.reps ?? 1;
  switch (segmentKind(segment)) {
    case 'repeats': return reps * segment.km + Math.max(0, reps - 1) * (segment.restKm ?? 0);
    case 'surges': return reps * (segment.restKm ?? 0);
    default: return segment.km;
  }
}

const filler = (): SeasonLongSegment => ({ kind: 'run', km: 0, pace: 'E', fill: true });
const plain = (km: number, pace: SegmentPace): SeasonLongSegment => ({ kind: 'run', km: Math.max(0.5, half(km)), pace });

/**
 * Today's long run of a shape as segments: what the editor opens with before the coach changes anything. Null for
 * a shape the segments cannot draw (hills, "other").
 */
export function defaultSegments(shape: string | null | undefined, pace: string | null | undefined, km: number, fastKm: number | null | undefined): SeasonLongSegment[] | null {
  const fast = clamp(fastKm ?? fallbackFastKm(pace, km) ?? Math.round(km * 0.25), 1, Math.max(1, km - MIN_FILL_KM));
  const anchor = pace === 'M' || pace === 'HM' || pace === 'T' ? pace : null;
  switch (shape) {
    case 'easy':
      return [filler()];
    case 'fast_finish':
      if (pace === 'M_HM') return [filler(), plain(fast - 2, 'M'), plain(Math.min(2, fast), 'HM')];
      return anchor ? [filler(), plain(fast, anchor)] : null;
    case 'progressive':
      return [filler(), plain(km / 3, 'S'), plain(km / 3, 'M')];
    case 'middle_block': {
      const tail = Math.max(1, (km - fast) * 0.4);
      if (pace === 'M_T') return [filler(), plain(fast - 2, 'M'), plain(Math.min(2, fast), 'T'), plain(tail, 'E')];
      return [filler(), plain(fast, 'M'), plain(tail, 'E')];
    }
    case 'repeats_inside': {
      if (!anchor) return null;
      const reps = clamp(Math.round(fast / (anchor === 'T' ? 1 : anchor === 'HM' ? 2 : 3)), 2, 5);
      return [filler(), { kind: 'repeats', reps, km: Math.max(0.5, half(fast / reps)), pace: anchor, restKm: 1, restPace: 'E' }];
    }
    case 'surges':
      if (pace === 'every_km') return [filler(), { kind: 'surges', reps: Math.max(3, Math.round(fast)), km: 0, pace: 'T', restKm: 1, surgeSec: 30 }];
      if (pace === 'M' || pace === 'HM') return [filler(), { kind: 'repeats', reps: Math.max(2, Math.round(fast)), km: 1, pace, restKm: 1, restPace: 'E' }];
      return null;
    default:
      return null;
  }
}

/** The shapes the segments can draw with this pace. */
export const segmentsFit = (shape: string | null | undefined, pace: string | null | undefined) => defaultSegments(shape, pace, 18, null) != null;

/**
 * The segments of one week: a grown segment takes the week's step (0 = the block's first normal week, 1 = its
 * last), the filler takes the rest of the long km and never drops under 2.
 */
export function sizeSegments(segments: readonly SeasonLongSegment[], longKm: number | null | undefined, step: number | null): SeasonLongSegment[] {
  const sized = segments.map((segment) => ({
    ...segment,
    km: segment.kmTo && segment.kmTo > 0 && step != null ? half(segment.km + (segment.kmTo - segment.km) * step) : segment.km,
    kmTo: null,
  }));
  const fill = sized.find((segment) => segment.fill);
  if (fill && longKm && longKm > 0) fill.km = Math.max(MIN_FILL_KM, tenth(longKm - fixedKm(sized)));
  return sized;
}

/** Km of every segment but the filler. */
export const fixedKm = (segments: readonly SeasonLongSegment[]) => segments.filter((segment) => !segment.fill).reduce((sum, segment) => sum + segmentKm(segment), 0);

/** Km the segments run past the week's long (the filler at its floor): the "short by" warning. */
export function overKm(sized: readonly SeasonLongSegment[], longKm: number | null | undefined): number {
  if (!longKm || longKm <= 0) return 0;
  const total = sized.reduce((sum, segment) => sum + segmentKm(segment), 0);
  return Math.max(0, tenth(total - longKm));
}

/** Seconds per km of a pace: the coach's own, else the athlete's anchor (upper easy = easy less 15 s). */
export function paceSeconds(pace: string | null | undefined, own: number | null | undefined, paces: LongPaces | null): number | null {
  if (own) return own;
  if (!paces) return null;
  if (pace === 'S') return paces.E - UPPER_EASY_OFFSET;
  return pace === 'M' || pace === 'HM' || pace === 'T' || pace === 'E' ? paces[pace] : null;
}

/** "קל", "קל-עליון", "HM". */
export function segmentPaceLabel(pace: string | null | undefined): string {
  if (pace === 'E') return t('Easy');
  if (pace === 'S') return t('Upper easy');
  return pace ?? '';
}

/** The segment's own name, else its pace's. */
export function segmentName(segment: SeasonLongSegment): string {
  if (segment.name?.trim()) return segment.name.trim();
  if (segmentKind(segment) === 'repeats') return t('Repeats');
  if (segmentKind(segment) === 'surges') return t('Surges');
  return segmentPaceLabel(segment.pace);
}

export function segmentLevel(pace: string | null | undefined): StripLevel {
  if (pace === 'S') return 'steady';
  if (pace === 'M' || pace === 'HM' || pace === 'T') return pace;
  return 'easy';
}

/** The segments as parts of km and speed, for the strip. */
export function segmentsStrip(sized: readonly SeasonLongSegment[]): StripPart[] {
  return sized.flatMap((segment): StripPart[] => {
    const reps = Math.max(1, segment.reps ?? 1);
    switch (segmentKind(segment)) {
      case 'repeats':
        return Array.from({ length: reps }, (_, at) => [
          { km: segment.km, level: segmentLevel(segment.pace) },
          ...(at < reps - 1 ? [{ km: segment.restKm ?? 0, level: segmentLevel(segment.restPace) }] : []),
        ]).flat();
      case 'surges': {
        const every = segment.restKm ?? 1;
        const spike = Math.min(every / 2, 0.15);
        return Array.from({ length: reps }, () => [{ km: every - spike, level: 'easy' as StripLevel }, { km: spike, level: 'surge' as StripLevel }]).flat();
      }
      default:
        return [{ km: segment.km, level: segmentLevel(segment.pace) }];
    }
  });
}

/** "13 קל (6:10)", "3×2 ק"מ בקצב HM (4:59), מנוחה 1 ק"מ קל", "8 דחיפות של 30 שנ׳ בקצב T, כל 1 ק"מ". */
export function segmentText(segment: SeasonLongSegment, paces: LongPaces | null): string {
  const at = (pace: string | null | undefined, own?: number | null) => {
    const sec = paceSeconds(pace, own, paces);
    return sec ? ` (${clock(sec)})` : '';
  };
  const km = tenth(segment.km);
  switch (segmentKind(segment)) {
    case 'repeats':
      return t('{reps}×{km} km at {pace}', { reps: segment.reps ?? 1, km, pace: segmentPaceLabel(segment.pace) }) + at(segment.pace, segment.paceSec)
        + ', ' + t('rest {km} km {pace}', { km: tenth(segment.restKm ?? 0), pace: segmentPaceLabel(segment.restPace ?? 'E') });
    case 'surges':
      return t('{count} surges of {sec}s at {pace}, every {km} km', { count: segment.reps ?? 1, sec: segment.surgeSec ?? 30, pace: segmentPaceLabel(segment.pace), km: tenth(segment.restKm ?? 1) });
    default:
      if (segment.pace === 'E') return t('{km} easy', { km }) + at('E', segment.paceSec);
      if (segment.pace === 'S') return t('{km} upper easy', { km }) + at('S', segment.paceSec);
      return t('{km} km at {pace}', { km, pace: segment.pace }) + at(segment.pace, segment.paceSec);
  }
}

/** The long as the athlete runs it: "18 ק"מ: 13 קל (6:10) · 5 ק"מ בקצב HM (4:59)". */
export function segmentsPreviewText(sized: readonly SeasonLongSegment[], paces: LongPaces | null, strides = false): string {
  const total = tenth(sized.reduce((sum, segment) => sum + segmentKm(segment), 0));
  const body = sized.map((segment) => segmentText(segment, paces));
  if (strides) body.push('Strides');
  return `${t('{km} km', { km: total })}: ${body.join(' · ')}`;
}

/** Seconds one sized segment takes: repeats with their rest, surges at easy, plain at its pace; null without paces. */
export function segmentSeconds(segment: SeasonLongSegment, paces: LongPaces | null): number | null {
  const work = paceSeconds(segment.pace, segment.paceSec, paces);
  const easy = paceSeconds('E', null, paces);
  if (!work || !easy) return null;
  const reps = Math.max(1, segment.reps ?? 1);
  if (segmentKind(segment) === 'repeats') {
    const rest = paceSeconds(segment.restPace ?? 'E', segment.restPaceSec, paces) ?? easy;
    return reps * segment.km * work + Math.max(0, reps - 1) * (segment.restKm ?? 0) * rest;
  }
  if (segmentKind(segment) === 'surges') return reps * (segment.restKm ?? 0) * easy;
  return segment.km * work;
}

/** Seconds the segments take at the athlete's paces; null when a pace is not known. */
export function segmentsSeconds(sized: readonly SeasonLongSegment[], paces: LongPaces | null): number | null {
  let seconds = 0;
  for (const segment of sized) {
    const one = segmentSeconds(segment, paces);
    if (one == null) return null;
    seconds += one;
  }
  return Math.round(seconds);
}

/** Average seconds per km, rounded; null when the time or the km is missing. */
export function averagePace(seconds: number | null, km: number): number | null {
  return seconds != null && km > 0 ? Math.round(seconds / km) : null;
}

/** "1:52 ש׳" or "48 דק׳". */
export function durationText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes >= 60 ? t('{h}:{mm} h', { h: Math.floor(minutes / 60), mm: String(minutes % 60).padStart(2, '0') }) : t('{n} min', { n: minutes });
}

/** "4:59" → 299; null when it is not m:ss in range. */
export function parseClock(text: string): number | null {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return Number(match[2]) < 60 && seconds >= MIN_PACE_SEC && seconds <= MAX_PACE_SEC ? seconds : null;
}

/** Where each normal week stands in the block, 0 to 1, by its index among them. */
export const stepOf = (index: number, count: number) => (count > 1 ? index / (count - 1) : 1);
