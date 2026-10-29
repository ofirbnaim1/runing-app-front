// Pure helpers behind StatusChip and WorkoutRow. No React, so they run under `node --test`.
// The tags of the app: Done / Missed / Planned / Unplanned (Hebrew: בוצע / לא בוצע / מתוכנן / לא מתוכנן).
// A partial run is tagged Done: a tag says only done or not done. Colours come only from statusTone.ts.

import type { ExecutionStatus } from '../../api/execution-status';
import { getTagStatus } from '../../api/execution-status.ts';
import { t } from '../../i18n/i18n.ts';
import { getExecutionStatusMeaning, getStatusTone, type StatusMeaning } from '../../utils/statusTone.ts';

export type StatusChipSpec = {
  status: ExecutionStatus;
  meaning: StatusMeaning;
  /** Badge class from glass.css (g-badge-good ...). */
  badgeClass: string;
  /** Fill class for the status dot. */
  dotClass: string;
  label: string;
};

export function getStatusChipLabel(status: ExecutionStatus): string {
  switch (getTagStatus(status)) {
    case 'completed': return t('Done');
    case 'partial': return t('Partial');
    case 'missed': return t('Missed');
    case 'planned': return t('Planned');
    case 'unplanned': return t('Unplanned');
    default: return t('Cancelled');
  }
}

export function getStatusChipSpec(rawStatus: ExecutionStatus): StatusChipSpec {
  const status = getTagStatus(rawStatus);
  const meaning = getExecutionStatusMeaning(status);
  const tone = getStatusTone(meaning);
  return { status, meaning, badgeClass: tone.badgeClass, dotClass: tone.fillClass, label: getStatusChipLabel(status) };
}

/**
 * The name a workout row shows: its own name, or "Unplanned" for an unscheduled run that has no name.
 * A named run keeps its name (one tag only).
 */
export function getWorkoutRowName(name: string | null | undefined, status: ExecutionStatus): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (trimmed) return trimmed;
  return status === 'unplanned' ? t('Unplanned') : t('Workout');
}

/** An unnamed unscheduled run already says "Unplanned" as its name, so it gets no second tag. */
export function shouldShowRowChip(name: string | null | undefined, status: ExecutionStatus): boolean {
  const named = typeof name === 'string' && name.trim().length > 0;
  return !(status === 'unplanned' && !named);
}
