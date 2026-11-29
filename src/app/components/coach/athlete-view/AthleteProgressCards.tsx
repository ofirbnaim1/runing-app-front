// Coach athlete page, "Performance" tab: the verdict on the paces ("השורה התחתונה"), the main-part pace by week
// per type, and the runs table by week (main part apart from the whole run). Data: utils/athleteProgress.ts.
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ltr, t, tn } from '../../../i18n/i18n';
import type { CoachPeriod, CoachTrends } from '../../../utils/coachTrends';
import {
  PACE_KINDS,
  PROGRESS_FILTERS,
  matchesFilter,
  type KindTrend,
  type PaceKind,
  type ProgressFilter,
  type ProgressKind,
  type ProgressPart,
  type ProgressRow,
  type ProgressVerdict,
  type ProgressWeek,
} from '../../../utils/athleteProgress';
import { formatPaceClock } from '../../../utils/formatters';
import { dayMonth, formatKm, formatPaceGap, paceAxis, weekRange } from '../../../utils/progressText';
import { CHART_COLORS, ChartLegend, LegendItem, LineChart, ReadoutRow, ReadoutTitle, Swatch, type AxisLabel } from '../../progress/ProgressCharts';
import { ProgressCard, ProgressNote } from '../../progress/ProgressCardParts';
import { signalRow, weekdayShort } from './AthleteTrendsCards';

/** The Library's wording for each type (WORKOUT_TYPE_LABELS keys). */
const KIND_LABEL: Record<ProgressKind | 'all', string> = {
  all: 'All',
  tempo: 'Tempo',
  intervals: 'Intervals',
  long: 'Long run',
  easy: 'Easy',
  unplanned: 'Unplanned',
  other: 'Other',
};

export const PACE_COLOR: Record<PaceKind, string> = { tempo: CHART_COLORS.done, intervals: CHART_COLORS.pace, long: CHART_COLORS.fit };

const LEVEL_COLOR: Record<ProgressVerdict['level'], string> = { progress: '#8be5b6', steady: '#8fc8ff', attention: '#ffc46b', notEnough: 'rgba(255,255,255,.35)' };

const LEVEL_TITLE: Record<ProgressVerdict['level'], string> = {
  progress: 'The paces are improving',
  steady: 'The paces are steady',
  attention: 'A slowdown worth checking',
  notEnough: 'Not enough quality sessions to tell yet',
};

function Pace({ seconds }: { seconds: number | null | undefined }) {
  return <span className="g-num whitespace-nowrap">{seconds ? formatPaceClock(seconds) : '—'}</span>;
}

function trendLine(trend: KindTrend): string {
  if (trend.direction === 'same') return t('Steady, within the usual spread of {spread}', { spread: formatPaceGap(Math.max(3, trend.spread)) });
  return trend.direction === 'faster'
    ? t('Faster by {gap} per km', { gap: formatPaceGap(trend.change) })
    : t('Slower by {gap} per km', { gap: formatPaceGap(trend.change) });
}

