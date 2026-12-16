import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import type { TrainingLoadResponseDto, WeeklyRunningTargetDto } from '../../../api/contracts';
import type { AthleteWeeklySummaryResponse } from '../../../api/planning-contracts';
import { getCoachAthleteWeeklySummary } from '../../../api/coach';
import { t } from '../../../i18n/i18n.ts';
import { getWeekStart } from '../../../utils/coachGlass';
import { ADHERENCE_HINT, ADHERENCE_LABEL, EXECUTION_HINT, EXECUTION_LABEL, buildPlanScores } from '../../../utils/planScores';
import { FitnessCard, type FitnessLoad } from '../../fitness/FitnessCard';
import { GlassCard, Ring, SegmentedControl } from '../../glass';
import { TrainingLoadCard, type Loadable } from '../CoachAthleteInsights';
import { WeekNavigator } from '../WeekNavigator';
import { buildCoachTrends, firstRunDay, inWindow, longestCoveredPeriod, periodCovered, type CoachPeriod, type CoachRun, type CoachWindow } from '../../../utils/coachTrends';
import type { ProgressPlan } from '../../../utils/progressPeriods';
import { addDaysToKey } from '../../../utils/weeklySummary';
import { FoldedCard, MissedQualitySheet, NotEnoughData, PeriodSelector, TrendsCumulative, TrendsHero, TrendsSignals, TrendsVolume } from './AthleteTrendsCards';
import type { WorkoutComparisonMainSetDto } from '../../../api/contracts';
import { fetchRunMainParts } from '../../../api/runcompare';
import {
  ALL_PROGRESS_KINDS,
  buildProgressRows,
  buildProgressVerdict,
  groupProgressWeeks,
  mainPartCandidates,
  paceSeriesByWeek,
  type ProgressFilter,
  type ProgressRow,
} from '../../../utils/athleteProgress';
import { MainPaceCard, ProgressRunsTable, ProgressVerdictCard } from './AthleteProgressCards';
import { DurabilityTrendCard } from '../../durability/DurabilityTrendCard';

/** The period shown first: 3 months, the span where a pace trend shows (shorter when the history is shorter). */
export const PERFORMANCE_DEFAULT_PERIOD: CoachPeriod = '3';

const NO_PARTS: ReadonlyMap<string, WorkoutComparisonMainSetDto> = new Map();
type MainParts = { email: string; items: ReadonlyMap<string, WorkoutComparisonMainSetDto> };

