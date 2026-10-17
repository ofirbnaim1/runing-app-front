import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Copy, Check } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { t } from '../i18n/i18n.ts';
import { toApiError } from '../api/client';
import { getCoachAthleteTrainingProfile, getPlanningAthletes } from '../api/coach';
import { calculateRace, type RaceCalculatorResponseDto } from '../api/race-calculator';
import type { Athlete } from '../api/planning-contracts';
import { GlassCard, GlassEmptyState, GlassLoadingState, PageHeader, SegmentedControl } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { getPlanningSession } from '../planning-session';
import { mapPaceTableForDisplay } from '../utils/trainingProfile';
import { AppSelect } from '../components/glass';
import {
  GEL_INTERVAL_MINUTES,
  MARATHON_KM,
  HALF_MARATHON_KM,
  RACE_DISTANCES,
  buildRacePlan,
  formatClock,
  formatKm,
  formatPaceClock,
  noteText,
  paceKmToMile,
  paceToSpeedKmh,
  parseClock,
  parseDistanceKm,
  parseSpeed,
  planToText,
  speedKmhToPace,
  timesAtPace,
  type PlanStrategy,
  type RaceDistanceKey,
} from '../utils/raceCalculator.ts';

type PredictMode = 'result' | 'athlete';
type PlanDistance = '5k' | '10k' | '15k' | 'half' | 'marathon' | 'custom';

const PLAN_DISTANCE_KM: Record<Exclude<PlanDistance, 'custom'>, number> = {
  '5k': 5,
  '10k': 10,
  '15k': 15,
  half: HALF_MARATHON_KM,
  marathon: MARATHON_KM,
};

function distanceLabel(key: string) {
  const match = RACE_DISTANCES.find((item) => item.key === key);
  return match ? t(match.label) : key;
}

function Num({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span dir="ltr" className={`g-num inline-block ${className}`}>{children}</span>;
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="g-field min-w-0">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? <span className="g-small g-muted">{hint}</span> : null}
    </div>
  );
}

