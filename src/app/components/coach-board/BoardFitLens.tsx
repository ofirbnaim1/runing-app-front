import { useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { ltr, t } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts';
import { EMPTY_METRIC, formatDuration, formatPace, formatPaceClock, formatPlannedDistance } from '../../utils/formatters';
import { cn } from '../ui/utils';
import {
  LENS_WARNING_LABELS,
  type LensCell, type LensColumn, type LensFooter, type LensGroup, type LensRow,
} from './fit-lens';
import { FEEL_LABELS, type AthletePaceContext } from './athlete-estimate';
import { AssignPartsTable, type PartsTableSection } from './AssignFlowReview';
import type { ActualParts, ActualPartRow, PartValue } from './fit-lens-actual';
import { FitOneLine } from '../brand/FitOneLine';

// The per-athlete paces tables (planned, and run) of the workout card and the suggestion card. The fit lens panel
// that showed them under the board was removed on 2026-12-18 at the coach's request; the tables stay.

export type LensPlanTable = {
  kind: 'plan';
  key: string;
  title: string;
  /** "Tue 21.10 · 6 athletes"; the day, or "no day picked yet". */
  subtitle: string;
  columns: LensColumn[];
  groups: LensGroup[];
  footer: LensFooter;
  /** The workout, for the same parts table as the assign flow. */
  steps: ReadonlyArray<WorkoutStep>;
  paces: ReadonlyMap<string, AthletePaceContext | undefined>;
};

export type LensActualTable = {
  kind: 'actual';
  key: string;
  title: string;
  subtitle: string;
  /** Each athlete's run as the assign flow's parts table, with what was run in place of the target. */
  rows: Array<{ athleteId: string; name: string; state: 'loading' | 'ready' | 'none'; parts: ActualParts | null }>;
};

export type LensTable = LensPlanTable | LensActualTable;

export function paceLine(cell: LensCell, paced: boolean): string {
  if (cell.feel) return t(FEEL_LABELS[cell.feel]);
  return paced ? formatPace(cell.pace) : EMPTY_METRIC;
}

export function extentLine(cell: LensCell): string {
  if (cell.show === 'time') return formatDuration(cell.seconds);
  if (cell.show === 'distance') return cell.meters != null ? formatPlannedDistance(cell.meters / 1000) : EMPTY_METRIC;
  return '';
}

export function WeekBar({ row }: { row: LensRow }) {
  const week = row.week;
  if (!week) return <span className="g-muted">{EMPTY_METRIC}</span>;
  const share = week.targetKm ? Math.min(1.25, week.afterKm / week.targetKm) : null;
  const over = week.targetKm != null && week.afterKm > week.targetKm * 1.1;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="g-num whitespace-nowrap">
        {ltr(`${week.beforeKm} → ${week.afterKm}`)}{week.targetKm != null ? <span className="g-muted"> / {ltr(String(week.targetKm))}</span> : null}
      </span>
      {share != null ? (
        <span className="g-lens-week" aria-hidden="true">
          <span className={cn('g-lens-week-fill', over ? 'is-over' : '')} style={{ inlineSize: `${Math.round((share / 1.25) * 100)}%` }} />
          <span className="g-lens-week-target" style={{ insetInlineStart: '80%' }} />
        </span>
      ) : null}
    </span>
  );
}

/** The same table as the assign flow's athletes step: warm-up, strides, each main set and its rest, cool-down, total.
 * The board's lens and the workout card both show it (the card has עריכה). */
/** `cards`: one card per athlete instead of the wide table, for a narrow popover or sheet that does not scroll sideways.
 * `single`: one athlete's workout already on the board (the workout card), whose heading names the athlete: no name
 * and no week line (before and after are the same number there), only the warnings and the parts. */
export function PlanTable({ table, cards = false, single = false }: { table: LensPlanTable; cards?: boolean; single?: boolean }) {
  const { groups } = table;
  const multiGroup = groups.length > 1 || Boolean(groups[0]?.label);
  const sections: PartsTableSection[] = groups.map((group: LensGroup) => ({
    key: group.id || 'rest',
    name: multiGroup ? group.label : '',
    members: group.rows.map((row: LensRow) => ({
      key: `${row.athleteId}|${row.name}`,
      athleteId: row.athleteId,
      name: single ? '' : row.name,
      steps: table.steps,
      pace: table.paces.get(row.athleteId),
      off: row.status === 'skipped',
      chips: (
        <>
          {row.status === 'skipped' ? <span className="g-af-warn-chip">{t('Will be skipped')}</span> : null}
          {row.warnings.map((code) => (
            <span key={code} className="g-af-warn-chip"><AlertTriangle size={12} />{t(LENS_WARNING_LABELS[code])}</span>
          ))}
        </>
      ),
      meta: row.week && !single ? (
        <span>
          {ltr(`${row.week.beforeKm} → ${row.week.afterKm}${row.week.targetKm != null ? `/${row.week.targetKm}` : ''}`)} {t('km')}
        </span>
      ) : null,
    })),
  }));
  return <AssignPartsTable steps={table.steps} sections={sections} compact cards={cards} testIds={{ table: 'fit-lens-plan' }} />;
}

