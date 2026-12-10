import { useMemo, useState } from 'react';
import { Check, Copy, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { ChoiceChips, GlassEmptyState, GroupedSection } from '../../glass';
import { DurationField } from '../../DurationField';
import {
  GEL_INTERVAL_MINUTES,
  buildRacePlan,
  formatClock,
  formatKm,
  formatPaceClock,
  noteText,
  parseClock,
  parseDistanceKm,
  type PlanStrategy,
  type RacePlan,
} from '../../../utils/raceCalculator.ts';
import { groupPlanRows, runnerPlanToText, type PlanGroup } from '../../../utils/raceGroup';
import { goalPaceHint } from '../../../utils/editSheets.ts';
import { Num, distanceLabel, targetKm, type DistanceChoice, type TargetKey } from './shared';
import {
  MAX_RACE_SEGMENTS,
  addSegment,
  canAddSegment,
  cumulativeSeconds,
  describeGoalGap,
  formatPace,
  removeSegment,
  segmentRanges,
  type RaceSegment,
} from '../../coach-board/race-plan.ts';
import { parsePaceInput } from '../../coach-board/week-autofill.ts';
import { parseKmInput } from '../../coach-board/week-autofill-view.ts';

const DISTANCES: TargetKey[] = ['5k', '10k', 'half', 'marathon'];

/** Free race plan (2026-11-03): distance + goal time + strategy, for anyone. No athletes, no prediction. */
export function RacePlanFree() {
  const [choice, setChoice] = useState<DistanceChoice>('half');
  const [customKm, setCustomKm] = useState('');
  const [goalText, setGoalText] = useState('');
  const [strategy, setStrategy] = useState<PlanStrategy>('negative');
  const [negative, setNegative] = useState(4);
  const [firstHalfText, setFirstHalfText] = useState('');
  const [fuelling, setFuelling] = useState(true);

  const distanceKm = choice === 'custom' ? parseDistanceKm(customKm) : targetKm(choice);
  const distanceText = choice === 'custom' ? `${formatKm(distanceKm ?? 0)} ${t('km')}` : distanceLabel(choice);
  const goalSeconds = parseClock(goalText);
  const firstHalf = parseClock(firstHalfText);

  const built = useMemo(() => {
    if (!distanceKm || !goalSeconds) return { plan: null, groups: [] as PlanGroup[], error: '' };
    const plan = buildRacePlan({
      distanceKm,
      goalSeconds,
      strategy,
      negativeSplitSecPerKm: negative,
      firstHalfSeconds: firstHalf ?? undefined,
      fuelling,
      segmentKm: 1,
    });
    if (!plan.ok) {
      const error = plan.error === 'split'
        ? t('That negative split is too large for this goal time.')
        : plan.error === 'first_half' ? t('Enter a first-half time that is shorter than the goal time.') : '';
      return { plan: null, groups: [] as PlanGroup[], error };
    }
    return { plan, groups: groupPlanRows(plan.rows, 5), error: '' };
  }, [distanceKm, goalSeconds, strategy, negative, firstHalf, fuelling]);

  return (
    <div className="g-rplan grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-4">
        <GroupedSection title={t('The race')}>
          <div className="g-glist-item">
            <div className="g-rplan-pad">
              <span className="g-glist-label">{t('Race distance')}</span>
              <ChoiceChips
                ariaLabel={t('Race distance')}
                value={choice}
                onChange={setChoice}
                options={[
                  ...DISTANCES.map((key) => ({ value: key as DistanceChoice, label: distanceLabel(key) })),
                  { value: 'custom' as DistanceChoice, label: t('Other distance') },
                ]}
              />
              {choice === 'custom' ? (
                <label className="g-small g-sub flex flex-wrap items-center gap-2">
                  {t('Distance in km')}
                  <input className="g-glist-input" dir="ltr" inputMode="decimal" placeholder="12" value={customKm} onChange={(event) => setCustomKm(event.target.value)} />
                </label>
              ) : null}
            </div>
          </div>
          <div className="g-glist-item">
            <div className="g-rplan-pad">
              <DurationField label={t('Goal time')} value={goalText} onChange={setGoalText} placeholder={choice === '5k' || choice === '10k' ? '45:00' : '1:45:00'} note={goalPaceHint(distanceKm ? String(distanceKm) : '', goalText)} />
            </div>
          </div>
        </GroupedSection>

        <GroupedSection title={t('Strategy')}>
          <div className="g-glist-item">
            <div className="g-rplan-pad">
              <ChoiceChips
                variant="cards"
                ariaLabel={t('Pacing strategy')}
                value={strategy}
                onChange={setStrategy}
                options={[
                  { value: 'even', label: t('Even'), hint: t('Same pace all the way') },
                  { value: 'negative', label: t('Negative split'), hint: t('Second half faster') },
                  { value: 'custom', label: t('Custom'), hint: t('You set the first half') },
                ]}
              />
            </div>
          </div>
          {strategy === 'negative' ? (
            <div className="g-glist-item">
              <div className="g-glist-row g-glist-row-input">
                <span className="g-glist-label">{t('Second half faster by')}</span>
                <span className="g-rplan-step" role="group" aria-label={t('Second half faster by')}>
                  <button type="button" aria-label={t('Less')} onClick={() => setNegative((value) => Math.max(1, value - 1))}><Minus aria-hidden="true" className="h-4 w-4" /></button>
                  <span className="g-num" dir="ltr" aria-live="polite">{negative}</span>
                  <button type="button" aria-label={t('More')} onClick={() => setNegative((value) => Math.min(30, value + 1))}><Plus aria-hidden="true" className="h-4 w-4" /></button>
                  <span className="g-glist-unit">{t('s/km')}</span>
                </span>
              </div>
            </div>
          ) : null}
          {strategy === 'custom' ? (
            <div className="g-glist-item">
              <div className="g-rplan-pad">
                <DurationField label={t('First half time')} value={firstHalfText} onChange={setFirstHalfText} placeholder="52:30" />
              </div>
            </div>
          ) : null}
          {(distanceKm ?? 0) >= 21 ? (
            <div className="g-glist-item">
              <button type="button" role="switch" aria-checked={fuelling} className="g-glist-row" onClick={() => setFuelling((value) => !value)}>
                <span className="g-glist-label">{t('Gel notes every {minutes}m', { minutes: GEL_INTERVAL_MINUTES })}</span>
                <span aria-hidden="true" className={`g-toggle${fuelling ? ' is-on' : ''}`} />
              </button>
            </div>
          ) : null}
        </GroupedSection>
      </div>

      <section className="flex min-w-0 flex-col gap-5" aria-labelledby="race-plan-title">
        <h2 className="sr-only" id="race-plan-title">{t('Race plan')} · {distanceText}</h2>
        {built.error ? <p className="g-small text-missed m-0" role="alert">{built.error}</p> : null}
        {built.plan ? (
          <>
            <PlanHero plan={built.plan} distanceText={distanceText} />
            <PlanSplits key={String(distanceKm)} plan={built.plan} groups={built.groups} distanceText={distanceText} />
          </>
        ) : built.error ? null : (
          <div className="g-milky p-5">
            <GlassEmptyState variant="none" title={t('Enter a goal time')} description={t('Pick a distance and a goal time to see the plan in splits you can change.')} />
          </div>
        )}
      </section>
    </div>
  );
}

function PlanHero({ plan, distanceText }: { plan: RacePlan; distanceText: string }) {
  const firstShare = plan.firstHalfSeconds / plan.goalSeconds;
  return (
    <div className="g-milky g-rplan-hero">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="g-glist-title p-0">{t('Goal')} · {distanceText}</span>
          <Num className="g-rplan-goal">{formatClock(plan.goalSeconds)}</Num>
        </div>
        <div className="flex min-w-0 flex-col items-end gap-1">
          <span className="g-glist-title p-0">{t('Average pace')}</span>
          <span className="g-rplan-pace"><Num>{formatPaceClock(plan.averagePace)}</Num> <span className="g-small g-muted">{t('/km')}</span></span>
        </div>
      </div>

      <div className="g-rplan-halves" aria-label={t('Halves')}>
        <div className="g-rplan-half" style={{ flexGrow: firstShare }}>
          <span className="g-small g-muted">{t('First half')}</span>
          <Num className="g-rplan-half-time">{formatClock(plan.firstHalfSeconds)}</Num>
          <span className="g-small g-sub"><Num>{formatPaceClock(plan.firstHalfPace)}</Num> {t('/km')}</span>
        </div>
        <div className="g-rplan-half is-second" style={{ flexGrow: 1 - firstShare }}>
          <span className="g-small g-muted">{t('Second half')}</span>
          <Num className="g-rplan-half-time">{formatClock(plan.secondHalfSeconds)}</Num>
          <span className="g-small g-sub"><Num>{formatPaceClock(plan.secondHalfPace)}</Num> {t('/km')}</span>
        </div>
      </div>

      <span className="g-small g-muted">
        {t('Keep each kilometre within ±{seconds}s of its pace', { seconds: String(plan.bandSeconds) })}
      </span>
    </div>
  );
}

type Row = { km: string; pace: string };

const toRows = (segments: readonly RaceSegment[]): Row[] => segments.map((item) => ({ km: formatKm(item.distanceKm), pace: formatPace(item.paceSeconds) }));

function parseRows(rows: readonly Row[]): RaceSegment[] | null {
  const segments: RaceSegment[] = [];
  for (const row of rows) {
    const km = parseKmInput(row.km, 43);
    const pace = parsePaceInput(row.pace);
    if (km == null || km < 0.1 || pace == null) return null;
    segments.push({ distanceKm: Math.round(km * 1000) / 1000, paceSeconds: pace });
  }
  return segments.length > 0 ? segments : null;
}

/** The strategy's 5 km blocks as the starting splits. */
function autoSegments(groups: readonly PlanGroup[]): RaceSegment[] {
  return groups.map((group) => ({ distanceKm: Math.round((group.endKm - group.startKm) * 1000) / 1000, paceSeconds: Math.round(group.paceSecondsPerKm) }));
}

/**
 * The splits of the plan (2026-11-03): the strategy's 5 km blocks until the runner changes one. Any number of splits
 * (up to the race-day limit): "Add segment" halves the finish, ✕ joins a split into its neighbour, km and pace are typed.
 */
function PlanSplits({ plan, groups, distanceText }: { plan: RacePlan; groups: PlanGroup[]; distanceText: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const manual = rows != null;
  const shown = rows ?? toRows(autoSegments(groups));
  const segments = rows ? parseRows(rows) : autoSegments(groups);
  // Until a change the times are the strategy's own (not the rounded paces), so the finish is the goal.
  const cumulative = rows ? (segments ? cumulativeSeconds(segments) : []) : groups.map((group) => group.cumulativeSeconds);
  const total = cumulative[cumulative.length - 1];
  const diff = manual && segments && total != null ? Math.round(total - plan.goalSeconds) : null;
  const ranges = segments ? segmentRanges(segments) : shown.map((_, index) => String(index + 1));
  const notesOf = (index: number) =>
    manual ? '' : (groups[index]?.rows ?? []).flatMap((row) => row.notes).filter((note) => note.kind !== 'start').map(noteText).join(' · ');

  const edit = (index: number, patch: Partial<Row>) => setRows(shown.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const add = () => {
    if (segments && canAddSegment(segments)) setRows(toRows(addSegment(segments)));
  };
  const remove = (index: number) => {
    const parsed = parseRows(shown);
    setRows(parsed ? toRows(removeSegment(parsed, index)) : shown.filter((_, at) => at !== index));
  };

  let endKm = 0;
  const textGroups: PlanGroup[] = (segments ?? []).map((segment, index) => {
    const startKm = endKm;
    endKm += segment.distanceKm;
    return {
      startKm,
      endKm,
      segmentSeconds: segment.distanceKm * segment.paceSeconds,
      paceSecondsPerKm: manual ? segment.paceSeconds : groups[index]?.paceSecondsPerKm ?? segment.paceSeconds,
      cumulativeSeconds: cumulative[index] ?? 0,
      rows: manual ? [] : groups[index]?.rows ?? [],
    };
  });

  return (
    <>
      <GroupedSection title={t('Race splits')} note={t('Change the km or the pace of any split, add or remove splits.')}>
        <div className="g-glist-item">
          <div className="g-rplan-split g-rplan-split-head" aria-hidden="true">
            <span>{t('Distance')}</span><span>{t('Km')}</span><span>{t('Pace')}</span><span>{t('Cumulative')}</span><span />
          </div>
        </div>
        {shown.map((row, index) => {
          const label = ranges[index] ?? String(index + 1);
          const notes = notesOf(index);
          return (
            <div key={index} className="g-glist-item">
              <div className="g-rplan-split" data-testid="free-plan-split">
                <span className="min-w-0">
                  <Num>{label}</Num>
                  {notes ? <span className="g-rplan-note">{notes}</span> : null}
                </span>
                <input className="g-rplan-cell" dir="ltr" inputMode="decimal" value={row.km} onChange={(event) => edit(index, { km: event.target.value })} aria-label={t('{segment} distance (km)', { segment: label })} />
                <input className="g-rplan-cell" dir="ltr" inputMode="numeric" value={row.pace} onChange={(event) => edit(index, { pace: event.target.value })} aria-label={t('{segment} pace per km', { segment: label })} />
                <Num>{cumulative[index] != null ? formatClock(cumulative[index]) : '—'}</Num>
                {shown.length > 1 ? (
                  <button type="button" className="g-rplan-remove" onClick={() => remove(index)} aria-label={t('Remove {segment}', { segment: label })}>
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                ) : <span aria-hidden="true" />}
              </div>
            </div>
          );
        })}
        <div className="g-glist-item">
          <div className="g-rplan-foot">
            <button
              type="button"
              className="g-btn g-btn-sm"
              onClick={add}
              disabled={!segments || !canAddSegment(segments)}
              title={shown.length >= MAX_RACE_SEGMENTS ? t('Up to {count} segments', { count: MAX_RACE_SEGMENTS }) : undefined}
              data-testid="free-plan-add"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('Add segment')}
            </button>
            {!manual ? null : !segments ? (
              <span className="g-small text-missed" role="alert">{t('Every segment needs a distance (at least 0.1 km) and a pace such as 4:25')}</span>
            ) : diff != null && Math.abs(diff) <= 1 ? (
              <span className="g-small font-semibold text-actual">{t('Meets the goal')}</span>
            ) : diff != null ? (
              <span className="g-small font-semibold text-partial">{describeGoalGap(diff)}</span>
            ) : null}
          </div>
        </div>
        {manual ? (
          <div className="g-glist-item">
            <button type="button" className="g-glist-row" onClick={() => setRows(null)}>
              <span className="g-glist-label inline-flex items-center gap-2"><RotateCcw aria-hidden="true" className="h-4 w-4" />{t('Re-plan from the goal')}</span>
            </button>
          </div>
        ) : null}
      </GroupedSection>
      <CopyPlan plan={plan} groups={textGroups} distanceText={distanceText} />
    </>
  );
}

function CopyPlan({ plan, groups, distanceText }: { plan: RacePlan; groups: PlanGroup[]; distanceText: string }) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(runnerPlanToText(t('Race plan'), distanceText, plan, groups));
      setCopied('done');
    } catch {
      setCopied('failed');
    }
    window.setTimeout(() => setCopied('idle'), 2500);
  };
  return (
    <div className="flex min-w-0 flex-col items-stretch gap-2">
      <button type="button" className="g-btn w-full justify-center" onClick={() => void copy()}>
        {copied === 'done' ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
        {t('Copy plan for WhatsApp')}
      </button>
      <span className="g-small g-muted text-center" role="status">
        {copied === 'done' ? t('Copied.') : copied === 'failed' ? t('Copy failed. Select the table and copy it manually.') : ''}
      </span>
    </div>
  );
}
