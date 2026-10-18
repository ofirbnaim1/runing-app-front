// B14-lite: pure helpers for athlete post-run feedback (RPE 1–10, note, pain flag).
// No React imports, so they run under `node --test`.
import { ltr, t, tk } from '../i18n/i18n.ts';
import type { AthleteFeedbackDto, AthletePainPointDto, SaveAthleteFeedbackRequestDto } from '../api/contracts';
import { normalizePainPoints } from './bodyMap.ts';

export const RPE_MIN = 1;
export const RPE_MAX = 10;
export const RPE_VALUES: readonly number[] = Array.from({ length: RPE_MAX }, (_, index) => index + RPE_MIN);
/** Same limits as the backend. */
export const FEEDBACK_NOTE_MAX = 500;
export const FEEDBACK_PAIN_NOTE_MAX = 200;
/** The Home prompt only asks about a run from the last 48 hours. */
export const FEEDBACK_PROMPT_WINDOW_HOURS = 48;

export type RpeAnchor = { min: number; max: number; label: string };

export const RPE_ANCHORS: readonly RpeAnchor[] = [
  { min: 1, max: 2, label: tk('Very easy') },
  { min: 3, max: 4, label: tk('Easy') },
  { min: 5, max: 6, label: tk('Moderate') },
  { min: 7, max: 8, label: tk('Hard') },
  { min: 9, max: 10, label: tk('Max') },
];

export function isValidRpe(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= RPE_MIN && value <= RPE_MAX;
}

/** "Hard" for 7. Empty for anything outside 1–10. */
export function getRpeAnchor(rpe: number | null | undefined): string {
  if (!isValidRpe(rpe)) return '';
  const label = RPE_ANCHORS.find((anchor) => rpe >= anchor.min && rpe <= anchor.max)?.label;
  return label ? t(label) : '';
}

/** Chip text, e.g. "RPE 7 · Hard". */
export function formatRpeLabel(rpe: number | null | undefined): string {
  if (!isValidRpe(rpe)) return '';
  return t('RPE {rpe} · {anchor}', { rpe, anchor: getRpeAnchor(rpe) });
}

/** Spoken form, e.g. "Effort 7 out of 10, hard". */
export function describeRpe(rpe: number | null | undefined): string {
  if (!isValidRpe(rpe)) return '';
  return t('Effort {rpe} out of 10, {anchor}', { rpe, anchor: getRpeAnchor(rpe).toLowerCase() });
}

/** "1–2 very easy · 3–4 easy · …" for the legend under the selector. */
export function formatRpeScale(): string {
  return RPE_ANCHORS.map((anchor) => `${ltr(`${anchor.min}–${anchor.max}`)} ${t(anchor.label).toLowerCase()}`).join(' · ');
}

export type FeedbackDraft = {
  rpe: number | null;
  note: string;
  pain: boolean;
  painNote: string;
  /** S10-03: marked body regions, only meaningful while `pain` is on. */
  painPoints: AthletePainPointDto[];
};

export function draftFromFeedback(feedback: AthleteFeedbackDto | null | undefined): FeedbackDraft {
  return {
    rpe: isValidRpe(feedback?.rpe) ? feedback!.rpe : null,
    note: feedback?.note ?? '',
    pain: Boolean(feedback?.pain),
    painNote: feedback?.pain ? feedback.painNote ?? '' : '',
    painPoints: feedback?.pain ? normalizePainPoints(feedback.painPoints) : [],
  };
}

export type FeedbackPayloadResult =
  | { ok: true; payload: SaveAthleteFeedbackRequestDto }
  | { ok: false; error: string };

