/** Whether deleting an athlete also removes Garmin data: they have a connected (or expired) Garmin link. */
export function isAthleteGarminLinked(garminStatus: string | null | undefined): boolean {
  const status = (garminStatus ?? '').trim().toLowerCase();
  return status === 'connected' || status === 'needs_reconnect';
}
