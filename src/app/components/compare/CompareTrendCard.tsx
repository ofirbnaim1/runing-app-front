import { Plus } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { formatPaceClock } from '../../utils/formatters';
import { describeTrend, type TrendPoint } from '../../utils/compareReps';
import type { CompareColorStyle } from '../../utils/compareColors';

type CompareTrendCardProps = {
  /** Oldest first. */
  points: ReadonlyArray<TrendPoint>;
  colorFor: (activityId: string) => CompareColorStyle;
  onAddRun: () => void;
};

const W = 320;
const H = 150;
const PAD = 24;

/** Main-set pace over the compared runs, oldest at the right (RTL), with the date and heart rate under each point. */
export function CompareTrendCard({ points, colorFor, onAddRun }: CompareTrendCardProps) {
  const isMainSet = points.every((point) => point.isMainSet);
  if (points.length < 3) {
    return (
      <div className="flex min-w-0 flex-col items-start gap-3" data-testid="compare-trend">
        <h3 className="g-label m-0">{t('Trend')}</h3>
        <p className="g-small g-sub m-0">{t('The trend shows from 3 runs. Add another run of the same workout.')}</p>
        <button type="button" className="g-btn g-btn-sm" onClick={onAddRun}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('Add a run')}
        </button>
      </div>
    );
  }

  const paces = points.map((point) => point.paceSeconds ?? 0);
  const lo = Math.min(...paces) - 4;
  const hi = Math.max(...paces) + 4;
  const x = (index: number) => W - PAD - (index / (points.length - 1)) * (W - 2 * PAD);
  // Faster (lower seconds) is higher on the chart.
  const y = (pace: number) => 22 + ((pace - lo) / (hi - lo)) * (H - 62);
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(point.paceSeconds ?? 0).toFixed(1)}`).join('');
  const baseline = H - 38;
  const summary = describeTrend(points);

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="compare-trend">
      <h3 className="g-label m-0">{isMainSet ? t('Trend · rep pace') : t('Trend · pace')}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={summary || t('Trend')}>
        <path d={`${line} L${x(points.length - 1).toFixed(1)} ${baseline} L${x(0).toFixed(1)} ${baseline}Z`} fill="rgba(215,184,255,0.10)" />
        <path d={line} fill="none" stroke="#D7B8FF" strokeWidth={2} strokeLinejoin="round" />
        {points.map((point, index) => (
          <g key={point.activityId}>
            <circle cx={x(index)} cy={y(point.paceSeconds ?? 0)} r={5.5} fill={colorFor(point.activityId).color} stroke="var(--g-bg)" strokeWidth={2} />
            <text x={x(index)} y={y(point.paceSeconds ?? 0) - 11} fill="var(--g-text)" fontSize={12} fontWeight={700} textAnchor="middle">
              {formatPaceClock(point.paceSeconds)}
            </text>
            <text x={x(index)} y={H - 20} fill="var(--g-muted)" fontSize={11} textAnchor="middle">{point.date}</text>
            {point.hr != null ? (
              <text x={x(index)} y={H - 5} fill="var(--g-muted)" fontSize={11} textAnchor="middle" direction="ltr">{`${Math.round(point.hr)} ♥`}</text>
            ) : null}
          </g>
        ))}
      </svg>
      {summary ? <p className="g-small g-sub m-0">{summary}</p> : null}
    </div>
  );
}
