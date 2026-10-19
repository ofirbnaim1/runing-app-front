// Wires the viewer gender of the i18n layer to the signed-in session: only an athlete is worded by their
// own profile gender; coach, owner and signed-out sessions stay neutral (the slash forms).
import { setViewerGender } from '../i18n/i18n.ts';

let athleteSession = false;

/** Call when the session is known (or cleared). Passing a non-athlete role resets the gender to neutral. */
export function applyViewerSession(role: string | null | undefined, gender?: unknown): void {
  athleteSession = (role || '').trim().toLowerCase() === 'athlete';
  setViewerGender(athleteSession ? gender : '');
}

/** Call when the signed-in person's own profile is read or saved; ignored outside athlete sessions. */
export function applyProfileGender(profile: { gender?: unknown } | null | undefined): void {
  if (!athleteSession || !profile) return;
  setViewerGender(profile.gender);
}
