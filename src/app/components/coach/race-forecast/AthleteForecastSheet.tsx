import { useEffect, useRef, useState } from 'react';
import { Flag, Target } from 'lucide-react';
import { getAthleteRaceForecast, type AthleteRaceForecast } from '../../../api/race-forecasts';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { BottomSheet, GlassLoadingState } from '../../glass';
import { useIsDesktopDialog } from '../../ui/bottom-sheet';
import { formatDuration } from '../../coach-board/race-plan.ts';
import { FORECAST_DISTANCES, parseForecastKm, raceDistanceLabel, racePace, readinessPercent, type LadderRungKey } from '../../../utils/raceForecast.ts';
import { approveRaceGoal } from '../../../api/race-forecasts';
import { CalibrationLine, ConfidenceBadge, ForecastBreakdown, GoalAdjuster, RangeTiles, rangeTileSeconds, type RangeTileKey, ReadinessLine, VdotChart } from './RaceForecastParts';

type Props = {
  clubId: string;
  athlete: { athleteId: string; name: string } | null;
  onOpenChange: (open: boolean) => void;
  /** "קביעת תחרות": opens the race form with this distance and the chosen tile's time. */
  onSetRace?: (race: { distanceKm: number; goalSeconds: number }) => void;
  /** A run behind a breakdown row; the host opens it and keeps this distance and rung for Back. */
  onOpenRun?: (run: { activityId: string; title?: string; rung: LadderRungKey; distanceKm: number }) => void;
  /** Back from a run: the distance and the breakdown rung the coach left. */
  initialDistanceKm?: number | null;
  initialRung?: LadderRungKey | null;
};

type State =
  | { status: 'loading' }
  | { status: 'ready'; result: AthleteRaceForecast }
  | { status: 'error'; message: string };

/**
 * "חיזוי": a what-if race forecast for any distance, without a race. Nothing is saved and the athlete sees
 * nothing; the same breakdown as a race forecast.
 */
