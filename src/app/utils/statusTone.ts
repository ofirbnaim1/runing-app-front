// One source of truth for status colour by MEANING. Pure, no React, so it runs under `node --test`.
//
//   good    -> green      (done, hit, connected, best, more volume)
//   partial -> amber      (partly done, close, needs a look)
//   bad     -> red        (missed, failed, off target)
//   planned -> blue-grey  (still to come)
//   neutral -> grey       (no status, cancelled, unplanned)
//   brand   -> purple     (brand and primary actions only, never a status)
//
// Status is never shown by colour alone: every meaning also has a word and a glyph (shape).
// The colours live as CSS tokens in src/styles/glass.css (--g-good, --g-partial, --g-bad,
// --g-status-planned, --g-status-neutral, --g-accent).

import type { ExecutionStatus } from '../api/execution-status';
import { t } from '../i18n/i18n.ts';

export type StatusMeaning = 'good' | 'partial' | 'bad' | 'planned' | 'neutral' | 'brand';

/** Shape drawn next to a status so it never depends on colour: ✓ ◐ ✕ ○ – ★. */
export type StatusGlyph = 'check' | 'half' | 'cross' | 'ring' | 'dash' | 'star';

export type StatusToneMeta = {
  meaning: StatusMeaning;
  /** CSS custom property holding the colour, e.g. "var(--g-good)". */
  color: string;
  /** Text colour class from glass.css. */
  textClass: string;
  /** Badge tone class from glass.css. */
  badgeClass: string;
  /** Fill class for dots and bars. */
  fillClass: string;
  glyph: StatusGlyph;
  /** Plain symbol for text-only places (titles, legends). */
  symbol: string;
  /** Default word for the meaning. */
  word: string;
};

export const STATUS_TONES: Readonly<Record<StatusMeaning, StatusToneMeta>> = {
  good: { meaning: 'good', color: 'var(--g-good)', textClass: 'g-tone-good', badgeClass: 'g-badge-good', fillClass: 'g-fill-good', glyph: 'check', symbol: '✓', get word() { return t('Good'); } },
  partial: { meaning: 'partial', color: 'var(--g-partial)', textClass: 'g-tone-partial', badgeClass: 'g-badge-partial', fillClass: 'g-fill-partial', glyph: 'half', symbol: '◐', get word() { return t('Partial'); } },
  bad: { meaning: 'bad', color: 'var(--g-bad)', textClass: 'g-tone-bad', badgeClass: 'g-badge-bad', fillClass: 'g-fill-bad', glyph: 'cross', symbol: '✕', get word() { return t('Missed'); } },
  planned: { meaning: 'planned', color: 'var(--g-status-planned)', textClass: 'g-tone-planned', badgeClass: 'g-badge-planned', fillClass: 'g-fill-planned', glyph: 'ring', symbol: '○', get word() { return t('Planned'); } },
  neutral: { meaning: 'neutral', color: 'var(--g-status-neutral)', textClass: 'g-tone-neutral', badgeClass: 'g-badge-neutral', fillClass: 'g-fill-neutral', glyph: 'dash', symbol: '–', get word() { return t('No status'); } },
  brand: { meaning: 'brand', color: 'var(--g-accent)', textClass: 'g-tone-brand', badgeClass: 'g-badge-brand', fillClass: 'g-fill-brand', glyph: 'star', symbol: '★', word: '' },
};

/**
 * Legacy tone names used across the app -> meaning. `actual` was the orchid "done" colour and now
 * reads as good; `missed` / `negative` read as bad; `accent` is the brand.
 */
const LEGACY_TONE_MEANING: Readonly<Record<string, StatusMeaning>> = {
  good: 'good',
  actual: 'good',
  positive: 'good',
  success: 'good',
  completed: 'good',
  partial: 'partial',
  warning: 'partial',
  bad: 'bad',
  missed: 'bad',
  negative: 'bad',
  error: 'bad',
  planned: 'planned',
  sync: 'planned',
  neutral: 'neutral',
  default: 'neutral',
  muted: 'neutral',
  brand: 'brand',
  accent: 'brand',
};

/** Any tone name (new or legacy) -> meaning; unknown names are neutral. */
export function toStatusMeaning(tone: string | null | undefined): StatusMeaning {
  return LEGACY_TONE_MEANING[(tone ?? '').trim().toLowerCase()] ?? 'neutral';
}

export function getStatusTone(tone: string | null | undefined): StatusToneMeta {
  return STATUS_TONES[toStatusMeaning(tone)];
}

const EXECUTION_STATUS_MEANING: Readonly<Record<ExecutionStatus, StatusMeaning>> = {
  completed: 'good',
  partial: 'partial',
  missed: 'bad',
  planned: 'planned',
  unplanned: 'neutral',
  cancelled: 'neutral',
};

/** Backend executionStatus -> meaning. */
export function getExecutionStatusMeaning(status: ExecutionStatus | null | undefined): StatusMeaning {
  return status ? EXECUTION_STATUS_MEANING[status] ?? 'neutral' : 'neutral';
}

/** A 0..100 score (compliance, adherence) -> meaning: >= 80 good, >= 50 partial, else bad. */
export function getScoreMeaning(percent: number | null | undefined, goodAt = 80, partialAt = 50): StatusMeaning {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return 'neutral';
  if (percent >= goodAt) return 'good';
  if (percent >= partialAt) return 'partial';
  return 'bad';
}

export type ChangeDirection = 'up' | 'down' | 'flat' | 'new' | 'none';

/**
 * Meaning of a change between two periods. With `higherIsBetter` an increase is good; a decrease is
 * neutral by default (a lower-volume week can be a planned recovery or taper, not a bad outcome).
 * Pass `decreaseIsBad` where a drop really is bad.
 */
export function getChangeMeaning(
  direction: ChangeDirection,
  { higherIsBetter = true, decreaseIsBad = false }: { higherIsBetter?: boolean; decreaseIsBad?: boolean } = {},
): StatusMeaning {
  if (direction === 'none' || direction === 'flat') return 'neutral';
  const improved = direction === 'new' ? higherIsBetter : (direction === 'up') === higherIsBetter;
  if (improved) return 'good';
  return decreaseIsBad ? 'bad' : 'neutral';
}

/** Direction of a numeric change, ignoring changes smaller than `epsilon`. */
export function getChangeDirection(current: number | null | undefined, previous: number | null | undefined, epsilon = 1e-9): ChangeDirection {
  if (typeof current !== 'number' || !Number.isFinite(current)) return 'none';
  if (typeof previous !== 'number' || !Number.isFinite(previous) || previous < 0) return 'none';
  if (previous === 0) return current === 0 ? 'flat' : 'new';
  const diff = current - previous;
  if (Math.abs(diff) <= epsilon) return 'flat';
  return diff > 0 ? 'up' : 'down';
}
