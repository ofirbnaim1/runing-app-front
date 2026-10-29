import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getRaceForecastAccuracy, setRaceCalibrationExcluded, type RaceForecastAccuracy, type RaceForecastItem } from '../../../api/race-forecasts';
import { t } from '../../../i18n/i18n.ts';
import { getPlanningSession } from '../../../planning-session';
import { GlassCard } from '../../glass';
import { formatDuration } from '../../coach-board/race-plan.ts';
import { RACE_FORECASTS_PATH, comparableResultSeconds, formatPercent, raceDistanceLabel, resultVs } from '../../../utils/raceForecast.ts';

const RACE_KM = [5, 10, 21.0975, 42.195];
// The backend matches a race-day run within 8% of the race distance.
const mayBeRace = (km: number) => RACE_KM.some((race) => Math.abs(km - race) <= race * 0.08);

const meanAbs = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + Math.abs(value), 0) / values.length : null);

/**
 * Coach run page, after a race: the system suggestion, the approved goal and the result side by side.
 * Shown only on a run the backend matched to an athlete race that had a forecast or an approved goal.
 */
export function RaceForecastResultCard({ activityId, distanceKm }: { activityId: string; distanceKm: number }) {
  const { clubId } = getPlanningSession();
  const [data, setData] = useState<{ item: RaceForecastItem; accuracy: RaceForecastAccuracy } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setData(null);
    if (!clubId || !activityId || !mayBeRace(distanceKm)) return;
    let cancelled = false;
    getRaceForecastAccuracy(clubId)
      .then((accuracy) => {
        const item = accuracy.items.find((race) => race.actualActivityId === activityId);
        if (!cancelled && item?.actualSeconds && (item.forecast || item.approvedGoalSeconds)) setData({ item, accuracy });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [clubId, activityId, distanceKm]);

  if (!data) return null;
  const { item, accuracy } = data;
  const toggleCalibration = () => {
    if (!clubId || saving) return;
    setSaving(true);
    setRaceCalibrationExcluded(clubId, item.eventId, !item.calibrationExcluded)
      .then((updated) => setData((current) => (current ? { ...current, item: updated } : current)))
      .catch(() => undefined)
      .finally(() => setSaving(false));
  };
  // A short course is compared as its time at the race distance (the server converts it at the same VDOT).
  const actual = comparableResultSeconds(item)!;
  const shortCourse = item.actualAtRaceDistanceSeconds != null && item.actualDistanceKm != null;
  const distance = raceDistanceLabel(item.distanceKm);
  const suggestion = item.forecast?.forecastSeconds ?? null;
  const goal = item.approvedGoalSeconds ?? null;
  const rows = [
    { kind: 'suggestion', label: t('System suggestion'), seconds: suggestion },
    { kind: 'goal', label: t('Approved goal'), seconds: goal },
    { kind: 'actual', label: shortCourse ? t('Actual at {distance}', { distance }) : t('Actual'), seconds: actual },
  ];
  const slowest = Math.max(...rows.map((row) => row.seconds ?? 0));
  const fastest = Math.min(...rows.filter((row) => row.seconds).map((row) => row.seconds!));
  // Bars start a little below the fastest time so small differences stay visible.
  const floor = fastest * 0.97;
  const width = (seconds: number) => `${Math.max(8, ((seconds - floor) / (slowest - floor || 1)) * 100)}%`;

  const words = [
    suggestion ? resultVs(actual, suggestion, 'suggestion') : '',
    goal ? resultVs(actual, goal, 'goal') : '',
  ].filter(Boolean).join(' · ');
  const athleteGaps = accuracy.items.filter((race) => race.athleteId === item.athleteId && race.gapPercent != null).map((race) => race.gapPercent!);

  return (
    <GlassCard as="section" aria-labelledby="race-forecast-result" className="flex min-w-0 flex-col gap-3">
      <h2 className="g-label m-0" id="race-forecast-result">{t('Forecast vs result')}</h2>
      <div className="g-rf-compare">
        {rows.map((row) => (
          <div key={row.kind} className="g-tile flex min-w-0 flex-col items-center gap-1 px-2 py-3" data-main={row.kind === 'actual' || undefined}>
            <span className="g-label text-center">{row.label}</span>
            <span className={row.kind === 'actual' ? 'g-rf-time-main g-num' : 'g-rf-time g-num'} dir="ltr">{row.seconds ? formatDuration(row.seconds) : '—'}</span>
          </div>
        ))}
      </div>
      <div className="g-rf-bars" aria-hidden="true">
        {rows.filter((row) => row.seconds).map((row) => (
          <div key={row.kind} className="g-rf-bar" data-kind={row.kind}>
            <span className="g-small g-muted">{row.label}</span>
            <span style={{ width: width(row.seconds!) }} />
          </div>
        ))}
      </div>
      <p className="t-small m-0 text-g-text">
        {words}
        {item.gapPercent != null ? ` · ${t('Gap of {percent}', { percent: formatPercent(item.gapPercent) })}` : ''}
        {item.withinRange != null ? `, ${item.withinRange ? t('within the range') : t('outside the range')}` : ''}.
      </p>
      {shortCourse ? (
        <p className="g-small g-muted m-0">
          {t('Short course: the watch measured {km} km in {time}, so the result is compared as its {distance} time at the same VDOT.', {
            km: item.actualDistanceKm!.toFixed(2),
            time: formatDuration(item.actualSeconds!),
            distance,
          })}
        </p>
      ) : null}
      {item.calibrationAfter ? (
        <p className="g-rf-cal g-small m-0" data-testid="result-calibration">
          <span className="g-rf-cal-dot" aria-hidden="true" />
          {t("{name}'s next forecasts were calibrated by this race: {direction} by {percent} ({amount} at {distance})", {
            name: item.athleteName.split(' ')[0] ?? item.athleteName,
            percent: formatPercent(Math.abs(item.calibrationAfter.percent)),
            amount: formatDuration(Math.abs(item.calibrationAfter.seconds)),
            direction: item.calibrationAfter.seconds >= 0 ? t('forecasts slower') : t('forecasts faster'),
            distance,
          })}
        </p>
      ) : null}
      {item.calibrationExcluded ? (
        <p className="g-small g-muted m-0" data-testid="result-calibration-excluded">{t('This race does not calibrate the next forecasts.')}</p>
      ) : null}
      <div className="flex">
        <button type="button" className="g-btn g-btn-sm" onClick={toggleCalibration} disabled={saving}>
          {item.calibrationExcluded ? t('Calibrate by this race') : t('Do not calibrate by this race')}
        </button>
      </div>
      <p className="g-small g-muted m-0">
        {t('The result was added to the accuracy check. {name}: {count} races, average gap {athlete}. Club: {clubCount} races, {club}.', {
          name: item.athleteName,
          count: String(athleteGaps.length),
          athlete: formatPercent(meanAbs(athleteGaps)),
          clubCount: String(accuracy.checkedCount),
          club: formatPercent(accuracy.meanGapPercent),
        })}{' '}
        <Link to={RACE_FORECASTS_PATH} className="g-link">{t('Forecast accuracy ›')}</Link>
      </p>
    </GlassCard>
  );
}
