// Who sees the tips corner (Home card, /tips). Pure, no React.

/** FNV-1a of the lower-cased email, so the address itself is not in the code (same hash as the backend's TipsAudience). */
export function emailHash(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// The owner (2026-12-14): built for his own athlete account only, until he approves the wording and opens it.
const OWNERS = new Set(['be281d81']);

/** VITE_TIPS_AUDIENCE=all opens it to every athlete (local QA sets it; production does not). */
function openToAll(): boolean {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return env?.VITE_TIPS_AUDIENCE === 'all';
}

export function isTipsAudience(email: string | null | undefined, all: boolean = openToAll()): boolean {
  if (!email?.trim()) return false;
  return all || OWNERS.has(emailHash(email));
}
