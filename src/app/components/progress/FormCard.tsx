// "Fitness & form" for the athlete's own Progress screen: today's form as a word on a 4-step scale, one plain
// sentence, how fitness moved over 3 months, and an "i" panel that explains how it is calculated.
import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../api/client';
import type { FitnessResponseDto } from '../../api/contracts';
import { fetchMyFitness } from '../../api/runcompare';
import { ltr, t, tk, tn } from '../../i18n/i18n';
import { isEndpointUnavailable } from '../../utils/coachGlass';
import { fitnessChangePercent } from '../../utils/progressPeriods';
import { dayMonth } from '../../utils/progressText';
import { formLabelFromValue, hasFitnessData, readFitnessDays, type FormLabelKey } from '../fitness/fitness-chart';
import { GlassCard } from '../glass';
import { CHART_COLORS, LineChart, ReadoutRow, ReadoutTitle, type AxisLabel } from './ProgressCharts';
import { ProgressCard, ProgressLead, ProgressNote } from './ProgressCardParts';

const FITNESS_DAYS = 90;
/** Under this percent the fitness change reads "stayed steady". */
const STEADY_PERCENT = 3;

type Load =
  | { status: 'loading' }
  | { status: 'ready'; data: FitnessResponseDto }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

const LEVELS: ReadonlyArray<{ key: FormLabelKey; word: string; meaning: string; advice: string }> = [
  { key: 'fresh', word: tk('Fresh'), meaning: tk('Fitness is above fatigue. A good time for a hard session or a race'), advice: tk('A good time for a hard session or a race.') },
  { key: 'neutral', word: tk('Balanced'), meaning: tk('A normal balance of training'), advice: tk('You can train as usual.') },
  { key: 'tired', word: tk('Tired'), meaning: tk('Fatigue is building up. Fine in a build phase, watch your recovery'), advice: tk('Fatigue is building up. Fine in a build phase, watch your recovery.') },
  { key: 'overreaching', word: tk('Overreaching'), meaning: tk('Much more fatigue than fitness. Add some easy days'), advice: tk('Much more fatigue than fitness. Add some easy days.') },
];

