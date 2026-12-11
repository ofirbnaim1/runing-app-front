// The run summary card (owner 2026-12-11, share sketch 7oCaH2gF…): first on the run page, for athlete and coach.
// The distance large, time / pace / HR, the run's structure as it was run, and the route. The share sheet draws the
// same model into the images it shares, so what the page shows is what gets shared.
import { useMemo } from 'react';
import { formatDistanceValue, formatDuration } from '../../utils/formatters';
import { AVG_PACE_LABEL } from '../../utils/paceMetrics';
import { projectRoute } from './shareCardModel';
import type { MainSet, StripBar } from './runSummaryModel';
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
  /** The plan, when the run had one ("of 26.00"); `approximate` adds "~". */
  plannedKm?: { value: number; approximate: boolean } | null;
  plannedSeconds?: { value: number; approximate: boolean } | null;
  strip: ReadonlyArray<StripBar>;
  main: MainSet | null;
  route: ReadonlyArray<{ lat: number; lon: number }>;
  /** "km · by the treadmill" for a treadmill run with typed paces. */
  distanceUnit?: string;
};

const STRIP_COLOR: Record<StripBar['kind'], string> = {
  easy: 'rgba(205,180,255,0.62)',
  work: '#f2c98a',
  recovery: 'rgba(255,255,255,0.16)',
};

export function RunSummaryCard({ id, distanceKm, timeSeconds, avgPace, avgHr, maxHr, plannedKm, plannedSeconds, strip, main, route, distanceUnit }: Props) {
  const paceMatch = /^(\S+)\s+(.+)$/.exec(avgPace);
  const of = (value: string, over: boolean) => <>{over ? t('planned value') : t('of')} <bdi dir="ltr">{value}</bdi></>;
  const stats: Array<{ key: string; label: string; value: string; sub: React.ReactNode }> = [
    { key: 'time', label: t('Duration'), value: formatDuration(timeSeconds), sub: plannedSeconds ? of(`${plannedSeconds.approximate ? '~' : ''}${formatDuration(plannedSeconds.value)}`, timeSeconds > plannedSeconds.value) : null },
    { key: 'pace', label: t(AVG_PACE_LABEL), value: paceMatch ? paceMatch[1] : avgPace || '—', sub: paceMatch ? paceMatch[2] : null },
    { key: 'hr', label: t('Avg HR'), value: avgHr ? String(Math.round(avgHr)) : '—', sub: maxHr ? t('max {value}', { value: Math.round(maxHr) }) : null },
  ];
  const total = strip.reduce((sum, bar) => sum + bar.weight, 0);
  const path = useMemo(() => {
    const points = projectRoute(route, 300, 150, 10);
    return points.length >= 2 ? points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') : '';
  }, [route]);
  const hasWork = strip.some((bar) => bar.kind === 'work');

  return (
    <GlassCard as="section" id={id} padding="md" className="min-w-0 scroll-mt-28" aria-label={t('Run summary')} data-testid="run-summary-card">
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.35fr)_minmax(0,0.8fr)] lg:items-center">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 items-baseline gap-2" data-testid="run-summary-distance">
            <bdi dir="ltr" className="g-num text-[clamp(44px,12vw,60px)] font-extrabold leading-none tracking-tight text-g-text">{formatDistanceValue(distanceKm)}</bdi>
            <span className="flex flex-col t-small leading-tight text-g-muted">
              <span>{distanceUnit ?? t('km')}</span>
              {plannedKm ? <span className="g-num">{of(`${plannedKm.approximate ? '~' : ''}${formatDistanceValue(plannedKm.value)}`, distanceKm > plannedKm.value)}</span> : null}
            </span>
          </div>
          <dl className="m-0 grid grid-cols-3 gap-3" data-testid="run-summary-stats">
            {stats.map((stat) => (
              <div key={stat.key} className="flex min-w-0 flex-col gap-0.5" data-testid={`run-summary-${stat.key}`}>
                <dt className="t-caption whitespace-nowrap text-g-muted">{stat.label}</dt>
                <dd className="m-0 g-num whitespace-nowrap text-lg font-semibold leading-tight text-g-text lg:text-xl"><bdi dir="ltr">{stat.value}</bdi></dd>
                <dd className="m-0 min-h-[1.2em] g-num whitespace-nowrap t-caption leading-tight text-g-muted">{stat.sub}</dd>
              </div>
            ))}
          </dl>
        </div>

        {strip.length > 0 && total > 0 ? (
          <div className="flex min-w-0 flex-col gap-2" data-testid="run-summary-strip">
            {/* The run in order, warm-up on the right: work bars grow with pace, easy parts lilac, recoveries faint. */}
            <div className="flex h-14 items-end gap-[3px]" aria-hidden="true">
              {strip.map((bar, i) => (
                <span key={i} className="block min-w-[2px] rounded-t-[4px] rounded-b-[2px]" style={{ flexGrow: bar.weight, flexBasis: 0, height: `${Math.round(bar.height * 100)}%`, background: STRIP_COLOR[bar.kind] }} />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 t-caption text-g-muted">
              <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: STRIP_COLOR.easy }} />{t('Warm-up and cool-down')}</span>
              {hasWork ? (
                <span className="inline-flex items-center gap-1.5">
                  <i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: STRIP_COLOR.work }} />
                  {t('The main part')}{main ? <> · <bdi dir="ltr" className="g-num">{formatDistanceValue(main.distanceKm)}</bdi> {t('km')}</> : null}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {path ? (
          <svg viewBox="0 0 300 150" className="h-24 w-full min-w-0 rounded-xl bg-[var(--g-hair-soft)] lg:h-32" role="img" aria-label={t('Route')} data-testid="run-summary-route">
            <path d={path} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="text-g-text opacity-80" />
          </svg>
        ) : null}
      </div>
    </GlassCard>
  );
}
