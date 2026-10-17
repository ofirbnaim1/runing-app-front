// Library folders: thirteen system folders (one per workout type, always there, never stored) plus the
// coach's own folders from the server. A template's folder is its `folderId`; templates made before
// folders existed have none and are filed by their workout type, or under "No folder". Pure, no React.

import type { WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import { tk } from '../../i18n/i18n.ts';
import { WORKOUT_TYPE_VALUES, isWorkoutType, type WorkoutTypeValue } from './workout-code.ts';

export const ALL_FOLDERS_ID = 'all';
export const UNFILED_FOLDER_ID = 'unfiled';
export const SYSTEM_FOLDER_PREFIX = 'sys:';

/** English source labels; render with t(). */
export const WORKOUT_TYPE_LABELS: Record<WorkoutTypeValue, string> = {
  easy: tk('Easy'),
  recovery: tk('Recovery'),
  threshold: tk('Threshold'),
  intervals: tk('Intervals'),
  fartlek: tk('Fartlek'),
  progression: tk('Progression'),
  long: tk('Long run'),
  tempo: tk('Tempo'),
  hills: tk('Hills'),
  strides: tk('Strides'),
  test: tk('Test'),
  race: tk('Race'),
  other: tk('Release / Other'),
};

export type FolderOption = {
  id: string;
  /** English source label for system folders, the coach's own name for custom ones. */
  label: string;
  kind: 'system' | 'custom';
  type?: WorkoutTypeValue;
};

export const SYSTEM_FOLDERS: ReadonlyArray<FolderOption> = WORKOUT_TYPE_VALUES.map((type) => ({
  id: `${SYSTEM_FOLDER_PREFIX}${type}`,
  label: WORKOUT_TYPE_LABELS[type],
  kind: 'system',
  type,
}));

export function systemFolderIdFor(type: string | null | undefined): string {
  return isWorkoutType(type) ? `${SYSTEM_FOLDER_PREFIX}${type}` : '';
}

export function isSystemFolderId(folderId: string | null | undefined): boolean {
  return typeof folderId === 'string' && SYSTEM_FOLDERS.some((folder) => folder.id === folderId);
}

export function typeOfSystemFolder(folderId: string | null | undefined): WorkoutTypeValue | '' {
  const found = SYSTEM_FOLDERS.find((folder) => folder.id === folderId);
  return found?.type ?? '';
}

export function customFolderOptions(folders: ReadonlyArray<WorkoutTemplateFolder>): FolderOption[] {
  return [...folders]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((folder) => ({ id: folder.folderId, label: folder.name, kind: 'custom' as const }));
}

type FolderedItem = { folderId?: string | null; workoutType?: string | null };

/**
 * The folder a template shows up in. A stored folder wins when it still exists (system, or a custom one
 * the server still lists); otherwise the workout type's system folder; otherwise "No folder".
 */
export function effectiveFolderId(item: FolderedItem, customFolderIds: ReadonlySet<string>): string {
  const stored = (item.folderId ?? '').trim();
  if (stored && (isSystemFolderId(stored) || customFolderIds.has(stored))) return stored;
  return systemFolderIdFor(item.workoutType) || UNFILED_FOLDER_ID;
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

/** Saving into a system folder implies its type; a custom folder or none keeps the chosen type. */
export function typeForFolderChange(folderId: string, currentType: string): string {
  const folderType = typeOfSystemFolder(folderId);
  return folderType || currentType;
}
