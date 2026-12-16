// Coach athlete page, "Performance" tab: the verdict on the paces ("השורה התחתונה"), the main-part pace by week
// per type, and the runs table by week (main part apart from the whole run). Data: utils/athleteProgress.ts.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ltr, t, tn } from '../../../i18n/i18n';
import type { CoachPeriod, CoachTrends } from '../../../utils/coachTrends';
import {
  PACE_KINDS,
  PROGRESS_KINDS,
  matchesFilter,
  toggleProgressKind,
  type KindTrend,
  type PaceKind,
  type ProgressFilter,
  type ProgressKind,
  type ProgressRow,
  type ProgressVerdict,
  type ProgressWeek,
} from '../../../utils/athleteProgress';
import { formatPaceClock } from '../../../utils/formatters';
import { dayMonth, formatKm, formatPaceGap, paceAxis, weekRange, withoutDaySuffix } from '../../../utils/progressText';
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

/**
 * The type chips: several types at once. A tap on a type that is on takes it off and the rest stay; "ניקוי"
 * turns them all off (then a tap shows only that type), and with none on it reads "הכול".
 */
function FilterChips({ value, kinds, onChange }: { value: ProgressFilter; kinds: readonly ProgressKind[]; onChange: (value: ProgressFilter) => void }) {
  return (
    <div role="group" aria-label={t('Run type')} className="flex flex-wrap gap-1.5" data-testid="progress-filter">
      {kinds.map((kind) => {
        const on = value.has(kind);
        return (
          <button
            key={kind}
            type="button"
            className={`g-chip g-chip-sm gap-1${on ? ' is-on' : ' border-dashed border-white/20 text-g-muted line-through'}`}
            aria-pressed={on}
            onClick={() => onChange(toggleProgressKind(value, kind))}
            data-filter={kind}
          >
            {on ? <span aria-hidden="true" className="t-caption">✓</span> : null}
            {t(KIND_LABEL[kind])}
          </button>
        );
      })}
      <button type="button" className="g-chip g-chip-sm text-g-muted" onClick={() => onChange(toggleProgressKind(value, '*'))} data-filter="*">
        {value.size > 0 ? t('Clear') : t('All')}
      </button>
    </div>
  );
}

/** The run's name, never cut: it breaks only at a joint (" - ", "·", "›"), each piece kept whole. */
function RunTitle({ row, compact }: { row: ProgressRow; compact: boolean }) {
  const label = row.kind === 'unplanned' ? t('Unplanned') : withoutDaySuffix(row.name) || t(KIND_LABEL[row.kind]);
  const bits = label.split(/( - |[·›])/);
  const pieces: ReactNode[] = [];
  for (let index = 0; index < bits.length; index += 2) {
    const joint = bits[index + 1] ?? '';
    if (index > 0) pieces.push(bits[index - 1] === ' - ' ? ' ' : <wbr key={`j${index}`} />);
    // A long code with no joint for its whole length ("4×(1K@3:40+1K@3:30+…)") may also break after a "+".
    const piece = bits[index] + (joint === ' - ' ? ' -' : joint);
    const parts = piece.split(/(?<=\+)/);
    parts.forEach((part, i) => {
      if (i > 0) pieces.push(<wbr key={`p${index}-${i}`} />);
      pieces.push(<span key={`${index}-${i}`} className="whitespace-nowrap">{part}</span>);
    });
  }
  return (
    <bdi dir="auto" className={`leading-[1.35] ${compact ? 't-cell font-medium text-g-sub' : 'font-semibold text-g-text'}`}>
      {pieces.map((piece, index) => <Fragment key={index}>{piece}</Fragment>)}
    </bdi>
  );
}

/** What the main part was, in reps ("10×1K", "6×(3m/2m)"): a Latin run kept LTR, lilac like its column group. */
function StructureText({ value, small }: { value: string | null; small?: boolean }) {
  if (!value) return <span className="text-g-muted opacity-45">—</span>;
  // A long structure breaks only after its joints (" · ", "›"), never inside a number.
  const parts = value.split(/(?<=›|· )/);
  return (
    <bdi dir="ltr" className={`g-num font-semibold text-[#c9a7ff] ${small ? 't-caption' : 'text-[14px]'}`}>
      {parts.map((part, i) => <Fragment key={i}>{i > 0 ? <wbr /> : null}{part}</Fragment>)}
    </bdi>
  );
}

