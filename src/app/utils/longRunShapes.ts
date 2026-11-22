import { t } from '../i18n/i18n.ts';
import { equivalentSeconds } from './raceForecast.ts';

// The long run by its shape (2026-11-21), as the server's SeasonLongRunShapes: the shape, the pace of its fast part
// and the km at that pace. Old kinds read as the shape they meant.

export const LONG_SHAPES = ['easy', 'fast_finish', 'progressive', 'middle_block', 'repeats_inside', 'surges', 'other'] as const;
export type LongShape = (typeof LONG_SHAPES)[number];

export const LONG_PACES_BY_SHAPE: Partial<Record<LongShape, readonly string[]>> = {
  fast_finish: ['M', 'HM', 'M_HM', 'T', 'other'],
  middle_block: ['M', 'M_T', 'other'],
  repeats_inside: ['M', 'HM', 'T', 'other'],
  surges: ['M', 'HM', 'every_km', 'hills', 'other'],
};

/** Fast km a week offered once for the block; "grows" and "other" come after them. */
export const FAST_KM_OPTIONS = [4, 5, 6] as const;

const MARATHON_FROM_KM = 30;
const HALF_TAIL_KM = 2;
const MIN_FAST_KM = 2;
const MIN_EASY_KM = 2;

const LEGACY: Record<string, { shape: LongShape; pace: string }> = {
  progressive_finish: { shape: 'fast_finish', pace: 'HM' },
  half_part: { shape: 'fast_finish', pace: 'HM' },
  part_15k: { shape: 'fast_finish', pace: 'HM' },
  marathon_part: { shape: 'fast_finish', pace: 'M' },
};

/** A saved kind as a shape: an old kind becomes the shape it meant, and its pace when none is set. */
export function readShape(kind: string | null | undefined, pace?: string | null): { shape: LongShape | null; pace: string | null } {
  if (kind && LEGACY[kind]) return { shape: LEGACY[kind].shape, pace: pace || LEGACY[kind].pace };
  const shape = (LONG_SHAPES as readonly string[]).includes(kind ?? '') ? kind as LongShape : null;
  return { shape, pace: pace || null };
}

export const hasFastPart = (shape: string | null | undefined) => Boolean(shape && LONG_PACES_BY_SHAPE[shape as LongShape]);

export function defaultLongPace(shape: string | null | undefined, raceKm: number | null | undefined): string | null {
  if (shape === 'fast_finish' || shape === 'repeats_inside') return (raceKm ?? 0) >= MARATHON_FROM_KM ? 'M' : 'HM';
  if (shape === 'middle_block' || shape === 'surges') return 'M';
  return null;
}

/** The pace a shape runs at: the one given when it fits the shape, else the race's default. */
export function shapePace(shape: string | null | undefined, pace: string | null | undefined, raceKm?: number | null): string | null {
  const paces = LONG_PACES_BY_SHAPE[shape as LongShape];
  if (!paces) return null;
  return pace && paces.includes(pace) ? pace : defaultLongPace(shape, raceKm);
}