function InfoPanel({ id, open }: { id: string; open: boolean }) {
  return (
    <GlassCard variant="tile" padding="none" id={id} hidden={!open} className="flex flex-col gap-2 px-3.5 py-3 text-[15px] leading-relaxed text-g-text-2 lg:text-[16px] [&_b]:font-semibold [&_b]:text-g-text" data-testid="progress-form-info">
      <p className="m-0"><b>{t('How is it calculated?')}</b> {t('Every run gets a load score from how long it was and how high the heart rate was.')}</p>
      <p className="m-0"><b>{t('Fitness:')}</b> {t('The average load of the last 6 weeks. Rises and falls slowly.')}</p>
      <p className="m-0"><b>{t('Fatigue:')}</b> {t('The average load of the last week. Reacts fast to every hard session.')}</p>
      <p className="m-0"><b>{t('Freshness')}</b> {t('is the difference between them:')}</p>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 gap-y-1 text-[14.5px] lg:text-[15px]">
        {LEVELS.map((level) => (
          <div key={level.key} className="contents">
            <dt className="font-semibold text-g-text">{t(level.word)}</dt>
            <dd className="m-0">{t(level.meaning)}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-[14px] text-g-muted">{t('The calculation needs resting HR and max HR in your profile. Runs without heart rate are not counted.')}</p>
    </GlassCard>
  );
}

function FormBody({ data }: { data: FitnessResponseDto }) {
  const days = useMemo(() => readFitnessDays(data), [data]);
  const lastDay = days[days.length - 1];
  const form = data.current?.form ?? lastDay?.form ?? 0;
  const key = formLabelFromValue(form);
  const levelIndex = Math.max(0, LEVELS.findIndex((level) => level.key === key));
  const level = LEVELS[levelIndex];
  const change = fitnessChangePercent(days);
  const fitness = days.map((day) => day.fitness);
  const top = Math.max(1, ...fitness);
  const last = days.length - 1;
  const third = Math.max(1, Math.round(last / 3));

  const xLabel = (index: number): AxisLabel => {
    if (index === last) return { text: t('Today'), strong: true };
    if (index === 0 || (index % third === 0 && last - index >= third * 0.6)) return { text: dayMonth(days[index].date) };
    return null;
  };

  const tooltip = (index: number) => {
    const day = days[index];
    if (!day) return null;
    const first = days[0]?.fitness ?? 0;
    const percent = first >= 1 ? Math.round(((day.fitness - first) / first) * 100) : null;
    return (
      <>
        <ReadoutTitle>{index === last ? t('Today') : dayMonth(day.date)}</ReadoutTitle>
        {percent !== null ? (
          <ReadoutRow label={t('Fitness')} value={ltr(`${percent > 0 ? '+' : ''}${percent}%`)} />
        ) : (
          <ReadoutRow label={t('Fitness')} value={Math.round(day.fitness)} />
        )}
        {percent !== null ? <span>{t('since the start of the period')}</span> : null}
      </>
    );
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[15px] text-g-text-2 lg:text-[16px]">{t('Today')}</span>
        <span className="inline-flex items-center gap-2 rounded-full bg-[rgba(143,200,255,.13)] px-3.5 py-1.5 text-[16px] font-semibold text-[#cfe6ff]" data-testid="progress-form-label" data-form-label={key}>
          <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: CHART_COLORS.pace }} />
          {t(level.word)}
        </span>
      </div>
      <div aria-hidden="true">
        <div className="grid grid-cols-4 gap-1">
          {LEVELS.map((item, index) => (
            <span key={item.key} className="h-1.5 rounded-full" style={{ background: index === levelIndex ? CHART_COLORS.pace : 'rgba(255,255,255,.08)' }} />
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-4 gap-1 text-center text-[14px] text-g-muted lg:text-[15px]">
          {LEVELS.map((item, index) => (
            <span key={item.key} className={index === levelIndex ? 'font-semibold text-g-text' : undefined}>{t(item.word)}</span>
          ))}
        </div>
      </div>
      <ProgressLead>
        {t(level.advice)}{' '}
        {change === null ? null : Math.abs(change) < STEADY_PERCENT ? (
          <><b>{t('Fitness stayed steady')}</b> {t('over the last 3 months.')}</>
        ) : change > 0 ? (
          <><b>{t('Fitness rose by {percent}%', { percent: change })}</b> {t('over the last 3 months.')}</>
        ) : (
          <><b>{t('Fitness dropped by {percent}%', { percent: -change })}</b> {t('over the last 3 months.')}</>
        )}
      </ProgressLead>
      {days.length >= 2 ? (
        <LineChart
          length={days.length}
          series={[{ key: 'fitness', values: fitness, color: CHART_COLORS.fit, area: true, dots: 'last' }]}
          domain={{ min: 0, max: top * 1.12, ticks: [0] }}
          formatTick={() => ''}
          hideTicks
          height={120}
          xLabel={xLabel}
          tooltip={tooltip}
          ariaLabel={t('Fitness over the last 3 months')}
          testId="progress-form-chart"
        />
      ) : null}
      {(data.runsWithoutHr ?? 0) > 0 ? (
        <p className="m-0 text-[14px] text-g-muted lg:text-[15px]">
          {tn(data.runsWithoutHr ?? 0, '{count} run has no heart-rate data and is not counted.', '{count} runs have no heart-rate data and are not counted.')}
        </p>
      ) : null}
    </>
  );
}

/** The athlete's own fitness and form (last 90 days). */
export function FormCard() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [infoOpen, setInfoOpen] = useState(false);
  const infoId = useId();

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    fetchMyFitness(FITNESS_DAYS)
      .then((data) => {
        if (!cancelled) setLoad({ status: 'ready', data });
      })
      .catch((error) => {
        if (cancelled) return;
        setLoad(isEndpointUnavailable(error) ? { status: 'unavailable' } : { status: 'error', message: toApiError(error).message });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const data = load.status === 'ready' ? load.data : null;
  const days = useMemo(() => readFitnessDays(data), [data]);

  let body;
  if (load.status === 'loading') {
    body = <ProgressNote><span role="status">{t('Loading fitness...')}</span></ProgressNote>;
  } else if (load.status === 'unavailable') {
    body = <ProgressNote>{t('Fitness and form are not available yet.')}</ProgressNote>;
  } else if (load.status === 'error') {
    body = (
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <p className="g-warn m-0 text-[15px]" role="alert">{load.message}</p>
        <button type="button" className="g-btn g-btn-sm min-h-11" onClick={() => setReloadKey((value) => value + 1)}>{t('Try again')}</button>
      </div>
    );
  } else if (data?.garminConnected === false) {
    body = <ProgressNote>{t('Connect Garmin to see your fitness and form.')}</ProgressNote>;
  } else if (data?.hrInputsAvailable === false) {
    body = (
      <ProgressNote>
        {t('Add your resting HR and max HR in your profile to see fitness and form.')}{' '}
        <Link to="/me" className="g-link">{t('Open Profile')}</Link>
      </ProgressNote>
    );
  } else if (!data || !hasFitnessData(days)) {
    body = <ProgressNote>{t('No runs with heart-rate data in this period yet.')}</ProgressNote>;
  } else {
    body = <FormBody data={data} />;
  }

  const infoButton = (
    <button
      type="button"
      className="-m-2.5 grid h-11 w-11 flex-none place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--g-accent)]"
      aria-label={t('How is it calculated?')}
      aria-expanded={infoOpen}
      aria-controls={infoId}
      onClick={() => setInfoOpen((open) => !open)}
      data-testid="progress-form-info-button"
    >
      <span
        aria-hidden="true"
        className={
          infoOpen
            ? 'grid h-6 w-6 place-items-center rounded-full border-[1.5px] border-[var(--g-accent)] bg-[rgba(227,160,255,.18)] font-serif text-[14px] font-semibold italic text-[var(--g-accent)]'
            : 'grid h-6 w-6 place-items-center rounded-full border-[1.5px] border-[rgba(203,196,216,.55)] font-serif text-[14px] font-semibold italic text-g-text-2'
        }
      >
        i
      </span>
    </button>
  );

  return (
    <ProgressCard question={t('How am I doing right now?')} title={t('Fitness and freshness')} aside={infoButton} testId="progress-form">
      <InfoPanel id={infoId} open={infoOpen} />
      {body}
    </ProgressCard>
  );
}