/** "השורה התחתונה": one verdict on the paces, a line per type, then what needs a look. */
export function ProgressVerdictCard({ verdict, period, trends, onOpenQuality }: { verdict: ProgressVerdict; period: CoachPeriod; trends: CoachTrends; onOpenQuality: () => void }) {
  const warnings = trends.signals.filter((signal) => signal.tone === 'warn');
  const missed = trends.missed.length;
  return (
    <ProgressCard question={t('The bottom line')} title={<span className="flex min-w-0 items-center gap-2.5"><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: LEVEL_COLOR[verdict.level] }} aria-hidden="true" />{t(LEVEL_TITLE[verdict.level])}</span>} sub={t('Main-part pace of each type: the first sessions of the period against the last')} testId="progress-verdict">
      {verdict.trends.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 lg:grid-cols-3" data-testid="progress-verdict-kinds">
          {verdict.trends.map((trend) => (
            <li key={trend.kind} className="g-tile flex min-w-0 flex-col gap-1 px-3 py-2.5" data-direction={trend.direction}>
              <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold text-g-text">
                <Swatch color={PACE_COLOR[trend.kind]} />
                {t(KIND_LABEL[trend.kind])}
                <span className="g-muted t-small font-normal">{tn(trend.sessions, '{count} session of the type', '{count} sessions of the type')}</span>
              </span>
              <span className="g-num text-[18px] font-semibold text-g-text">{ltr(`${formatPaceClock(trend.firstPace)} → ${formatPaceClock(trend.lastPace)}`)}</span>
              <span className="text-[14px] leading-snug text-g-muted">{trendLine(trend)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ProgressNote>{t('A trend needs at least 3 sessions of a type in the period')}</ProgressNote>
      )}
      {warnings.length > 0 || missed > 0 ? (
        <div className="flex min-w-0 flex-col gap-2 border-t border-g-hair pt-3" data-testid="progress-verdict-watch">
          <span className="text-[14px] font-semibold text-g-sub">{t('Worth a look')}</span>
          {warnings.length > 0 ? <ul className="m-0 flex list-none flex-col p-0">{warnings.map((signal) => signalRow(signal, period))}</ul> : null}
          {missed > 0 ? (
            <button type="button" className="g-tile flex min-w-0 items-center justify-between gap-3 border-0 px-3 py-2.5 text-start text-[15px] text-g-text" onClick={onOpenQuality} data-testid="progress-verdict-missed">
              <span>{tn(missed, '{count} quality workout not done', '{count} quality workouts not done')}</span>
              <ChevronLeft className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </ProgressCard>
  );
}

/** Main-part pace by week, a line per type; faster is higher, the weeks run left (old) to right (new). */
export function MainPaceCard({ series, weekStarts }: { series: Record<PaceKind, Array<number | null>>; weekStarts: string[] }) {
  const kinds = PACE_KINDS.filter((kind) => series[kind].some((value) => value !== null));
  const paces = kinds.flatMap((kind) => series[kind].filter((value): value is number => value !== null));
  const last = weekStarts.length - 1;
  const every = weekStarts.length > 9 ? 4 : 2;
  const xLabel = (index: number): AxisLabel => ((last - index) % every === 0 ? { text: dayMonth(weekStarts[index]), strong: index === last } : null);
  const tooltip = (index: number) => (
    <>
      <ReadoutTitle>{t('Week {range}', { range: weekRange(weekStarts[index]) })}</ReadoutTitle>
      {kinds.map((kind) => (
        <ReadoutRow key={kind} swatch={<Swatch color={PACE_COLOR[kind]} />} label={t(KIND_LABEL[kind])} value={series[kind][index] ? formatPaceClock(series[kind][index]) : '—'} />
      ))}
    </>
  );
  return (
    <ProgressCard question={t('Are the paces getting faster?')} title={t('Main-part pace by week')} sub={t('Work reps only, without warm-up, cool-down and rests')} testId="progress-main-pace">
      {kinds.length > 0 ? (
        <>
          <LineChart
            length={weekStarts.length}
            series={kinds.map((kind) => ({ key: kind, values: series[kind], color: PACE_COLOR[kind], dots: 'all' as const }))}
            domain={paceAxis(paces)}
            invert
            formatTick={(value) => formatPaceClock(value)}
            xLabel={xLabel}
            tooltip={tooltip}
            ariaLabel={t('Main-part pace by week')}
            testId="progress-main-pace-chart"
          />
          <ChartLegend>
            {kinds.map((kind) => <LegendItem key={kind} swatch={<Swatch color={PACE_COLOR[kind]} />}>{t(KIND_LABEL[kind])}</LegendItem>)}
          </ChartLegend>
        </>
      ) : (
        <ProgressNote>{t('No quality sessions or long runs with a main part in the period')}</ProgressNote>
      )}
    </ProgressCard>
  );
}

function FilterChips({ value, onChange }: { value: ProgressFilter; onChange: (value: ProgressFilter) => void }) {
  return (
    <div role="group" aria-label={t('Run type')} className="flex flex-wrap gap-2" data-testid="progress-filter">
      {PROGRESS_FILTERS.map((item) => (
        <button key={item} type="button" className={`g-chip g-chip-sm${value === item ? ' is-on' : ''}`} aria-pressed={value === item} onClick={() => onChange(item)} data-filter={item}>
          {t(KIND_LABEL[item])}
        </button>
      ))}
    </div>
  );
}

function RunName({ row }: { row: ProgressRow }) {
  const label = row.kind === 'unplanned' ? t('Unplanned') : row.name || t(KIND_LABEL[row.kind]);
  return <span dir="auto" className="min-w-0 truncate text-start" style={{ unicodeBidi: 'isolate' }} title={label}>{label}</span>;
}

function DayCell({ day }: { day: string }) {
  return <span className="g-num whitespace-nowrap">{weekdayShort(day)} {dayMonth(day)}</span>;
}

function Hr({ value }: { value: number | null }) {
  return <span className="g-num">{value ? Math.round(value) : '—'}</span>;
}

function Km({ value }: { value: number }) {
  return <span className="g-num">{value > 0 ? formatKm(value) : '—'}</span>;
}

function WeekHeading({ week, plannedKm }: { week: ProgressWeek; plannedKm: number }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <span className="text-[15px] font-semibold text-g-text">
        {week.isCurrent ? t('This week') : t('Week {range}', { range: weekRange(week.weekStart) })}
      </span>
      <span className="g-num text-[14px] text-g-muted">
        {[
          t('{km} km', { km: formatKm(week.km) }),
          tn(week.rows.length, '{count} run', '{count} runs'),
          plannedKm > 0 ? t('plan {km}', { km: formatKm(plannedKm) }) : '',
        ].filter(Boolean).join(' · ')}
      </span>
    </div>
  );
}

const TH = 'px-2 py-1.5 text-center t-small font-semibold text-g-sub';
const TD = 'px-2 py-2 text-center text-[15px] text-g-text';

function PartCells({ part }: { part: ProgressPart | null }) {
  return (
    <>
      <td className={TD}>{part ? <Km value={part.km} /> : '—'}</td>
      <td className={TD}>{part ? <Pace seconds={part.paceSeconds} /> : '—'}</td>
      <td className={TD}>{part ? <Hr value={part.hr} /> : '—'}</td>
    </>
  );
}

/** Computer: one table per week, with the main part and the whole run as two column groups. */
function WeekTable({ rows, onOpenRun }: { rows: ProgressRow[]; onOpenRun: (row: ProgressRow) => void }) {
  return (
    <table className="w-full table-fixed border-collapse" data-testid="progress-week-table">
      <colgroup>
        <col className="w-[76px]" />
        <col />
        <col className="w-[64px]" /><col className="w-[72px]" /><col className="w-[56px]" />
        <col className="w-[64px]" /><col className="w-[72px]" /><col className="w-[56px]" />
      </colgroup>
      <thead>
        <tr>
          <th className={TH} rowSpan={2} scope="col">{t('Date')}</th>
          <th className={`${TH} text-start`} rowSpan={2} scope="col">{t('Workout')}</th>
          <th className={`${TH} border-b border-g-hair`} colSpan={3} scope="colgroup">{t('Main part')}</th>
          <th className={`${TH} border-b border-g-hair`} colSpan={3} scope="colgroup">{t('Whole run')}</th>
        </tr>
        <tr>
          <th className={TH} scope="col">{t('km')}</th>
          <th className={TH} scope="col">{t('Pace')}</th>
          <th className={TH} scope="col">{t('HR')}</th>
          <th className={TH} scope="col">{t('km')}</th>
          <th className={TH} scope="col">{t('Pace')}</th>
          <th className={TH} scope="col">{t('HR')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.activityId || row.day} className="cursor-pointer border-t border-g-hair hover:bg-white/[.04]" onClick={() => onOpenRun(row)} data-kind={row.kind} data-testid="progress-row">
            <td className={TD}><DayCell day={row.day} /></td>
            <td className={`${TD} text-start`}>
              <button type="button" className="flex w-full min-w-0 border-0 bg-transparent p-0 text-start text-[15px] text-g-text" onClick={(event) => { event.stopPropagation(); onOpenRun(row); }}>
                <RunName row={row} />
              </button>
            </td>
            <PartCells part={row.main} />
            <PartCells part={row.total} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col items-center gap-0.5">
      <span className="t-caption text-g-muted">{label}</span>
      <span className="text-[15px] text-g-text">{children}</span>
    </span>
  );
}

/** Phone: a card per run; a run with a main part shows both parts, the rest one line. */
function RunCard({ row, onOpenRun }: { row: ProgressRow; onOpenRun: (row: ProgressRow) => void }) {
  return (
    <li>
      <button type="button" className="g-glass flex w-full min-w-0 flex-col gap-2 rounded-g-md border-0 px-3 py-2.5 text-start" onClick={() => onOpenRun(row)} data-kind={row.kind} data-testid="progress-card">
        <span className="flex w-full min-w-0 items-center gap-2 text-[15px] text-g-text">
          <span className="w-[52px] shrink-0 t-small text-g-muted"><DayCell day={row.day} /></span>
          <span className="flex min-w-0 flex-1"><RunName row={row} /></span>
          {row.main ? null : (
            <span className="g-num shrink-0 text-[14px] text-g-sub">
              {ltr(`${formatKm(row.total.km)}`)} {t('km')} · <Pace seconds={row.total.paceSeconds} />{row.total.hr ? <> · {Math.round(row.total.hr)}</> : null}
            </span>
          )}
        </span>
        {row.main ? (
          <span className="grid w-full grid-cols-2 gap-2">
            {([['Main part', row.main], ['Whole run', row.total]] as const).map(([label, part]) => (
              <span key={label} className="g-tile flex min-w-0 flex-col gap-1 px-2 py-1.5">
                <span className="t-small font-semibold text-g-sub">{t(label)}</span>
                <span className="grid grid-cols-3 gap-1">
                  <Metric label={t('km')}><Km value={part.km} /></Metric>
                  <Metric label={t('Pace')}><Pace seconds={part.paceSeconds} /></Metric>
                  <Metric label={t('HR')}><Hr value={part.hr} /></Metric>
                </span>
              </span>
            ))}
          </span>
        ) : null}
      </button>
    </li>
  );
}

/** Every run of the period by week, newest week first, with a type filter. */
export function ProgressRunsTable({ weeks, plannedKm, filter, onFilter, onOpenRun, mainLoading }: {
  weeks: ProgressWeek[];
  plannedKm: ReadonlyMap<string, number>;
  filter: ProgressFilter;
  onFilter: (value: ProgressFilter) => void;
  onOpenRun: (row: ProgressRow) => void;
  mainLoading?: boolean;
}) {
  const shown = weeks.map((week) => ({ week, rows: week.rows.filter((row) => matchesFilter(row, filter)) }));
  const any = shown.some((item) => item.rows.length > 0);
  return (
    <ProgressCard question={t('How did each run go?')} title={t('Runs by week')} sub={t('Main part: work reps only. Whole run: with warm-up, cool-down and rests')} testId="progress-runs">
      <FilterChips value={filter} onChange={onFilter} />
      {mainLoading ? <p className="g-small g-muted m-0" role="status">{t('Loading the main parts…')}</p> : null}
      {any ? (
        <div className="flex min-w-0 flex-col gap-4">
          {shown.map(({ week, rows }) => (filter !== 'all' && rows.length === 0 ? null : (
            <section key={week.weekStart} className="flex min-w-0 flex-col gap-2" data-testid="progress-week" data-week={week.weekStart}>
              <WeekHeading week={week} plannedKm={plannedKm.get(week.weekStart) ?? 0} />
              {rows.length === 0 ? (
                <p className="m-0 text-[14px] text-g-muted">{t('No runs this week')}</p>
              ) : (
                <>
                  <div className="hidden min-w-0 lg:block"><WeekTable rows={rows} onOpenRun={onOpenRun} /></div>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0 lg:hidden">
                    {rows.map((row) => <RunCard key={row.activityId || row.day} row={row} onOpenRun={onOpenRun} />)}
                  </ul>
                </>
              )}
            </section>
          )))}
        </div>
      ) : (
        <ProgressNote>{t('No runs of this type in the period')}</ProgressNote>
      )}
    </ProgressCard>
  );
}
