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
  /** Quality sessions by feel (an athlete starting out, or back from a break): proposed with no pace. */
  byFeel: boolean;
};

/** Easy runs by heart rate: the ceiling is 70% of the athlete's own max HR, the band the 5 bpm below it
 * (the server's WeekAutofillSettings.EasyHrBandFor). Null when the max HR is missing or not plausible. */
export function easyHrBand(maxHr: number | null | undefined): { low: number; high: number } | null {
  if (maxHr == null || !Number.isFinite(maxHr) || maxHr < 120 || maxHr > 230) return null;
  const high = Math.round(maxHr * 0.7);
  return { low: high - 5, high };
}

/** The band a run switched to heart rate starts from: the athlete's saved band, else 70% of max HR. */
export function easyHrOf(ctx: WeekAutofillAthleteContext | undefined): { low: number; high: number } | undefined {
  const easy = ctx?.easyTarget;
  if (!easy) return undefined;
  if (Number.isFinite(easy.hrLow) && Number.isFinite(easy.hrHigh) && easy.hrLow < easy.hrHigh) return { low: easy.hrLow, high: easy.hrHigh };
  return easyHrBand(easy.maxHr) ?? undefined;
}

export function draftFromContext(ctx: WeekAutofillAthleteContext | undefined): TargetDraft {
  const band = easyHrBand(ctx?.easyTarget?.maxHr);
  return {
    target: ctx?.targetKm != null ? String(ctx.targetKm) : '',
    restWeek: [...(ctx?.restDaysThisWeek ?? ctx?.restDays ?? [])].sort(),
    restStanding: [...(ctx?.restDays ?? [])].sort(),
    easyMode: ctx?.easyTarget?.mode ?? 'none',
    hrLow: String(ctx?.easyTarget?.hrLow ?? band?.low ?? 150),
    hrHigh: String(ctx?.easyTarget?.hrHigh ?? band?.high ?? 155),
    byFeel: ctx?.qualityByFeel === true,
  };
}

/** The season plan's km of a week whose goal the coach typed over it; null when the week has no such typed goal. */
export function typedOverSeasonKm(ctx: WeekAutofillAthleteContext | undefined): number | null {
  return ctx?.seasonTargetKm != null && !ctx.targetFromSeason ? ctx.seasonTargetKm : null;
}

/** The typed goal of a season week is dropped on save: the field was emptied or holds the plan's own number. */
export function returnsToSeason(draft: TargetDraft | undefined, ctx: WeekAutofillAthleteContext | undefined): boolean {
  const seasonKm = typedOverSeasonKm(ctx);
  if (seasonKm == null || !draft) return false;
  return draft.target.trim() === '' || parseKmInput(draft.target) === seasonKm;
}

const sameDays =(a: readonly number[], b: readonly number[]) =>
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
  if (returnsToSeason(draft, ctx)) {
    item.clearTargetThisWeek = true;
    changed = true;
  } else if (draft.target.trim() !== '') {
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
  if (draft.byFeel !== (ctx.qualityByFeel === true)) { item.qualityByFeel = draft.byFeel; changed = true; }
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
