// Pure helpers behind the unsaved-changes bar and the leave-page guard (Profile, Settings).

/** True when any field differs from the values as loaded, or a new photo is waiting to upload. */
export function isFormDirty<T extends Record<string, string>>(
  baseline: T | null,
  current: T,
  hasPendingUpload = false,
): boolean {
  if (hasPendingUpload) return true;
  if (!baseline) return false;
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const key of keys) {
    if ((baseline[key] ?? '') !== (current[key] ?? '')) return true;
  }
  return false;
}

type LocationLike = { pathname: string };

/** Ask before leaving only when there are unsaved changes and the page itself changes. */
export function shouldBlockLeave(dirty: boolean, current: LocationLike, next: LocationLike): boolean {
  return dirty && current.pathname !== next.pathname;
}
