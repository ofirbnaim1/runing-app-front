import type { AutofillEasyMode, WeekAutofillAthleteContext, WeekAutofillSettingsItem } from '../../api/planning-contracts.ts';
import { parseKmInput } from './week-autofill-view.ts';

// Pure helpers of the "weekly targets" sheet: what the table edits and what it sends.

export type TargetDraft = {
  target: string;
  /** Rest days of the chosen week (the override, else the standing days). */
  restWeek: number[];
  restStanding: number[];
  easyMode: AutofillEasyMode;
  /** The athlete's easy heart-rate band (bpm), edited when the mode is heart rate. */
  hrLow: string;
  hrHigh: string;
};

export function draftFromContext(ctx: WeekAutofillAthleteContext | undefined): TargetDraft {
  return {
    target: ctx?.targetKm != null ? String(ctx.targetKm) : '',
    restWeek: [...(ctx?.restDaysThisWeek ?? ctx?.restDays ?? [])].sort(),
    restStanding: [...(ctx?.restDays ?? [])].sort(),
    easyMode: ctx?.easyTarget?.mode ?? 'none',
    hrLow: String(ctx?.easyTarget?.hrLow ?? 150),
    hrHigh: String(ctx?.easyTarget?.hrHigh ?? 155),
  };
}

const sameDays = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index]);

const parseBpm = (text: string) => {
  const value = Number(text.trim());
  return Number.isInteger(value) && value >= 80 && value <= 230 ? value : null;
};

/** The changed fields of one athlete; null when nothing changed, 'invalid' when the target is not a distance,
 * 'invalid_hr' when the heart-rate band is not a low-high pair of beats per minute. */
export function buildSettingsItems(
  athleteId: string,
  draft: TargetDraft | undefined,
  ctx: WeekAutofillAthleteContext | undefined,
  targetThisWeekOnly = false,
): WeekAutofillSettingsItem | null | 'invalid' | 'invalid_hr' {
  if (!draft || !ctx) return null;
  const item: WeekAutofillSettingsItem = { athleteId };
  let changed = false;
  if (draft.target.trim() !== '') {
    const km = parseKmInput(draft.target);
    if (km == null) return 'invalid';
    if (km !== ctx.targetKm) {
      item.targetKm = km;
      if (targetThisWeekOnly) item.targetThisWeekOnly = true;
      changed = true;
    }
  }
  const weekBaseline = ctx.restDaysThisWeek ?? ctx.restDays ?? [];
  if (!sameDays(draft.restWeek, weekBaseline)) { item.restDaysThisWeek = draft.restWeek; changed = true; }
  if (!sameDays(draft.restStanding, ctx.restDays ?? [])) { item.restDays = draft.restStanding; changed = true; }
  if (draft.easyMode !== ctx.easyTarget.mode) { item.easyTargetMode = draft.easyMode; changed = true; }
  if (draft.easyMode === 'hr') {
    const low = parseBpm(draft.hrLow);
    const high = parseBpm(draft.hrHigh);
    if (low == null || high == null || low >= high) return 'invalid_hr';
    if (low !== ctx.easyTarget.hrLow || high !== ctx.easyTarget.hrHigh) { item.easyHrLow = low; item.easyHrHigh = high; changed = true; }
  }
  return changed ? item : null;
}

/** A relative change of the target ("+5%", "-10%"): from the typed target, else last week's, else the saved one. */
export function adjustTarget(draft: TargetDraft | undefined, ctx: WeekAutofillAthleteContext | undefined, factor: number): number | null {
  const base = (draft ? parseKmInput(draft.target) : null) ?? ctx?.previousWeekTargetKm ?? ctx?.targetKm ?? null;
  if (base == null || base <= 0) return null;
  return Math.max(1, Math.round(base * factor));
}
