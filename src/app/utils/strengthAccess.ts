// Who sees the strength workouts. Pure, no React.

/** FNV-1a (32 bit) of the lowercased email: the accounts stay out of the bundle as plain text. */
export function emailHash(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** For now only the owner's athlete account (2026-11-28, a few days of trying it); everyone gets it later. */
const AUDIENCE = new Set(['be281d81']);

export function isStrengthAudience(email: string | null | undefined): boolean {
  return Boolean(email) && AUDIENCE.has(emailHash(email!));
}
