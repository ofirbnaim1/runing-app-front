import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { AppSelect, GlassCard, GlassEmptyState, SegmentedControl } from '../../glass';
import {
  GEL_INTERVAL_MINUTES,
  buildRacePlan,
  formatClock,
  formatKm,
  formatPaceClock,
  parseClock,
  parseDistanceKm,
  type PlanStrategy,
  type RacePlan,
} from '../../../utils/raceCalculator.ts';
import { groupPlanRows, runnerPlanToText, type PlanGroup } from '../../../utils/raceGroup';
import { RunnerTable, type RunnerRow } from './RunnerTable';
import { SplitGroups } from './SplitGroups';
import { Field, Num, TARGETS, distanceLabel, predictionAt, targetKm, type DistanceChoice, type Runner, type TargetKey } from './shared';

type Props = {
  who: ReactNode;
  runners: Runner[];
  /** True for the "recent result" source: one anonymous runner, goal time and custom distance allowed. */
  manual: boolean;
  target: TargetKey;
  onTargetChange: (key: TargetKey) => void;
  /** Goal time of the single selected athlete, for the "use the athlete's goal" shortcut. */
  athleteGoal: string;
};

type Built = { runner: Runner; goalSeconds: number | null; plan: RacePlan | null; groups: PlanGroup[]; error: string };

function PlanDetail({ built, distanceText }: { built: Built; distanceText: string }) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const { plan, groups, runner } = built;
  if (!plan) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(runnerPlanToText(runner.name, distanceText, plan, groups));
      setCopied('done');
    } catch {
      setCopied('failed');
    }
    window.setTimeout(() => setCopied('idle'), 2500);
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="grid min-w-0 grid-cols-3 gap-2">
        <div className="g-tile flex min-w-0 flex-col gap-0.5 p-3">
          <span className="g-small g-muted">{t('First half')}</span>
          <Num className="g-mid">{formatClock(plan.firstHalfSeconds)}</Num>
          <span className="g-small g-sub"><Num>{formatPaceClock(plan.firstHalfPace)}</Num> {t('/km')}</span>
        </div>
        <div className="g-tile flex min-w-0 flex-col gap-0.5 p-3">
          <span className="g-small g-muted">{t('Second half')}</span>
          <Num className="g-mid">{formatClock(plan.secondHalfSeconds)}</Num>
          <span className="g-small g-sub"><Num>{formatPaceClock(plan.secondHalfPace)}</Num> {t('/km')}</span>
        </div>
        <div className="g-tile flex min-w-0 flex-col gap-0.5 p-3">
          <span className="g-small g-muted">{t('Target pace band')}</span>
          <Num className="g-mid">{formatPaceClock(plan.averagePace - plan.bandSeconds)}–{formatPaceClock(plan.averagePace + plan.bandSeconds)}</Num>
          <span className="g-small g-sub">±{plan.bandSeconds} {t('s/km')}</span>
        </div>
      </div>
      <SplitGroups groups={groups} caption={t('Race plan splits')} />
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <button type="button" className="g-btn g-btn-sm" onClick={() => void copy()}>
          {copied === 'done' ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
          {t('Copy plan for WhatsApp')}
        </button>
        <span className="g-small g-muted" role="status">
          {copied === 'done' ? t('Copied.') : copied === 'failed' ? t('Copy failed. Select the table and copy it manually.') : ''}
        </span>
      </div>
    </div>
  );
}

