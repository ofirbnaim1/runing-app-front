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

export function formatDistanceMeters(totalMeters: number) {
  if (!Number.isFinite(totalMeters) || totalMeters <= 0) {
    return '—';
  }

  if (totalMeters < 1000) {
    return `${Math.round(totalMeters)} m`;
  }

  const km = totalMeters / 1000;
  if (Math.abs(Math.round(km * 10) / 10 - km) < 0.001) {
    return `${(Math.round(km * 10) / 10).toFixed(1)} km`;
  }

  return `${km.toFixed(2)} km`;
}
