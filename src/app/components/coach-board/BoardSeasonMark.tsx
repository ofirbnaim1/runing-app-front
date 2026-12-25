import { useEffect, useState } from 'react';
import { CalendarX } from 'lucide-react';
import { getProposalReadiness } from '../../api/proposal-readiness';
import { t } from '../../i18n/i18n.ts';
import { seasonPlanMark } from './board-season-mark.ts';

/** athleteId -> season plan state, read once per board. Empty while loading or on failure: no mark, never a wrong one. */
export function useSeasonPlanStates(): ReadonlyMap<string, string> {
  const [states, setStates] = useState<ReadonlyMap<string, string>>(() => new Map());
  useEffect(() => {
    let alive = true;
    getProposalReadiness()
      .then((response) => {
        if (alive) setStates(new Map(response.athletes.map((athlete) => [athlete.athleteId, athlete.seasonPlan])));
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return states;
}

/** Beside the athlete's name on the board (computer and phone): no season plan, or one still a draft. */
export function NoSeasonPlanTag({ state, compact = false }: {
  state: string | null | undefined;
  /** The phone's narrow name column: the short words, the full ones stay in the hover bubble. */
  compact?: boolean;
}) {
  const mark = seasonPlanMark(state);
  if (!mark) return null;
  const label = mark === 'none'
    ? (compact ? t('No season') : t('No season plan'))
    : (compact ? t('Season in draft') : t('Season plan in draft'));
  return (
    <span
      className="inline-flex h-5 w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-g-hair bg-white/[0.06] px-1.5 t-caption text-g-text-2"
      title={`${mark === 'none' ? t('No season plan') : t('Season plan in draft')} · ${mark === 'none' ? t('The week proposal is built without a season plan') : t('The week proposal is built from an approved season plan only')}`}
      data-testid="athlete-season-mark"
      data-season={mark}
    >
      <CalendarX className="h-3 w-3 shrink-0 text-g-muted" aria-hidden="true" />
      {label}
    </span>
  );
}
