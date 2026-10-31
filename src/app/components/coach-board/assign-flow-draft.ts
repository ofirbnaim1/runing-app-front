import type { AdjustmentFields } from './assign-flow';

/**
 * An assign the coach left for a tab or a link: Back (or a reload) brings back the step and the edits.
 * One per coach in this browser tab; a save or a close ends it (2026-10-31 QA).
 */
export type AssignDraft = {
  scope: string;
  week: string;
  step: 1 | 2 | 3;
  checked: string[];
  adjustments: Array<[string, AdjustmentFields]>;
  notes: string | null;
  dayForAll: string;
  overrides: Array<[string, string]>;
};

type DraftPreset = { templateId?: string; cellKey?: string; athleteId?: string; date?: string } | null | undefined;

const draftKey = (coachEmail: string) => `rc.assign.draft.${coachEmail.trim().toLowerCase()}`;

/** The same entry: the same workout (or board cell), athlete and day. */
export const draftScope = (preset: DraftPreset) => [preset?.templateId, preset?.cellKey, preset?.athleteId, preset?.date].map((part) => part ?? '').join('|');

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readAssignDraft(coachEmail: string, scope: string, store = sessionStore()): AssignDraft | null {
  try {
    const raw = store?.getItem(draftKey(coachEmail));
    const draft = raw ? JSON.parse(raw) as Partial<AssignDraft> : null;
    return draft && draft.scope === scope && Array.isArray(draft.checked) && Array.isArray(draft.adjustments) && Array.isArray(draft.overrides)
      ? draft as AssignDraft
      : null;
  } catch {
    return null;
  }
}

export function storeAssignDraft(coachEmail: string, draft: AssignDraft, store = sessionStore()) {
  try {
    store?.setItem(draftKey(coachEmail), JSON.stringify(draft));
  } catch {
    /* Blocked storage: Back starts the assign again. */
  }
}

export function clearAssignDraft(coachEmail: string, store = sessionStore()) {
  try {
    store?.removeItem(draftKey(coachEmail));
  } catch {
    /* Nothing was kept. */
  }
}