/** Main parts of the planned runs in the window, asked once per run and kept while the panel is open. */
function useMainParts(athleteEmail: string | undefined, ids: string[]): { parts: ReadonlyMap<string, WorkoutComparisonMainSetDto>; loading: boolean } {
  const [state, setState] = useState<MainParts>({ email: '', items: new Map() });
  const [pending, setPending] = useState(0);
  const asked = useRef<{ email: string; ids: Set<string> }>({ email: '', ids: new Set() });
  const key = ids.join(',');
  useEffect(() => {
    if (!athleteEmail) return;
    if (asked.current.email !== athleteEmail) asked.current = { email: athleteEmail, ids: new Set() };
    const missing = ids.filter((id) => !asked.current.ids.has(id)).slice(0, 200);
    if (missing.length === 0) return;
    missing.forEach((id) => asked.current.ids.add(id));
    setPending((count) => count + 1);
    fetchRunMainParts(athleteEmail, missing)
      .then((response) => {
        setState((prev) => {
          const items = new Map(prev.email === athleteEmail ? prev.items : []);
          for (const item of response.items ?? []) if (item?.activityId && item.mainSet) items.set(item.activityId, item.mainSet);
          return { email: athleteEmail, items };
        });
      })
      .catch(() => undefined)
      .finally(() => setPending((count) => Math.max(0, count - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athleteEmail, key]);
  return { parts: state.email === athleteEmail ? state.items : NO_PARTS, loading: pending > 0 };
}

/** Whole kilometres, or one decimal at most ("45", "45.3"). */
export function formatWholeOrTenth(km: number): string {
  const rounded = Math.round(km * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** "45 ק"מ": the unit never wraps away from the number. */
function Km({ value }: { value: number }) {
  return <span className="whitespace-nowrap g-num">{formatWholeOrTenth(value)} {t('km')}</span>;
}

type Props = {
  athleteId: string;
  /** Changes when a target is saved or a run is linked: the chart and the week reload. */
  weekReloadKey: number;
  todayIso: string;
  /** The current week, loaded by the screen (the side column uses it too). */
  currentWeek: Loadable<AthleteWeeklySummaryResponse>;
  /** The current week's running target (null until loaded). */
  weeklyTarget: WeeklyRunningTargetDto | null;
  /** Saves the target in kilometres; resolves with an error line, or '' when it was saved. */
  onSaveTarget: (km: number) => Promise<string>;
  trainingLoad: Loadable<TrainingLoadResponseDto>;
  fitness: FitnessLoad;
  onFitnessRetry: () => void;
  /** The athlete's runs and planned workouts, loaded by the screen; every card is built from them. */
  runs: ReadonlyArray<CoachRun>;
  plans: ReadonlyArray<ProgressPlan>;
  workoutsLoading?: boolean;
  /** Max heart rate for the "easy runs too fast" signal (no signal without it). */
  maxHr?: number | null;
  /** The period shown first (4 months by default). */
  initialPeriod?: CoachPeriod;
  /** "To all the workouts" in the list of quality workouts not done. */
  onOpenWorkouts?: () => void;
  /** The athlete's email: the runs table asks the server for each run's main part with it. */
  athleteEmail?: string;
  /** A row of the runs table opens the run. */
  onOpenRun?: (run: ProgressRow) => void;
  /** A row of the durability card opens the run. */
  onOpenActivity?: (activityId: string) => void;
};

type ShownWeek = { status: 'loading' } | { status: 'ready'; data: AthleteWeeklySummaryResponse } | { status: 'unavailable' };

/** "This week": range + navigation, the ring, and three tiles (target with an inline edit, workouts done, on target). */
function WeekCard({ athleteId, todayIso, currentWeek, weeklyTarget, onSaveTarget, reloadKey, weekStart, onWeekChange: setWeekStart }: Pick<Props, 'athleteId' | 'todayIso' | 'currentWeek' | 'weeklyTarget' | 'onSaveTarget'> & { reloadKey: number; weekStart: string; onWeekChange: (weekStart: string) => void }) {
  const currentWeekStart = getWeekStart(todayIso);
  const [other, setOther] = useState<ShownWeek>({ status: 'loading' });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isCurrent = weekStart === currentWeekStart;

  useEffect(() => {
    if (isCurrent) return;
    let cancelled = false;
    setOther({ status: 'loading' });
    getCoachAthleteWeeklySummary(athleteId, weekStart)
      .then((data) => { if (!cancelled) setOther({ status: 'ready', data }); })
      .catch(() => { if (!cancelled) setOther({ status: 'unavailable' }); });
    return () => { cancelled = true; };
  }, [athleteId, weekStart, isCurrent, reloadKey]);

  const shown: ShownWeek = isCurrent
    ? currentWeek.status === 'ready' ? { status: 'ready', data: currentWeek.data } : currentWeek.status === 'loading' || currentWeek.status === 'idle' ? { status: 'loading' } : { status: 'unavailable' }
    : other;
  const data = shown.status === 'ready' ? shown.data : null;

  const distance = typeof data?.distanceKm === 'number' ? data.distanceKm : 0;
  const summaryTarget = typeof data?.targetKm === 'number' && data.targetKm > 0 ? data.targetKm : null;
  const target = isCurrent ? (weeklyTarget?.hasTarget && (weeklyTarget.targetKm ?? 0) > 0 ? weeklyTarget.targetKm : summaryTarget) : summaryTarget;
  const scores = buildPlanScores({
    doneCount: data?.doneCount,
    dueCount: data?.dueCount,
    missedCount: data?.missedCount,
    adherenceRate: data?.adherenceRate,
    executionScore: data?.avgComplianceScore,
  });

  const openEdit = () => {
    setDraft(target ? formatWholeOrTenth(target) : '');
    setError('');
    setEditing(true);
  };
  const save = async () => {
    const value = Number(draft);
    if (!Number.isFinite(value) || value <= 0 || value > 300) {
      setError(t('Enter a target greater than 0 and no more than 300 km.'));
      return;
    }
    setSaving(true);
    const result = await onSaveTarget(value);
    setSaving(false);
    if (result) {
      setError(result);
      return;
    }
    setEditing(false);
  };

  return (
    <GlassCard as="section" aria-labelledby="athlete-week-card" className="flex min-w-0 flex-col gap-3" data-testid="athlete-week-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="g-label m-0" id="athlete-week-card">{isCurrent ? t('This week') : t('Week')}</h2>
        <WeekNavigator weekStart={weekStart} currentWeekStart={currentWeekStart} onChange={setWeekStart} label={t('Week')} fill />
      </div>

      {shown.status === 'loading' ? <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p> : null}
      {shown.status === 'unavailable' ? <p className="g-small g-muted m-0">{t('Weekly totals are not available yet.')}</p> : null}

      {data ? (
        <>
          <div className="flex justify-center">
            {target ? (
              <Ring
                value={distance}
                max={target}
                size={132}
                strokeWidth={10}
                label={formatWholeOrTenth(distance)}
                sub={t(distance > target ? 'target {target} km' : 'of {target} km', { target: formatWholeOrTenth(target) })}
                ariaLabel={t('{distance} of {target} kilometres, {percent} percent', { distance: formatWholeOrTenth(distance), target: formatWholeOrTenth(target), percent: Math.round((distance / target) * 100) })}
              />
            ) : (
              <div className="flex flex-col items-center gap-1">
                <span className="g-mid"><Km value={distance} /></span>
                <span className="g-small g-muted">{t('No weekly goal for this week.')}</span>
              </div>
            )}
          </div>

          <div className="grid min-w-0 grid-cols-3 gap-2">
                        <div className="g-tile flex min-w-0 flex-col gap-1 px-3 py-2.5" data-testid="week-target-tile">
              <span className="g-small g-sub flex min-w-0 items-center gap-1">
                {t('Target')}
                {isCurrent && !editing ? (
                  <button type="button" className="-my-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-g-muted hover:text-g-text" aria-label={t('Edit weekly target')} onClick={openEdit} data-testid="week-target-edit">
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
              </span>
              <span className="g-num text-[18px] font-semibold text-g-text">{target ? <Km value={target} /> : <span className="g-muted">{t('Not set')}</span>}</span>
            </div>
            <div className="g-tile flex min-w-0 flex-col gap-1 px-3 py-2.5">
              <span className="g-small g-sub"><span title={t(ADHERENCE_HINT)}>{t(ADHERENCE_LABEL)}</span></span>
              <span className="g-num text-[18px] font-semibold text-g-text">{scores.adherence ? scores.adherence.value : '—'}</span>
            </div>
            <div className="g-tile flex min-w-0 flex-col gap-1 px-3 py-2.5">
              <span className="g-small g-sub"><span title={t(EXECUTION_HINT)}>{t(EXECUTION_LABEL)}</span></span>
              <span className="g-num text-[18px] font-semibold text-g-text">{scores.execution ? scores.execution.value : '—'}</span>
            </div>
          </div>

          {editing ? (
            <form
              className="flex min-w-0 flex-wrap items-end gap-2"
              noValidate
              onSubmit={(event) => { event.preventDefault(); void save(); }}
              data-testid="week-target-form"
            >
              <div className="g-field">
                <label htmlFor="weekly-running-target">{t('Target (km)')}</label>
                <input id="weekly-running-target" type="number" inputMode="decimal" min="0.01" max="300" step="0.1" value={draft} onChange={(event) => setDraft(event.target.value)} className="w-28" autoFocus />
              </div>
              <button type="submit" className="g-btn g-btn-accent" disabled={saving}>{saving ? t('Saving…') : t('Save target')}</button>
              <button type="button" className="g-btn" onClick={() => setEditing(false)} disabled={saving}>{t('Cancel')}</button>
            </form>
          ) : null}
          {error ? <p className="g-small text-missed m-0" role="alert">{error}</p> : null}

          {data.missedCount || data.unplannedRunCount || data.upcomingCount ? (
            <p className="g-small g-muted m-0">
              {[
                data.missedCount ? `${data.missedCount} ${t('missed')}` : '',
                data.upcomingCount ? `${data.upcomingCount} ${t('still to come')}` : '',
                data.unplannedRunCount ? `${data.unplannedRunCount} ${t('Unplanned')}` : '',
              ].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </>
      ) : null}
    </GlassCard>
  );
}

type LoadView = 'load' | 'fitness';

/** Training load and fitness in one card: the same two charts as before, behind a segmented toggle. */
function LoadFitnessCard({ trainingLoad, fitness, onFitnessRetry }: Pick<Props, 'trainingLoad' | 'fitness' | 'onFitnessRetry'>) {
  const [view, setView] = useState<LoadView>('load');
  const options: Array<{ value: LoadView; label: ReactNode }> = [
    { value: 'load', label: t('Load') },
    { value: 'fitness', label: t('Fitness') },
  ];
  return (
    <GlassCard as="section" aria-labelledby="athlete-load-fitness" className="flex min-w-0 flex-col gap-3" data-testid="athlete-load-fitness">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="g-label m-0" id="athlete-load-fitness">{view === 'load' ? t('Training load · TRIMP') : t('Fitness & form')}</h2>
        <SegmentedControl<LoadView> ariaLabel={t('Load and fitness')} value={view} onChange={setView} options={options} />
      </div>
      {view === 'load'
        ? <TrainingLoadCard load={trainingLoad} bare />
        : <FitnessCard load={fitness} audience="athlete" labelId="athlete-fitness" onRetry={onFitnessRetry} bare />}
    </GlassCard>
  );
}

/** Keeps only the weeks / days of the shown period, so the two charts follow the selector too. */
/** Load bars by week: for a single week, the 4 weeks before it give the one bar its context. */
function sliceLoad(load: Loadable<TrainingLoadResponseDto>, window: CoachWindow): Loadable<TrainingLoadResponseDto> {
  const range = window.weeks === 1 ? { ...window, start: addDaysToKey(window.start, -28) } : window;
  return load.status === 'ready' ? { status: 'ready', data: { ...load.data, weeks: inWindow(load.data.weeks, (week) => week.weekStart, range) } } : load;
}

function sliceFitness(fitness: FitnessLoad, window: CoachWindow): FitnessLoad {
  return fitness.status === 'ready' ? { status: 'ready', data: { ...fitness.data, days: inWindow(fitness.data.days, (day) => day.date, window) } } : fitness;
}

/**
 * Coach athlete view, "Performance" tab: one selector (week, 1–4 months) drives every card.
 * Week: the week card, cumulative by day against last week, signals, load, the runs of the week. Months: the
 * verdict on the paces, hero, main-part pace by week, weekly volume, load, then every run by week.
 * Phone: one column, load folded at the bottom. Computer: hero + signals beside volume + cumulative + load.
 */
export function AthletePerformancePanel(props: Props) {
  const { runs, plans, todayIso, maxHr } = props;
  // Until the coach picks a period: 3 months, or the longest period a shorter history fills.
  const [picked, setPicked] = useState<CoachPeriod | null>(props.initialPeriod ?? null);
  const firstDay = useMemo(() => firstRunDay(runs), [runs]);
  const period: CoachPeriod = picked
    ?? (firstDay && !periodCovered(PERFORMANCE_DEFAULT_PERIOD, firstDay, todayIso) ? longestCoveredPeriod(firstDay, todayIso) : PERFORMANCE_DEFAULT_PERIOD);
  const setPeriod = (value: CoachPeriod) => setPicked(value);
  const [weekStart, setWeekStart] = useState(() => getWeekStart(props.todayIso));
  const [missedOpen, setMissedOpen] = useState(false);
  const [loadOpen, setLoadOpen] = useState(false);
  const [filter, setFilter] = useState<ProgressFilter>(ALL_PROGRESS_KINDS);
  const week = period === 'week';
  const trends = useMemo(
    () => buildCoachTrends({ period, runs, plans, today: todayIso, weekStart: week ? weekStart : undefined, maxHr: maxHr ?? undefined }),
    [period, runs, plans, todayIso, week, weekStart, maxHr],
  );
  const trainingLoad = useMemo(() => sliceLoad(props.trainingLoad, trends.window), [props.trainingLoad, trends.window]);
  const fitness = useMemo(() => sliceFitness(props.fitness, trends.window), [props.fitness, trends.window]);
  const loading = Boolean(props.workoutsLoading) && runs.length === 0;
  const covered = loading || periodCovered(period, firstDay, todayIso);

  const candidates = useMemo(() => mainPartCandidates(runs, trends.window.start), [runs, trends.window.start]);
  const { parts, loading: mainLoading } = useMainParts(props.athleteEmail, candidates);
  const rows = useMemo(() => buildProgressRows({ runs, plans, mainParts: parts, window: trends.window }), [runs, plans, parts, trends.window]);
  const progressWeeks = useMemo(() => groupProgressWeeks(rows, trends.window, todayIso), [rows, trends.window, todayIso]);
  const weekStarts = useMemo(() => [...progressWeeks].reverse().map((item) => item.weekStart), [progressWeeks]);
  const paceSeries = useMemo(() => paceSeriesByWeek(rows, trends.window), [rows, trends.window]);
  const verdict = useMemo(() => buildProgressVerdict(rows), [rows]);
  // The durability rows use the same names as the runs table (the plan's title, not the watch's).
  const runTitles = useMemo(() => new Map(rows.filter((row) => row.kind !== 'unplanned' && row.name).map((row) => [row.activityId, row.name] as const)), [rows]);
  const runsTable = (
    <ProgressRunsTable
      weeks={progressWeeks}
      filter={filter}
      onFilter={setFilter}
      onOpenRun={(row) => props.onOpenRun?.(row)}
      mainLoading={mainLoading && parts.size === 0}
    />
  );
  const loadCard = (
    <>
      <div className={loadOpen ? 'min-w-0' : 'hidden min-w-0 lg:block'}>
        <LoadFitnessCard trainingLoad={trainingLoad} fitness={fitness} onFitnessRetry={props.onFitnessRetry} />
      </div>
      {loadOpen ? null : (
        <div className="min-w-0 lg:hidden">
          <FoldedCard title={t('Training load and fitness')} sub={t('TRIMP, fitness and form')} onOpen={() => setLoadOpen(true)} />
        </div>
      )}
    </>
  );

  if (!week) {
    return (
      <div className="g-page-stack flex min-w-0 flex-col" data-testid="athlete-performance" data-period={period}>
        <PeriodSelector value={period} onChange={setPeriod} />
        {loading ? <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p> : null}
        {covered ? null : <NotEnoughData period={period} firstDay={firstDay} longest={longestCoveredPeriod(firstDay, todayIso)} onPick={setPeriod} />}
        {covered ? (
          <>
            <ProgressVerdictCard verdict={verdict} period={period} trends={trends} onOpenQuality={() => setMissedOpen(true)} />
            <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:gap-4">
              <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
                <TrendsHero period={period} trends={trends} onOpenQuality={() => setMissedOpen(true)} />
                <MainPaceCard series={paceSeries} weekStarts={weekStarts} />
              </div>
              <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
                <TrendsVolume trends={trends} />
                {loadCard}
              </div>
            </div>
            <DurabilityTrendCard athleteEmail={props.athleteEmail} titles={runTitles} onOpenRun={props.onOpenActivity} />
            {runsTable}
          </>
        ) : null}
        <MissedQualitySheet period={period} trends={trends} open={missedOpen} onOpenChange={setMissedOpen} onOpenWorkouts={props.onOpenWorkouts} />
      </div>
    );
  }

  return (
    <div className="g-page-stack flex min-w-0 flex-col" data-testid="athlete-performance" data-period={period}>
      <PeriodSelector value={period} onChange={setPeriod} />
      {loading ? <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p> : null}
      {covered ? null : <NotEnoughData period={period} firstDay={firstDay} longest={longestCoveredPeriod(firstDay, todayIso)} onPick={setPeriod} />}
      {covered ? (
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:gap-4">
        <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
          <WeekCard
            athleteId={props.athleteId}
            todayIso={todayIso}
            currentWeek={props.currentWeek}
            weeklyTarget={props.weeklyTarget}
            onSaveTarget={props.onSaveTarget}
            reloadKey={props.weekReloadKey}
            weekStart={weekStart}
            onWeekChange={setWeekStart}
          />
          <div className="hidden min-w-0 lg:block"><TrendsSignals period={period} trends={trends} /></div>
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
          <TrendsCumulative period={period} trends={trends} />
          <div className="min-w-0 lg:hidden"><TrendsSignals period={period} trends={trends} /></div>
          {loadCard}
        </div>
      </div>
      ) : null}
      {covered ? runsTable : null}
      <DurabilityTrendCard athleteEmail={props.athleteEmail} titles={runTitles} onOpenRun={props.onOpenActivity} />
      <MissedQualitySheet period={period} trends={trends} open={missedOpen} onOpenChange={setMissedOpen} onOpenWorkouts={props.onOpenWorkouts} />
    </div>
  );
}
