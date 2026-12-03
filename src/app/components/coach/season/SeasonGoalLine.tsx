import type { SeasonPlan } from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { goalKindLabel } from '../../../utils/seasonPlan.ts';

/** The season's race: name · distance · days to go. Shared by the season card and the roster peek. */
export function raceLine(name: string, distanceKm: number | null | undefined, daysUntil: number | null) {
  return (
    <p className="g-small g-muted m-0 min-w-0 break-words">
      {name}
      {distanceKm != null ? <> · <bdi dir="ltr">{distanceKm}</bdi> {t('km')}</> : null}
      {daysUntil != null ? <> · {tn(daysUntil, 'in 1 day', 'in {count} days')}</> : null}
    </p>
  );
}

/** A goal with no race: what it is and its approximate date, coach-only like the rest of the card. */
export function goalLine(plan: SeasonPlan) {
  return (
    <p className="g-small g-muted m-0 min-w-0 break-words" data-testid="season-goal-line">
      {goalKindLabel(plan.goalKind, plan.raceName)} · {formatMonthDay(plan.raceDate)}
    </p>
  );
}
