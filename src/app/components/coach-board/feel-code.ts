// A workout run by feel: its hard parts are written with an effort ("@FEEL", "@fast", "@medium") and none of its run
// steps carries a pace (I, 10K, T, a fixed 4:30…). The easy pace of a recovery or a base run is not a pace to hit:
// "FRTK·8×(2m@FEEL/1m)", "HILL·6×(30s@fast+↓)", "FRTK·8×(220s@E+20s@FEEL)". A code with no target at all
// ("INTV·MICHIGAN") says nothing about how it is run, so it is not by feel. The coach's rule of 2026-12-12 for an
// athlete marked "by feel".
const EFFORT = /^(FEEL|FAST|MEDIUM)$/i;
const EASY = /^(EASY|E)$/i;

export function isFeelCode(code: string | null | undefined): boolean {
  const targets = [...(code ?? '').matchAll(/@([A-Za-z0-9:.]+)/g)].map((match) => match[1]);
  return targets.some((target) => EFFORT.test(target)) && targets.every((target) => EFFORT.test(target) || EASY.test(target));
}
