// Cards of the coach's "Performance" tab, all driven by one period (a week, or the last 1–4 months):
// the hero with a tappable quality tile, weekly volume against the plan, cumulative km against the period
// before, the signals, and the sheet that lists the quality workouts not done.
import { useId, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import { getLocale, ltr, t, tn } from '../../../i18n/i18n';
import type { CoachPeriod, CoachTrends, SignalTone, TrendSignal, TrendWeek } from '../../../utils/coachTrends';
import { dayMonth, formatKm, kmAxis, weekRange } from '../../../utils/progressText';
import { GlassCard, ProgressBar, SegmentedControl, ToneBadge } from '../../glass';
import { BottomSheet } from '../../ui/bottom-sheet';
import { CHART_COLORS, ChartLegend, LegendItem, LineChart, ReadoutRow, ReadoutTitle, Swatch, VolumeChart, type AxisLabel } from '../../progress/ProgressCharts';
import { ProgressCard, ProgressLead, ProgressNote, ProgressTile, TileUnit } from '../../progress/ProgressCardParts';

const QUALITY_ACCENT = '#e58bff';
const MISSED_SOFT = '#ff9d9d';

export function periodName(period: CoachPeriod): string {
  if (period === 'week') return t('This week');
  if (period === '1') return t('Last month');
  if (period === '2') return t('Last 2 months');
  if (period === '3') return t('Last 3 months');
  return t('Last 4 months');
}

export function previousName(period: CoachPeriod): string {
  if (period === 'week') return t('Last week');
  if (period === '1') return t('The month before');
  if (period === '2') return t('The 2 months before');
  if (period === '3') return t('The 3 months before');
  return t('The 4 months before');
}

export function PeriodSelector({ value, onChange }: { value: CoachPeriod; onChange: (value: CoachPeriod) => void }) {
  return (
    <SegmentedControl<CoachPeriod>
      ariaLabel={t('Period')}
      value={value}
      onChange={onChange}
      options={[
        { value: 'week', label: t('Week') },
        { value: '1', label: t('Month') },
        { value: '2', label: t('2 months') },
        { value: '3', label: t('3 months') },
        { value: '4', label: t('4 months') },
      ]}
      className="g-seg-fill w-full lg:w-[600px] [&_.g-seg-option]:px-1"
    />
  );
}

export function weekdayShort(key: string) {
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(new Date(`${key}T12:00:00`));
}

function weekdayLong(key: string) {
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(new Date(`${key}T12:00:00`));
}

function signed(value: number) {
  return ltr(`${value > 0 ? '+' : ''}${value}%`);
}

/** In place of the cards when the saved runs start after the range does: the numbers would repeat a shorter range. */
export function NotEnoughData({ period, firstDay, longest, onPick }: { period: CoachPeriod; firstDay: string; longest: CoachPeriod; onPick: (period: CoachPeriod) => void }) {
  const titleId = useId();
  return (
    <GlassCard as="section" aria-labelledby={titleId} className="flex min-w-0 flex-col items-start gap-2 lg:max-w-[600px]" data-testid="trends-not-enough">
      <h2 id={titleId} className="m-0 text-[17px] font-semibold text-g-text lg:text-[18px]">{t('Not enough data for {period}', { period: periodName(period) })}</h2>
      <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
        {t('The first saved run is from {date}, so this range would show the same as a shorter one', { date: dayMonth(firstDay) })}
      </p>
      <button type="button" className="g-btn g-btn-sm mt-2" onClick={() => onPick(longest)} data-testid="trends-not-enough-pick">
        {t('Show {period}', { period: periodName(longest) })}
      </button>
    </GlassCard>
  );
}

/** The period's km, against the period before at the same point, the plan, and three tiles (quality opens the list). */
export function TrendsHero({ period, trends, onOpenQuality }: { period: CoachPeriod; trends: CoachTrends; onOpenQuality: () => void }) {
  const titleId = useId();
  const { doneKm, deltaKm, deltaPercent, plannedKm, averageKm, quality, missed } = trends;
  const planPercent = plannedKm > 0 ? Math.round((doneKm / plannedKm) * 100) : 0;
  const previous = previousName(period);
  return (
    <GlassCard
      as="section"
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-4 bg-[linear-gradient(160deg,rgba(229,139,255,.16)_0%,rgba(255,255,255,.05)_55%,rgba(255,255,255,.035)_100%)]"
      data-testid="trends-hero"
    >
      <h2 id={titleId} className="m-0 text-[15px] font-normal text-g-text-2 lg:text-[17px]">{periodName(period)}</h2>
      <p className="m-0 flex items-baseline gap-2" data-testid="trends-hero-km">
        <span className="g-num text-[56px] font-bold leading-none tracking-[-.02em] text-g-text lg:text-[60px]">{formatKm(doneKm)}</span>
        <span className="text-[20px] font-medium text-g-text-2">{t('km')}</span>
      </p>
      {deltaKm !== null && deltaKm !== 0 ? (
        <p
          className={
            deltaKm > 0
              ? 'm-0 self-start rounded-full bg-[rgba(95,212,154,.14)] px-3 py-1 text-[14.5px] leading-snug text-balance text-[var(--g-good-soft)] lg:text-[15px]'
              : 'm-0 self-start rounded-full bg-white/[.07] px-3 py-1 text-[14.5px] leading-snug text-balance text-g-text-2 lg:text-[15px]'
          }
          data-testid="trends-hero-delta"
        >
          {deltaKm > 0 ? (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="me-1 inline-block align-[-1px]">
              <path d="M6 2 10 7H2z" fill="currentColor" />
            </svg>
          ) : null}
          {deltaKm > 0
            ? t('{km} km more than {previous} at the same point', { km: formatKm(deltaKm), previous })
            : t('{km} km less than {previous} at the same point', { km: formatKm(-deltaKm), previous })}
          {deltaPercent !== null && Math.abs(deltaPercent) >= 3 ? <span className="g-num"> ({signed(deltaPercent)})</span> : null}
        </p>
      ) : null}
      {plannedKm > 0 ? (
        <ProgressBar
          value={Math.min(100, planPercent)}
          label={t(doneKm > plannedKm ? '{done} km · {total} planned' : '{done} of {total} km planned', { done: formatKm(doneKm), total: formatKm(plannedKm) })}
          valueLabel={ltr(`${planPercent}%`)}
          className="[&_.g-progress]:h-2.5 [&_.g-small]:text-[14px] lg:[&_.g-small]:text-[15px]"
        />
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        <ProgressTile label={t('Average a week')}>
          {averageKm !== null ? <>{formatKm(Math.round(averageKm))}<TileUnit>{t('km')}</TileUnit></> : '—'}
        </ProgressTile>
        <ProgressTile label={t('Runs')} testId="trends-hero-runs">{trends.runs}</ProgressTile>
        <button
          type="button"
          data-glass-surface="tile"
          onClick={onOpenQuality}
          aria-haspopup="dialog"
          disabled={quality.due === 0}
          className="g-tile flex min-w-0 cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-start transition-colors hover:bg-[rgba(255,255,255,.09)] disabled:cursor-default disabled:hover:bg-transparent"
          data-testid="trends-quality-tile"
        >
          <span className="flex items-center justify-between gap-1 text-[14px] text-g-muted lg:text-[15px]">
            {t('Quality workouts')}
            {quality.due > 0 ? <ChevronLeft className="h-4 w-4 shrink-0 ltr:rotate-180" style={{ color: QUALITY_ACCENT }} aria-hidden="true" /> : null}
          </span>
          <span className="g-num text-[21px] font-semibold leading-tight text-g-text lg:text-[22px]">{quality.due > 0 ? ltr(`${quality.done}/${quality.due}`) : '—'}</span>
          {missed.length > 0 ? (
            <span className="text-[14px] leading-tight" style={{ color: MISSED_SOFT }}>{tn(missed.length, '{count} not done', '{count} not done')}</span>
          ) : null}
        </button>
      </div>
    </GlassCard>
  );
}

/**
 * Hover readout of one week in the volume chart: every part the bar draws,
 * always, and the week's total, so the coach never adds numbers in his head.
 */
export function VolumeWeekReadout({ week }: { week: TrendWeek }) {
  const km = (value: number) => t('{km} km', { km: formatKm(value) });
  const percent = week.plannedKm > 0 ? Math.round((week.plannedDoneKm / week.plannedKm) * 100) : null;
  return (
    <>
      <ReadoutTitle>{week.isCurrent ? t('This week (to date)') : t('Week {range}', { range: weekRange(week.weekStart) })}</ReadoutTitle>
      <ReadoutRow swatch={<Swatch kind="outline" />} label={t('Planned')} value={km(week.plannedKm)} />
      <ReadoutRow
        swatch={<Swatch color={CHART_COLORS.done} />}
        label={t('Done from the plan')}
        value={percent !== null ? <>{km(week.plannedDoneKm)} · {ltr(`${percent}%`)}</> : km(week.plannedDoneKm)}
      />
      <ReadoutRow swatch={<Swatch kind="hatch" />} label={t('Unplanned')} value={km(week.unplannedKm)} />
      <span className="mt-1 flex items-center gap-1.5 whitespace-nowrap border-t border-white/10 pt-1.5" data-testid="volume-readout-total">
        <span className="w-[18px] shrink-0" aria-hidden="true" />
        <span className="font-semibold text-g-text">{t('Total')}</span>
        <b className="g-num font-semibold text-g-text">{km(week.totalKm)}</b>
      </span>
    </>
  );
}

/** Weekly km against the plan, with the steadiness line on top. */
export function TrendsVolume({ trends }: { trends: CoachTrends }) {
  const { weeks } = trends;
  const top = Math.max(1, ...weeks.map((week) => Math.max(week.totalKm, week.plannedKm)));
  const axis = kmAxis(top);
  const last = weeks.length - 1;
  const every = weeks.length > 9 ? 3 : weeks.length > 6 ? 2 : 1;
  const xLabel = (index: number): AxisLabel => {
    if ((last - index) % every !== 0) return null;
    const week = weeks[index];
    return week.isCurrent ? { text: t('This week'), strong: true } : { text: dayMonth(week.weekStart) };
  };
  const tooltip = (index: number) => <VolumeWeekReadout week={weeks[index]} />;
  const jump = trends.signals.find((signal): signal is Extract<TrendSignal, { kind: 'jump' }> => signal.kind === 'jump' && signal.tone === 'warn');
  const steady = trends.closedWeeks > 0 && trends.steadyWeeks / trends.closedWeeks >= 0.7;
  return (
    <ProgressCard question={t('Is the volume steady?')} title={t('Weekly volume against the plan')} sub={t('Last {count} weeks', { count: weeks.length })} testId="trends-volume">
      {trends.closedWeeks > 0 ? (
        <ProgressLead>
          <b>{steady ? t('Steady in most weeks:') : t('Not steady:')}</b>{' '}
          {t('{steady} of {closed} weeks within ±20% of the average', { steady: trends.steadyWeeks, closed: trends.closedWeeks })}
          {jump ? <>{' · '}{t('a jump in the week of {date}', { date: dayMonth(jump.weekStart) })}</> : null}
        </ProgressLead>
      ) : null}
      <VolumeChart
        bars={weeks.map((week) => ({ key: week.weekStart, plannedDoneKm: week.plannedDoneKm, unplannedKm: week.unplannedKm, plannedKm: week.plannedKm, isCurrent: week.isCurrent }))}
        domainMax={axis.max}
        ticks={axis.ticks}
        formatTick={formatKm}
        xLabel={xLabel}
        tooltip={tooltip}
        ariaLabel={t('Km per week against the plan')}
      />
      <ChartLegend>
        <LegendItem swatch={<Swatch color={CHART_COLORS.done} />}>{t('Done from the plan')}</LegendItem>
        <LegendItem swatch={<Swatch kind="hatch" />}>{t('Unplanned')}</LegendItem>
        <LegendItem swatch={<Swatch kind="outline" />}>{t('Planned')}</LegendItem>
      </ChartLegend>
      <div className="grid grid-cols-3 gap-2">
        <ProgressTile label={t('Average a week')}>{trends.averageKm !== null ? <>{formatKm(Math.round(trends.averageKm))}<TileUnit>{t('km')}</TileUnit></> : '—'}</ProgressTile>
        <ProgressTile label={t('Peak week')}>{formatKm(trends.peakKm)}<TileUnit>{t('km')}</TileUnit></ProgressTile>
        <ProgressTile label={t('Plan adherence')}>{trends.adherence.percent !== null ? ltr(`${trends.adherence.percent}%`) : '—'}</ProgressTile>
      </div>
    </ProgressCard>
  );
}

/** Running km total of the period against the period before: by day for a week, by week for months. */
export function TrendsCumulative({ period, trends }: { period: CoachPeriod; trends: CoachTrends }) {
  const { unit, keys, current, previous } = trends.cumulative;
  const axis = kmAxis(Math.max(1, ...current, ...previous));
  const last = keys.length - 1;
  const every = unit === 'day' ? 1 : keys.length > 9 ? 4 : 2;
  const currentName = periodName(period);
  const beforeName = previousName(period);
  const xLabel = (index: number): AxisLabel => {
    if ((last - index) % every !== 0) return null;
    return { text: unit === 'day' ? weekdayShort(keys[index]) : dayMonth(keys[index]), strong: index === current.length - 1 };
  };
  const tooltip = (index: number) => (
    <>
      <ReadoutTitle>{unit === 'day' ? `${weekdayLong(keys[index])} ${dayMonth(keys[index])}` : t('Week {range}', { range: weekRange(keys[index]) })}</ReadoutTitle>
      {index < current.length ? <ReadoutRow swatch={<Swatch color={CHART_COLORS.done} />} label={currentName} value={t('{km} km', { km: formatKm(current[index]) })} /> : null}
      <ReadoutRow swatch={<Swatch kind="dashed" color={CHART_COLORS.prev} />} label={beforeName} value={t('{km} km', { km: formatKm(previous[index] ?? 0) })} />
    </>
  );
  return (
    <ProgressCard question={t('Is there progress against the period before?')} title={t('Cumulative vs {previous}', { previous: beforeName })} testId="trends-cumulative">
      <LineChart
        length={keys.length}
        series={[
          { key: 'previous', values: previous, color: CHART_COLORS.prev, dashed: true, dots: 'last' },
          { key: 'current', values: current, color: CHART_COLORS.done, area: true, dots: 'last' },
        ]}
        domain={{ min: 0, max: axis.max, ticks: axis.ticks }}
        formatTick={formatKm}
        xLabel={xLabel}
        tooltip={tooltip}
        ariaLabel={t('Cumulative km: {current} {currentKm} km, {previous} {previousKm} km', {
          current: currentName,
          currentKm: formatKm(current.at(-1) ?? 0),
          previous: beforeName,
          previousKm: formatKm(previous.at(-1) ?? 0),
        })}
      />
      <ChartLegend>
        <LegendItem swatch={<Swatch color={CHART_COLORS.done} />}>{currentName}</LegendItem>
        <LegendItem swatch={<Swatch kind="dashed" color={CHART_COLORS.prev} />}>{beforeName}</LegendItem>
      </ChartLegend>
    </ProgressCard>
  );
}

const TONE_COLOR: Record<SignalTone, string> = { warn: '#ffc46b', good: '#8be5b6', calm: 'rgba(255,255,255,.35)' };

function SignalRow({ tone, title, value, detail }: { tone: SignalTone; title: string; value: ReactNode; detail: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-3 border-t border-g-hair py-3 first:border-t-0 first:pt-0 last:pb-0" data-tone={tone}>
      <span className="mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_COLOR[tone] }} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-baseline justify-between gap-3">
          <span className="text-[16px] font-semibold text-g-text">{title}</span>
          <span className="g-num shrink-0 text-[15px] text-g-text">{value}</span>
        </div>
        <span className="text-[14px] leading-snug text-g-muted lg:text-[15px]">{detail}</span>
      </div>
    </li>
  );
}

export function signalRow(signal: TrendSignal, period: CoachPeriod) {
  const before = previousName(period);
  switch (signal.kind) {
    case 'jump':
      return signal.tone === 'warn'
        ? <SignalRow key="jump" tone="warn" title={t('Volume jump')} value={signed(signal.percent)} detail={<>
            {t('Week {date}: {km} km against an average of {base} in the 4 weeks before', { date: dayMonth(signal.weekStart), km: formatKm(signal.km), base: signal.baseKm })}
            {signal.unplannedKm > 0 ? t(' · {km} km of them unplanned', { km: formatKm(signal.unplannedKm) }) : ''}
          </>} />
        : <SignalRow key="jump" tone="good" title={t('Steady volume')} value={signal.percent > 0 ? signed(signal.percent) : null} detail={signal.percent > 0
            ? t('The biggest rise: week {date} against the 4 weeks before', { date: dayMonth(signal.weekStart) })
            : t('No week above the 4 weeks before it')} />;
    case 'easyFast':
      return <SignalRow key="easyFast" tone={signal.tone} title={signal.tone === 'warn' ? t('Easy runs too fast') : t('Easy runs in range')} value={t('{over} of {total}', { over: signal.over, total: signal.total })} detail={t('Easy runs above the heart-rate ceiling (70%: {ceiling})', { ceiling: signal.ceiling })} />;
    case 'easyEffort':
      return <SignalRow key="easyEffort" tone={signal.tone} title={t('Effort on easy runs')} value={ltr(`${signal.before} → ${signal.now}`)} detail={t('Average "How was it?" against {previous}', { previous: before })} />;
    case 'qualityScore':
      return <SignalRow key="qualityScore" tone={signal.tone} title={t('Quality accuracy')} value={ltr(`${signal.before} → ${signal.now}`)} detail={t('Execution score of the quality workouts against {previous}', { previous: before })} />;
    case 'longRun':
      return <SignalRow key="longRun" tone="calm" title={t('The longest run')} value={ltr(`${formatKm(signal.first)} → ${formatKm(signal.last)}`)} detail={period === 'week' ? t('Km in the longest run: last week against this week') : t('Km in the longest run of the week: the first week against the last')} />;
    case 'gap':
      return <SignalRow key="gap" tone={signal.tone} title={t('Days without a run')} value={tn(signal.days, '{count} day', '{count} days')} detail={<>
          {t('Longest in the period: {range}', { range: signal.from === signal.to ? dayMonth(signal.from) : ltr(`${dayMonth(signal.from)}–${dayMonth(signal.to)}`) })}
          {signal.lastRun ? t(' · last run: {date}', { date: dayMonth(signal.lastRun) }) : ''}
        </>} />;
    default:
      return null;
  }
}

export function TrendsSignals({ period, trends }: { period: CoachPeriod; trends: CoachTrends }) {
  return (
    <ProgressCard question={t('What else to check?')} title={t('Signals to watch')} sub={t('What stands out, first')} testId="trends-signals">
      {trends.signals.length > 0
        ? <ul className="m-0 flex list-none flex-col p-0">{trends.signals.map((signal) => signalRow(signal, period))}</ul>
        : <ProgressNote>{t('Not enough runs yet to show signals')}</ProgressNote>}
    </ProgressCard>
  );
}

/** The quality workouts not done in the period, with the weekday they fall on most. */
export function MissedQualitySheet({ period, trends, open, onOpenChange, onOpenWorkouts }: {
  period: CoachPeriod;
  trends: CoachTrends;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenWorkouts?: () => void;
}) {
  const { missed, quality } = trends;
  const byDay = new Map<number, number>();
  missed.forEach((item) => {
    const day = new Date(`${item.date}T12:00:00`).getDay();
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  });
  const [topDay, topCount] = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const topKey = topDay === null ? null : missed.find((item) => new Date(`${item.date}T12:00:00`).getDay() === topDay)?.date ?? null;
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Quality workouts not done')}
      description={t('{period} · {done} of {due} done', { period: periodName(period), done: quality.done, due: quality.due })}
      size="md"
      closeButton
    >
      {missed.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="trends-missed-list">
          {missed.map((item) => (
            <li key={item.id} className="g-glass flex min-w-0 items-center gap-3 rounded-g-md px-3 py-2.5">
              <span className="w-[64px] shrink-0 text-[14px] text-g-muted g-num">{weekdayShort(item.date)} {dayMonth(item.date)}</span>
              <span dir="auto" className="min-w-0 flex-1 truncate text-start text-[15px] text-g-text" style={{ unicodeBidi: 'isolate' }}>{item.code || item.name}</span>
              <ToneBadge tone="missed" className="shrink-0">{t('Not done')}</ToneBadge>
            </li>
          ))}
        </ul>
      ) : (
        <ProgressNote>{t('All the quality workouts in the period were done')}</ProgressNote>
      )}
      {topKey && topCount >= 2 && missed.length >= 3 ? (
        <ProgressNote>{t('{count} of {total} on {day}. Maybe move the quality to another day', { count: topCount, total: missed.length, day: weekdayLong(topKey) })}</ProgressNote>
      ) : null}
      {onOpenWorkouts ? (
        <div className="flex justify-end">
          <button type="button" className="g-btn g-btn-sm" onClick={() => { onOpenChange(false); onOpenWorkouts(); }}>{t('To all the workouts')}</button>
        </div>
      ) : null}
    </BottomSheet>
  );
}

/** Phone: load and fitness stay folded at the bottom until opened. */
export function FoldedCard({ title, sub, onOpen }: { title: string; sub: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-expanded={false} className="g-glass g-card flex w-full min-w-0 items-center justify-between gap-3 text-start" data-testid="trends-load-folded">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[16px] font-semibold text-g-text">{title}</span>
        <span className="text-[14px] text-g-muted">{sub}</span>
      </span>
      <ChevronDown className="h-5 w-5 shrink-0 text-g-muted" aria-hidden="true" />
    </button>
  );
}