const kmText = (km: number | null) => (km != null && km > 0 ? ltr(km.toFixed(2)) : EMPTY_METRIC);
const timeText = (seconds: number | null) => (seconds != null && seconds > 0 ? ltr(formatDuration(seconds)) : EMPTY_METRIC);
const hrText = (hr: number | null) => (hr != null && hr > 0 ? String(Math.round(hr)) : EMPTY_METRIC);

function Values({ value }: { value: PartValue }) {
  return (
    <>
      <td>{formatPaceClock(value.pace)}</td>
      <td>{timeText(value.seconds)}</td>
      <td>{kmText(value.km)}</td>
      <td>{hrText(value.hr)}</td>
    </>
  );
}

/** One part: its row, and the rounds (or strides) it opens to: a list on the phone, one line of cells on the computer. */
function PartRows({ row }: { row: ActualPartRow }) {
  const [open, setOpen] = useState(false);
  const opens = row.items.length > 0;
  const name = (
    <span className="g-done-name">
      <span>{row.label}</span>
      {row.detail ? <small>{row.detail}</small> : null}
    </span>
  );
  return (
    <>
      <tr className={cn(row.kind === 'main' && 'is-main', row.kind === 'rest' && 'is-rest')} data-part={row.kind}>
        <th scope="row" title={row.tip || undefined}>
          {opens ? (
            <button type="button" className="g-done-tog" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
              <ChevronDown size={14} aria-hidden="true" className="g-done-chev" />
              {name}
            </button>
          ) : name}
        </th>
        <Values value={row.value} />
      </tr>
      {open ? row.items.map((item) => (
        <tr key={item.key} className={cn('g-done-sub', row.kind === 'main' && 'lg:hidden')} data-part="item">
          <th scope="row">{item.label}</th>
          <Values value={item.value} />
        </tr>
      )) : null}
      {open && row.kind === 'main' ? (
        <tr className="g-done-sub hidden lg:table-row" data-part="rounds">
          <td colSpan={5}>
            <div className="g-done-rounds">
              {row.items.map((item) => (
                <span key={item.key} title={`${timeText(item.value.seconds)} · ${kmText(item.value.km)} ${t('km')} · ${hrText(item.value.hr)}`}>
                  <small>{item.label}</small>
                  {formatPaceClock(item.value.pace)}
                </span>
              ))}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

export function ActualPartsTable({ parts }: { parts: ActualParts }) {
  const head = (
    <thead>
      <tr>
        <th aria-label={t('Workout parts')} />
        <th>{t('Pace')}</th>
        <th>{t('Time')}</th>
        <th>{t('km')}</th>
        <th>{t('Heart rate')}</th>
      </tr>
    </thead>
  );
  return (
    <>
      <table className="g-done-parts" data-testid="done-parts">
        {head}
        <tbody>{parts.rows.map((row) => <PartRows key={row.key} row={row} />)}</tbody>
      </table>
      <table className="g-done-parts g-done-sums" data-testid="done-sums">
        {head}
        <tbody>
          {parts.main ? (
            <tr className="is-main" data-sum="main"><th scope="row">{t('Main part')}</th><Values value={parts.main} /></tr>
          ) : null}
          <tr data-sum="whole"><th scope="row">{t('Whole workout')}</th><Values value={parts.whole} /></tr>
        </tbody>
      </table>
    </>
  );
}

/** A workout already run: a card per athlete, the assign flow's parts table with what was run (owner 2026-12-18).
 * Several athletes: the cards are closed, each with its main part on its line, one open at a time. */
export function ActualTable({ table }: { table: LensActualTable }) {
  const many = table.rows.length > 1;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="g-done-cards" data-testid="fit-lens-actual">
      {table.rows.map((row) => {
        const shown = !many || open === row.athleteId;
        const lead = row.parts ? (row.parts.main ?? row.parts.whole) : null;
        const line = lead ? `${t(row.parts?.main ? 'Main part' : 'Whole workout')} ${kmText(lead.km)} ${t('km')} · ${formatPaceClock(lead.pace)}` : '';
        const head = (
          <>
            <b className="g-done-who"><FitOneLine minPx={11} title={row.name}>{row.name}</FitOneLine></b>
            {line ? <span className="g-done-line">{line}</span> : null}
            {many ? <ChevronDown size={16} aria-hidden="true" className="g-done-chev" /> : null}
          </>
        );
        return (
          <section key={row.athleteId} className="g-done-card" data-athlete-id={row.athleteId} aria-label={row.name}>
            {many ? (
              <button type="button" className="g-done-head g-done-tog" aria-expanded={shown} onClick={() => setOpen(shown ? null : row.athleteId)}>{head}</button>
            ) : <div className="g-done-head">{head}</div>}
            {!shown ? null : row.state !== 'ready' || !row.parts ? (
              <p className="g-small g-muted m-0 px-2">{row.state === 'loading' ? t('Loading…') : t('No laps for this run')}</p>
            ) : <ActualPartsTable parts={row.parts} />}
          </section>
        );
      })}
    </div>
  );
}
