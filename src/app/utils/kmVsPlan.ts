import { t } from '../i18n/i18n.ts';

const whole = (km: number) => km.toFixed(0);

/** Past the plan as shown on screen: "72 מתוך 29" reads as a typo, so these lines switch wording. */
export function isOverPlan(done: number, plan: number, format: (km: number) => string = whole): boolean {
  return Number.parseFloat(format(done)) > Number.parseFloat(format(plan));
}

/** "12 מתוך 29 ק"מ" while under the plan, "72 ק"מ · תוכננו 29" (or "· יעד 29") past it. */
export function kmVsPlan(done: number, plan: number, options: { format?: (km: number) => string; kind?: 'planned' | 'target' } = {}): string {
  const { format = whole, kind = 'planned' } = options;
  const values = { done: format(done), planned: format(plan) };
  if (!isOverPlan(done, plan, format)) return t('{done} of {planned} km', values);
  return kind === 'target'
    ? t('{done} km · target {target}', { done: values.done, target: values.planned })
    : t('{done} km · {planned} planned', values);
}