export function PlanningRaceCalculator() {
  const [searchParams] = useSearchParams();
  const { clubId } = getPlanningSession();

  // ---- Predictor -------------------------------------------------------------------------
  const [mode, setMode] = useState<PredictMode>(searchParams.get('athleteId') ? 'athlete' : 'result');
  const [distanceKey, setDistanceKey] = useState<RaceDistanceKey | 'custom'>('5k');
  const [customKm, setCustomKm] = useState('');
  const [timeText, setTimeText] = useState('');
  const [athletes, setAthletes] = useState<Athlete[] | null>(null);
  const [athletesError, setAthletesError] = useState('');
  const [athleteId, setAthleteId] = useState(searchParams.get('athleteId') ?? '');
  const [prediction, setPrediction] = useState<RaceCalculatorResponseDto | null>(null);
  const [predicting, setPredicting] = useState(false);
  const [predictError, setPredictError] = useState('');
  const [athleteNote, setAthleteNote] = useState('');

  useEffect(() => {
    if (mode !== 'athlete' || athletes || !clubId) return;
    let active = true;
    getPlanningAthletes(clubId)
      .then((response) => { if (active) setAthletes(response.items ?? []); })
      .catch((error) => { if (active) setAthletesError(toApiError(error).message); });
    return () => { active = false; };
  }, [mode, athletes, clubId]);

  const selectedAthlete = useMemo(
    () => athletes?.find((athlete) => athlete.athleteId === athleteId) ?? null,
    [athletes, athleteId],
  );

  const resultRequest = useMemo(() => {
    if (mode !== 'result') return null;
    const seconds = parseClock(timeText);
    const km = distanceKey === 'custom' ? parseDistanceKm(customKm) : (RACE_DISTANCES.find((item) => item.key === distanceKey)?.meters ?? 0) / 1000;
    if (!seconds || !km) return null;
    return { distanceMeters: Math.round(km * 1000), timeSeconds: seconds };
  }, [mode, timeText, distanceKey, customKm]);

  const resultInvalid = mode === 'result' && timeText.trim() !== '' && !parseClock(timeText);

  useEffect(() => {
    let active = true;
    setPredictError('');
    setAthleteNote('');
    if (mode === 'result') {
      if (!resultRequest) { setPrediction(null); return; }
      setPredicting(true);
      const timer = window.setTimeout(() => {
        calculateRace(resultRequest)
          .then((response) => { if (active) setPrediction(response); })
          .catch((error) => { if (active) { setPrediction(null); setPredictError(toApiError(error).message); } })
          .finally(() => { if (active) setPredicting(false); });
      }, 300);
      return () => { active = false; window.clearTimeout(timer); setPredicting(false); };
    }

    if (!athleteId) { setPrediction(null); return; }
    setPredicting(true);
    getCoachAthleteTrainingProfile(athleteId)
      .then(async (profile) => {
        const vdot = profile.vdot?.value;
        if (typeof vdot !== 'number' || !Number.isFinite(vdot)) {
          if (active) {
            setPrediction(null);
            setAthleteNote(t('No VDOT for this athlete yet. Add a recent race or a threshold pace to the athlete profile.'));
          }
          return;
        }
        const response = await calculateRace({ vdot });
        if (active) setPrediction(response);
      })
      .catch((error) => { if (active) { setPrediction(null); setPredictError(toApiError(error).message); } })
      .finally(() => { if (active) setPredicting(false); });
    return () => { active = false; };
  }, [mode, resultRequest, athleteId]);

  const paceRows = useMemo(() => mapPaceTableForDisplay(prediction ? { paceTable: prediction.paceTable } : null), [prediction]);

  // ---- Race plan -------------------------------------------------------------------------
  const [planDistance, setPlanDistance] = useState<PlanDistance>('half');
  const [planCustomKm, setPlanCustomKm] = useState('');
  const [goalText, setGoalText] = useState('');
  const goalTouched = useRef(false);
  const [strategy, setStrategy] = useState<PlanStrategy>('even');
  const [negativeSec, setNegativeSec] = useState('4');
  const [firstHalfText, setFirstHalfText] = useState('');
  const [fuelling, setFuelling] = useState(true);
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');

  const planKm = planDistance === 'custom' ? parseDistanceKm(planCustomKm) : PLAN_DISTANCE_KM[planDistance];
  const predictedForPlan = useMemo(() => {
    if (!prediction || planDistance === 'custom') return null;
    return prediction.equivalents.find((item) => item.key === planDistance)?.timeSeconds ?? null;
  }, [prediction, planDistance]);

  useEffect(() => {
    if (goalTouched.current) return;
    setGoalText(predictedForPlan ? formatClock(predictedForPlan) : '');
  }, [predictedForPlan]);

  const athleteGoal = selectedAthlete?.goalTargetTime?.trim() ?? '';
  const athleteGoalSeconds = athleteGoal ? parseClock(athleteGoal) : null;

  const goalSeconds = parseClock(goalText);
  const negativeValue = Number(negativeSec.replace(',', '.'));
  const firstHalfSeconds = parseClock(firstHalfText);

  const plan = useMemo(() => {
    if (!planKm || !goalSeconds) return null;
    return buildRacePlan({
      distanceKm: planKm,
      goalSeconds,
      strategy,
      negativeSplitSecPerKm: Number.isFinite(negativeValue) ? negativeValue : 0,
      firstHalfSeconds: firstHalfSeconds ?? undefined,
      fuelling,
    });
  }, [planKm, goalSeconds, strategy, negativeValue, firstHalfSeconds, fuelling]);

  const planLabel = planDistance === 'custom'
    ? `${formatKm(planKm ?? 0)} ${t('km')}`
    : distanceLabel(planDistance);

  const planError = (() => {
    if (!plan || plan.ok) return '';
    if (plan.error === 'split') return t('That negative split is too large for this goal time.');
    if (plan.error === 'first_half') return t('Enter a first-half time that is shorter than the goal time.');
    return '';
  })();

  const copyPlan = async () => {
    if (!plan || !plan.ok) return;
    const text = planToText(plan, {
      distanceLabel: planLabel,
      strategy,
      negativeSplitSecPerKm: Number.isFinite(negativeValue) ? negativeValue : 0,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('done');
    } catch {
      setCopyState('failed');
    }
    window.setTimeout(() => setCopyState('idle'), 2500);
  };

  const applyPredictedGoal = (key: string, seconds: number) => {
    const match = (Object.keys(PLAN_DISTANCE_KM) as Array<Exclude<PlanDistance, 'custom'>>).find((item) => item === key);
    if (!match) return;
    setPlanDistance(match);
    goalTouched.current = false;
    setGoalText(formatClock(seconds));
    document.getElementById('race-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ---- Converter -------------------------------------------------------------------------
  const [paceText, setPaceText] = useState('5:00');
  const [speedText, setSpeedText] = useState('12.00');
  const converterPace = parseClock(paceText);
  const converterSpeed = parseSpeed(speedText);

  const onPaceChange = (value: string) => {
    setPaceText(value);
    const seconds = parseClock(value);
    if (seconds) setSpeedText(paceToSpeedKmh(seconds).toFixed(2));
  };
  const onSpeedChange = (value: string) => {
    setSpeedText(value);
    const speed = parseSpeed(value);
    if (speed) setPaceText(formatPaceClock(Math.round(speedKmhToPace(speed))));
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-24 pt-6 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        leading={<PageBackNavigation fallback={{ to: '/planning', label: t('Planning') }} />}
        title={t('Race calculator')}
        subtitle={t('Predict race times and training paces, then plan the race km by km.')}
      />

      {/* 1. Predictor ------------------------------------------------------------------- */}
      <GlassCard as="section" aria-labelledby="rc-predict" className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <h2 className="g-h3 m-0" id="rc-predict">{t('Race predictor')}</h2>
          <SegmentedControl
            ariaLabel={t('Prediction source')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'result', label: t('Recent result') },
              { value: 'athlete', label: t('Athlete') },
            ]}
          />
        </div>

        {mode === 'result' ? (
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
            <Field id="rc-distance" label={t('Distance')}>
              <AppSelect id="rc-distance" value={distanceKey} onChange={(selectedValue) => setDistanceKey(selectedValue as RaceDistanceKey | 'custom')}>
                {RACE_DISTANCES.map((item) => <option key={item.key} value={item.key}>{t(item.label)}</option>)}
                <option value="custom">{t('Custom distance')}</option>
              </AppSelect>
            </Field>
            {distanceKey === 'custom' ? (
              <Field id="rc-custom-km" label={t('Distance (km)')}>
                <input id="rc-custom-km" dir="ltr" inputMode="decimal" placeholder="8" value={customKm} onChange={(event) => setCustomKm(event.target.value)} />
              </Field>
            ) : null}
            <Field id="rc-time" label={t('Time')} hint={t('mm:ss or h:mm:ss')}>
              <input
                id="rc-time"
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                placeholder="19:57"
                value={timeText}
                aria-invalid={resultInvalid}
                onChange={(event) => setTimeText(event.target.value)}
              />
            </Field>
          </div>
        ) : (
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="rc-athlete" label={t('Athlete')} hint={t("Uses the athlete's current VDOT from their training profile.")}>
              <AppSelect id="rc-athlete" value={athleteId} onChange={(selectedValue) => { setAthleteId(selectedValue); goalTouched.current = false; }}>
                <option value="">{t('Select athlete')}</option>
                {(athletes ?? []).map((athlete) => (
                  <option key={athlete.athleteId} value={athlete.athleteId}>{athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email}</option>
                ))}
              </AppSelect>
            </Field>
            {!athletes && !athletesError ? <GlassLoadingState variant="inline" label={t('Loading...')} /> : null}
          </div>
        )}

        {resultInvalid ? <p className="g-small text-missed m-0" role="alert">{t('Enter the time as mm:ss or h:mm:ss.')}</p> : null}
        {athletesError ? <p className="g-small text-missed m-0" role="alert">{athletesError}</p> : null}
        {predictError ? <p className="g-small text-missed m-0" role="alert">{predictError}</p> : null}
        {athleteNote ? <p className="g-small g-muted m-0" role="status">{athleteNote}</p> : null}
        {predicting ? <GlassLoadingState variant="inline" label={t('Calculating...')} /> : null}

        {prediction && !predicting ? (
          <div className="flex min-w-0 flex-col gap-4" aria-live="polite">
            <div className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-2">
              <div className="flex min-w-0 flex-col">
                <span className="g-label">VDOT</span>
                <Num className="g-big leading-none">{prediction.vdot.toFixed(1)}</Num>
              </div>
              <p className="g-small g-muted m-0 min-w-0 flex-1 basis-48">
                {prediction.outOfRange
                  ? t('Outside the Daniels table range (30–85); values are capped.')
                  : t('Paces below use table row {row}.', { row: prediction.tableVdot })}
              </p>
            </div>

            <ul className="m-0 grid min-w-0 list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4" aria-label={t('Equivalent race times')}>
              {prediction.equivalents.map((item) => {
                const canPlan = item.key in PLAN_DISTANCE_KM;
                const body = (
                  <>
                    <span className="g-small g-muted">{distanceLabel(item.key)}</span>
                    <Num className="g-mid">{formatClock(item.timeSeconds)}</Num>
                    <span className="g-small g-sub"><Num>{formatPaceClock(item.paceSecondsPerKm)}</Num> {t('/km')}</span>
                  </>
                );
                return (
                  <li key={item.key} className="min-w-0">
                    {canPlan ? (
                      <button
                        type="button"
                        className="g-tile flex min-h-11 w-full min-w-0 flex-col items-start gap-0.5 p-3 text-start"
                        onClick={() => applyPredictedGoal(item.key, item.timeSeconds)}
                        aria-label={t('Plan a {distance} race at {time}', { distance: distanceLabel(item.key), time: formatClock(item.timeSeconds) })}
                      >
                        {body}
                      </button>
                    ) : (
                      <div className="g-tile flex w-full min-w-0 flex-col items-start gap-0.5 p-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>

            {paceRows.length > 0 ? (
              <div className="g-table-scroll">
                <table className="g-table w-full">
                  <caption className="sr-only">{t('Training paces')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('Pace')}</th>
                      <th scope="col">{t('Target')}</th>
                      <th scope="col">{t('Zone')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paceRows.map((row) => (
                      <tr key={row.code}>
                        <th scope="row" className="whitespace-nowrap border-g-hair-soft py-[13px] text-start text-[13.5px] font-medium normal-case tracking-normal text-g-text">
                          <span className="g-num text-g-muted">{row.code}</span> {row.name}
                        </th>
                        <td dir="ltr" className="g-num whitespace-nowrap text-end">{row.pace}</td>
                        <td>
                          {row.zoneLabel ? (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-g-text-2">
                              <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />
                              {row.zoneLabel}
                            </span>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <p className="g-small g-muted m-0">
              {t('Source: Daniels VDOT table. Between 5K and the marathon the times are interpolated between table distances (Riegel-style); below 5K they follow the Daniels–Gilbert curve. Predictions assume equal training for the distance.')}
            </p>
          </div>
        ) : null}

        {!prediction && !predicting && !athleteNote && !predictError && !athletesError ? (
          <GlassEmptyState
            variant="none"
            title={mode === 'result' ? t('Enter a recent result') : t('Pick an athlete')}
            description={mode === 'result'
              ? t('A race or a hard, even effort works best. You get the VDOT, equivalent times and training paces.')
              : t("We use the athlete's current VDOT to predict race times and paces.")}
          />
        ) : null}
      </GlassCard>

      {/* 2. Race plan ------------------------------------------------------------------- */}
      <GlassCard as="section" aria-labelledby="race-plan-title" id="race-plan" className="flex min-w-0 scroll-mt-24 flex-col gap-4">
        <h2 className="g-h3 m-0" id="race-plan-title">{t('Race plan')}</h2>

        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          <Field id="plan-distance" label={t('Race distance')}>
            <AppSelect
              id="plan-distance"
              value={planDistance}
              onChange={(selectedValue) => { setPlanDistance(selectedValue as PlanDistance); goalTouched.current = false; }}
            >
              <option value="5k">{t('5K')}</option>
              <option value="10k">{t('10K')}</option>
              <option value="15k">{t('15K')}</option>
              <option value="half">{t('Half marathon')}</option>
              <option value="marathon">{t('Marathon')}</option>
              <option value="custom">{t('Custom distance')}</option>
            </AppSelect>
          </Field>
          {planDistance === 'custom' ? (
            <Field id="plan-custom-km" label={t('Distance (km)')}>
              <input id="plan-custom-km" dir="ltr" inputMode="decimal" placeholder="12" value={planCustomKm} onChange={(event) => setPlanCustomKm(event.target.value)} />
            </Field>
          ) : null}
          <Field
            id="plan-goal"
            label={t('Goal time')}
            hint={predictedForPlan ? t('Prediction: {time}', { time: formatClock(predictedForPlan) }) : undefined}
          >
            <input
              id="plan-goal"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              placeholder="1:45:00"
              value={goalText}
              aria-invalid={goalText.trim() !== '' && !goalSeconds}
              onChange={(event) => { goalTouched.current = true; setGoalText(event.target.value); }}
            />
          </Field>
        </div>

        {athleteGoalSeconds && athleteGoalSeconds !== goalSeconds ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button
              type="button"
              className="g-btn g-btn-sm"
              onClick={() => { goalTouched.current = true; setGoalText(formatClock(athleteGoalSeconds)); }}
            >
              {t("Use the athlete's goal {time}", { time: formatClock(athleteGoalSeconds) })}
            </button>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-col gap-3">
          <SegmentedControl
            ariaLabel={t('Pacing strategy')}
            value={strategy}
            onChange={setStrategy}
            options={[
              { value: 'even', label: t('Even') },
              { value: 'negative', label: t('Negative split') },
              { value: 'custom', label: t('Custom') },
            ]}
          />
          {strategy === 'negative' ? (
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
              <Field id="plan-negative" label={t('Second half faster by (s/km)')}>
                <input id="plan-negative" dir="ltr" inputMode="decimal" value={negativeSec} onChange={(event) => setNegativeSec(event.target.value)} />
              </Field>
            </div>
          ) : null}
          {strategy === 'custom' ? (
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
              <Field id="plan-first-half" label={t('First half time')} hint={t('The second half takes the rest of the goal time.')}>
                <input id="plan-first-half" dir="ltr" inputMode="numeric" placeholder="52:30" value={firstHalfText} onChange={(event) => setFirstHalfText(event.target.value)} />
              </Field>
            </div>
          ) : null}
          {(planKm ?? 0) >= 21 ? (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={fuelling} onChange={(event) => setFuelling(event.target.checked)} />
              {t('Fuelling notes (a gel about every {minutes} min)', { minutes: GEL_INTERVAL_MINUTES })}
            </label>
          ) : null}
        </div>

        {planError ? <p className="g-small text-missed m-0" role="alert">{planError}</p> : null}

        {plan && plan.ok ? (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="g-tile flex min-w-0 flex-col gap-0.5 p-3">
                <span className="g-small g-muted">{t('Goal')}</span>
                <Num className="g-mid">{formatClock(plan.goalSeconds)}</Num>
                <span className="g-small g-sub"><Num>{formatPaceClock(plan.averagePace)}</Num> {t('/km')}</span>
              </div>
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
                <Num className="g-mid">
                  {formatPaceClock(plan.averagePace - plan.bandSeconds)}–{formatPaceClock(plan.averagePace + plan.bandSeconds)}
                </Num>
                <span className="g-small g-sub">±{plan.bandSeconds} {t('s/km')}</span>
              </div>
            </div>

            <div className="g-table-scroll">
              <table className="g-table w-full">
                <caption className="sr-only">{t('Race plan splits')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{plan.segmentKm === 1 ? t('km') : t('Distance')}</th>
                    <th scope="col" className="text-end">{t('Pace')}</th>
                    <th scope="col" className="text-end">{t('Split')}</th>
                    <th scope="col" className="text-end">{t('Cumulative')}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.rows.map((row) => (
                    <tr key={row.endKm}>
                      <th scope="row" className="py-[11px] text-start font-medium normal-case tracking-normal text-g-text">
                        <Num>{formatKm(row.endKm)}</Num>
                        {row.notes.length > 0 ? (
                          <span className="mt-0.5 block text-[12px] font-normal leading-snug text-g-muted">
                            {row.notes.map((note) => noteText(note)).join(' · ')}
                          </span>
                        ) : null}
                      </th>
                      <td className="text-end"><Num>{formatPaceClock(row.paceSecondsPerKm)}</Num></td>
                      <td className="text-end"><Num>{formatClock(row.segmentSeconds)}</Num></td>
                      <td className="text-end"><Num className="text-g-text">{formatClock(row.cumulativeSeconds)}</Num></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <button type="button" className="g-btn g-btn-accent" onClick={() => void copyPlan()}>
                {copyState === 'done' ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                {t('Copy plan for WhatsApp')}
              </button>
              <span className="g-small g-muted" role="status">
                {copyState === 'done' ? t('Copied.') : copyState === 'failed' ? t('Copy failed. Select the table and copy it manually.') : ''}
              </span>
            </div>
          </div>
        ) : !planError ? (
          <GlassEmptyState
            variant="none"
            title={t('Enter a goal time')}
            description={t('Choose the distance and a goal time to see the km-by-km plan.')}
          />
        ) : null}
      </GlassCard>

      {/* 3. Converter ------------------------------------------------------------------- */}
      <GlassCard as="section" aria-labelledby="rc-convert" className="flex min-w-0 flex-col gap-4">
        <h2 className="g-h3 m-0" id="rc-convert">{t('Pace, speed and time')}</h2>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="conv-pace" label={t('Pace (min/km)')}>
            <input id="conv-pace" dir="ltr" inputMode="numeric" value={paceText} aria-invalid={paceText.trim() !== '' && !converterPace} onChange={(event) => onPaceChange(event.target.value)} />
          </Field>
          <Field id="conv-speed" label={t('Speed (km/h)')}>
            <input id="conv-speed" dir="ltr" inputMode="decimal" value={speedText} aria-invalid={speedText.trim() !== '' && !converterSpeed} onChange={(event) => onSpeedChange(event.target.value)} />
          </Field>
        </div>
        {converterPace ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="g-small g-sub m-0">
              <Num>{formatPaceClock(converterPace)}</Num> {t('/km')} · <Num>{paceToSpeedKmh(converterPace).toFixed(2)}</Num> {t('km/h')} · <Num>{formatPaceClock(Math.round(paceKmToMile(converterPace)))}</Num> {t('/mile')}
            </p>
            <ul className="m-0 grid min-w-0 list-none grid-cols-2 gap-2 p-0 sm:grid-cols-5" aria-label={t('Finish times at this pace')}>
              {timesAtPace(converterPace).map((row) => (
                <li key={row.key} className="g-tile flex min-w-0 flex-col gap-0.5 p-3">
                  <span className="g-small g-muted">{t(row.label)}</span>
                  <Num className="g-mid">{formatClock(row.seconds)}</Num>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </GlassCard>
    </div>
  );
}
