// The run summary card (owner 2026-12-11, share sketch 7oCaH2gF…): first on the run page, for athlete and coach.
// The distance large, then time / pace / HR. The structure strip and the route are drawn only in the shared image
// (owner 2026-12-11: "only in the picture when someone shares"), and the card shows no planned value.
// The route map sits at the bottom of the card (owner 2026-12-22), passed in by the page.
import type { ReactNode } from 'react';
import { formatDistanceValue, formatDuration } from '../../utils/formatters';
import { AVG_PACE_LABEL } from '../../utils/paceMetrics';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';

type Props = {
  /** The "Summary" anchor of the run page lands here. */
  id?: string;
  distanceKm: number;
  timeSeconds: number;
  /** The whole-run Avg pace as Garmin gives it, formatted ("3:51 דק'/ק"מ"); the card splits number and unit. */
  avgPace: string;
  avgHr: number | null;
  maxHr?: number | null;
  /** "km · by the treadmill" for a treadmill run with typed paces. */
  distanceUnit?: string;
  /** The route map, under the numbers; none for a run without GPS. */
  map?: ReactNode;
};

export function RunSummaryCard({ id, distanceKm, timeSeconds, avgPace, avgHr, maxHr, distanceUnit, map }: Props) {
  const paceMatch = /^(\S+)\s+(.+)$/.exec(avgPace);
  const stats: Array<{ key: string; label: string; value: string; sub: string | null }> = [
    { key: 'time', label: t('Duration'), value: formatDuration(timeSeconds), sub: null },
    { key: 'pace', label: t(AVG_PACE_LABEL), value: paceMatch ? paceMatch[1] : avgPace || '—', sub: paceMatch ? paceMatch[2] : null },
    { key: 'hr', label: t('Avg HR'), value: avgHr ? String(Math.round(avgHr)) : '—', sub: maxHr ? t('max {value}', { value: Math.round(maxHr) }) : null },
  ];

  return (
    <GlassCard as="section" id={id} padding="md" className="min-w-0 scroll-mt-28" aria-label={t('Run summary')} data-testid="run-summary-card">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:gap-16">
        <div className="flex min-w-0 items-baseline gap-2" data-testid="run-summary-distance">
          <bdi dir="ltr" className="g-num text-[clamp(44px,12vw,60px)] font-extrabold leading-none tracking-tight text-g-text">{formatDistanceValue(distanceKm)}</bdi>
          <span className="t-small leading-tight text-g-muted">{distanceUnit ?? t('km')}</span>
        </div>
        <dl className="m-0 grid min-w-0 grid-cols-3 gap-3 lg:w-[min(100%,520px)]" data-testid="run-summary-stats">
          {stats.map((stat) => (
            <div key={stat.key} className="flex min-w-0 flex-col gap-0.5" data-testid={`run-summary-${stat.key}`}>
              <dt className="t-caption whitespace-nowrap text-g-muted">{stat.label}</dt>
              <dd className="m-0 g-num whitespace-nowrap text-lg font-semibold leading-tight text-g-text lg:text-xl"><bdi dir="ltr">{stat.value}</bdi></dd>
              <dd className="m-0 min-h-[1.2em] g-num whitespace-nowrap t-caption leading-tight text-g-muted">{stat.sub}</dd>
            </div>
          ))}
        </dl>
      </div>
      {map ? <div className="g-activity-map mt-4 min-w-0">{map}</div> : null}
    </GlassCard>
  );
}