/** Race plan: one structure (distance + strategy) for everyone, each runner at their own predicted pace. */
export function PlanTab({ who, runners, manual, target, onTargetChange, athleteGoal }: Props) {
  const [choice, setChoice] = useState<DistanceChoice>(target);
  const [customKm, setCustomKm] = useState('');
  const [goalText, setGoalText] = useState('');
  const [strategy, setStrategy] = useState<PlanStrategy>('even');
  const [negativeSec, setNegativeSec] = useState('4');
  const [firstHalfText, setFirstHalfText] = useState('');
  const [fuelling, setFuelling] = useState(true);

  const single = manual || runners.length <= 1;
  const effective: Runner[] = useMemo(() => (manual && runners.length === 0
    ? [{ id: 'manual', name: t('Goal time'), state: { status: 'novdot' } }]
    : runners), [manual, runners]);

  const distanceKm = choice === 'custom' ? parseDistanceKm(customKm) : targetKm(choice);
  const distanceText = choice === 'custom' ? `${formatKm(distanceKm ?? 0)} ${t('km')}` : distanceLabel(choice);
  const goalOverride = single ? parseClock(goalText) : null;
  const negative = Number(negativeSec.replace(',', '.'));
  const firstHalf = parseClock(firstHalfText);
  const effectiveStrategy: PlanStrategy = !single && strategy === 'custom' ? 'even' : strategy;

  const built: Built[] = useMemo(() => effective.map((runner) => {
    const predicted = choice === 'custom' ? null : predictionAt(runner.state, choice)?.seconds ?? null;
    const goalSeconds = goalOverride ?? predicted;
    if (!distanceKm || !goalSeconds) return { runner, goalSeconds, plan: null, groups: [], error: '' };
    const plan = buildRacePlan({
      distanceKm,
      goalSeconds,
      strategy: effectiveStrategy,
      negativeSplitSecPerKm: Number.isFinite(negative) ? negative : 0,
      firstHalfSeconds: firstHalf ?? undefined,
      fuelling,
      segmentKm: 1,
    });
    if (!plan.ok) {
      const error = plan.error === 'split'
        ? t('That negative split is too large for this goal time.')
        : plan.error === 'first_half' ? t('Enter a first-half time that is shorter than the goal time.') : '';
      return { runner, goalSeconds, plan: null, groups: [], error };
    }
    return { runner, goalSeconds, plan, groups: groupPlanRows(plan.rows, 5), error: '' };
  }), [effective, choice, distanceKm, goalOverride, effectiveStrategy, negative, firstHalf, fuelling]);

  const firstError = built.find((item) => item.error)?.error ?? '';
  const rows: RunnerRow[] = built.map((item) => ({
    runner: item.runner,
    seconds: item.plan ? item.plan.goalSeconds : null,
    pace: item.plan ? item.plan.averagePace : null,
    detail: <PlanDetail built={item} distanceText={distanceText} />,
  }));
  const athleteGoalSeconds = athleteGoal ? parseClock(athleteGoal) : null;
  const planned = built.filter((item) => item.plan);

  const pickDistance = (value: string) => {
    const next = value as DistanceChoice;
    setChoice(next);
    if (next !== 'custom') onTargetChange(next);
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        {who}
        <GlassCard as="section" aria-labelledby="rc-plan-options" className="flex min-w-0 flex-col gap-3">
          <h2 className="g-h3 m-0" id="rc-plan-options">{t('Race structure')}</h2>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field id="plan-distance" label={t('Race distance')}>
              <AppSelect
                id="plan-distance"
                value={choice}
                onChange={pickDistance}
                options={[
                  ...TARGETS.map((item) => ({ value: item.key, label: distanceLabel(item.key) })),
                  ...(manual ? [{ value: 'custom', label: t('Custom distance') }] : []),
                ]}
              />
            </Field>
            {choice === 'custom' ? (
              <Field id="plan-custom-km" label={t('Distance (km)')}>
                <input id="plan-custom-km" dir="ltr" inputMode="decimal" placeholder="12" value={customKm} onChange={(event) => setCustomKm(event.target.value)} />
              </Field>
            ) : null}
            {single ? (
              <Field
                id="plan-goal"
                label={t('Goal time')}
                hint={!goalText && built[0]?.goalSeconds ? t('Prediction: {time}', { time: formatClock(built[0].goalSeconds) }) : undefined}
              >
                <input
                  id="plan-goal"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="1:45:00"
                  value={goalText}
                  aria-invalid={goalText.trim() !== '' && !goalOverride}
                  onChange={(event) => setGoalText(event.target.value)}
                />
              </Field>
            ) : null}
          </div>
          {single && !manual && athleteGoalSeconds ? (
            <div>
              <button type="button" className="g-btn g-btn-sm" onClick={() => setGoalText(formatClock(athleteGoalSeconds))}>
                {t("Use the athlete's goal {time}", { time: formatClock(athleteGoalSeconds) })}
              </button>
            </div>
          ) : null}
          <SegmentedControl
            ariaLabel={t('Pacing strategy')}
            value={effectiveStrategy}
            onChange={setStrategy}
            options={[
              { value: 'even', label: t('Even') },
              { value: 'negative', label: t('Negative split') },
              ...(single ? [{ value: 'custom' as const, label: t('Custom') }] : []),
            ]}
          />
          {effectiveStrategy === 'negative' ? (
            <Field id="plan-negative" label={t('Second half faster by (s/km)')}>
              <input id="plan-negative" dir="ltr" inputMode="decimal" value={negativeSec} onChange={(event) => setNegativeSec(event.target.value)} />
            </Field>
          ) : null}
          {effectiveStrategy === 'custom' ? (
            <Field id="plan-first-half" label={t('First half time')} hint={t('The second half takes the rest of the goal time.')}>
              <input id="plan-first-half" dir="ltr" inputMode="numeric" placeholder="52:30" value={firstHalfText} onChange={(event) => setFirstHalfText(event.target.value)} />
            </Field>
          ) : null}
          {(distanceKm ?? 0) >= 21 ? (
            <label className="flex min-h-11 items-center gap-2 t-small">
              <input type="checkbox" checked={fuelling} onChange={(event) => setFuelling(event.target.checked)} />
              {t('Fuelling notes (a gel about every {minutes} min)', { minutes: GEL_INTERVAL_MINUTES })}
            </label>
          ) : null}
        </GlassCard>
      </div>

      <GlassCard as="section" aria-labelledby="race-plan-title" className="flex min-w-0 flex-col gap-4">
        <h2 className="g-h3 m-0" id="race-plan-title">{t('Race plan')} · {distanceText}</h2>
        {firstError ? <p className="g-small text-missed m-0" role="alert">{firstError}</p> : null}
        {planned.length === 0 && !firstError ? (
          <GlassEmptyState variant="none" title={t('Enter a goal time')} description={t('Choose who runs and the race structure to see the plan in blocks of 5 km.')} />
        ) : effective.length === 1 && built[0].plan ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-wrap items-end gap-x-8 gap-y-2">
              <div className="flex min-w-0 flex-col"><span className="g-label">{t('Goal')}</span><Num className="g-big leading-none">{formatClock(built[0].plan.goalSeconds)}</Num></div>
              <div className="flex min-w-0 flex-col"><span className="g-label">{t('Pace')}</span><span className="g-mid"><Num>{formatPaceClock(built[0].plan.averagePace)}</Num> <span className="g-small g-muted">{t('/km')}</span></span></div>
            </div>
            <PlanDetail built={built[0]} distanceText={distanceText} />
          </div>
        ) : (
          <RunnerTable rows={rows} caption={t('Race plan')} timeHeader={t('Goal')} />
        )}
      </GlassCard>
    </div>
  );
}
