import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronLeft, Loader2, Pencil } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import type { WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { compactExtent } from '../planning/structure-motif';
import { formatPace, formatPaceClock, formatPlannedDistance } from '../../utils/formatters';
import { blocksToSteps, type WorkoutBlock } from '../planning/workout-blocks';
import { liveWorkoutCode } from '../planning/workout-code';
import { formatApproxTotal } from '../planning/builder-structure';
import {
  estimateLeaf,
  estimateWorkoutForAthlete,
  FEEL_LABELS,
  feelWordOf,
  heartRateBandFor,
  resolveTargetPace,
  runsByFeel,
  splitWorkoutParts,
  type AthletePaceContext,
} from './athlete-estimate';
import {
  anchorOf,
  assignParts,
  mainSets,
  paceTableSets,
  type PaceTableSet,
  setsBeforeStrides,
  isEasyRun,
  isStageSequence,
  QUALITY_WARN_COUNT,
  thresholdOverLimit,
  type QualityCount,
} from './assign-flow';
import { AssignEditLayer } from './AssignEditLayer';
import { mainCaption } from './StructureStrip';

// Assign flow, step 3 "ספורטאים" (approved sketch, 2026-10-31): one card per athlete. Everyone starts checked; the
// checkbox only checks, and a tap on the card opens the athlete's own paces for this workout (one card at a time),
// with "עריכה רק ל{name}" inside: the one editor as a layer, for this athlete only (the Library workout does not
// change). The workout itself, its notes and tips sit in step 2 "עריכה".

export type ReviewAthlete = {
  athleteId: string;
  name: string;
  pace?: AthletePaceContext;
  /** The week before this workout: km so far and the target. */
  weekKm: number | null;
  targetKm: number | null;
  targetIsProposal?: boolean;
  quality: QualityCount;
};

export type ReviewGroup = { groupId: string; name: string; memberAthleteIds?: ReadonlyArray<string> };

export type AssignFlowReviewProps = {
  template: WorkoutTemplate;
  workoutType: string;
  /** The workout's blocks as step 2 leaves them; null: an old structure, which has no edit per athlete. */
  blocks: WorkoutBlock[] | null;
  athletes: ReadonlyArray<ReviewAthlete>;
  groups: ReadonlyArray<ReviewGroup>;
  checked: ReadonlySet<string>;
  onCheckedChange: (next: Set<string>) => void;
  /** Each athlete's own version, in blocks. */
  adjustments: ReadonlyMap<string, WorkoutBlock[]>;
  /** null: the athlete is back on the workout as it is for everyone. */
  onAdjust: (athleteId: string, blocks: WorkoutBlock[] | null) => void;
  onContinue: () => void;
  /** The flow's next step ("המשך לתאריך · N"), or "שיבוץ ל…" when a board day's "+" already chose the day. */
  continueLabel?: string;
  /** "חזרה": the step before, or out of the flow. */
  onBack?: () => void;
  busy?: boolean;
  /** The line above the athletes (שכפול says who gets the copy). */
  hint?: string;
  /** שכפול: the athlete whose workout is copied, marked "המקור". */
  sourceId?: string;
  /** The group / whole-club pills; off in החלפת אימון, which changes one athlete's workout. */
  quickPick?: boolean;
  /** Opens "עריכה רק ל{name}" for this athlete on arrival (from the date step's paces sheet). */
  openLayerFor?: string;
};

const kindOf = (step: WorkoutStep) => (step.stepType || '').toLowerCase();
const mmss = (seconds: number | null | undefined) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return ltr(hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`);
};

/** `time`: a rest's length as m:ss for the card's Time column (its distance when it has no time). */
type Cell = { top: string; bottom: string; time?: string };
/** One run of a round: its pace and time per rep, or first ← last when its pace changes every round (`rounds`). */
type Place = { label: string; pace: string; time: string; rounds: Array<{ pace: string; time: string }> | null };
/** `places`: a round of several runs (or of changing paces), its `work` then holds the time of the whole block. */
type SetCells = { work: Cell | null; rest: Cell | null; after: Cell | null; places: Place[] | null };
/** The card's summary line: km · average pace · time. */
type Sum = { km: string; pace: string; time: string };
type Row = {
  warmup: Cell | null; strides: Cell | null; sets: SetCells[]; cooldown: Cell | null; total: Cell; meters: number | null;
  /** The main part (the reps only, no rest between them) and the whole workout; main is null when it is the whole run. */
  sums: { main: Sum | null; whole: Sum };
};

const isRestKind = (step: WorkoutStep) => ['rest', 'recover', 'recovery'].includes(kindOf(step));

/** The rest's length over how it is run: standing, a jog, a walk, an effort word or the pace it is run at. */
const restCell = (step: WorkoutStep | null, context: AthletePaceContext): Cell | null => {
  if (!step) return null;
  const top = compactExtent(step as never) || '—';
  const seconds = step.durationKind === 'time' ? estimateLeaf(step, context).seconds : null;
  const time = seconds ? mmss(seconds) : top;
  if (kindOf(step) === 'rest') return { top, bottom: t('standing'), time };
  const notes = (step.plannedNotes ?? '').trim();
  const feel = feelWordOf(notes);
  if (!notes || feel === 'easy') return { top, bottom: t('easy jog'), time };
  if (feel) return { top, bottom: t(FEEL_LABELS[feel]), time };
  const value = resolveTargetPace(notes, context);
  return { top, bottom: value ? formatPace(value) : t('easy jog'), time };
};

/** The athlete's numbers for each part: pace over time (the word for a target run by feel), the rest's length over its kind, the total. */
function reviewRow(steps: ReadonlyArray<WorkoutStep>, pace: AthletePaceContext | undefined): Row {
  const context = pace ?? { anchors: null };
  const estimate = estimateWorkoutForAthlete(steps, context);
  const parts = assignParts(steps);
  const split = splitWorkoutParts(steps);
  const approx = runsByFeel(steps);
  const leaf =(step: WorkoutStep | null | undefined): Cell | null => {
    if (!step) return null;
    const value = estimateLeaf(step, context);
    const feel = feelWordOf(step.plannedNotes);
    // A heart-rate step shows this athlete's own bpm ("דופק קל" differs per athlete).
    const hr = heartRateBandFor(step.plannedNotes, context);
    const hrText = hr ? `${t('Heart rate')} ${ltr(hr.low === hr.high ? `${hr.low}` : `${hr.low}-${hr.high}`)}` : null;
    return { top: hrText ?? (feel ? t(FEEL_LABELS[feel]) : value.pace ? formatPace(value.pace) : '—'), bottom: mmss(value.seconds) };
  };
  const paced = (value: { avgPace: number | null; seconds: number } | null, list: ReadonlyArray<WorkoutStep>): Cell | null => {
    if (!value) return null;
    const words = new Set(list.map((step) => feelWordOf(step.plannedNotes)));
    const [feel] = [...words];
    return { top: words.size === 1 && feel ? t(FEEL_LABELS[feel]) : value.avgPace ? formatPace(value.avgPace) : '—', bottom: mmss(value.seconds) };
  };
  const sets = mainSets(steps);
  const sumOf = (meters: number | null, seconds: number | null, words: ReadonlyArray<WorkoutStep>, roughly: boolean): Sum => {
    const feels = new Set(words.map((step) => feelWordOf(step.plannedNotes)));
    const [feel] = [...feels];
    return {
      km: meters ? formatApproxTotal(formatPlannedDistance(meters / 1000), roughly) : '—',
      pace: feels.size === 1 && feel ? t(FEEL_LABELS[feel]) : meters && seconds ? formatPace(Math.round((seconds / meters) * 1000)) : '—',
      time: seconds ? formatApproxTotal(mmss(seconds), roughly) : '—',
    };
  };
  // Main part = the reps only: the rest between them is not counted in its km, pace or time.
  const work = sets.flatMap((set) => (set.work ? [{ step: set.work, reps: set.reps, value: estimateLeaf(set.work, context) }] : []));
  const mainKnown = work.length > 0 && work.every(({ value }) => value.meters != null && value.seconds != null);
  const mainMeters = mainKnown ? work.reduce((sum, { value, reps }) => sum + (value.meters ?? 0) * reps, 0) : null;
  const mainSeconds = mainKnown ? work.reduce((sum, { value, reps }) => sum + (value.seconds ?? 0) * reps, 0) : null;
  const wholeRun = !parts.warmup.length && !parts.strides.length && !parts.cooldown.length && sets.every((set) => !set.rest && !set.after);
  const unavailable = estimate.status === 'unavailable';
  return {
    sums: {
      main: wholeRun || work.length === 0 ? null : sumOf(mainMeters, mainSeconds, work.map(({ step }) => step), runsByFeel(work.map(({ step }) => step))),
      whole: sumOf(unavailable ? null : estimate.meters, unavailable ? null : estimate.seconds, [], approx),
    },
    warmup: paced(estimate.parts.warmup, split.warmup),
    strides: leaf(parts.strides[0]?.children?.find((child) => !isRestKind(child))),
    sets: paceTableSets(steps).map((set) => {
      const rest = restCell(set.rest, context);
      const after = restCell(set.after, context);
      if (!set.round) return { work: leaf(set.work), rest, after, places: null };
      // The block's time is every round's runs (the reps only, as the main part counts them).
      let known = true;
      let blockSeconds = 0;
      const places = set.runs.map((list): Place => {
        const cells = list.map((step) => ({ step, value: estimateLeaf(step, context), cell: leaf(step) }));
        cells.forEach(({ value }) => {
          if (value.seconds == null) known = false;
          blockSeconds += (value.seconds ?? 0) * (list.length === 1 ? set.reps : 1);
        });
        const [first] = cells;
        const last = cells[cells.length - 1];
        const changes = cells.some(({ cell }) => cell?.top !== first.cell?.top);
        return {
          label: placeLabel(first.step, changes),
          pace: changes && first.value.pace && last.value.pace
            ? `${formatPaceClock(first.value.pace)} ← ${formatPace(last.value.pace)}`
            : first.cell?.top ?? '—',
          time: changes ? `${mmss(first.value.seconds)} ← ${mmss(last.value.seconds)}` : first.cell?.bottom ?? '—',
          rounds: changes ? cells.map(({ cell }) => ({ pace: cell?.top ?? '—', time: cell?.bottom ?? '—' })) : null,
        };
      });
      return { work: { top: '—', bottom: known ? mmss(blockSeconds) : '—' }, rest, after, places };
    }),
    cooldown: paced(estimate.parts.cooldown, split.cooldown),
    // Run by feel: the totals are an estimate (≈).
    total: {
      top: estimate.meters ? formatApproxTotal(formatPlannedDistance(estimate.meters / 1000), approx) : '—',
      bottom: estimate.status === 'unavailable' ? '—' : formatApproxTotal(mmss(estimate.seconds), approx && Boolean(estimate.seconds)),
    },
    meters: estimate.status === 'unavailable' ? null : estimate.meters,
  };
}

/** A run of a round as "1K@M": its extent and anchor, the zone only when its offset changes every round. */
function placeLabel(step: WorkoutStep, zoneOnly: boolean): string {
  const anchor = anchorOf(step).replace(/[⁦-⁩]/g, '').trim();
  const zone = zoneOnly ? anchor.split(/\s/)[0] : anchor.replace(/\s+/g, '');
  const pace = zone || (isEasyRun(step) ? 'E' : '');
  return ltr(`${codeExtent(step)}${pace ? `@${pace}` : ''}`);
}

/** The extent as the workout's code writes it (1K, 400, 2.5K, 90s): no Hebrew unit inside a left-to-right label. */
function codeExtent(step: WorkoutStep): string {
  const value = Number(step.durationValue);
  if (step.durationKind === 'distance' && Number.isFinite(value) && value > 0) {
    const meters = step.durationUnit === 'km' ? value * 1000 : value;
    return meters < 1000 ? `${Math.round(meters)}` : `${Number((meters / 1000).toFixed(2))}K`;
  }
  return compactExtent(step as never);
}

/** Where the Strides sit among the table's sets, given how many of mainSets run before them. */
function tableIndexOf(sets: ReadonlyArray<PaceTableSet>, before: number): number {
  let covered = 0;
  for (let index = 0; index < sets.length; index += 1) {
    if (covered >= before) return index;
    covered += sets[index].span;
  }
  return sets.length;
}

function columnHeads(steps: ReadonlyArray<WorkoutStep>) {
  const parts = assignParts(steps);
  const sets = paceTableSets(steps);
  const extentOf = (list: WorkoutStep[]) => list.map((step) => compactExtent(step as never)).filter(Boolean).join(' + ');
  return {
    warmup: parts.warmup.length ? extentOf(parts.warmup) : null,
    strides: parts.strides.length
      ? parts.strides.map((set) => {
        const run = set.children?.find((child) => !isRestKind(child));
        return ltr(`${Math.max(1, Math.round(Number(set.repeatCount) || 1))}×${run ? compactExtent(run as never) : ''}`);
      }).join(' + ')
      : null,
    // The Strides sit where the workout has them: after the warm-up (0) or after the run they close.
    stridesAt: tableIndexOf(sets, setsBeforeStrides(steps)),
    stages: isStageSequence(sets),
    sets: sets.map((set) => {
      const extent = set.work ? compactExtent(set.work as never) : '';
      // Always "8×2m@I": the reps, the extent and its pace anchor in one run, an easy run as @E.
      const pace = set.anchor || (isEasyRun(set.work) ? 'E' : '');
      // A round: "15×(1K@M+400@T)", each run with its anchor (no offset when it changes every round).
      const round = set.round ? `${set.reps}×(${set.runs.map((list) => placeLabel(list[0], list.some((step) => anchorOf(step) !== anchorOf(list[0])))).join('+')})` : null;
      return {
        work: round ? ltr(round) : set.work ? ltr(`${set.reps > 1 ? `${set.reps}×` : ''}${placeLabel(set.work, false)}`) : ltr(`${set.reps > 1 ? `${set.reps}×` : ''}${extent}${pace ? `@${pace}` : ''}`),
        rest: set.rest ? ltr(`${set.reps}×${compactExtent(set.rest as never)}`) : null,
        after: set.after ? ltr(compactExtent(set.after as never)) : null,
      };
    }),
    cooldown: parts.cooldown.length ? extentOf(parts.cooldown) : null,
  };
}

// ---- the parts table (the assign flow and the board's fit lens) ----

export type PartsTableMember = {
  /** The athlete id unless one athlete has more than one row (several days). */
  key?: string;
  athleteId: string;
  name: string;
  /** This athlete's own version of the workout (their own edit applied). */
  steps: ReadonlyArray<WorkoutStep>;
  pace?: AthletePaceContext;
  /** Dimmed: not checked, or the day is skipped. */
  off?: boolean;
  /** Chips after the name: "Edited", warnings. */
  chips?: ReactNode;
  /** The line under the name: week km, quality count. */
  meta?: ReactNode;
  /** Cards only: the card is one button that opens the athlete's paces (one card open at a time), the action inside. */
  peek?: { open: boolean; onToggle: () => void; summary: ReactNode; title: string; action?: ReactNode };
};

export type PartsTableSection = { key: string; name: string; members: PartsTableMember[] };

/** Athlete · Warm-up · Strides · Main part (and its rest) per set · Cool-down · Total; the columns come from `steps`. */
export function AssignPartsTable({
  steps, sections, selection, compact, cards, testIds,
}: {
  steps: ReadonlyArray<WorkoutStep>;
  sections: ReadonlyArray<PartsTableSection>;
  /** Checkboxes per athlete and per group; left out in the fit lens. */
  selection?: { checked: ReadonlySet<string>; toggle: (ids: string[], on: boolean) => void };
  /** Inside the fit lens: no minimum height, the lens scrolls. */
  compact?: boolean;
  /** One card per athlete (full name, km, warnings, parts × pace/time) instead of the wide table. */
  cards?: boolean;
  testIds?: { table?: string; row?: string; peek?: string };
}) {
  const heads = useMemo(() => columnHeads(steps), [steps]);
  const allIds = sections.flatMap((section) => section.members.map((member) => member.athleteId));
  const allOn = Boolean(selection) && allIds.length > 0 && allIds.every((id) => selection?.checked.has(id));
  const setColumns = heads.sets.reduce((sum, set) => sum + 1 + (set.rest ? 1 : 0) + (set.after ? 1 : 0), 0);
  const columns = (selection ? 1 : 0) + 1 + (heads.warmup ? 1 : 0) + (heads.strides ? 1 : 0) + (setColumns || (heads.strides ? 0 : 1)) + (heads.cooldown ? 1 : 0) + 1;

  const cell = (value: Cell | null, main = false) => (
    <td className={cn('g-af-num', main && 'is-main')}>
      {value ? (<><span className="g-af-top">{value.top}</span><span className="g-af-bottom">{value.bottom}</span></>) : '—'}
    </td>
  );

  // A run whose pace changes every round opens to its rounds, on the phone and on the computer alike.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const toggleOpen = (key: string) => setOpened((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const roundsToggle = (key: string) => (
    <button type="button" className="g-af-rounds-toggle" aria-expanded={opened.has(key)} onClick={() => toggleOpen(key)} data-testid="paces-rounds-toggle">
      {t('Changes every round')}
      <ChevronDown size={14} aria-hidden="true" />
    </button>
  );
  const roundRows = (place: Place) => (place.rounds ?? []).map((round, n) => (
    <tr key={`r${n}`} className="is-round" data-testid="paces-round">
      <th scope="row">{t('Round {n}', { n: n + 1 })}</th>
      <td>{round.pace}</td>
      <td>{round.time}</td>
    </tr>
  ));
  /** A round on the computer: the block's time, then each run of the round with its pace. */
  const roundCell = (cells: SetCells | undefined, memberKey: string, index: number) => (
    <td className="g-af-num is-main g-af-round">
      <span className="g-af-top">{cells?.work?.bottom ?? '—'}</span>
      {(cells?.places ?? []).map((place, p) => (
        <span key={p} className="g-af-place">
          <span className="g-af-place-label">{place.label}</span>
          <span>{place.pace}</span>
          {place.rounds ? roundsToggle(`${memberKey}:${index}:${p}`) : null}
        </span>
      ))}
    </td>
  );

  const memberRow = (member: PartsTableMember) => {
    const row = reviewRow(member.steps, member.pace);
    const memberKey = member.key ?? member.athleteId;
    const open = row.sets.flatMap((cells, index) => (cells.places ?? [])
      .map((place, p) => ({ place, key: `${memberKey}:${index}:${p}` }))
      .filter(({ place, key }) => place.rounds && opened.has(key)));
    return (
      <Fragment key={member.key ?? member.athleteId}>
        <tr className={cn(member.off && 'is-off')} data-athlete-id={member.athleteId} data-testid={testIds?.row}>
          {selection ? (
            <td className="g-af-check">
              <input type="checkbox" checked={selection.checked.has(member.athleteId)} onChange={(event) => selection.toggle([member.athleteId], event.target.checked)} aria-label={member.name} />
            </td>
          ) : null}
          <td className="g-af-athlete">
            <div className="flex flex-wrap items-center gap-1.5">
              <b>{member.name}</b>
              {member.chips}
            </div>
            <div className="g-af-athlete-meta">
              {member.meta}
              {!member.pace?.anchors ? <span className="g-af-nopace">{t('No paces yet')}</span> : null}
            </div>
          </td>
          {heads.warmup ? cell(row.warmup) : null}
          {heads.strides && heads.stridesAt === 0 ? cell(row.strides) : null}
          {heads.sets.length ? heads.sets.map((set, index) => (
            <Fragment key={index}>
              {row.sets[index]?.places ? roundCell(row.sets[index], memberKey, index) : cell(row.sets[index]?.work ?? null, true)}
              {set.rest ? cell(row.sets[index]?.rest ?? null) : null}
              {set.after ? cell(row.sets[index]?.after ?? null) : null}
              {heads.strides && heads.stridesAt === index + 1 ? cell(row.strides) : null}
            </Fragment>
          )) : heads.strides ? null : cell(null, true)}
          {heads.cooldown ? cell(row.cooldown) : null}
          {cell(row.total)}
        </tr>
        {open.map(({ place, key }) => (
          <tr key={key} className="g-af-rounds-row">
            <td colSpan={columns}>
              <table className="g-af-card-parts g-af-rounds">
                <thead><tr><th>{place.label}</th><th>{t('Pace')}</th><th>{t('Time')}</th></tr></thead>
                <tbody>{roundRows(place)}</tbody>
              </table>
            </td>
          </tr>
        ))}
      </Fragment>
    );
  };

  const memberCard = (member: PartsTableMember) => {
    const row = reviewRow(member.steps, member.pace);
    const peek = member.peek;
    const line = (key: string, label: ReactNode, value: Cell | null, main = false) => (value ? (
      <tr key={key} className={cn(main && 'is-main')}>
        <th scope="row">{label}</th>
        <td>{value.top}</td>
        <td>{value.bottom}</td>
      </tr>
    ) : null);
    const check = selection ? (
      <input type="checkbox" className="g-af-card-check" checked={selection.checked.has(member.athleteId)} onChange={(event) => selection.toggle([member.athleteId], event.target.checked)} aria-label={member.name} />
    ) : null;
    const meta = (
      <span className="g-af-athlete-meta">
        {member.meta}
        {!member.pace?.anchors ? <span className="g-af-nopace">{t('No paces yet')}</span> : null}
      </span>
    );
    const parts = (
      <table className="g-af-card-parts">
        <thead><tr><th aria-label={t('Workout parts')} /><th>{t('Pace')}</th><th>{t('Time')}</th></tr></thead>
        <tbody>
          {line('w', t('Warm-up'), row.warmup)}
          {heads.stridesAt === 0 ? line('s', t('Strides'), row.strides) : null}
          {heads.sets.map((set, index) => (
            <Fragment key={index}>
              {line(`m${index}`, (
                <>
                  {heads.sets.length > 1 ? t(heads.stages ? 'Main part · stage {n}' : 'Main part · set {n}', { n: index + 1 }) : t('Main part')}
                  <small>{set.work}</small>
                </>
              ), row.sets[index]?.work ?? null, true)}
              {(row.sets[index]?.places ?? []).map((place, p) => {
                const key = `${member.key ?? member.athleteId}:${index}:${p}`;
                return (
                  <Fragment key={`p${index}-${p}`}>
                    <tr className="is-place" data-testid="paces-place">
                      <th scope="row">{place.label}{place.rounds ? roundsToggle(key) : null}</th>
                      <td>{place.pace}</td>
                      <td>{place.time}{place.rounds ? null : <small className="g-af-per-rep">{t('per rep')}</small>}</td>
                    </tr>
                    {place.rounds && opened.has(key) ? roundRows(place) : null}
                  </Fragment>
                );
              })}
              {row.sets[index]?.rest ? (
                <tr className="is-rest">
                  <th scope="row">{t('Rest')}</th>
                  <td>{row.sets[index]?.rest?.bottom}</td>
                  <td>{row.sets[index]?.rest?.time}</td>
                </tr>
              ) : null}
              {row.sets[index]?.after ? (
                <tr className="is-rest">
                  <th scope="row">{t('Rest between sets')}</th>
                  <td>{row.sets[index]?.after?.bottom}</td>
                  <td>{row.sets[index]?.after?.time}</td>
                </tr>
              ) : null}
              {heads.stridesAt === index + 1 ? line('s', t('Strides'), row.strides) : null}
            </Fragment>
          ))}
          {line('c', t('Cool-down'), row.cooldown)}
        </tbody>
      </table>
    );
    // Once each: the main part's km, pace and time, and the whole workout's (its pace the average over everything).
    const sumRow = (key: string, label: string, sum: Sum) => (
      <tr key={key} className={cn(key === 'main' && 'is-main')} data-testid={`plan-sum-${key}`}>
        <th scope="row">{label}</th>
        <td>{sum.km}</td>
        <td>{sum.pace}</td>
        <td>{sum.time}</td>
      </tr>
    );
    const total = (
      <table className="g-af-card-sums">
        <thead><tr><th aria-label={t('Workout parts')} /><th>{t('Distance')}</th><th>{t('Average pace')}</th><th>{t('Time')}</th></tr></thead>
        <tbody>
          {row.sums.main ? sumRow('main', t('Main part'), row.sums.main) : null}
          {sumRow('whole', t('Whole workout'), row.sums.whole)}
        </tbody>
      </table>
    );
    if (peek) {
      // The checkbox only checks; the rest of the card opens and closes the athlete's paces.
      return (
        <article
          key={member.key ?? member.athleteId}
          className={cn('g-af-card is-peekable', member.off && 'is-off', peek.open && 'is-peek')}
          data-athlete-id={member.athleteId}
          data-testid={testIds?.row}
        >
          <div className="g-af-card-head">
            {check}
            <button type="button" className="g-af-card-hit" onClick={peek.onToggle} aria-expanded={peek.open} data-testid={testIds?.peek}>
              <span className="g-af-card-top">
                <span className="g-af-card-name-row">
                  <b className="g-af-card-name">{member.name}</b>
                  {member.chips}
                </span>
                <ChevronDown size={16} className="g-af-card-chev" aria-hidden="true" />
              </span>
              {meta}
              <span className="g-af-card-line">{peek.summary}</span>
            </button>
          </div>
          {peek.open ? (
            <div className="g-af-peek" data-testid="assign-flow-peek">
              <b className="g-af-peek-title">{peek.title}</b>
              {parts}
              {total}
              {peek.action ? <div className="g-af-card-foot">{peek.action}</div> : null}
            </div>
          ) : null}
        </article>
      );
    }
    return (
      <article
        key={member.key ?? member.athleteId}
        className={cn('g-af-card', member.off && 'is-off')}
        data-athlete-id={member.athleteId}
        data-testid={testIds?.row}
      >
        {check || member.name || member.meta || !member.pace?.anchors ? (
          <header className="g-af-card-head">
            {check}
            <div className="g-af-card-who">
              {member.name ? <b className="g-af-card-name">{member.name}</b> : null}
              {meta}
            </div>
          </header>
        ) : null}
        {member.chips ? <div className="g-af-card-chips">{member.chips}</div> : null}
        {parts}
        {total}
      </article>
    );
  };

  if (cards) {
    return (
      <div className="g-af-cards" data-testid={testIds?.table}>
        {sections.map((section) => {
          const ids = section.members.map((member) => member.athleteId);
          const on = Boolean(selection) && ids.every((id) => selection?.checked.has(id));
          return (
            <section key={section.key} className="g-af-card-group">
              {section.name ? (
                <label className="g-af-card-group-head">
                  {selection ? <input type="checkbox" checked={on} onChange={(event) => selection.toggle(ids, event.target.checked)} /> : null}
                  <span>{section.name}</span> <span className="g-muted">· {ids.length}</span>
                </label>
              ) : null}
              {section.members.map(memberCard)}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className={cn('g-af-table-wrap', compact && 'is-compact')}>
      <table className="g-af-table" data-testid={testIds?.table}>
        <thead>
          <tr>
            {selection ? (
              <th className="g-af-check"><input type="checkbox" checked={allOn} onChange={(event) => selection.toggle(allIds, event.target.checked)} aria-label={t('All athletes')} /></th>
            ) : null}
            <th>{t('Athlete')}</th>
            {heads.warmup ? <th>{t('Warm-up')}<small>{heads.warmup}</small></th> : null}
            {heads.strides && heads.stridesAt === 0 ? <th>{t('Strides')}<small>{heads.strides}</small></th> : null}
            {heads.sets.length ? heads.sets.map((set, index) => (
              <Fragment key={index}>
                <th className="is-main">
                  {heads.sets.length > 1 ? t(heads.stages ? 'Main part · stage {n}' : 'Main part · set {n}', { n: index + 1 }) : t('Main part')}
                  <small>{set.work}</small>
                </th>
                {set.rest ? <th>{t('Rest')}<small>{set.rest}</small></th> : null}
                {set.after ? <th>{t('Rest between sets')}<small>{set.after}</small></th> : null}
                {heads.strides && heads.stridesAt === index + 1 ? <th>{t('Strides')}<small>{heads.strides}</small></th> : null}
              </Fragment>
            )) : heads.strides ? null : <th className="is-main">{t('Main part')}</th>}
            {heads.cooldown ? <th>{t('Cool-down')}<small>{heads.cooldown}</small></th> : null}
            <th>{t('Total')}</th>
          </tr>
        </thead>
        <tbody>
          {sections.map((section) => {
            const ids = section.members.map((member) => member.athleteId);
            const on = Boolean(selection) && ids.every((id) => selection?.checked.has(id));
            return (
              <Fragment key={section.key}>
                {section.name ? (
                  <tr className="g-af-group-row">
                    {selection ? (
                      <td className="g-af-check"><input type="checkbox" checked={on} onChange={(event) => selection.toggle(ids, event.target.checked)} aria-label={section.name} /></td>
                    ) : null}
                    <td colSpan={columns - (selection ? 1 : 0)}>{section.name} <span className="g-muted">· {ids.length}</span></td>
                  </tr>
                ) : null}
                {section.members.map(memberRow)}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---- the athletes ----

export function AssignFlowReview({
  template, workoutType, blocks, athletes, groups, checked, onCheckedChange, adjustments, onAdjust, onContinue, continueLabel, onBack, busy = false,
  hint, sourceId, quickPick = true, openLayerFor,
}: AssignFlowReviewProps) {
  const [peek, setPeek] = useState(openLayerFor ?? '');
  // The layer keeps its athlete while it closes, so it leaves as it was.
  const [layer, setLayer] = useState<{ athleteId: string; open: boolean }>({ athleteId: openLayerFor ?? '', open: Boolean(openLayerFor) });
  const sections = useMemo(() => {
    const seen = new Set<string>();
    const byId = new Map(athletes.map((athlete) => [athlete.athleteId, athlete]));
    const list = groups
      .map((group) => {
        const members = (group.memberAthleteIds ?? []).filter((id) => byId.has(id) && !seen.has(id));
        members.forEach((id) => seen.add(id));
        return { key: group.groupId, name: group.name, members: members.map((id) => byId.get(id) as ReviewAthlete) };
      })
      .filter((section) => section.members.length > 0);
    const rest = athletes.filter((athlete) => !seen.has(athlete.athleteId));
    if (rest.length > 0) list.push({ key: '__other', name: list.length ? t('Other athletes') : '', members: rest });
    return list;
  }, [athletes, groups]);

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(checked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onCheckedChange(next);
  };
  const allIds = athletes.map((athlete) => athlete.athleteId);
  const allOn = allIds.length > 0 && allIds.every((id) => checked.has(id));
  const unchecked = athletes.filter((athlete) => !checked.has(athlete.athleteId));
  const adjustedCount = [...adjustments.keys()].filter((id) => checked.has(id)).length;
  const members = (list: ReadonlyArray<ReviewAthlete>): PartsTableMember[] => list.map((athlete) => {
    const own = adjustments.get(athlete.athleteId);
    const isChecked = checked.has(athlete.athleteId);
    const quality = athlete.quality;
    const heavy = quality.planned >= QUALITY_WARN_COUNT;
    const steps = own ? blocksToSteps(own) : template.steps;
    const threshold = thresholdOverLimit(steps, athlete.targetKm);
    const caption = mainCaption(steps, athlete.pace ?? { anchors: null });
    // The whole workout's km at this athlete's paces, so a closed card already says how long it runs.
    const ownMeters = estimateWorkoutForAthlete(steps, athlete.pace ?? { anchors: null }).meters;
    const totalKm = ownMeters ? t('Total {km}', { km: formatApproxTotal(formatPlannedDistance(ownMeters / 1000), runsByFeel(steps)) }) : '';
    return {
      athleteId: athlete.athleteId,
      name: athlete.name,
      steps,
      pace: athlete.pace,
      off: !isChecked,
      chips: (
        <>
          {athlete.athleteId === sourceId ? <span className="g-af-source">{t('The original')}</span> : null}
          {own ? <span className="g-af-edited">{t('Edited')}</span> : null}
          {heavy ? (
            <span className="g-af-warn-chip"><AlertTriangle size={12} />{tn(quality.planned, 'Already {count} quality workout this week', 'Already {count} quality workouts this week')}</span>
          ) : null}
          {threshold ? (
            <span className="g-af-warn-chip" data-testid="assign-threshold-warning" title={t('Daniels: threshold pace up to 10% of the weekly volume')}>
              <AlertTriangle size={12} />{t('T {km} km · over 10% of the week ({limit} km)', { km: ltr(String(threshold.km)), limit: ltr(String(threshold.limitKm)) })}
            </span>
          ) : null}
        </>
      ),
      meta: (
        <>
          {athlete.weekKm != null ? (
            <span>{athlete.targetKm && !athlete.targetIsProposal ? ltr(`${Math.round(athlete.weekKm)}/${Math.round(athlete.targetKm)}`) : ltr(String(Math.round(athlete.weekKm)))} {t('km')}</span>
          ) : null}
          <span>
            {ltr(`${quality.done}/${quality.planned}`)}{isChecked ? <span className="g-af-preview"> → {ltr(`${quality.done}/${quality.planned + 1}`)}</span> : null} {t('quality')}
          </span>
        </>
      ),
      peek: {
        open: peek === athlete.athleteId,
        onToggle: () => setPeek((current) => (current === athlete.athleteId ? '' : athlete.athleteId)),
        summary: [caption.label, caption.pace ? t('pace {pace}/km', { pace: caption.pace }) : '', totalKm].filter(Boolean).join(' · '),
        title: own ? `${t('Paces of {name}', { name: athlete.name })} · ${t('after the edit')}` : t('Paces of {name}', { name: athlete.name }),
        action: blocks ? (
          <button type="button" className="g-btn g-btn-sm" onClick={() => setLayer({ athleteId: athlete.athleteId, open: true })} data-testid="assign-flow-athlete-edit">
            <Pencil size={14} /> {t('Edit only for {name}', { name: athlete.name })}
          </button>
        ) : null,
      },
    };
  });
  const layerAthlete = athletes.find((athlete) => athlete.athleteId === layer.athleteId);

  return (
    <div className="g-af-review" data-testid="assign-flow-review">
      <p className="g-af-review-hint">{hint ?? t('Each athlete gets their own paces. Tap an athlete to see them.')}</p>
      {quickPick ? (
        <div className="g-af-quick">
          <span className="g-af-quick-label">{t('Quick pick')}</span>
          {groups.filter((group) => (group.memberAthleteIds ?? []).some((id) => allIds.includes(id))).map((group) => {
            const ids = (group.memberAthleteIds ?? []).filter((id) => allIds.includes(id));
            const on = ids.length > 0 && ids.every((id) => checked.has(id)) && checked.size === ids.length;
            return (
              <button key={group.groupId} type="button" className={cn('g-af-pill', on && 'is-on')} onClick={() => onCheckedChange(new Set(ids))}>
                {group.name} <span className="g-muted">{ids.length}</span>
              </button>
            );
          })}
          <button type="button" className={cn('g-af-pill', allOn && 'is-on')} onClick={() => onCheckedChange(new Set(allIds))}>
            {t('The whole club')} <span className="g-muted">{allIds.length}</span>
          </button>
        </div>
      ) : null}

      <AssignPartsTable
        steps={template.steps}
        sections={sections.map((section) => ({ key: section.key, name: section.name, members: members(section.members) }))}
        selection={{ checked, toggle }}
        cards
        testIds={{ row: 'assign-flow-review-row', peek: 'assign-flow-athlete-peek' }}
      />

      <div className="g-af-footer">
        {onBack ? <button type="button" className="g-btn" onClick={onBack} data-testid="assign-flow-back">{t('Back')}</button> : null}
        <span className="g-small g-muted" data-testid="assign-flow-review-status">
          {tn(checked.size, '{count} checked', '{count} checked')}
          {adjustedCount ? ` · ${tn(adjustedCount, '{count} edited', '{count} edited')}` : ''}
          {unchecked.length > 0 && unchecked.length <= 2
            ? ` · ${unchecked.map((athlete) => t('{name} not checked ({done}/{planned} quality)', { name: athlete.name, done: athlete.quality.done, planned: athlete.quality.planned })).join(' · ')}`
            : unchecked.length > 2 ? ` · ${tn(unchecked.length, '{count} not checked', '{count} not checked')}` : ''}
        </span>
        <button type="button" className="g-btn g-btn-accent" disabled={busy} onClick={onContinue} data-testid="assign-flow-continue-date">
          {busy ? <Loader2 size={14} className="animate-spin" /> : null}
          {continueLabel ?? `${t('Continue to the day')} · ${checked.size}`} {continueLabel ? null : <ChevronLeft size={16} />}
        </button>
      </div>

      {blocks ? (
        <AssignEditLayer
          open={layer.open}
          scope={t('Only for {name} · the other athletes do not change', { name: layerAthlete?.name ?? '' })}
          workoutType={workoutType}
          code={adjustments.has(layer.athleteId) ? undefined : liveWorkoutCode(template)}
          blocks={adjustments.get(layer.athleteId) ?? blocks}
          pace={layerAthlete?.pace ?? { anchors: null }}
          paceName={layerAthlete?.name}
          onCancel={() => setLayer((current) => ({ ...current, open: false }))}
          onSave={(next) => {
            onAdjust(layer.athleteId, JSON.stringify(next) === JSON.stringify(blocks) ? null : next);
            setPeek(layer.athleteId);
            setLayer((current) => ({ ...current, open: false }));
          }}
        />
      ) : null}
    </div>
  );
}