export function longShapeLabel(shape: string | null | undefined, other?: string | null): string {
  switch (shape) {
    case 'easy': return t('Easy all the way');
    case 'fast_finish': return t('Fast finish');
    case 'progressive': return t('Building up');
    case 'middle_block': return t('Block in the middle');
    case 'repeats_inside': return t('Repeats inside');
    case 'surges': return t('Surges');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

export function longPaceLabel(pace: string | null | undefined, other?: string | null): string {
  switch (pace) {
    case 'M': case 'HM': case 'T': return pace;
    case 'M_HM': return t('M then HM');
    case 'M_T': return t('M then T');
    case 'every_km': return t('Every km');
    case 'hills': return t('On the climbs');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

/** The heading of the pace chips: what the pace is of in this shape. */
export function longPaceHeading(shape: string | null | undefined): string {
  if (shape === 'middle_block') return t('Block pace');
  if (shape === 'repeats_inside') return t('Repeats pace');
  if (shape === 'surges') return t('Kind of surges');
  return t('Finish pace');
}

/** "Fast finish · HM", "Easy all the way + Strides". */
export function longRunText(input: { kind?: string | null; other?: string | null; pace?: string | null; paceOther?: string | null; strides?: boolean; raceKm?: number | null }): string {
  const { shape, pace } = readShape(input.kind, input.pace);
  const label = longShapeLabel(shape, input.other);
  if (!label) return '';
  if (shape === 'easy') return input.strides ? t('{shape} + Strides', { shape: label }) : label;
  const shown = shapePace(shape, pace, input.raceKm);
  return shown ? `${label} · ${longPaceLabel(shown, input.paceOther)}` : label;
}

function shareOf(pace: string): number {
  if (pace === 'HM') return 0.15;
  if (pace === 'T') return 0.12;
  if (pace === 'every_km') return 0.4;
  return 0.25;
}

/** The km at the shape's pace when the server sent none: a share of the long, as the server's FastKm. */
export function fallbackFastKm(pace: string | null | undefined, longKm: number | null | undefined): number | null {
  if (!pace || pace === 'hills' || !longKm || longKm <= 0) return null;
  const km = Math.max(MIN_FAST_KM, Math.round(longKm * shareOf(pace)));
  return Math.max(0, Math.min(km, longKm - MIN_EASY_KM));
}

/** "4", "4–6": the block's fast km as a chip value. */
export function fastKmText(from: number | null | undefined, to: number | null | undefined): string {
  if (!from) return '';
  return to && to !== from ? `${from}–${to}` : `${from}`;
}

// ── The strip: width = km, height = speed ──

export type StripLevel = 'easy' | 'steady' | 'M' | 'HM' | 'T' | 'surge';
export type StripPart = { km: number; level: StripLevel };

const LEVEL_HEIGHT: Record<StripLevel, number> = { easy: 0.3, steady: 0.48, M: 0.66, HM: 0.8, T: 0.92, surge: 1 };
export const stripHeight = (level: StripLevel) => LEVEL_HEIGHT[level];

const level = (pace: string | null): StripLevel => (pace === 'M' || pace === 'HM' || pace === 'T' ? pace : 'M');

/** The long run as parts of km and speed, for the tile and for the preview. */
export function shapeStrip(shape: string | null | undefined, pace: string | null | undefined, km: number, fastKm: number | null | undefined, strides = false): StripPart[] {
  const fast = Math.max(0, Math.min(fastKm ?? fallbackFastKm(pace, km) ?? Math.round(km * 0.25), km - MIN_EASY_KM));
  const p = pace ?? null;
  switch (shape) {
    case 'fast_finish':
      if (p === 'M_HM') return [{ km: km - fast, level: 'easy' }, { km: Math.max(0, fast - HALF_TAIL_KM), level: 'M' }, { km: Math.min(HALF_TAIL_KM, fast), level: 'HM' }];
      return [{ km: km - fast, level: 'easy' }, { km: fast, level: level(p) }];
    case 'progressive':
      return [{ km: km / 3, level: 'easy' }, { km: km / 3, level: 'steady' }, { km: km / 3, level: 'M' }];
    case 'middle_block': {
      const rest = km - fast;
      if (p === 'M_T') return [{ km: rest * 0.6, level: 'easy' }, { km: Math.max(0, fast - HALF_TAIL_KM), level: 'M' }, { km: Math.min(HALF_TAIL_KM, fast), level: 'T' }, { km: rest * 0.4, level: 'easy' }];
      return [{ km: rest * 0.6, level: 'easy' }, { km: fast, level: 'M' }, { km: rest * 0.4, level: 'easy' }];
    }
    case 'repeats_inside': {
      const reps = Math.max(2, Math.min(5, Math.round(fast / (p === 'T' ? 1 : p === 'HM' ? 2 : 3))));
      const each = fast / reps;
      const start = Math.max(1, km - fast - reps);
      const parts: StripPart[] = [{ km: start, level: 'easy' }];
      for (let i = 0; i < reps; i++) parts.push({ km: each, level: level(p) }, { km: 1, level: 'easy' });
      return parts;
    }
    case 'surges': {
      const part = p === 'every_km' ? fast : p === 'hills' ? km * 0.6 : fast * 2;
      const count = Math.max(3, Math.min(10, Math.round(p === 'hills' ? 6 : p === 'every_km' ? part : part / 2)));
      const parts: StripPart[] = [{ km: Math.max(1, km - part), level: 'easy' }];
      const spike = p === 'every_km' || p === 'hills' ? 0.15 : part / count / 2;
      for (let i = 0; i < count; i++) parts.push({ km: spike, level: p === 'M' || p === 'HM' ? p : 'surge' }, { km: part / count - spike, level: 'easy' });
      return parts;
    }
    case 'easy':
      return strides ? [{ km: km - 0.6, level: 'easy' }, { km: 0.1, level: 'surge' }, { km: 0.15, level: 'easy' }, { km: 0.1, level: 'surge' }, { km: 0.15, level: 'easy' }, { km: 0.1, level: 'surge' }] : [{ km, level: 'easy' }];
    default:
      return [{ km, level: 'easy' }];
  }
}

// ── The athlete's paces from VDOT (Daniels), for the preview ──

export type LongPaces = { E: number; M: number; HM: number; T: number };

function speedAt(vo2: number): number {
  return (-0.182258 + Math.sqrt(0.182258 * 0.182258 + 4 * 0.000104 * (vo2 + 4.6))) / (2 * 0.000104);
}

/** Seconds per km: easy (65% of VO2max), threshold (88%), and the marathon and half the VDOT predicts. */
export function vdotLongPaces(vdot: number | null | undefined): LongPaces | null {
  if (!vdot || vdot <= 0) return null;
  return {
    E: Math.round(60_000 / speedAt(vdot * 0.65)),
    M: Math.round(equivalentSeconds(vdot, 42.195) / 42.195),
    HM: Math.round(equivalentSeconds(vdot, 21.0975) / 21.0975),
    T: Math.round(60_000 / speedAt(vdot * 0.88)),
  };
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

const kmOf = (value: number) => Math.round(value * 10) / 10;

/**
 * The preview line of one week: "18 km: 13 easy (6:10) · 5 km at HM (4:59)". Paces only when the VDOT is known.
 */
export function longPreviewText(shape: string | null | undefined, pace: string | null | undefined, km: number, fastKm: number | null | undefined, paces: LongPaces | null, strides = false): string {
  const at = (anchor: keyof LongPaces) => (paces ? ` (${clock(paces[anchor])})` : '');
  const fast = Math.max(0, Math.min(fastKm ?? fallbackFastKm(pace, km) ?? 0, km - MIN_EASY_KM));
  const head = t('{km} km', { km: kmOf(km) });
  const easy = (value: number) => t('{km} easy', { km: kmOf(value) }) + at('E');
  const part = (value: number, anchor: 'M' | 'HM' | 'T') => t('{km} km at {pace}', { km: kmOf(value), pace: anchor }) + at(anchor);
  let body: string[];
  switch (shape) {
    case 'fast_finish':
    case 'middle_block':
    case 'repeats_inside':
      if (pace === 'M_HM') body = [easy(km - fast), part(Math.max(0, fast - HALF_TAIL_KM), 'M'), part(Math.min(HALF_TAIL_KM, fast), 'HM')];
      else if (pace === 'M_T') body = [easy(km - fast), part(Math.max(0, fast - HALF_TAIL_KM), 'M'), part(Math.min(HALF_TAIL_KM, fast), 'T')];
      else if (pace === 'M' || pace === 'HM' || pace === 'T') body = [easy(km - fast), part(fast, pace)];
      else body = [easy(km)];
      break;
    case 'progressive':
      body = [easy(km / 3), t('{km} upper easy', { km: kmOf(km / 3) }), part(km / 3, 'M')];
      break;
    case 'surges':
      if (pace === 'hills') body = [easy(km), t('a minute up every climb')];
      else if (pace === 'every_km') body = [easy(km), t('{count} surges of 30s', { count: Math.round(fast) })];
      else if (pace === 'M' || pace === 'HM') body = [easy(km - fast), part(fast, pace)];
      else body = [easy(km)];
      break;
    default:
      body = [easy(km)];
      if (strides) body.push('Strides');
  }
  return `${head}: ${body.join(' · ')}`;
}
