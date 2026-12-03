// Who sees the strength workouts. Pure, no React.

/**
 * Every signed-in athlete (opened to all on 2026-12-03, after the owner tried it on his own account).
 * The waiver still gates every strength screen until the athlete signs it (StrengthWaiverGate).
 */
export function isStrengthAudience(email: string | null | undefined): boolean {
  return Boolean(email?.trim());
}
