export function formatDurationHms(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours <= 0) {
    return [minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
  }

  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
}