function Num({ children }: { children: ReactNode }) {
  return <bdi className="g-num">{children}</bdi>;
}

const kmText = (value: number) => (value > 0 ? formatKm(value) : '—');
const paceText = (value: number | null) => (value ? formatPaceClock(value) : '—');
const hrText = (value: number | null) => (value ? String(Math.round(value)) : '—');

/** The lilac tint of the main-part columns, and the line before each column group. */
const MAIN_TINT = 'bg-[rgba(201,167,255,.045)]';
const EDGE = 'border-s border-s-white/10';
const TH = 'whitespace-nowrap border-b border-b-[rgba(201,167,255,.25)] bg-[#1d1829] px-1.5 py-[7px] text-center t-caption font-medium text-g-sub';
const TH_MAIN = 'bg-[#231d33]';
const TD = 'border-b border-g-hair px-1.5 text-center align-middle';
const VALUE = 'g-num text-[15.5px] font-semibold';
const PACE_INK = 'text-[#a9b8ff]';
const HR_INK = 'text-[#ff9fb6]';

/**
 * The week, at the side: one cell that spans the week's runs (no row of its own, no bar) with its dates, km and
 * number of runs. The summary stays in view under the header while its week scrolls by.
 */
function WeekCell({ week, rows, phone }: { week: ProgressWeek; rows: number; phone?: boolean }) {
  return (
    <td rowSpan={rows} className={`border-b border-e border-b-g-hair border-e-[rgba(201,167,255,.18)] bg-white/[.045] text-start align-top ${phone ? 'px-1.5 py-2' : 'px-2.5 py-2.5'}`}>
      <div className="sticky top-[calc(var(--th,60px)+10px)] flex flex-col leading-tight">
        <span className={`font-semibold text-g-sub ${phone ? 't-caption' : 't-small'}`}><Num>{dayMonth(week.weekStart)}</Num></span>
        <span className={`font-semibold text-g-sub ${phone ? 't-caption' : 't-small'}`}>{phone ? null : `${t('until')} `}<Num>{dayMonth(week.end)}</Num></span>
        {/* A week without runs stays one short line: its row already says there were none. */}
        {week.rows.length > 0 && (
          <>
            <b className={`mt-2 font-bold text-g-text ${phone ? 'text-[17px]' : 'text-[20px]'}`}><Num>{formatKm(week.km)}</Num></b>
            <span className="t-caption text-g-muted">{t('km')}</span>
            <span className="mt-1.5 t-caption whitespace-nowrap text-g-sub">{tn(week.rows.length, '{count} run', '{count} runs')}</span>
          </>
        )}
      </div>
    </td>
  );
}

/** A later week starts under a stronger line. */
const WEEK_LINE = '[&+tbody>tr:first-child>td]:border-t-2 [&+tbody>tr:first-child>td]:border-t-white/[.16]';

function Dashes({ count, tint, edge }: { count: number; tint: boolean; edge?: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <td key={index} className={`${TD} ${tint ? MAIN_TINT : ''} ${edge && index === 0 ? EDGE : ''}`}><span className="text-g-muted opacity-45">—</span></td>
      ))}
    </>
  );
}

