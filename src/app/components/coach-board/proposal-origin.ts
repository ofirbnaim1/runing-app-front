import type { AssignmentProposalSnapshot, WeekAutofillApplyRun } from '../../api/planning-contracts.ts';
import { toApplyRun, type AutofillSuggestion } from './week-autofill.ts';

// The week proposal as the system made it (no coach edits), kept next to each approved run so what was proposed
// can be compared with what was scheduled. Pure: the hook computes the untouched proposal and calls these.

const NONE: AssignmentProposalSnapshot = { kind: 'none' };

const isLibraryPick = (item: AutofillSuggestion) => (item.kind === 'quality' || item.kind === 'long') && Boolean(item.templateId);

/** The untouched suggestion a run came from, in the same shape the run is sent in. */
export function suggestionSnapshot(original: AutofillSuggestion, mode?: string): AssignmentProposalSnapshot {
  if (isLibraryPick(original)) {
    return {
      date: original.date,
      kind: original.kind,
      slot: original.slot,
      name: original.custom?.name ?? original.name,
      code: original.custom?.code ?? original.code,
      templateId: original.templateId,
      ...(mode ? { mode } : {}),
    };
  }
  return applyRunSnapshot(toApplyRun(original), mode);
}

export function applyRunSnapshot(run: WeekAutofillApplyRun, mode?: string): AssignmentProposalSnapshot {
  return {
    date: run.date,
    kind: run.kind,
    slot: run.slot,
    distanceKm: run.distanceKm,
    name: run.name,
    code: run.code,
    ...(run.target ? { target: run.target } : {}),
    ...(mode ? { mode } : {}),
  };
}

/**
 * Pairs each approved suggestion with the untouched one it came from. The same day and slot first. A quality session
 * or a long run the coach moved is still the same session: it pairs with the same Library workout on another day,
 * then with an unpaired session of its kind, and only then by its day (2026-11-28: a tempo moved by one day was
 * compared with that day's easy run). A run with no pair was added by the coach. Results follow the order of `approved`.
 */
export function matchOriginals(approved: readonly AutofillSuggestion[], originals: readonly AutofillSuggestion[], mode?: string): AssignmentProposalSnapshot[] {
  const used = new Set<AutofillSuggestion>();
  const pick = (test: (item: AutofillSuggestion) => boolean) => {
    const found = originals.find((item) => !used.has(item) && test(item));
    if (found) used.add(found);
    return found;
  };
  const pairs = new Map<AutofillSuggestion, AutofillSuggestion>();
  const passes: Array<(run: AutofillSuggestion, item: AutofillSuggestion) => boolean> = [
    (run, item) => item.date === run.date && item.slot === run.slot && isLibraryPick(item) === isLibraryPick(run),
    (run, item) => isLibraryPick(run) && isLibraryPick(item) && item.templateId === run.templateId,
    (run, item) => isLibraryPick(run) && isLibraryPick(item) && item.kind === run.kind,
    (run, item) => item.date === run.date,
    (run, item) => item.kind === run.kind,
  ];
  passes.forEach((same) => approved.forEach((run) => {
    if (pairs.has(run)) return;
    const found = pick((item) => same(run, item));
    if (found) pairs.set(run, found);
  }));
  return approved.map((run) => {
    const original = pairs.get(run);
    return original ? suggestionSnapshot(original, mode) : NONE;
  });
}

/** Race-day runs (the race and its warm-up): paired by day and kind with the untouched race plan's runs. */
export function matchRaceOriginals(approved: readonly WeekAutofillApplyRun[], originals: readonly WeekAutofillApplyRun[], mode?: string): AssignmentProposalSnapshot[] {
  return approved.map((run) => {
    const original = originals.find((item) => item.date === run.date && item.kind === run.kind);
    return original ? applyRunSnapshot(original, mode) : NONE;
  });
}