/** Trims the text, drops the pain note without pain and checks the limits the backend enforces. */
export function buildFeedbackPayload(draft: FeedbackDraft): FeedbackPayloadResult {
  if (!isValidRpe(draft.rpe)) return { ok: false, error: t('Pick how hard it felt, from 1 to 10.') };
  const note = draft.note.trim();
  if (note.length > FEEDBACK_NOTE_MAX) return { ok: false, error: t('Keep the note to {max} characters.', { max: FEEDBACK_NOTE_MAX }) };
  const painNote = draft.pain ? draft.painNote.trim() : '';
  if (painNote.length > FEEDBACK_PAIN_NOTE_MAX) return { ok: false, error: t('Keep the pain note to {max} characters.', { max: FEEDBACK_PAIN_NOTE_MAX }) };
  return {
    ok: true,
    payload: {
      rpe: draft.rpe,
      note: note || null,
      pain: draft.pain,
      painNote: painNote || null,
      painPoints: draft.pain ? normalizePainPoints(draft.painPoints) : [],
    },
  };
}

/** True when saving the draft would change what is stored (or nothing is stored yet). */
export function hasFeedbackChanged(draft: FeedbackDraft, saved: AthleteFeedbackDto | null | undefined): boolean {
  if (!saved) return true;
  const result = buildFeedbackPayload(draft);
  if (!result.ok) return true;
  const { payload } = result;
  return payload.rpe !== saved.rpe
    || (payload.note ?? '') !== (saved.note ?? '')
    || payload.pain !== Boolean(saved.pain)
    || (payload.painNote ?? '') !== (saved.pain ? saved.painNote ?? '' : '')
    || JSON.stringify(payload.painPoints) !== JSON.stringify(saved.pain ? normalizePainPoints(saved.painPoints) : []);
}

export type FeedbackPromptRun = {
  activityId: string;
  startTimeUtc?: string | null;
  localDate?: string | null;
  activityDate?: string | null;
  date?: string | null;
  athleteFeedback?: AthleteFeedbackDto | null;
};

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function toDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** yyyy-MM-dd from an ISO day or the legacy dd/MM/yyyy summary date. */
function readDayKey(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const legacy = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return legacy ? `${legacy[3]}-${legacy[2]}-${legacy[1]}` : '';
}

/** When the run started: the UTC start when known, else the start of its local day. */
export function getRunStartTime(run: FeedbackPromptRun): number | null {
  const start = run.startTimeUtc ? Date.parse(run.startTimeUtc) : Number.NaN;
  if (Number.isFinite(start)) return start;
  const key = readDayKey(run.localDate) || readDayKey(run.activityDate) || readDayKey(run.date);
  if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

/**
 * The run the Home prompt asks about: the newest run of the last 48 hours, only when it has no
 * feedback yet. An older run without feedback does not bring the prompt back.
 */
export function pickFeedbackPromptRun<T extends FeedbackPromptRun>(runs: readonly T[] | null | undefined, now: Date = new Date()): T | null {
  let newest: { run: T; start: number } | null = null;
  for (const run of runs ?? []) {
    if (!run?.activityId) continue;
    const start = getRunStartTime(run);
    if (start === null) continue;
    if (!newest || start > newest.start) newest = { run, start };
  }
  if (!newest) return null;
  if (now.getTime() - newest.start > FEEDBACK_PROMPT_WINDOW_HOURS * 3600 * 1000) return null;
  return newest.run.athleteFeedback ? null : newest.run;
}

/** "How did today's run feel?", or yesterday's, or "your run" for anything older. */
export function getFeedbackPromptTitle(run: FeedbackPromptRun, now: Date = new Date()): string {
  const start = run.startTimeUtc ? Date.parse(run.startTimeUtc) : Number.NaN;
  const runKey = readDayKey(run.localDate)
    || (Number.isFinite(start) ? toDayKey(new Date(start)) : '')
    || readDayKey(run.activityDate)
    || readDayKey(run.date);
  const todayKey = toDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (runKey === todayKey) return t("How did today's run feel?");
  if (runKey === toDayKey(yesterday)) return t("How did yesterday's run feel?");
  return t('How did your run feel?');
}

/** Only the athlete who ran can give feedback; coaches read it. */
export function canEditFeedback(role: string | null | undefined): boolean {
  return (role ?? '').trim().toLowerCase() === 'athlete';
}
