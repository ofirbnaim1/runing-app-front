import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getProposalReadiness, type ReadinessAthlete } from '../../../api/proposal-readiness';
import { t, tn } from '../../../i18n/i18n.ts';
import { GlassCard, ToneBadge } from '../../glass';
import { levelText, levelTone, readinessLines } from './readiness.ts';

/**
 * Every athlete with what is missing for a good proposal, most gaps first. Sits on the "בקרת הצעות" screen; each
 * row opens the athlete's profile, where the card with the fixes is. Renders nothing when the read fails.
 */
export function ReadinessOverview({ names }: { names: ReadonlyMap<string, string> }) {
  const [athletes, setAthletes] = useState<ReadinessAthlete[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getProposalReadiness()
      .then((data) => !cancelled && setAthletes(data.athletes))
      .catch(() => !cancelled && setAthletes(null));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!athletes || athletes.length === 0) return null;
  const rows = athletes
    .map((athlete) => ({ athlete, name: names.get(athlete.athleteId) ?? '', lines: readinessLines(athlete) }))
    .filter((row) => row.name)
    .sort((a, b) => b.lines.length - a.lines.length || a.name.localeCompare(b.name, 'he'));
  const complete = rows.filter((row) => row.lines.length === 0).length;

  return (
    <GlassCard as="section" aria-labelledby="readiness-overview-title" data-testid="readiness-overview">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
          <h2 className="t-body m-0 font-semibold text-g-text" id="readiness-overview-title">{t('Ready for a proposal')}</h2>
          <span className="g-small g-muted">{t('{count} of {total} with nothing missing', { count: String(complete), total: String(rows.length) })}</span>
        </div>
        <ul className="m-0 flex min-w-0 list-none flex-col p-0">
          {rows.map(({ athlete, name, lines }) => (
            <li key={athlete.athleteId} className="border-t border-g-hair-soft py-2.5 first:border-t-0 first:pt-0 last:pb-0">
              <Link
                to={`/planning/athlete-view?athleteId=${encodeURIComponent(athlete.athleteId)}&tab=profile`}
                className="flex min-w-0 flex-col gap-1 text-inherit no-underline"
              >
                <span className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-g-text">{name}</span>
                  <ToneBadge tone={levelTone(athlete.level)}>{levelText(athlete)}</ToneBadge>
                </span>
                <span className="g-small g-muted break-words">
                  {lines.length === 0
                    ? t('Nothing is missing: the proposal has what it needs')
                    : <>{tn(lines.length, 'One thing is missing', '{count} things are missing')}: {lines.map((line) => line.text).join(' · ')}</>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </GlassCard>
  );
}
