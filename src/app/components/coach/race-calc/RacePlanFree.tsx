import { useMemo, useState } from 'react';
import { Check, ChevronDown, Copy, Minus, Plus } from 'lucide-react';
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
import { Num, distanceLabel, targetKm, type DistanceChoice, type TargetKey } from './shared';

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
              <DurationField label={t('Goal time')} value={goalText} onChange={setGoalText} placeholder={choice === '5k' || choice === '10k' ? '45:00' : '1:45:00'} />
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
            <PlanSplits groups={built.groups} />
            <CopyPlan plan={built.plan} groups={built.groups} distanceText={distanceText} />
          </>
        ) : built.error ? null : (
          <div className="g-milky p-5">
            <GlassEmptyState variant="none" title={t('Enter a goal time')} description={t('Pick a distance and a goal time to see the plan in blocks of 5 km.')} />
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

      <PaceProfile plan={plan} />

      <span className="g-small g-muted">
        {t('Keep each kilometre within ±{seconds}s of its pace', { seconds: String(plan.bandSeconds) })}
      </span>
    </div>
  );
}

/** One bar per kilometre, km 1 on the right (RTL timeline); a taller bar is a faster kilometre. */
function PaceProfile({ plan }: { plan: RacePlan }) {
  const rows = plan.rows;
  const paces = rows.map((row) => row.paceSecondsPerKm);
  const fastest = Math.min(...paces);
  const slowest = Math.max(...paces);
  const width = 300;
  const height = 40;
  const gap = rows.length > 30 ? 2 : 4;
  const barWidth = (width - gap * (rows.length - 1)) / rows.length;
  const heightOf = (pace: number) => (slowest === fastest ? 0.8 : 0.62 + 0.38 * ((slowest - pace) / (slowest - fastest))) * height;
  return (
    <svg className="g-rplan-profile" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={t('Pace per kilometre')}>
      {rows.map((row, index) => {
        const h = heightOf(row.paceSecondsPerKm);
        const x = width - (index + 1) * barWidth - index * gap;
        return <rect key={row.endKm} x={x} y={height - h} width={barWidth} height={h} rx={Math.min(3, barWidth / 2)} className={row.half === 2 ? 'is-second' : undefined} />;
      })}
    </svg>
  );
}

function PlanSplits({ groups }: { groups: PlanGroup[] }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const flat = groups.length === 1;
  const head = (
    <div className="g-rplan-split g-rplan-split-head" aria-hidden="true">
      <span>{flat ? t('km') : t('Distance')}</span><span>{t('Pace')}</span><span>{t('Split')}</span><span>{t('Cumulative')}</span>
    </div>
  );
  const kmRow = (row: PlanGroup['rows'][number], nested: boolean) => (
    <div key={`km-${row.endKm}`} className={`g-rplan-split${nested ? ' is-nested' : ''}`} role="row">
      <span role="rowheader">
        <Num>{formatKm(row.endKm)}</Num>
        {row.notes.length > 0 ? <span className="g-rplan-note">{row.notes.map((note) => noteText(note)).join(' · ')}</span> : null}
      </span>
      <Num>{formatPaceClock(row.paceSecondsPerKm)}</Num>
      <Num>{formatClock(row.segmentSeconds)}</Num>
      <Num>{formatClock(row.cumulativeSeconds)}</Num>
    </div>
  );
  return (
    <GroupedSection title={flat ? t('Splits by kilometre') : t('Splits · every 5 km')} note={flat ? undefined : t('Tap a block to see each kilometre.')}>
      <div className="g-glist-item">{head}</div>
      {flat ? groups[0].rows.map((row) => <div key={row.endKm} className="g-glist-item">{kmRow(row, false)}</div>) : groups.map((group, index) => {
        const isOpen = Boolean(open[index]);
        return (
          <div key={group.startKm} className="g-glist-item" data-open={isOpen}>
            <button
              type="button"
              className="g-rplan-split is-block"
              aria-expanded={isOpen}
              onClick={() => setOpen((current) => ({ ...current, [index]: !current[index] }))}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <ChevronDown aria-hidden="true" className="g-glist-chev" />
                <Num>{formatKm(group.startKm)}–{formatKm(group.endKm)}</Num>
              </span>
              <Num>{formatPaceClock(group.paceSecondsPerKm)}</Num>
              <Num>{formatClock(group.segmentSeconds)}</Num>
              <Num className="text-g-text">{formatClock(group.cumulativeSeconds)}</Num>
            </button>
            {isOpen ? <div className="pb-2">{group.rows.map((row) => kmRow(row, true))}</div> : null}
          </div>
        );
      })}
    </GroupedSection>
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
