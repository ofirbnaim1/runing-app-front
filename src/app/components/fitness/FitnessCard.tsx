import { t, tn } from '../../i18n/i18n.ts';
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { FitnessResponseDto } from '../../api/contracts';
import { GlassCard } from '../glass';
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  FATIGUE_COLOR,
  FITNESS_COLOR,
  FITNESS_EXPLANATION,
  buildFitnessChart,
  buildFitnessSummary,
  describeDay,
  describeFitnessChart,
  hasFitnessData,
  nearestDayIndex,
  readFitnessDays,
} from './fitness-chart';

export type FitnessLoad =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: FitnessResponseDto }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

type FitnessCardProps = {
  load: FitnessLoad;
  /** "you" on the athlete's own screen, "athlete" in the coach view (changes the empty-state wording). */
  audience: 'you' | 'athlete';
  labelId: string;
  onRetry?: () => void;
  /** Content only (no card, no title), to sit inside the merged load and fitness card. */
  bare?: boolean;
};

function LegendSwatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width="18" height="8" aria-hidden="true" className="shrink-0">
      <line x1="1" y1="4" x2="17" y2="4" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray={dashed ? '4 3' : undefined} />
    </svg>
  );
}

function FitnessChart({ data }: { data: FitnessResponseDto }) {
  const days = useMemo(() => readFitnessDays(data), [data]);
  const chart = useMemo(() => buildFitnessChart(days), [days]);
  const summary = useMemo(() => buildFitnessSummary(data, days), [data, days]);
  const [active, setActive] = useState<number | null>(null);
  const activePoint = active !== null ? chart.points[active] : null;

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    setActive(nearestDayIndex((event.clientX - rect.left) / rect.width, chart.points.length));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = chart.points.length - 1;
    if (last < 0) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      setActive((current) => Math.min(last, Math.max(0, (current ?? last) + step)));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(last);
    } else if (event.key === 'Escape') {
      setActive(null);
    }
  };

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="g-small g-sub">{t('Form today')}</span>
          <span className="inline-flex items-center gap-2" data-form-label={summary.label.key}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: summary.label.color }} aria-hidden="true" />
            <span className="g-mid g-num" style={{ color: summary.label.color }}>{summary.label.word}</span>
            <span className="g-small g-sub g-num">{summary.formText}</span>
          </span>
          <span className="g-small g-muted">{summary.label.meaning}</span>
        </div>
        <dl className="m-0 flex gap-4 text-end">
          <div className="flex flex-col">
            <dt className="g-small g-sub">{t('Fitness')}</dt>
            <dd className="g-num m-0 text-g-text">{summary.fitness}</dd>
          </div>
          <div className="flex flex-col">
            <dt className="g-small g-sub">{t('Fatigue')}</dt>
            <dd className="g-num m-0 text-g-text">{summary.fatigue}</dd>
          </div>
        </dl>
      </div>

      <figure className="m-0 flex min-w-0 flex-col gap-2">
        <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 t-small text-g-text-2">
          <span className="inline-flex items-center gap-1.5"><LegendSwatch color={FITNESS_COLOR} />{t('Fitness')}</span>
          <span className="inline-flex items-center gap-1.5"><LegendSwatch color={FATIGUE_COLOR} dashed />{t('Fatigue')}</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-1.5 rounded-[2px]" style={{ background: 'rgba(203,196,216,0.42)' }} aria-hidden="true" />{t('Form (bars)')}
          </span>
        </figcaption>

        <div dir="ltr" className="relative min-w-0 ps-9">
          {/* Y axis, TRIMP points */}
          <div className="pointer-events-none absolute inset-y-0 start-0 w-8" aria-hidden="true" style={{ height: CHART_HEIGHT }}>
            {chart.yTicks.map((tick) => (
              <span key={tick.value} className="absolute end-1 -translate-y-1/2 t-caption text-g-muted g-num" style={{ top: `${tick.percent}%` }}>
                {tick.value}
              </span>
            ))}
          </div>

          <div
            className="relative min-w-0 rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]"
            style={{ height: CHART_HEIGHT }}
            role="img"
            tabIndex={0}
            aria-label={describeFitnessChart(days, summary)}
            onPointerMove={onPointerMove}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
          >
            <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
              {chart.yTicks.map((tick) => (
                <line key={tick.value} x1="0" x2={CHART_WIDTH} y1={tick.y} y2={tick.y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              ))}
              <line x1="0" x2={CHART_WIDTH} y1={chart.zeroY} y2={chart.zeroY} stroke="rgba(255,255,255,0.22)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              {chart.bars.map((bar) => (
                <rect key={bar.date} x={bar.x} y={bar.y} width={bar.width} height={Math.max(bar.height, 0.5)} rx="1" fill="rgba(203,196,216,0.42)" />
              ))}
              <path d={chart.fitnessPath} fill="none" stroke={FITNESS_COLOR} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              <path d={chart.fatiguePath} fill="none" stroke={FATIGUE_COLOR} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {activePoint ? (
                <line x1={activePoint.x} x2={activePoint.x} y1="0" y2={CHART_HEIGHT} stroke="rgba(255,255,255,0.35)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              ) : null}
            </svg>

            {activePoint ? (
              <div
                className="pointer-events-none absolute top-1 z-10 flex -translate-x-1/2 flex-col gap-0.5 whitespace-nowrap rounded-g-sm border border-g-hair bg-[var(--g-surface-popover)] px-2.5 py-1.5 t-caption text-g-text shadow-lg"
                style={{ left: `${Math.min(82, Math.max(18, (activePoint.x / CHART_WIDTH) * 100))}%` }}
              >
                <span className="g-sub">{activePoint.label}</span>
                <span className="inline-flex items-center gap-1.5"><LegendSwatch color={FITNESS_COLOR} />{t('Fitness')} <span className="g-num">{Math.round(activePoint.fitness)}</span></span>
                <span className="inline-flex items-center gap-1.5"><LegendSwatch color={FATIGUE_COLOR} dashed />{t('Fatigue')} <span className="g-num">{Math.round(activePoint.fatigue)}</span></span>
                <span>{t('Form')} <span className="g-num" dir="ltr">{activePoint.form > 0 ? '+' : ''}{Math.round(activePoint.form)}</span> · {t('Load')} <span className="g-num">{Math.round(activePoint.load)}</span></span>
              </div>
            ) : null}
          </div>

          <p className="sr-only" aria-live="polite">{activePoint ? describeDay(activePoint) : ''}</p>

          {/* X axis, days */}
          <div className="relative mt-1 h-4" aria-hidden="true">
            {chart.xTicks.map((tick, index) => (
              <span
                key={`${tick.label}-${tick.x}`}
                className={`absolute whitespace-nowrap t-caption text-g-muted ${index === 0 ? '' : index === chart.xTicks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
                style={{ left: `${index === 0 ? 0 : index === chart.xTicks.length - 1 ? 100 : tick.percent}%` }}
              >
                {tick.label}
              </span>
            ))}
          </div>
        </div>
        <p className="g-small g-muted m-0">{t('Values in TRIMP points (heart-rate training load) per day.')}</p>
      </figure>

      <p className="g-small g-sub m-0" data-testid="fitness-explanation">{t(FITNESS_EXPLANATION)}</p>
      {summary.rampText ? <p className="g-small g-muted m-0">{summary.rampText}.</p> : null}
      {(data.runsWithoutHr ?? 0) > 0 ? (
        <p className="g-small g-muted m-0">
          {tn(data.runsWithoutHr ?? 0, '{count} run has no heart-rate data and is not counted.', '{count} runs have no heart-rate data and are not counted.')}
        </p>
      ) : null}
    </>
  );
}

/** "Fitness & form" card: fitness and fatigue lines, form bars, and today's form as a word and a colour. */
export function FitnessCard({ load, audience, labelId, onRetry, bare = false }: FitnessCardProps) {
  const data = load.status === 'ready' ? load.data : null;
  const days = useMemo(() => readFitnessDays(data), [data]);
  const isYou = audience === 'you';

  let body;
  if (load.status === 'idle' || load.status === 'loading') {
    body = <p className="g-small g-muted m-0" role="status">{t('Loading fitness...')}</p>;
  } else if (load.status === 'unavailable') {
    body = <p className="g-small g-muted m-0">{t('Fitness and form are not available yet.')}</p>;
  } else if (load.status === 'error') {
    body = (
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <p className="g-small g-warn m-0" role="alert">{load.message}</p>
        {onRetry ? <button type="button" className="g-btn g-btn-sm min-h-11" onClick={onRetry}>{t('Try again')}</button> : null}
      </div>
    );
  } else if (data?.garminConnected === false) {
    body = <p className="g-small g-muted m-0">{isYou ? t('Connect Garmin to see your fitness and form.') : t('No Garmin connection, so there is no fitness to show.')}</p>;
  } else if (data?.hrInputsAvailable === false) {
    body = <p className="g-small g-muted m-0">{isYou ? t('Add your resting HR and max HR in your profile to see fitness and form.') : t('Add resting HR and max HR to the athlete profile to see fitness and form.')}</p>;
  } else if (!data || !hasFitnessData(days)) {
    body = <p className="g-small g-muted m-0">{t('No runs with heart-rate data in this period yet.')}</p>;
  } else {
    body = <FitnessChart data={data} />;
  }

  if (bare) return <div className="flex min-w-0 flex-col gap-3" data-bare-card={labelId}>{body}</div>;
  return (
    <GlassCard as="section" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-3">
      <h2 className="g-label m-0" id={labelId}>{t('Fitness & form')}</h2>
      {body}
    </GlassCard>
  );
}