export function AthleteForecastSheet({ clubId, athlete, onOpenChange, onSetRace, onOpenRun, initialDistanceKm, initialRung }: Props) {
  const startKm = initialDistanceKm && initialDistanceKm > 0 ? initialDistanceKm : 10;
  const startOther = !FORECAST_DISTANCES.includes(startKm);
  const [distanceKm, setDistanceKm] = useState(startKm);
  const [other, setOther] = useState(startOther);
  const [otherText, setOtherText] = useState(startOther ? String(startKm) : '');
  const [state, setState] = useState<State>({ status: 'loading' });
  const [tile, setTile] = useState<RangeTileKey>('goal');
  const [customGoal, setCustomGoal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);
  const customRef = useRef<HTMLElement>(null);
  const athleteId = athlete?.athleteId;
  // Computer: a wide dialog that never scrolls (summary · ladder · evidence); the phone keeps one scrolling sheet.
  const wide = useIsDesktopDialog();

  useEffect(() => {
    setDistanceKm(startKm);
    setOther(startOther);
    setOtherText(startOther ? String(startKm) : '');
    // Only a new athlete resets the distance; the start values are read once per athlete.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athleteId]);
  const openRun = onOpenRun && state.status === 'ready'
    ? (run: { activityId: string; title?: string; rung: LadderRungKey }) => onOpenRun({ ...run, distanceKm })
    : undefined;

  useEffect(() => {
    if (!athleteId) return;
    let cancelled = false;
    setState({ status: 'loading' });
    setTile('goal');
    setCustomGoal(false);
    setGoalError(null);
    getAthleteRaceForecast(clubId, athleteId, distanceKm)
      .then((result) => { if (!cancelled) setState({ status: 'ready', result }); })
      .catch((reason) => { if (!cancelled) setState({ status: 'error', message: toApiError(reason).message || t('Could not load the forecast.') }); });
    return () => { cancelled = true; };
  }, [clubId, athleteId, distanceKm]);

  const pick = (km: number) => { setOther(false); setDistanceKm(km); };
  const applyOther = () => {
    const km = parseForecastKm(otherText);
    if (km != null) setDistanceKm(km);
  };
  const otherInvalid = other && otherText.trim() !== '' && parseForecastKm(otherText) == null;
  const forecast = state.status === 'ready' ? state.result.forecast ?? null : null;
  const upcomingRace = state.status === 'ready' ? state.result.upcomingRace ?? null : null;

  // "זמן אחר" opens in the sheet body (it scrolls), never in the footer: the open wheel would crowd a small phone.
  useEffect(() => {
    if (customGoal) customRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [customGoal]);

  // Saves the goal of the upcoming race at this distance; the approved goal line follows.
  const saveGoal = (goalSeconds: number) => {
    if (!upcomingRace || saving) return;
    setSaving(true);
    setGoalError(null);
    approveRaceGoal(clubId, upcomingRace.eventId, { source: 'coach', goalSeconds })
      .then(() => {
        setCustomGoal(false);
        setState((current) => (current.status === 'ready' && current.result.upcomingRace
          ? { ...current, result: { ...current.result, upcomingRace: { ...current.result.upcomingRace, approvedGoalSeconds: goalSeconds } } }
          : current));
      })
      .catch((reason) => setGoalError(toApiError(reason).message || t('Could not approve the goal.')))
      .finally(() => setSaving(false));
  };

  return (
    <BottomSheet
      open={athlete != null}
      onOpenChange={onOpenChange}
      size={wide ? 'wide' : 'xl'}
      title={athlete ? t('Forecast · {name}', { name: athlete.name }) : ''}
      data-testid="athlete-forecast"
      footer={forecast && state.status === 'ready' ? (
        upcomingRace ? (customGoal ? undefined : (
          // Computer: one row (note, other time, approve) so the dialog keeps its height for the panels.
          <div className={wide ? 'g-rf-wide-footer' : 'flex w-full min-w-0 flex-col gap-2'}>
            <button
              type="button"
              className={wide ? 'g-btn g-btn-accent justify-center' : 'g-btn g-btn-accent w-full justify-center'}
              disabled={saving}
              onClick={() => saveGoal(rangeTileSeconds(forecast, tile))}
            >
              <Target className="h-4 w-4" aria-hidden="true" />
              {t('Set {time} as the goal for {race}', { time: formatDuration(rangeTileSeconds(forecast, tile)), race: upcomingRace.title })}
            </button>
            <button type="button" className={wide ? 'g-btn' : 'g-btn g-btn-sm self-center'} disabled={saving} onClick={() => setCustomGoal(true)}>
              {t('Other time')}
            </button>
            {goalError ? <p className="g-small text-partial m-0 text-center" role="alert">{goalError}</p> : null}
            <span className={wide ? 'g-small g-muted g-rf-wide-footer-note' : 'g-small g-muted text-center'}>
              {upcomingRace.approvedGoalSeconds
                ? t('Approved goal today {time} · the athlete sees the new goal and the race pace table', { time: formatDuration(upcomingRace.approvedGoalSeconds) })
                : t('The athlete sees the new goal and the race pace table')}
            </span>
          </div>
        )) : onSetRace ? (
          <button
            type="button"
            className="g-btn g-btn-accent w-full justify-center"
            onClick={() => onSetRace({ distanceKm: state.result.distanceKm, goalSeconds: rangeTileSeconds(forecast, tile) })}
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            {t('Set a race')}
          </button>
        ) : undefined
      ) : undefined}
    >
      <div className={wide ? 'g-rf-wide' : 'flex min-w-0 flex-col gap-5'}>
        <div className={wide ? 'g-rf-wide-summary' : 'contents'}>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Distance')}>
            {FORECAST_DISTANCES.map((km) => (
              <button key={km} type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={!other && distanceKm === km} onClick={() => pick(km)}>
                {raceDistanceLabel(km)}
              </button>
            ))}
            <button type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={other} onClick={() => setOther(true)}>{t('Other')}</button>
          </div>
          {other ? (
            <label className="g-small g-sub flex flex-wrap items-center gap-2">
              {t('Distance in km')}
              <input
                type="text" inputMode="decimal" className="g-input min-h-11 w-24" dir="ltr" autoFocus
                value={otherText}
                onChange={(event) => setOtherText(event.target.value)}
                onBlur={applyOther}
                onKeyDown={(event) => { if (event.key === 'Enter') applyOther(); }}
                aria-invalid={otherInvalid}
              />
              {otherInvalid ? <span className="text-partial">{t('Between 1 and 100 km')}</span> : null}
            </label>
          ) : null}
        </div>

        {state.status === 'loading' ? (
          <GlassLoadingState label={t('Calculating the forecast...')} />
        ) : state.status === 'error' ? (
          <p className="g-small text-partial m-0" role="alert">{state.message}</p>
        ) : !state.result.garminConnected ? (
          <p className="t-body g-muted m-0">{t('The athlete is not connected to Garmin, so there are no runs to forecast from.')}</p>
        ) : !forecast ? (
          <p className="t-body g-muted m-0">{t('Not enough runs from the last 12 weeks for a forecast.')}</p>
        ) : (
          <>
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="g-label">{t('Forecast for {distance}', { distance: raceDistanceLabel(state.result.distanceKm) })}</span>
                <ConfidenceBadge confidence={forecast.confidence} />
              </div>
              <div className="flex min-w-0 items-baseline gap-3">
                <span className="g-rf-forecast g-num" dir="ltr">{formatDuration(forecast.forecastSeconds)}</span>
                <span className="g-small g-muted">{t('Pace {pace} per km', { pace: racePace(rangeTileSeconds(forecast, tile), state.result.distanceKm) })}</span>
              </div>
              <span className="g-small g-muted">
                {forecast.mainParts
                  ? t('Based on 12 weeks · {runs} steady runs · {sessions} sessions with main parts · readiness {percent}%', {
                    runs: String(forecast.steadyRuns),
                    sessions: String(forecast.mainParts.length),
                    percent: String(readinessPercent(forecast)),
                  })
                  : t('Based on 12 weeks · {runs} steady runs · {blocks} key blocks · readiness {percent}%', {
                    runs: String(forecast.steadyRuns),
                    blocks: String(forecast.blocks.length),
                    percent: String(readinessPercent(forecast)),
                  })}
              </span>
            </div>

            <CalibrationLine forecast={forecast} />
            <RangeTiles forecast={forecast} selected={tile} onSelect={setTile} />
            {/* Computer: readiness is a rung of the ladder beside it, so the summary column stays one screen. */}
            {wide ? null : <ReadinessLine forecast={forecast} />}

            {wide && customGoal && upcomingRace ? null : (
              <section className="flex min-w-0 flex-col gap-2">
                <h3 className="g-label m-0">{t('VDOT over 12 weeks')}</h3>
                <VdotChart forecast={forecast} />
              </section>
            )}

            {wide ? null : (
              <section className="flex min-w-0 flex-col gap-2">
                <h3 className="g-label m-0">{t('Breakdown')}</h3>
                <ForecastBreakdown forecast={forecast} onOpenRun={openRun} initialRung={initialRung} />
              </section>
            )}

            {customGoal && upcomingRace ? (
              <section ref={customRef} className="flex min-w-0 flex-col gap-2" data-testid="forecast-custom-goal">
                <h3 className="g-label m-0">{t('Other time')} · {upcomingRace.title}</h3>
                <GoalAdjuster
                  initialSeconds={rangeTileSeconds(forecast, tile)}
                  distanceKm={state.result.distanceKm}
                  busy={saving}
                  onApprove={saveGoal}
                  onCancel={() => setCustomGoal(false)}
                />
                {goalError ? <p className="g-small text-partial m-0" role="alert">{goalError}</p> : null}
              </section>
            ) : null}
          </>
        )}
        </div>
        {wide && forecast ? (
          <section className="g-rf-wide-ladder" aria-labelledby="forecast-breakdown-title">
            <h3 id="forecast-breakdown-title" className="g-label m-0">{t('Breakdown')}</h3>
            <ForecastBreakdown forecast={forecast} split onOpenRun={openRun} initialRung={initialRung} />
          </section>
        ) : null}
      </div>
    </BottomSheet>
  );
}
