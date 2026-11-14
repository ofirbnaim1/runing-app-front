import type { WorkoutBlock } from './workout-blocks';
import type { OfferedWorkoutType } from './workout-code';
import type { WorkoutBuilderValue } from './workout-builder-state';

// The Library's open workout outlives leaving the screen (the assign flow, another tab, back): per coach, in this
// browser tab. Nothing here goes to the Library itself; that still happens only on "Assign" (or a save in the editor).
// The assign flow keeps its editor's change here too, so leaving it mid-edit and coming back opens the same change.

/** The rail's open workout: its row (`t:<templateId>`, `f:<form>`, `new:<type>`) and the blocks when changed. */
export type RailOpenDraft = { key: string; type: OfferedWorkoutType; blocks: WorkoutBlock[] | null };
/** The full editor, open: the workout it edits (null = a new one) and the form as the coach left it. */
export type EditorDraft = { templateId: string | null; form: WorkoutBuilderValue };
/** The assign flow's workout (its key: `t:<templateId>`, `f:<form>`, `a:<assignment>`, …), its blocks and notes. */
export type FlowDraft = { key: string; blocks: WorkoutBlock[] | null; notes: string | null; description?: string | null };
export type LibraryDraft = { rail?: RailOpenDraft | null; editor?: EditorDraft | null; flow?: FlowDraft | null };

const storageKey = (coachEmail: string) => `rc.library.draft.${coachEmail.trim().toLowerCase()}`;

export function readLibraryDraft(coachEmail: string): LibraryDraft {
  if (!coachEmail) return {};
  try {
    const raw = window.sessionStorage.getItem(storageKey(coachEmail));
    const parsed = raw ? JSON.parse(raw) as LibraryDraft : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Merges into the stored draft; `null` clears that part. */
export function writeLibraryDraft(coachEmail: string, patch: LibraryDraft): void {
  if (!coachEmail) return;
  try {
    const next = { ...readLibraryDraft(coachEmail), ...patch };
    if (!next.rail && !next.editor && !next.flow) window.sessionStorage.removeItem(storageKey(coachEmail));
    else window.sessionStorage.setItem(storageKey(coachEmail), JSON.stringify(next));
  } catch {
    /* Private mode or blocked storage: the draft lives only while the screen is open. */
  }
}
