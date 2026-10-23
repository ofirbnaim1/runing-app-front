// Library folders: only the coach's own folders from the server. There are no built-in folders; a
// template's folder is its `folderId`, and a template whose folder no longer exists (or that never had
// one) is filed under "No folder". Pure, no React.

import type { WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import { tk } from '../../i18n/i18n.ts';
import type { WorkoutTypeValue } from './workout-code.ts';

export const ALL_FOLDERS_ID = 'all';
export const UNFILED_FOLDER_ID = 'unfiled';

/** English source labels of the workout types; render with t(). */
export const WORKOUT_TYPE_LABELS: Record<WorkoutTypeValue, string> = {
  runwalk: tk('Run-walk'),
  marathon_pace: tk('Marathon pace'),
  half_marathon: tk('Half-marathon pace'),
  easy: tk('Easy'),
  recovery: tk('Recovery'),
  repetitions: tk('Repetitions'),
  intervals: tk('Intervals'),
  fartlek: tk('Fartlek'),
  progression: tk('Progression'),
  long: tk('Long run'),
  tempo: tk('Tempo'),
  hills: tk('Hills'),
  strides: tk('Strides'),
  test: tk('Test'),
  race: tk('Race'),
  other: tk('Other'),
};

export type FolderOption = {
  id: string;
  /** The coach's own name for the folder. */
  label: string;
};

export function customFolderOptions(folders: ReadonlyArray<WorkoutTemplateFolder>): FolderOption[] {
  return [...folders]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((folder) => ({ id: folder.folderId, label: folder.name }));
}

type FolderedItem = { folderId?: string | null };

/** The folder a template shows up in: its stored folder when the server still lists it, otherwise "No folder". */
export function effectiveFolderId(item: FolderedItem, customFolderIds: ReadonlySet<string>): string {
  const stored = (item.folderId ?? '').trim();
  return stored && customFolderIds.has(stored) ? stored : UNFILED_FOLDER_ID;
}

/** Item count per folder id (only folders that have items appear); `all` counts everything. */
export function countByFolder(items: ReadonlyArray<FolderedItem>, customFolderIds: ReadonlySet<string>): Record<string, number> {
  const counts: Record<string, number> = { [ALL_FOLDERS_ID]: items.length };
  for (const item of items) {
    const id = effectiveFolderId(item, customFolderIds);
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

export function matchesFolder(item: FolderedItem, folderId: string, customFolderIds: ReadonlySet<string>): boolean {
  if (!folderId || folderId === ALL_FOLDERS_ID) return true;
  return effectiveFolderId(item, customFolderIds) === folderId;
}
