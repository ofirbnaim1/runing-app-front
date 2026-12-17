import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { seasonScreenKey, seasonScreenScrollTop, sheetScroller } from './season-screen-scroll';
import {
  approveSeasonPlan,
  deleteSeasonDefault,
  deleteSeasonPlan,
  getSeasonDefaults,
  saveSeasonDefault,
  previewSeasonPlan,
  saveSeasonPlan,
} from '../../../api/coach';
import type {
  SaveSeasonPlanRequest,
  SeasonBlock,
  SeasonPhase,
  SeasonPlan,
  SeasonPlanContextResponse,
  SeasonPlanWarning,
  SeasonRaceOption,
  SeasonWeek,
  SeasonDefault,
  SeasonWeekProgress,
} from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { shortRaceDate } from '../../calendar-events/calendar-events';

/** "Tel Aviv Half · 26/2/27": the race's name and day, so two races of one name never look the same. */
export const raceChipLabel = (race: Pick<SeasonRaceOption, 'name' | 'date'>) => {
  const day = shortRaceDate(race.date);
  return day ? `${race.name} · ${day}` : race.name;
};
import {
  applyWeekEdit,
  kmText,
  blockLongWeeks,
  longRunLabel,
  parseKm,
  phaseLabel,
  progressByWeek,
  SESSION_KINDS,
  sessionLabel,
  sessionWithAlternates,
  shiftWeek,
  shownKm,
  toggleAlternate,
  toSaveRequest,
  missingForNumbers,
  warningText,
  weekDates,
  weekSessions,
  weekTags,
  blocksForDistance,
  blockText,
  emptyPlanOf,
  goalKindLabel,
  isLadder,
  seasonReviewGroups,
  type SeasonReviewGroup,
  applySeasonDefault,
  seasonDefaultFor,
} from '../../../utils/seasonPlan.ts';
import { LadderBlockRows, LadderGoalRows, LadderStartSection, LadderStructure, LadderWeekListRow, LadderWeeksTable } from './LadderParts';
import { BottomSheet, ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection, KeyValueRow, MultiChoiceChips, SheetFooterStatus } from '../../glass';
import { useIsDesktopDialog } from '../../ui/bottom-sheet';
import { cn } from '../../ui/utils';
import { SeasonArc } from './SeasonArc';
import { LongShapePicker } from './LongShapePicker';
import { longPreviewText, longShapeLabel, readShape, vdotLongPaces } from '../../../utils/longRunShapes.ts';
import { overKm, segmentsPreviewText } from '../../../utils/longSegments.ts';
import { SeasonWeekDetail } from './SeasonWeekDetail';
import { SeasonWeekEditor } from './SeasonWeekEditor';
import { LadderWeekDetail, LadderWeekEditor } from './LadderWeekEditor';
import { SeasonWeekPreview } from './SeasonWeekPreview';

export type SeasonStep = 0 | 1 | 2;

export type SeasonPlanSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athleteId: string;
  context: SeasonPlanContextResponse;
  /** 0 to build, 2 to open the weeks of a saved season. */
  startStep: SeasonStep;
  /** The saved plan changed; null = deleted. */
  onSaved: (plan: SeasonPlan | null, approvedNow: boolean) => void;
  /** The chooser's "Other": races are added on the athlete's profile. */
  onAddRace: () => void;
  /** Opens the chosen race itself (day, time, delete), so fixing it never adds a second race. */
  onEditRace?: (goalId: string) => void;
  /** Whether the race can open for editing here (it is on the athlete's calendar). */
  canEditRace?: (goalId: string) => boolean;
  /** No plan and no race: the sheet starts from this, a goal with no race. */
  seed?: SaveSeasonPlanRequest | null;
  /** A race just added from here: it becomes the plan's target race as soon as the races list holds it. */
  pickRaceId?: string | null;
  /** The athlete's profile, where a missing easy pace is set. Without it the missing line has no button. */
  onOpenProfile?: () => void;
  /** Opens the weekly approval on this athlete and week: where a proposed workout is really chosen. */
  onOpenProposal?: (weekStart: string) => void;
};

const STEP_LABELS = [() => t('Structure'), () => t('Quality by block'), () => t('Review')];
const PREVIEW_DELAY_MS = 300;
const OTHER_RACE = 'other';
const NO_RACE = 'no_race';
const BLOCK = 'training_block';
/** The lengths offered for a training block with no race, in weeks: three weeks up and a reduction, 2 to 4 times. */
const BLOCK_WEEKS = [8, 12, 16];
const OTHER_DISTANCE = 'other';
const RACE_DISTANCES = [5, 10, 15, 21.1, 42.2];
const SAME_AS_BLOCK = 'block';

