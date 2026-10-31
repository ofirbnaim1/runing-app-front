import type { AuthBootGarminDto, AuthMeDto, GarminConnectionStatusDto } from '../api/contracts';
import { isHealthDeclarationRequired } from './healthDeclaration.ts';

type FetchGarminStatus = (email: string) => Promise<GarminConnectionStatusDto>;
type GuardedAuth = Pick<AuthMeDto, 'mustChangePassword' | 'healthDeclaration'>;

export type EarlyGarminStatus = { email: string; status: Promise<GarminConnectionStatusDto> } | null;

// While a password change or a health declaration is required the server rejects everything but auth/me,
// so the Garmin status is never read then.
export function canReadGarminStatus(auth: GuardedAuth, email: string) {
  return Boolean(email) && !auth.mustChangePassword && !isHealthDeclarationRequired(auth);
}

// The Garmin status needs only auth/me, so the boot starts it alongside the profile read instead of after it.
// When auth/me already carried it for this email, nothing is read.
export function startGarminStatus(
  auth: GuardedAuth,
  email: string,
  fetchStatus: FetchGarminStatus,
  included?: AuthBootGarminDto | null,
): EarlyGarminStatus {
  if (!canReadGarminStatus(auth, email)) return null;
  if (included?.status && included.email === email) return { email, status: Promise.resolve(included.status) };
  const status = fetchStatus(email);
  // Awaited in finishGarminStatus; until then a failure must not surface as an unhandled rejection.
  status.catch(() => undefined);
  return { email, status };
}

// The status for the final auth context: the early read when it was for the same email, else a fresh one.
export async function finishGarminStatus(
  early: EarlyGarminStatus,
  auth: GuardedAuth,
  email: string,
  fetchStatus: FetchGarminStatus,
): Promise<GarminConnectionStatusDto | null> {
  if (!canReadGarminStatus(auth, email)) return null;
  return early && early.email === email ? early.status : fetchStatus(email);
}
