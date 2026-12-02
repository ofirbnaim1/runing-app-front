// Who sees the strength workouts. Pure, no React.

/** Every signed-in athlete (2026-12-02: opened to all after the owner tried it on his own account since 2026-11-28). */
export function isStrengthAudience(email: string | null | undefined): boolean {
  return Boolean(email?.trim());
}