/** Keeps the week cells under the sticky header: --th is the header's height. */
function useHeaderHeight(deps: unknown[]) {
  const ref = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const table = ref.current;
    const head = table?.tHead;
    if (table && head) table.style.setProperty('--th', `${head.offsetHeight}px`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

const SCROLL_BOX = 'max-h-[min(640px,75vh)] overflow-y-auto rounded-[12px] border border-g-hair bg-white/[.02]';

type WeekRows = { week: ProgressWeek; rows: ProgressRow[] };

function emptyWeekText(week: ProgressWeek): string {
  return week.rows.length === 0 ? t('No runs this week') : t('No runs of the chosen types');
}

/** The run's name opens the run; the whole row opens it too. */
function NameButton({ row, onOpenRun, children }: { row: ProgressRow; onOpenRun: (row: ProgressRow) => void; children: ReactNode }) {
  return (
    <button type="button" className="block w-full min-w-0 border-0 bg-transparent p-0 text-start" onClick={(event) => { event.stopPropagation(); onOpenRun(row); }}>
      {children}
    </button>
  );
}

const ROW = 'cursor-pointer hover:bg-white/[.035]';

/**
 * Computer: one table for the whole period. A single sticky header (שבוע · תאריך · אימון · חלק מרכזי ק"מ/קצב/דופק
 * · כל הריצה ק"מ/קצב/דופק), the main part first in lilac, the whole run after it in grey. An easy or unplanned
 * run has no main part: "—" and a lower, quieter row, so the quality sessions stand out also in a week of 8 runs.
 */
function DesktopTable({ shown, onOpenRun }: { shown: WeekRows[]; onOpenRun: (row: ProgressRow) => void }) {
  const ref = useHeaderHeight([]);
  return (
    <table ref={ref} className="w-full table-fixed border-separate border-spacing-0 text-[14px]" data-testid="progress-week-table">
      <colgroup>
        <col className="w-[96px]" /><col className="w-[66px]" /><col />
        <col className="w-[118px]" /><col className="w-[62px]" /><col className="w-[68px]" /><col className="w-[56px]" />
        <col className="w-[62px]" /><col className="w-[66px]" /><col className="w-[56px]" />
      </colgroup>
      <thead className="sticky top-0 z-[3]">
        <tr>
          <th className={TH} /><th className={TH} /><th className={TH} />
          <th className={`${TH} ${TH_MAIN} ${EDGE} pb-[3px] t-caption font-semibold text-[#c9a7ff]`} colSpan={4} scope="colgroup">{t('Main part')}</th>
          <th className={`${TH} ${EDGE} pb-[3px] t-caption font-semibold text-g-muted`} colSpan={3} scope="colgroup">{t('Whole run')}</th>
        </tr>
        <tr>
          <th className={`${TH} text-start`} scope="col">{t('Week')}</th>
          <th className={`${TH} text-start`} scope="col">{t('Date')}</th>
          <th className={`${TH} text-start`} scope="col">{t('Workout')}</th>
          <th className={`${TH} ${TH_MAIN} ${EDGE}`} scope="col">{t('Structure')}</th>
          <th className={`${TH} ${TH_MAIN}`} scope="col">{t('km')}</th>
          <th className={`${TH} ${TH_MAIN}`} scope="col">{t('Pace')}</th>
          <th className={`${TH} ${TH_MAIN}`} scope="col">{t('HR')}</th>
          <th className={`${TH} ${EDGE}`} scope="col">{t('km')}</th>
          <th className={TH} scope="col">{t('Pace')}</th>
          <th className={TH} scope="col">{t('HR')}</th>
        </tr>
      </thead>
      {shown.map(({ week, rows }) => (
        <tbody key={week.weekStart} className={WEEK_LINE} data-testid="progress-week" data-week={week.weekStart}>
          {rows.length === 0 ? (
            <tr>
              <WeekCell week={week} rows={1} />
              <td colSpan={9} className={`${TD} py-3 t-small text-g-muted`}>{emptyWeekText(week)}</td>
            </tr>
          ) : rows.map((row, index) => {
            const compact = !row.main;
            const pad = compact ? 'py-1.5' : 'py-2.5';
            return (
              <tr key={row.activityId || `${row.day}-${index}`} className={ROW} onClick={() => onOpenRun(row)} data-kind={row.kind} data-testid="progress-row">
                {index === 0 ? <WeekCell week={week} rows={rows.length} /> : null}
                <td className={`${TD} ${pad} whitespace-nowrap text-start t-cell text-g-sub`}><Num>{weekdayShort(row.day)} {dayMonth(row.day)}</Num></td>
                <td className={`${TD} ${pad} text-start`}>
                  <NameButton row={row} onOpenRun={onOpenRun}>
                    <RunTitle row={row} compact={compact} />
                    {row.main ? <span className="mt-0.5 block t-caption font-normal text-g-muted">{t(KIND_LABEL[row.kind])}</span> : null}
                  </NameButton>
                </td>
                {row.main ? (
                  <>
                    <td className={`${TD} ${pad} ${MAIN_TINT} ${EDGE}`} data-testid="progress-structure"><StructureText value={row.structure} /></td>
                    <td className={`${TD} ${pad} ${MAIN_TINT} ${VALUE} text-g-text`}><Num>{kmText(row.main.km)}</Num></td>
                    <td className={`${TD} ${pad} ${MAIN_TINT} ${VALUE} ${PACE_INK}`}><Num>{paceText(row.main.paceSeconds)}</Num></td>
                    <td className={`${TD} ${pad} ${MAIN_TINT} ${VALUE} ${HR_INK}`}><Num>{hrText(row.main.hr)}</Num></td>
                  </>
                ) : <Dashes count={4} tint edge />}
                <td className={`${TD} ${pad} ${EDGE} g-num text-g-sub ${compact ? 't-cell' : ''}`}><Num>{kmText(row.total.km)}</Num></td>
                <td className={`${TD} ${pad} g-num text-g-sub ${compact ? 't-cell' : ''}`}><Num>{paceText(row.total.paceSeconds)}</Num></td>
                <td className={`${TD} ${pad} g-num text-g-sub ${compact ? 't-cell' : ''}`}><Num>{hrText(row.total.hr)}</Num></td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

type PhonePart = 'main' | 'total';

/**
 * Phone: the same table with 4 value columns, so nothing scrolls sideways. A "חלק מרכזי / כל הריצה" switch, stuck
 * with the header, swaps the values; the date sits under the name.
 */
function PhoneTable({ shown, onOpenRun }: { shown: WeekRows[]; onOpenRun: (row: ProgressRow) => void }) {
  const [part, setPart] = useState<PhonePart>('main');
  const ref = useHeaderHeight([part]);
  const PTH = `${TH} px-[3px]`;
  const PTD = `${TD} px-[3px]`;
  return (
    <table ref={ref} className="w-full table-fixed border-separate border-spacing-0 text-[14px]" data-testid="progress-phone-table" data-part={part}>
      <colgroup><col className="w-[58px]" /><col /><col className="w-[42px]" /><col className="w-[46px]" /><col className="w-[38px]" /></colgroup>
      <thead className="sticky top-0 z-[3]">
        <tr>
          <th colSpan={5} className="bg-[#1d1829] px-2 pb-0 pt-2">
            <div role="radiogroup" aria-label={t('Show')} className="mb-2.5 flex rounded-[10px] bg-white/[.06] p-[3px]" data-testid="progress-part-switch">
              {(['main', 'total'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={part === value}
                  className={`flex-1 rounded-[8px] border-0 py-1.5 t-small font-semibold ${part === value ? 'bg-[rgba(201,167,255,.22)] text-g-text' : 'bg-transparent text-g-sub'}`}
                  onClick={() => setPart(value)}
                  data-part={value}
                >
                  {t(value === 'main' ? 'Main part' : 'Whole run')}
                </button>
              ))}
            </div>
          </th>
        </tr>
        <tr>
          <th className={`${PTH} text-start`} scope="col">{t('Week')}</th>
          <th className={`${PTH} text-start`} scope="col">{t('Workout')}</th>
          <th className={PTH} scope="col">{t('km')}</th>
          <th className={PTH} scope="col">{t('Pace')}</th>
          <th className={PTH} scope="col">{t('HR')}</th>
        </tr>
      </thead>
      {shown.map(({ week, rows }) => (
        <tbody key={week.weekStart} className={WEEK_LINE} data-testid="progress-week-phone" data-week={week.weekStart}>
          {rows.length === 0 ? (
            <tr>
              <WeekCell week={week} rows={1} phone />
              <td colSpan={4} className={`${PTD} py-3 t-small text-g-muted`}>{emptyWeekText(week)}</td>
            </tr>
          ) : rows.map((row, index) => {
            const compact = !row.main;
            const value = part === 'main' ? row.main : row.total;
            const key = row.activityId || `${row.day}-${index}`;
            // Two lines per run: the name across the whole width (never squeezed into a narrow column), then the
            // date and structure under it with the numbers in their own columns, right under their headers.
            const cell = `border-0 px-[3px] align-middle`;
            const num = `${cell} ${compact ? 'pb-2' : 'pb-2.5'} pt-0.5 text-center g-num ${compact ? 't-cell font-medium' : 'text-[14px] font-semibold'}`;
            return (
              <Fragment key={key}>
                <tr className="cursor-pointer" onClick={() => onOpenRun(row)} data-kind={row.kind} data-testid="progress-row-phone">
                  {index === 0 ? <WeekCell week={week} rows={rows.length * 2} phone /> : null}
                  <td colSpan={4} className={`${cell} ${index > 0 ? 'border-t border-t-g-hair' : ''} ${compact ? 'pt-2' : 'pt-2.5'} pb-0 ps-2 text-start t-small`}>
                    <NameButton row={row} onOpenRun={onOpenRun}>
                      <RunTitle row={row} compact={compact} />
                    </NameButton>
                  </td>
                </tr>
                <tr className="cursor-pointer" onClick={() => onOpenRun(row)} data-testid="progress-row-phone-values">
                  <td className={`${cell} ${compact ? 'pb-2' : 'pb-2.5'} pt-0.5 ps-2 text-start`}>
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="whitespace-nowrap t-caption text-g-muted"><Num>{weekdayShort(row.day)} {dayMonth(row.day)}</Num></span>
                      {part === 'main' && row.structure ? <span data-testid="progress-structure-phone"><StructureText value={row.structure} small /></span> : null}
                    </span>
                  </td>
                  {value ? (
                    <>
                      <td className={`${num} text-g-text`}><Num>{kmText(value.km)}</Num></td>
                      <td className={`${num} ${PACE_INK}`}><Num>{paceText(value.paceSeconds)}</Num></td>
                      <td className={`${num} ${HR_INK}`}><Num>{hrText(value.hr)}</Num></td>
                    </>
                  ) : (
                    [0, 1, 2].map((i) => <td key={i} className={num}><span className="text-g-muted opacity-45">—</span></td>)
                  )}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

function TableLegend() {
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1 t-caption text-g-muted" data-testid="progress-runs-legend">
      <span className="hidden items-center gap-1.5 lg:flex"><span aria-hidden="true" className="inline-block h-2 w-2.5 rounded-[3px] bg-[rgba(201,167,255,.5)]" />{t('Lilac background = main part')}</span>
      <span>{t('— = no main part (easy, unplanned)')}</span>
    </div>
  );
}

/** Every run of the period by week, newest week first, with a filter of several types at once. */
export function ProgressRunsTable({ weeks, filter, onFilter, onOpenRun, mainLoading }: {
  weeks: ProgressWeek[];
  filter: ProgressFilter;
  onFilter: (value: ProgressFilter) => void;
  onOpenRun: (row: ProgressRow) => void;
  mainLoading?: boolean;
}) {
  const hasOther = weeks.some((week) => week.rows.some((row) => row.kind === 'other'));
  const kinds = PROGRESS_KINDS.filter((kind) => kind !== 'other' || hasOther);
  const shown = weeks.map((week) => ({ week, rows: week.rows.filter((row) => matchesFilter(row, filter)) }));
  return (
    <ProgressCard question={t('How did each run go?')} title={t('Runs by week')} sub={t('Main part: work reps only. Whole run: with warm-up, cool-down and rests')} testId="progress-runs">
      <FilterChips value={filter} kinds={kinds} onChange={onFilter} />
      {mainLoading ? <p className="g-small g-muted m-0" role="status">{t('Loading the main parts…')}</p> : null}
      {filter.size === 0 ? (
        <p className={`${SCROLL_BOX} m-0 px-3.5 py-7 text-center text-[14px] text-g-muted`} data-testid="progress-runs-none">{t('No run type chosen. Tap a type to show only it')}</p>
      ) : (
        <>
          <div className={`${SCROLL_BOX} hidden lg:block`}><DesktopTable shown={shown} onOpenRun={onOpenRun} /></div>
          <div className={`${SCROLL_BOX} lg:hidden`}><PhoneTable shown={shown} onOpenRun={onOpenRun} /></div>
          <TableLegend />
        </>
      )}
    </ProgressCard>
  );
}
