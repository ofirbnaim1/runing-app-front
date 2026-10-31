import type { AuthBootGarminDto, AuthMeDto, MyProfileDto } from '../api/contracts';

// auth/me?include=boot also carries the profile and the Garmin status. They are split off here, so the auth
// context the app keeps (and the account saved on this device) never holds them.
export function splitBootParts(me: AuthMeDto): { auth: AuthMeDto; profile: MyProfileDto | null; garmin: AuthBootGarminDto | null } {
  const { profile, garmin, ...auth } = me;
  return { auth, profile: profile ?? null, garmin: garmin ?? null };
}