function Stepper({ step }: { step: SeasonStep }) {
  return (
    <ol className="m-0 flex list-none items-center gap-2 p-0" aria-label={t('Steps')}>
      {STEP_LABELS.map((label, index) => (
        <li key={index} className="flex min-w-0 flex-1 flex-col gap-1.5" aria-current={index === step ? 'step' : undefined}>
          <span className={cn('h-1 rounded-full', index <= step ? 'bg-[var(--g-accent-strong)]' : 'bg-white/10')} />
          <span className={cn('t-caption', index === step ? 'font-semibold text-g-text' : 'text-g-muted')}>
            {index + 1}. {label()}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A km value, or the honest empty state: a number only exists once a formula or the coach set it. */
function Km({ value }: { value: number | null | undefined }) {
  return value == null
    ? <span className="g-muted">—</span>
    : <bdi dir="ltr" className="g-num">{value}</bdi>;
}

/** Assigned and done appear once a week holds something: empty future weeks stay clean. */
function shownProgress(done: SeasonWeekProgress | undefined): boolean {
  return Boolean(done && (done.finished || done.assignedKm > 0 || done.doneKm > 0));
}

/** The week's own words, and whether it was run well over its plan. */
function rowTags(week: SeasonWeek, done: SeasonWeekProgress | undefined): string[] {
  return done?.abovePlan ? [...weekTags(week), t('Above plan')] : weekTags(week);
}

/** A block of the review: what its weeks share is said here once, so every week under it is one short row. */
function blockHeadText(group: SeasonReviewGroup): string {
  return tn(group.weeks.length, '{phase} · 1 week', '{phase} · {count} weeks', { phase: phaseLabel(group.phase) });
}

/** Phone: the whole season at a glance, a block heading and one compact row a week (what changes week to week). */
function WeeksList({ plan, progress, onOpen }: { plan: SeasonPlan; progress: Map<string, SeasonWeekProgress>; onOpen: (week: SeasonWeek) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="season-review-list">
      {seasonReviewGroups(plan).map((group) => (
        <section key={group.weeks[0].weekStart} className="flex min-w-0 flex-col gap-1.5" data-phase={group.phase}>
          <h3 className="g-season-block-head">
            <span className="font-semibold text-g-text">{blockHeadText(group)}</span>
            {group.longRun ? <span className="g-muted">{t('Long run: {kind}', { kind: group.longRun })}</span> : null}
          </h3>
          {group.weeks.map((week) => {
            const sessions = weekSessions(plan, week);
            const done = progress.get(week.weekStart);
            const tags = rowTags(week, done);
            const ownLong = sessions.longRun && sessions.longRun !== group.longRun ? sessions.longRun : '';
            return (
              <button key={week.weekStart} type="button" className="g-season-week g-season-week-compact" data-phase={week.phase} onClick={() => onOpen(week)} data-testid={`season-week-${week.number}`}>
                <span className="flex min-w-0 items-baseline gap-2">
                  <bdi dir="ltr" className="g-num g-body w-6 shrink-0 font-semibold">{week.number}</bdi>
                  <span className="g-small g-muted min-w-0 flex-1 truncate">{weekDates(week.weekStart)}</span>
                  <span className="g-small shrink-0 whitespace-nowrap">
                    <Km value={week.plannedKm} /> {t('km')} · {t('Long')} <Km value={week.longKm} />
                  </span>
                </span>
                <span className="g-small g-muted min-w-0 break-words ps-8">
                  {[sessions.keyText, sessions.secondText, ownLong].filter(Boolean).join(' · ') || t('Not chosen')}
                </span>
                {tags.length || shownProgress(done) ? (
                  <span className="g-small flex min-w-0 flex-wrap items-baseline gap-x-3 ps-8">
                    {tags.length ? <span className="text-g-text">{tags.join(' · ')}</span> : null}
                    {shownProgress(done) ? (
                      <>
                        <span>{t('Assigned')}: <Km value={shownKm(done!.assignedKm)} /></span>
                        <span>{t('Done')}: <Km value={shownKm(done!.doneKm)} /></span>
                        {done!.donePercent != null ? <bdi dir="ltr" className="g-num">{done!.donePercent}%</bdi> : null}
                        {done!.status ? <span className="g-season-dot self-center" data-status={done!.status} /> : null}
                      </>
                    ) : null}
                  </span>
                ) : null}
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
}

/** Computer: the same season in one table. The block and the long run's kind sit on a block row, not in every week. */
function WeeksTable({ plan, progress, onOpen }: { plan: SeasonPlan; progress: Map<string, SeasonWeekProgress>; onOpen: (week: SeasonWeek) => void }) {
  const hasProgress = plan.weeks.some((week) => shownProgress(progress.get(week.weekStart)));
  const columns = hasProgress ? 9 : 6;
  return (
    <div className="g-table-scroll">
      <table className="g-table g-roster-table g-season-table g-season-table-compact" data-testid="season-review-table">
        <thead>
          <tr>
            <th>{t('Week')}</th>
            <th>{t('Dates')}</th>
            <th>{t('Km')}</th>
            <th>{t('Long')}</th>
            {hasProgress ? (
              <>
                <th>{t('Assigned')}</th>
                <th>{t('Done')}</th>
                <th>%</th>
              </>
            ) : null}
            <th>{t('Key session')}</th>
            <th>{t('Second')}</th>
          </tr>
        </thead>
        <tbody>
          {seasonReviewGroups(plan).flatMap((group) => [
            <tr key={`block-${group.weeks[0].weekStart}`} className="g-season-block-row">
              <td colSpan={columns}>
                <span className="g-season-block-head" data-phase={group.phase}>
                  <span className="font-semibold text-g-text">{blockHeadText(group)}</span>
                  {group.longRun ? <span className="g-muted">{t('Long run: {kind}', { kind: group.longRun })}</span> : null}
                </span>
              </td>
            </tr>,
            ...group.weeks.map((week) => {
              const sessions = weekSessions(plan, week);
              const done = progress.get(week.weekStart);
              const tags = rowTags(week, done);
              const shown = shownProgress(done) ? done : undefined;
              const ownLong = sessions.longRun && sessions.longRun !== group.longRun ? sessions.longRun : '';
              return (
                <tr key={week.weekStart} data-phase={week.phase} data-testid={`season-week-${week.number}`} tabIndex={0} onClick={() => onOpen(week)} onKeyDown={(event) => { if (event.key === 'Enter') onOpen(week); }}>
                  <td>
                    <bdi dir="ltr" className="g-num">{week.number}</bdi>
                    {tags.length ? <span className="g-small g-muted ms-2">{tags.join(' · ')}</span> : null}
                  </td>
                  <td className="g-season-nowrap">{weekDates(week.weekStart)}</td>
                  <td className="g-season-nowrap"><Km value={week.plannedKm} /></td>
                  <td>
                    <Km value={week.longKm} />
                    {ownLong ? <span className="g-small g-muted ms-2">{ownLong}</span> : null}
                  </td>
                  {hasProgress ? (
                    <>
                      <td className="g-season-nowrap"><Km value={shownKm(shown?.assignedKm)} /></td>
                      <td className="g-season-nowrap"><Km value={shownKm(shown?.doneKm)} /></td>
                      <td className="g-season-nowrap">
                        {shown?.status ? <span className="g-season-dot me-1.5" data-status={shown.status} /> : null}
                        {shown?.donePercent != null ? <bdi dir="ltr" className="g-num">{shown.donePercent}%</bdi> : <span className="g-muted">—</span>}
                      </td>
                    </>
                  ) : null}
                  <td>{sessions.keyText || '—'}</td>
                  <td>{sessions.secondText || '—'}</td>
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>
    </div>
  );
}

function BlockRows({
  block,
  plan,
  raceKm,
  vdot,
  isDesktop,
  openRow,
  onToggle,
  onChange,
}: {
  block: SeasonBlock;
  plan: SeasonPlan;
  raceKm?: number | null;
  vdot?: number | null;
  isDesktop: boolean;
  openRow: string;
  onToggle: (row: string) => void;
  onChange: (block: SeasonBlock) => void;
}) {
  const sessionOptions: { value: string; label: string }[] = SESSION_KINDS.map((value) => ({ value, label: sessionLabel(value) }));
  // The long run by its shape: the weeks of the block as they come out of it, and the longest one as the preview.
  const longShape = readShape(block.longRun, block.longRunPace);
  const longValue = longRunLabel(block.longRun, block.longRunOther, raceKm, { pace: block.longRunPace, paceOther: block.longRunPaceOther, strides: block.longRunStrides });
  const paces = vdotLongPaces(vdot);
  const longWeeks = blockLongWeeks(plan, { ...block, longRun: longShape.shape ?? block.longRun, longRunPace: longShape.pace });
  const sample = longWeeks.filter((item) => !item.light && !item.race && item.km).sort((a, b) => (b.km ?? 0) - (a.km ?? 0))[0];
  const weekStrides = (item: (typeof longWeeks)[number]) => item.shape === 'easy' && !item.light && Boolean(block.longRunStrides);
  const weekLines = longWeeks.map((item) => ({
    key: item.week.weekStart,
    label: item.light ? `${t('Week {number}', { number: item.week.number })} · ${t('Lighter')}` : t('Week {number}', { number: item.week.number }),
    text: item.race
      ?? (item.km && item.segments && item.shape !== 'other'
        ? segmentsWeekText(item.segments, item.km, weekStrides(item))
        : item.km && item.shape && item.shape !== 'other'
          ? longPreviewText(item.shape, item.pace, item.km, item.fastKm, null, weekStrides(item))
          : longShapeLabel(item.shape, block.longRunOther)),
    light: item.light,
  }));
  // The main kind cannot alternate with itself, and "none" is not a session to take a turn.
  const alternateOptions = (main: string) => sessionOptions.filter((option) => option.value !== main && option.value !== 'none');
  const row = (name: string) => `${block.phase}-${name}`;
  const otherField = (value: string | null | undefined, label: string, set: (text: string) => void) => (
    <input className="g-glist-input g-season-other" aria-label={label} placeholder={t('Your words')} maxLength={80} value={value ?? ''} onChange={(event) => set(event.target.value)} />
  );
  return (
    <GroupedSection title={tn(block.weeks, '{phase} · 1 week', '{phase} · {count} weeks', { phase: phaseLabel(block.phase) })} data-testid={`season-block-${block.phase}`}>
      <GroupedRow
        label={t('Key session')}
        value={sessionWithAlternates(block.keySession, block.keySessionAlternates, block.keySessionOther)}
        placeholder={t('Not chosen')}
        open={openRow === row('key')}
        onToggle={() => onToggle(row('key'))}
      >
        <ChoiceChips ariaLabel={t('Key session')} options={sessionOptions} value={block.keySession} onChange={(keySession) => onChange({ ...block, keySession, keySessionAlternates: block.keySessionAlternates?.filter((item) => item !== keySession) })} />
        <div className="g-season-alternates">
          <span className="g-small g-muted">{t('Alternates with')}</span>
          <MultiChoiceChips ariaLabel={t('Alternates with')} options={alternateOptions(block.keySession)} value={block.keySessionAlternates ?? []} onToggle={(kind) => onChange({ ...block, keySessionAlternates: toggleAlternate(block.keySessionAlternates, kind) })} />
        </div>
        {block.keySession === 'other' || block.keySessionAlternates?.includes('other') ? otherField(block.keySessionOther, t('Key session'), (keySessionOther) => onChange({ ...block, keySessionOther })) : null}
      </GroupedRow>
      <GroupedRow
        label={t('Second session')}
        value={sessionWithAlternates(block.secondSession, block.secondSessionAlternates, block.secondSessionOther)}
        placeholder={t('Not chosen')}
        open={openRow === row('second')}
        onToggle={() => onToggle(row('second'))}
      >
        <ChoiceChips ariaLabel={t('Second session')} options={sessionOptions} value={block.secondSession} onChange={(secondSession) => onChange({ ...block, secondSession, secondSessionAlternates: block.secondSessionAlternates?.filter((item) => item !== secondSession) })} />
        <div className="g-season-alternates">
          <span className="g-small g-muted">{t('Alternates with')}</span>
          <MultiChoiceChips ariaLabel={t('Alternates with')} options={alternateOptions(block.secondSession)} value={block.secondSessionAlternates ?? []} onToggle={(kind) => onChange({ ...block, secondSessionAlternates: toggleAlternate(block.secondSessionAlternates, kind) })} />
        </div>
        {block.secondSession === 'other' || block.secondSessionAlternates?.includes('other') ? otherField(block.secondSessionOther, t('Second session'), (secondSessionOther) => onChange({ ...block, secondSessionOther })) : null}
      </GroupedRow>
      <GroupedRow
        label={t('Long run')}
        value={longValue}
        placeholder={t('Not chosen')}
        open={openRow === row('long')}
        onToggle={() => onToggle(row('long'))}
      >
        <LongShapePicker
          mode="block"
          value={{ shape: longShape.shape, pace: longShape.pace, paceOther: block.longRunPaceOther, other: block.longRunOther, strides: block.longRunStrides, fastKm: block.longRunFastKm, fastKmTo: block.longRunFastKmTo, segments: block.longRunSegments }}
          onChange={(patch) => onChange({
            ...block,
            // An old kind is saved as the shape and pace it meant.
            longRun: longShape.shape ?? block.longRun,
            longRunPace: longShape.pace,
            ...('shape' in patch ? { longRun: patch.shape ?? '' } : {}),
            ...('pace' in patch ? { longRunPace: patch.pace ?? null } : {}),
            ...('paceOther' in patch ? { longRunPaceOther: patch.paceOther ?? null } : {}),
            ...('other' in patch ? { longRunOther: patch.other ?? null } : {}),
            ...('strides' in patch ? { longRunStrides: Boolean(patch.strides) } : {}),
            ...('fastKm' in patch ? { longRunFastKm: patch.fastKm ?? null } : {}),
            ...('fastKmTo' in patch ? { longRunFastKmTo: patch.fastKmTo ?? null } : {}),
            ...('segments' in patch ? { longRunSegments: patch.segments ?? null } : {}),
          })}
          raceKm={raceKm}
          sampleKm={sample?.km}
          sampleStep={sample?.step}
          paces={paces}
          weeks={weekLines}
          isDesktop={isDesktop}
        />
      </GroupedRow>
      <GroupedRow
        label={t('Long run in a lighter week')}
        value={block.longRunInLightWeek ? longRunLabel(block.longRunInLightWeek, null, raceKm, { pace: block.longRunPace }) : t('Same as the block')}
        open={openRow === row('light')}
        onToggle={() => onToggle(row('light'))}
      >
        <ChoiceChips
          ariaLabel={t('Long run in a lighter week')}
          options={[{ value: SAME_AS_BLOCK, label: t('Same as the block') }]}
          value={block.longRunInLightWeek ? '' : SAME_AS_BLOCK}
          onChange={() => onChange({ ...block, longRunInLightWeek: null })}
        />
        <LongShapePicker
          mode="light"
          value={{ shape: block.longRunInLightWeek ? readShape(block.longRunInLightWeek).shape : null, pace: null }}
          onChange={(patch) => { if ('shape' in patch) onChange({ ...block, longRunInLightWeek: patch.shape ?? null }); }}
          raceKm={raceKm}
        />
      </GroupedRow>
    </GroupedSection>
  );
}

/** A week's long from the segments: "18 ק"מ: 13 קל · 5 ק"מ בקצב HM", and "חסר 2 ק"מ" when they do not fit. */
function segmentsWeekText(segments: Parameters<typeof segmentsPreviewText>[0], km: number, strides: boolean): string {
  const over = overKm(segments, km);
  const text = segmentsPreviewText(segments, null, strides);
  return over > 0 ? `${text} · ${t('Short by {km} km', { km: over })}` : text;
}

/**
 * The coach builds and edits one athlete's season: structure, quality per block, then the weeks. Moving to the
 * weeks saves a draft, so nothing typed is lost; a change to a week saves at once. Coach-only.
 */
export function SeasonPlanSheet({ open, onOpenChange, athleteId, context, startStep, onSaved, onAddRace, onEditRace, canEditRace, seed, pickRaceId, onOpenProfile, onOpenProposal }: SeasonPlanSheetProps) {
  const initial = context.plan ?? context.draft ?? (seed ? emptyPlanOf(seed) : null);
  const isDesktop = useIsDesktopDialog();
  const [step, setStep] = useState<SeasonStep>(startStep);
  const [fromReview, setFromReview] = useState(startStep === 2);
  const [plan, setPlan] = useState<SeasonPlan | null>(initial ?? null);
  const [form, setForm] = useState<SaveSeasonPlanRequest | null>(context.plan ?? context.draft ? toSaveRequest((context.plan ?? context.draft)!) : seed ?? null);
  const [warnings, setWarnings] = useState<SeasonPlanWarning[]>(context.warnings);
  const [editing, setEditing] = useState<SeasonWeek | null>(null);
  const [viewing, setViewing] = useState<SeasonWeek | null>(null);
  const [openRow, setOpenRow] = useState('');
  // Each step and each week is its own screen: it opens at its top, not where the last one was scrolled to.
  // Back from a week lands on the review table where the coach left it.
  const topRef = useRef<HTMLSpanElement>(null);
  const reviewScroll = useRef(0);
  const screen = seasonScreenKey(step, viewing ?? editing);
  const shownScreen = useRef(screen);
  useLayoutEffect(() => {
    const previous = shownScreen.current;
    if (previous === screen) return;
    shownScreen.current = screen;
    const scroller = sheetScroller(topRef.current);
    if (scroller) scroller.scrollTop = seasonScreenScrollTop(previous, screen, reviewScroll.current);
  }, [screen]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(Boolean(context.plan));
  // Null until the coach picks "Other": then the typed text, kept as typed.
  const [distanceText, setDistanceText] = useState<string | null>(null);
  const kmBeforeTyping = useRef<number | null>(null);
  const [peakKm, setPeakKm] = useState(kmText(initial?.peakWeeklyKm));
  const [peakLong, setPeakLong] = useState(kmText(initial?.peakLongKm));
  const [startWeekly, setStartWeekly] = useState(kmText(initial?.startingWeeklyKm));
  const [startLongest, setStartLongest] = useState(kmText(initial?.startingLongestKm));
  const previewRun = useRef(0);
  const [previewLost, setPreviewLost] = useState(false);
  const [previewTry, setPreviewTry] = useState(0);
  // Something typed and not saved yet: closing asks first. Saving a draft clears it.
  const touched = useRef(false);
  const [confirmClose, setConfirmClose] = useState(false);
  // The coach's own default structures, one per race distance; null until loaded.
  const [defaults, setDefaults] = useState<SeasonDefault[] | null>(null);
  const [defaultNote, setDefaultNote] = useState<'applied' | 'saved' | 'failed' | null>(null);
  const [defaultBusy, setDefaultBusy] = useState(false);
  const appliedFor = useRef<number | null>(null);
  const blocksTouched = useRef(false);

  useEffect(() => {
    let alive = true;
    getSeasonDefaults()
      .then((items) => { if (alive) setDefaults(items); })
      .catch(() => { if (alive) setDefaults([]); });
    return () => { alive = false; };
  }, []);

  // A plan not saved yet starts from the coach's default for its distance, once, and says so. A plan that was
  // saved, and blocks the coach already changed, are never touched.
  useEffect(() => {
    if (!defaults || saved || !form || !plan || isLadder(form) || form.blocks.length === 0 || blocksTouched.current) return;
    const mine = seasonDefaultFor(defaults, plan.raceDistanceKm ?? form.raceDistanceKm);
    if (!mine || appliedFor.current === mine.distanceKm) return;
    appliedFor.current = mine.distanceKm;
    setForm((current) => (current ? { ...current, blocks: applySeasonDefault(current.blocks, mine), deloadEvery: mine.deloadEvery } : current));
    setDefaultNote('applied');
  }, [defaults, saved, form, plan]);

  // A preview answers for the form as it was: only the newest one may land.
  useEffect(() => {
    if (!form || step === 2) return undefined;
    const run = ++previewRun.current;
    const timer = window.setTimeout(() => {
      previewSeasonPlan(athleteId, form)
        .then((result) => {
          if (run !== previewRun.current) return;
          setPlan(result.plan);
          setWarnings(result.warnings);
          setError('');
          setPreviewLost(false);
          // A new target race came with empty blocks: its distance's table is the server's answer.
          setForm((current) => (current && current.blocks.length === 0 ? { ...current, blocks: result.plan.blocks } : current));
        })
        .catch((failure: unknown) => {
          if (run !== previewRun.current) return;
          // Only the server's "no" is about the blocks. A lost connection says nothing about them and locks nothing:
          // the next step saves through the server anyway.
          if ((failure as { response?: { status?: number } } | null)?.response?.status === 400) {
            setPreviewLost(false);
            setError(t('These blocks do not fit the weeks until the race.'));
          } else {
            setPreviewLost(true);
          }
        });
    }, PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [athleteId, form, step, previewTry]);

  const races = context.races;
  // The race the coach just added from this sheet is chosen for them: they came to build a plan on it.
  const pickedRace = useRef<string | null>(null);
  useEffect(() => {
    if (!pickRaceId || pickedRace.current === pickRaceId || !races.some((race) => race.goalId === pickRaceId)) return;
    pickedRace.current = pickRaceId;
    touched.current = true;
    setDistanceText(null);
    setStep(0);
    setForm((current) => (current && current.raceGoalId !== pickRaceId
      ? { ...current, raceGoalId: pickRaceId, raceDistanceKm: null, noRaceWeeks: null, blocks: [], goalKind: null, targetDate: null, goalOther: null, deloadEvery: current.deloadEvery || 4 }
      : current));
  }, [pickRaceId, races]);
  const progress = useMemo(() => progressByWeek(context.progress), [context.progress]);
  const prepRaces = useMemo(
    () => races.filter((race) => form && race.goalId !== form.raceGoalId && plan && race.date < plan.raceDate),
    [races, form, plan],
  );

  if (!form || !plan) return null;

  const update = (patch: Partial<SaveSeasonPlanRequest>) => {
    touched.current = true;
    setForm((current) => (current ? { ...current, ...patch } : current));
  };
  // Closing with something typed and not saved asks first; a saved plan and an untouched sheet close at once.
  const requestClose = () => {
    if (saving) return;
    if (touched.current && !editing && !viewing) setConfirmClose(true);
    else onOpenChange(false);
  };
  const toggleRow = (row: string) => setOpenRow((current) => (current === row ? '' : row));
  const blockByPhase = (phase: SeasonPhase) => form.blocks.find((block) => block.phase === phase);
  const setBlock = (next: SeasonBlock) => {
    blocksTouched.current = true;
    update({ blocks: form.blocks.map((block) => (block.phase === next.phase ? next : block)) });
  };
  const setBlockWeeks = (phase: SeasonPhase, value: string) => {
    const weeks = Number(value);
    const block = blockByPhase(phase);
    if (block && Number.isInteger(weeks) && weeks >= 0) setBlock({ ...block, weeks });
  };

  const persist = async (request: SaveSeasonPlanRequest) => {
    // A preview still on its way answers for an older form: it must not land over what is saved now.
    previewRun.current += 1;
    setSaving(true);
    setError('');
    try {
      const result = await saveSeasonPlan(athleteId, request);
      setPlan(result.plan);
      setWarnings(result.warnings);
      setForm(toSaveRequest(result.plan));
      setSaved(true);
      touched.current = false;
      onSaved(result.plan, false);
      return true;
    } catch {
      setError(t('Could not save the season. Try again.'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const goToReview = async () => {
    if (await persist(form)) setStep(2);
  };

  const saveWeek = async () => {
    if (!editing) return;
    if (await persist({ ...form, weeks: applyWeekEdit(form.weeks, editing) })) setEditing(null);
  };

  const approve = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await approveSeasonPlan(athleteId);
      onSaved(result.plan, true);
      onOpenChange(false);
    } catch {
      setError(t('Could not save the season. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    setError('');
    try {
      await deleteSeasonPlan(athleteId);
      onSaved(null, false);
      onOpenChange(false);
    } catch {
      setError(t('Could not save the season. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  // A week that is over is read, not edited.
  const openWeek = (week: SeasonWeek) => {
    const scroller = sheetScroller(topRef.current);
    reviewScroll.current = scroller ? scroller.scrollTop : 0;
    if (progress.get(week.weekStart)?.finished) setViewing(week);
    else setEditing(week);
  };

  const ladder = isLadder(form);
  // A training block with no race: a number of weeks and the distance its sessions are for, in place of a race.
  const block = !ladder && (form.noRaceWeeks ?? 0) > 0;
  const raceOptions = [
    // Name and day: two races under one name (a fixed day) still read apart.
    ...races.map((race) => ({ value: race.goalId, label: raceChipLabel(race) })),
    { value: BLOCK, label: t('Training block with no race') },
    { value: NO_RACE, label: t('Goal with no race') },
    { value: OTHER_RACE, label: t('Other') },
  ];
  const targetRace = ladder || block ? undefined : races.find((race) => race.goalId === form.raceGoalId);
  const targetName = ladder ? goalKindLabel(form.goalKind, form.goalOther) : block ? t('Training block with no race') : targetRace ? raceChipLabel(targetRace) : plan.raceName;
  const editableRace = targetRace && onEditRace && canEditRace?.(targetRace.goalId) ? targetRace : null;
  // A goal with no race keeps the date the coach had; a fresh one lands about 15 weeks out, where the ladder fits.
  const toNoRace = () => update({
    raceGoalId: '',
    raceDistanceKm: null,
    noRaceWeeks: null,
    goalKind: form.goalKind ?? 'continuous_5k',
    targetDate: form.targetDate ?? (plan.raceDate > form.startWeek ? plan.raceDate : shiftWeek(form.startWeek, 15)),
    blocks: [],
    deloadEvery: 0,
  });
  const toBlock = () => update({
    raceGoalId: '',
    goalKind: null,
    targetDate: null,
    goalOther: null,
    noRaceWeeks: form.noRaceWeeks || BLOCK_WEEKS[1],
    raceDistanceKm: form.raceDistanceKm ?? targetRace?.distanceKm ?? 10,
    blocks: [],
    deloadEvery: form.deloadEvery || 4,
  });
  const blockWeekOptions = [...new Set([...BLOCK_WEEKS, ...(block ? [form.noRaceWeeks!] : [])])].sort((a, b) => a - b)
    .map((weeks) => ({ value: String(weeks), label: t('{count} weeks long', { count: weeks }) }));
  const raceKm = form.raceDistanceKm ?? targetRace?.distanceKm ?? null;
  const typedDistance = distanceText !== null || (raceKm != null && !RACE_DISTANCES.includes(raceKm));
  const distanceOptions = [
    ...RACE_DISTANCES.map((km) => ({ value: String(km), label: `${shownKm(km)} ${t('km')}` })),
    { value: OTHER_DISTANCE, label: t('Other') },
  ];
  // The server fills the session table for empty blocks.
  const setRaceKm = (raceDistanceKm: number | null, before: number | null) => update({ raceDistanceKm, blocks: blocksForDistance(form.blocks, before, raceDistanceKm) });
  const missing = missingForNumbers(warnings);
  const approved = plan.status === 'approved';
  /** Where a missing number is fixed: a row of this sheet, or the athlete's profile. */
  const missingFix = (code: string): { label: string; run: () => void } | null => {
    if (code === 'no_weekly_target') {
      return { label: t('Fill in'), run: () => {
        const input = document.querySelector<HTMLInputElement>('[data-testid="season-peak-km"] input');
        input?.scrollIntoView({ block: 'center' });
        input?.focus();
      } };
    }
    if (code === 'no_race_distance' && (targetRace?.distanceOpen || block)) return { label: t('Choose a distance'), run: () => setOpenRow('distance') };
    if (code === 'no_easy_pace' && onOpenProfile) return { label: t("To the athlete's profile"), run: onOpenProfile };
    return null;
  };
  const warningCount = warnings.length;

  let footer: ReactNode;
  if (viewing) {
    footer = <button type="button" className="g-btn" onClick={() => setViewing(null)} data-testid="season-week-back">{t('Back')}</button>;
  } else if (editing) {
    footer = (
      <>
        <button type="button" className="g-btn" onClick={() => setEditing(null)} disabled={saving}>{t('Back')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void saveWeek()} disabled={saving} data-testid="season-week-save">
          {saving ? t('Saving…') : t('Save week')}
        </button>
      </>
    );
  } else if (step === 0) {
    footer = (
      <>
        <button type="button" className="g-btn" onClick={() => (fromReview ? void goToReview() : requestClose())} disabled={saving || (fromReview && Boolean(error))}>{fromReview ? t('Back') : t('Cancel')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => setStep(1)} disabled={Boolean(error)} data-testid="season-next">{t('Next')}</button>
      </>
    );
  } else if (step === 1) {
    footer = (
      <>
        <button type="button" className="g-btn" onClick={() => setStep(0)} disabled={saving}>{t('Back')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void goToReview()} disabled={saving || Boolean(error)} data-testid="season-next">
          {saving ? t('Saving…') : t('Next')}
        </button>
      </>
    );
  } else {
    footer = (
      <>
        {warningCount ? (
          <span className="basis-full md:basis-auto md:me-auto">
            <SheetFooterStatus tone="warn">{tn(warningCount, 'One warning, not blocking', '{count} warnings, not blocking')}</SheetFooterStatus>
          </span>
        ) : null}
        <button type="button" className="g-btn" onClick={() => { setFromReview(true); setStep(0); }} disabled={saving} data-testid="season-edit">{t('Edit season')}</button>
        {approved ? (
          <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)}>{t('Finish')}</button>
        ) : (
          <button type="button" className="g-btn g-btn-accent" onClick={() => void approve()} disabled={saving} data-testid="season-approve">
            {saving ? t('Saving…') : t('Approve the season')}
          </button>
        )}
      </>
    );
  }

  if (confirmClose) {
    footer = (
      <>
        <span className="basis-full md:basis-auto md:me-auto">
          <SheetFooterStatus tone="warn">{t('Leave without saving? What you typed will be lost.')}</SheetFooterStatus>
        </span>
        <button type="button" className="g-btn" onClick={() => setConfirmClose(false)} data-testid="season-close-stay">{t('Stay')}</button>
        <button type="button" className="g-btn" onClick={() => { setConfirmClose(false); onOpenChange(false); }} data-testid="season-close-leave">{t('Leave without saving')}</button>
      </>
    );
  }

  // "My default": the structure of this plan, kept for the next plan of the same distance.
  const defaultKm = ladder ? null : plan.raceDistanceKm ?? raceKm;
  const myDefault = seasonDefaultFor(defaults, defaultKm);
  const runDefault = async (work: () => Promise<SeasonDefault[]>, note: 'saved' | null) => {
    setDefaultBusy(true);
    try {
      setDefaults(await work());
      setDefaultNote(note);
    } catch {
      setDefaultNote('failed');
    } finally {
      setDefaultBusy(false);
    }
  };
  const saveDefault = () => {
    if (defaultKm == null) return;
    // What is saved is what this plan already holds: it is not laid over the plan again.
    appliedFor.current = Math.round(defaultKm * 10) / 10;
    blocksTouched.current = true;
    void runDefault(() => saveSeasonDefault({ distanceKm: defaultKm, blocks: form.blocks, deloadEvery: form.deloadEvery }), 'saved');
  };
  const applyDefault = () => {
    if (!myDefault) return;
    blocksTouched.current = true;
    update({ blocks: applySeasonDefault(form.blocks, myDefault), deloadEvery: myDefault.deloadEvery });
    setDefaultNote('applied');
  };
  const removeDefault = () => {
    if (defaultKm == null) return;
    void runDefault(() => deleteSeasonDefault(defaultKm), null);
  };

  const shownWeek = viewing ?? editing;
  const title = shownWeek ? t('Week {number}', { number: shownWeek.number }) : t('Season plan');
  const description = shownWeek ? weekDates(shownWeek.weekStart) : targetName;
  const viewingProgress = viewing ? progress.get(viewing.weekStart) : undefined;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (next) onOpenChange(true); else requestClose(); }}
      title={title}
      description={description}
      size="xl"
      className="max-w-5xl"
      footer={footer}
      data-testid="season-plan-sheet"
    >
      <span ref={topRef} hidden />
      {viewing && viewingProgress ? (
        ladder ? <LadderWeekDetail week={viewing} progress={viewingProgress} /> : <SeasonWeekDetail plan={plan} week={viewing} progress={viewingProgress} />
      ) : editing ? (
        ladder ? <LadderWeekEditor plan={plan} week={editing} onChange={setEditing} /> : (
          <div className="g-season-split">
            <SeasonWeekEditor plan={plan} week={editing} onChange={setEditing} vdot={context.startingPoint?.vdot} />
            <div className="g-season-preview min-w-0"><SeasonWeekPreview plan={plan} week={editing} onOpenProposal={onOpenProposal} /></div>
          </div>
        )
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <Stepper step={step} />

          {step === 0 ? (
            <div className="g-season-split">
              <div className="flex min-w-0 flex-col gap-4">
                {missing.length ? (
                  <ul className="g-season-warnings" data-testid="season-missing">
                    {missing.map((warning) => {
                      const fix = missingFix(warning.code);
                      return (
                        <li key={warning.code}>
                          <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <span className="min-w-0 flex-[1_1_10rem] break-words">{warningText(warning)}</span>
                            {fix ? <button type="button" className="g-btn g-btn-sm" onClick={fix.run} data-testid={`season-fix-${warning.code}`}>{fix.label}</button> : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <GroupedSection title={ladder || block ? t('The goal') : t('Season race')} note={t('"Other" opens a new race for this athlete, right here.')}>
                  <GroupedRow label={t('Target race')} value={ladder ? t('Goal with no race') : targetName} open={openRow === 'race'} onToggle={() => toggleRow('race')}>
                    <ChoiceChips
                      ariaLabel={t('Target race')}
                      options={raceOptions}
                      value={ladder ? NO_RACE : block ? BLOCK : form.raceGoalId}
                      onChange={(raceGoalId) => {
                        if (raceGoalId === OTHER_RACE) onAddRace();
                        else if (raceGoalId === NO_RACE) { setDistanceText(null); toNoRace(); }
                        else if (raceGoalId === BLOCK) { setDistanceText(null); toBlock(); }
                        else {
                          setDistanceText(null);
                          update({ raceGoalId, raceDistanceKm: null, noRaceWeeks: null, blocks: [], goalKind: null, targetDate: null, goalOther: null });
                        }
                      }}
                    />
                  </GroupedRow>
                  {editableRace ? (
                    <div className="g-glist-item">
                      <div className="g-glist-row">
                        <span className="g-glist-label min-w-0 break-words">{t('Wrong day or time?')}</span>
                        <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => onEditRace!(editableRace.goalId)} data-testid="season-edit-goal">
                          {t('Edit the goal')}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {ladder ? <LadderGoalRows form={form} update={update} openRow={openRow} onToggle={toggleRow} /> : null}
                  {block ? (
                    <GroupedRow
                      label={t('Block length')}
                      value={t('{count} weeks long', { count: form.noRaceWeeks ?? 0 })}
                      open={openRow === 'block-weeks'}
                      onToggle={() => toggleRow('block-weeks')}
                      data-testid="season-block-weeks"
                    >
                      <ChoiceChips
                        ariaLabel={t('Block length')}
                        options={blockWeekOptions}
                        value={String(form.noRaceWeeks ?? '')}
                        onChange={(value) => update({ noRaceWeeks: Number(value), blocks: [] })}
                      />
                    </GroupedRow>
                  ) : null}
                  {targetRace?.distanceOpen || block ? (
                    <GroupedRow
                      label={block ? t('Sessions for the distance') : t('Season race distance')}
                      value={raceKm != null ? `${shownKm(raceKm)} ${t('km')}` : t('Not set')}
                      open={openRow === 'distance'}
                      onToggle={() => toggleRow('distance')}
                    >
                      <ChoiceChips
                        ariaLabel={t('Season race distance')}
                        options={distanceOptions}
                        value={typedDistance ? OTHER_DISTANCE : String(raceKm ?? '')}
                        onChange={(value) => {
                          if (value === OTHER_DISTANCE) {
                            setDistanceText(raceKm != null ? String(raceKm) : '');
                            return;
                          }
                          setDistanceText(null);
                          setRaceKm(Number(value), raceKm);
                        }}
                      />
                    </GroupedRow>
                  ) : null}
                  {(targetRace?.distanceOpen || block) && typedDistance ? (
                    <GroupedInputRow
                      label={t('Distance in km')}
                      value={distanceText ?? String(raceKm ?? '')}
                      inputMode="decimal"
                      unit={t('km')}
                      onChange={(value) => { setDistanceText(value); update({ raceDistanceKm: parseKm(value) }); }}
                      onFocus={() => { kmBeforeTyping.current = raceKm; }}
                      onBlur={() => setRaceKm(raceKm, kmBeforeTyping.current)}
                    />
                  ) : null}
                  <div className="g-glist-item">
                    <div className="g-glist-row">
                      <span className="g-glist-label">{t('Opening week')}</span>
                      <span className="g-glist-value inline-flex items-center gap-2">
                        <button type="button" className="g-icon-btn" aria-label={t('Earlier week')} onClick={() => update({ startWeek: shiftWeek(form.startWeek, -1) })}>
                          <ChevronRight aria-hidden="true" className="h-4 w-4" />
                        </button>
                        <span className="g-num whitespace-nowrap">{formatMonthDay(form.startWeek)}</span>
                        <button type="button" className="g-icon-btn" aria-label={t('Later week')} onClick={() => update({ startWeek: shiftWeek(form.startWeek, 1) })}>
                          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </span>
                    </div>
                  </div>
                  {ladder ? null : <div className="g-glist-item">
                    <div className="g-glist-row">
                      <span className="g-glist-label">{t('Prep races')}</span>
                      <span className="g-glist-value">
                        {prepRaces.length ? prepRaces.map(raceChipLabel).join(', ') : <span className="g-glist-empty">{t('None')}</span>}
                      </span>
                    </div>
                  </div>}
                </GroupedSection>

                {ladder ? (
                  <LadderStartSection form={form} update={update} openRow={openRow} onToggle={toggleRow} />
                ) : context.startingPoint.enough === false ? (
                  <GroupedSection title={t('Starting point')} note={t('Under 3 weeks of runs, so the coach sets the starting point.')} data-testid="season-starting-typed">
                    <GroupedInputRow label={t('Weekly volume')} inputMode="decimal" unit={t('km')} value={startWeekly} placeholder={kmText(context.startingPoint.weeklyKm)} onChange={(value) => { setStartWeekly(value); update({ startingWeeklyKm: parseKm(value) }); }} data-testid="season-starting-weekly" />
                    <GroupedInputRow label={t('Longest run')} inputMode="decimal" unit={t('km')} value={startLongest} placeholder={kmText(context.startingPoint.longestKm)} onChange={(value) => { setStartLongest(value); update({ startingLongestKm: parseKm(value) }); }} />
                    {context.startingPoint.vdot != null ? <div className="p-3"><KeyValueRow label="VDOT" value={<bdi dir="ltr">{context.startingPoint.vdot}</bdi>} /></div> : null}
                  </GroupedSection>
                ) : (
                  <GroupedSection title={t('Starting point · from the runs')}>
                    <div className="flex min-w-0 flex-col gap-2 p-3">
                      <KeyValueRow label={t('Weekly volume')} value={context.startingPoint.weeklyKm != null ? <bdi dir="ltr">{context.startingPoint.weeklyKm}</bdi> : '—'} hint={context.startingPoint.weeklyKm != null ? t('km') : undefined} />
                      <KeyValueRow label={t('Longest run')} value={context.startingPoint.longestKm != null ? <bdi dir="ltr">{context.startingPoint.longestKm}</bdi> : '—'} hint={context.startingPoint.longestKm != null ? t('km') : undefined} />
                      <KeyValueRow label="VDOT" value={context.startingPoint.vdot != null ? <bdi dir="ltr">{context.startingPoint.vdot}</bdi> : '—'} />
                    </div>
                  </GroupedSection>
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-4">
                <SeasonArc plan={plan} />
                {ladder ? <LadderStructure plan={plan} form={form} update={update} /> : <GroupedSection title={t('The structure')} note={t('0 means no lighter weeks.')}>
                  <div className="g-glist-item">
                    <div className="g-glist-row">
                      <span className="g-glist-label">{t('Build weeks')}</span>
                      <span className="g-glist-value g-num"><bdi dir="ltr">{plan.blocks.find((block) => block.phase === 'build')?.weeks ?? 0}</bdi></span>
                    </div>
                  </div>
                  <GroupedInputRow label={t('Specific weeks')} inputMode="numeric" value={String(blockByPhase('specific')?.weeks ?? 0)} onChange={(value) => setBlockWeeks('specific', value)} data-testid="season-specific-weeks" />
                  <GroupedInputRow label={t('Taper weeks')} inputMode="numeric" value={String(blockByPhase('taper')?.weeks ?? 0)} onChange={(value) => setBlockWeeks('taper', value)} />
                  <GroupedInputRow label={t('Lighter week every')} inputMode="numeric" unit={t('weeks')} value={String(form.deloadEvery)} onChange={(value) => { const every = Number(value); if (Number.isInteger(every) && every >= 0 && every <= 8) update({ deloadEvery: every }); }} />
                  <GroupedInputRow label={t('Peak weekly volume')} data-testid="season-peak-km" error={missing.some((warning) => warning.code === 'no_weekly_target') ? t('Missing. Without a peak volume the weeks stay without numbers.') : undefined} note={t('The peak of this plan only. It starts from the weekly target of the athlete, which does not change from here.')} inputMode="decimal" unit={t('km')} value={peakKm} onChange={(value) => { setPeakKm(value); update({ peakWeeklyKm: parseKm(value) }); }} />
                  <GroupedRow
                    label={t('Weekly goal follows the plan')}
                    value={form.targetFollowsPlan ? t('Yes') : t('No')}
                    note={form.targetFollowsPlan
                      ? t('Once the season is approved, the weekly goal of each week is that week\'s volume here: on the board, in the weekly targets and on the athlete\'s Home. A goal you type for one week still wins for that week.')
                      : t('The weekly goal stays what is set in the weekly targets.')}
                    open={openRow === 'target-follows'}
                    onToggle={() => toggleRow('target-follows')}
                    data-testid="season-target-follows"
                  >
                    <ChoiceChips
                      ariaLabel={t('Weekly goal follows the plan')}
                      options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }]}
                      value={form.targetFollowsPlan ? 'yes' : 'no'}
                      onChange={(value) => update({ targetFollowsPlan: value === 'yes' })}
                    />
                  </GroupedRow>
                  <GroupedInputRow label={t('Peak long run')} inputMode="decimal" unit={t('km')} placeholder={plan.computedPeakLongKm != null ? String(plan.computedPeakLongKm) : undefined} value={peakLong} onChange={(value) => { setPeakLong(value); update({ peakLongKm: parseKm(value) }); }} />
                </GroupedSection>}
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="flex min-w-0 flex-col gap-3">
              <div className="g-season-blocks">
                {plan.blocks.filter((block) => block.weeks > 0).map((shown) => {
                  const block = blockByPhase(shown.phase) ?? shown;
                  if (ladder) {
                    // The ladder's blocks come from the server: a block the form does not hold yet is added on change.
                    const change = (next: SeasonBlock) => update({ blocks: [...(form.blocks.length ? form.blocks : plan.blocks).filter((item) => item.phase !== next.phase), next] });
                    return <LadderBlockRows key={block.phase} block={{ ...block, weeks: shown.weeks }} openRow={openRow} onToggle={toggleRow} onChange={change} />;
                  }
                  return <BlockRows key={block.phase} block={{ ...block, weeks: shown.weeks }} plan={plan} raceKm={plan.raceDistanceKm} vdot={context.startingPoint?.vdot} isDesktop={isDesktop} openRow={openRow} onToggle={toggleRow} onChange={setBlock} />;
                })}
              </div>
              {ladder
                ? <p className="g-small g-muted m-0">{t('A rest day between every two sessions. Four sessions only after 3 clean weeks.')}</p>
                : (
                  <>
                    <p className="g-small g-muted m-0">{t('In a race week the race takes the place of the key session.')}</p>
                    <p className="g-small g-muted m-0" data-testid="season-letters">{t('T is threshold pace (tempo). M is marathon pace.')}</p>
                    {defaultKm != null && defaults ? (
                      <div className="flex min-w-0 flex-col gap-2 border-t border-g-hair pt-3" data-testid="season-default">
                        <span className="g-label">{t('My default')}</span>
                        {defaultNote === 'applied' ? <p className="g-small m-0" role="status" data-testid="season-default-applied">{t('This plan started from your default for {km} km.', { km: shownKm(defaultKm) })}</p> : null}
                        {defaultNote === 'saved' ? <p className="g-small m-0" role="status" data-testid="season-default-saved">{t("Saved. A new plan for {km} km starts from this structure. The numbers stay each athlete's own.", { km: shownKm(defaultKm) })}</p> : null}
                        {defaultNote === 'failed' ? <p className="g-small m-0 text-missed" role="alert">{t('Could not save the default. Try again.')}</p> : null}
                        {myDefault && defaultNote == null ? <p className="g-small g-muted m-0">{t('You have a default for {km} km.', { km: shownKm(defaultKm) })}</p> : null}
                        <div className="flex min-w-0 flex-wrap gap-2">
                          <button type="button" className="g-btn g-btn-sm" onClick={saveDefault} disabled={defaultBusy} data-testid="season-default-save">{t('Save as my default for {km} km', { km: shownKm(defaultKm) })}</button>
                          {myDefault ? (
                            <>
                              <button type="button" className="g-btn g-btn-sm" onClick={applyDefault} disabled={defaultBusy} data-testid="season-default-apply">{t('Apply it here')}</button>
                              <button type="button" className="g-btn g-btn-sm" onClick={removeDefault} disabled={defaultBusy} data-testid="season-default-delete">{t('Delete my default')}</button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="flex min-w-0 flex-col gap-3">
              <SeasonArc plan={plan} progress={context.progress} />
              {warnings.length ? (
                <ul className="g-season-warnings" data-testid="season-warnings">
                  {warnings.map((warning, index) => <li key={index}>{warningText(warning)}</li>)}
                </ul>
              ) : null}
              {isDesktop ? (
                ladder ? <LadderWeeksTable plan={plan} progress={progress} onOpen={openWeek} /> : <WeeksTable plan={plan} progress={progress} onOpen={openWeek} />
              ) : (
                ladder ? (
                  <div className="flex min-w-0 flex-col gap-2">
                    {plan.weeks.map((week) => <LadderWeekListRow key={week.weekStart} week={week} done={progress.get(week.weekStart)} onOpen={() => openWeek(week)} />)}
                  </div>
                ) : <WeeksList plan={plan} progress={progress} onOpen={openWeek} />
              )}
              <p className="g-small g-muted m-0 inline-flex items-center gap-1.5">
                <Flag aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                {ladder ? <>{goalKindLabel(plan.goalKind, plan.raceName)} · {formatMonthDay(plan.raceDate)}</> : plan.noRace ? blockText(plan) : <>{plan.raceName} · {formatMonthDay(plan.raceDate)}</>}
              </p>
              {ladder ? null : <p className="g-small g-muted m-0">{t('T is threshold pace (tempo). M is marathon pace.')}</p>}
              <p className="g-small g-muted m-0">{t('Nothing here reaches the athlete. The workouts are approved and sent one week at a time, in the proposed week, so each week fits what was run before it.')}</p>
              {saved ? (
                confirmDelete ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="g-small">{t('Is it right to delete this season?')}</span>
                    <button type="button" className="g-btn" onClick={() => setConfirmDelete(false)} disabled={saving}>{t('Cancel')}</button>
                    <button type="button" className="g-btn" onClick={() => void remove()} disabled={saving} data-testid="season-delete-confirm">{t('Delete')}</button>
                  </div>
                ) : (
                  <button type="button" className="g-btn self-start" onClick={() => setConfirmDelete(true)} data-testid="season-delete">{t('Delete season')}</button>
                )
              ) : null}
            </div>
          ) : null}

          {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}
          {previewLost && step !== 2 ? (
            <p className="g-small g-muted m-0 flex min-w-0 flex-wrap items-center gap-2" role="status" data-testid="season-preview-lost">
              {t('Could not refresh the numbers')}
              <button type="button" className="g-btn" onClick={() => setPreviewTry((count) => count + 1)}>{t('Try again')}</button>
            </p>
          ) : null}
        </div>
      )}
      {editing && error ? <p className="g-small mt-3 text-missed" role="alert">{error}</p> : null}
    </BottomSheet>
  );
}
