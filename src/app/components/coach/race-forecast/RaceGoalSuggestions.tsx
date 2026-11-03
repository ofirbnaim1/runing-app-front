import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  approveRaceGoal,
  getRaceForecastAccuracy,
  getRaceForecastSuggestions,
  type ApproveRaceGoalInput,
  type RaceForecastItem,
} from '../../../api/race-forecasts';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { getPlanningSession } from '../../../planning-session';
import { formatDuration } from '../../coach-board/race-plan.ts';
import { RACE_FORECASTS_PATH, comparableResultSeconds, raceDayText, raceDistanceLabel, racePace, readinessPercent, suggestionVsGoal } from '../../../utils/raceForecast.ts';
import { ConfidenceBadge, GoalAdjuster, confidenceReason } from './RaceForecastParts';
import { RaceForecastDetailSheet } from './RaceForecastDetailSheet';

type PastStats = { count: number; meanGap: number | null; meanSeconds: number | null };

/** Per athlete: how far the forecast was from the result in the races already checked. */
function pastStatsByAthlete(items: RaceForecastItem[]): Map<string, PastStats> {
  const map = new Map<string, { gaps: number[]; seconds: number[] }>();
  for (const item of items) {
    if (item.gapPercent == null || !item.actualSeconds || !item.forecast) continue;
    const entry = map.get(item.athleteId) ?? { gaps: [], seconds: [] };
    entry.gaps.push(Math.abs(item.gapPercent));
    entry.seconds.push(Math.abs(item.forecast.forecastSeconds - comparableResultSeconds(item)!));
    map.set(item.athleteId, entry);
  }
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return new Map([...map].map(([id, entry]) => [id, { count: entry.gaps.length, meanGap: mean(entry.gaps), meanSeconds: Math.round(mean(entry.seconds)) }]));
}

/**
 * Today: "הצעות זמן יעד" for every athlete race in the next 14 days whose goal waits for the coach.
 * Approving the suggestion, the athlete's goal or a changed time saves the approved goal, the only source
 * of the race pacing. Renders nothing when no race waits.
 */
export function RaceGoalSuggestions({ embedded = false }: { embedded?: boolean } = {}) {
  const { clubId } = getPlanningSession();
  const navigate = useNavigate();
  const [items, setItems] = useState<RaceForecastItem[]>([]);
  const [past, setPast] = useState<Map<string, PastStats>>(new Map());
  const [editing, setEditing] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [done, setDone] = useState<string>('');
  const [detail, setDetail] = useState<RaceForecastItem | null>(null);

  useEffect(() => {
    if (!clubId) return;
    let cancelled = false;
    getRaceForecastSuggestions(clubId)
      .then((list) => {
        if (!cancelled) setItems(list.filter((item) => item.goalStatus === 'pending'));
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    getRaceForecastAccuracy(clubId)
      .then((accuracy) => {
        if (!cancelled) setPast(pastStatsByAthlete(accuracy.items));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [clubId]);

  const visible = useMemo(() => items.filter((item) => item.forecast || item.athleteGoalSeconds), [items]);
  if (visible.length === 0 && !done) return null;

  const approved = (updated: RaceForecastItem) => {
    setItems((list) => list.filter((item) => item.eventId !== updated.eventId));
    setEditing(null);
    setDone(t('The goal of {name} was approved: {time}', {
      name: updated.athleteName,
      time: updated.approvedGoalSeconds ? formatDuration(updated.approvedGoalSeconds) : updated.approvedGoalTime ?? '',
    }));
  };

  const approve = (item: RaceForecastItem, input: ApproveRaceGoalInput) => {
    setBusy(item.eventId);
    setError(null);
    approveRaceGoal(clubId, item.eventId, input)
      .then(approved)
      .catch((reason) => setError({ id: item.eventId, message: toApiError(reason).message || t('Could not approve the goal.') }))
      .finally(() => setBusy(null));
  };

  return (
    <section aria-labelledby="hub-race-goals" className={embedded ? 'g-cm-lead-block flex min-w-0 flex-col gap-3' : 'g-glass g-card flex min-w-0 flex-col gap-3'} data-section="race-goals">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 className="g-label m-0" id="hub-race-goals">
          <Link to={RACE_FORECASTS_PATH} className="text-g-text">{t('Goal time suggestions')}</Link>
        </h2>
        <span className="g-small g-muted g-num">{visible.length}</span>
      </div>

      {done ? <p className="g-small g-muted m-0" role="status">{done}</p> : null}

      {visible.map((item) => {
        const forecast = item.forecast;
        const firstName = item.athleteName.split(' ')[0] ?? item.athleteName;
        const isBusy = busy === item.eventId;
        return (
          <article key={item.eventId} className="g-rf-card">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="t-body font-semibold text-g-text">{item.athleteName}</span>
                <span className="g-small g-muted">{raceDistanceLabel(item.distanceKm)} · {raceDayText(item.date)}</span>
              </div>
              {forecast ? (
                <div className="flex shrink-0 flex-col items-end">
                  <span className="g-rf-time-main g-num" dir="ltr">{formatDuration(forecast.forecastSeconds)}</span>
                  <span className="g-small g-muted g-num">{t('{pace}/km', { pace: racePace(forecast.forecastSeconds, item.distanceKm) })}</span>
                </div>
              ) : null}
            </div>

            {forecast ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="g-small g-muted">{t('Readiness {percent}%', { percent: String(readinessPercent(forecast)) })}</span>
                <ConfidenceBadge confidence={forecast.confidence}
                  onInfo={() => setReasonFor((current) => (current === item.eventId ? null : item.eventId))} />
              </div>
            ) : (
              <p className="g-small g-muted m-0">{t('Not enough runs from the last 12 weeks for a forecast.')}</p>
            )}

            {forecast && reasonFor === item.eventId ? (
              <p className="g-small g-muted m-0">
                {confidenceReason(forecast.confidence, firstName, past.get(item.athleteId) ?? { count: 0, meanGap: null, meanSeconds: null })}{' '}
                <Link to={RACE_FORECASTS_PATH} className="g-link">{t('Forecast accuracy ›')}</Link>
              </p>
            ) : null}

            {item.athleteGoalSeconds ? (
              <p className="g-small m-0 text-g-text-2">
                {t("Athlete's goal")} <span className="g-num" dir="ltr">{formatDuration(item.athleteGoalSeconds)}</span>
                {forecast ? ` · ${suggestionVsGoal(forecast.forecastSeconds, item.athleteGoalSeconds)}` : ''}
              </p>
            ) : null}

            {editing === item.eventId ? (
              <GoalAdjuster
                initialSeconds={forecast?.forecastSeconds ?? item.athleteGoalSeconds ?? 0}
                distanceKm={item.distanceKm}
                busy={isBusy}
                onApprove={(goalSeconds) => approve(item, { source: 'coach', goalSeconds })}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <div className="g-rf-actions">
                {forecast ? (
                  <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={isBusy} onClick={() => approve(item, { source: 'suggestion' })}>
                    {t('Approve suggestion')}
                  </button>
                ) : null}
                <button type="button" className="g-btn g-btn-sm" disabled={isBusy || !item.athleteGoalSeconds}
                  onClick={() => approve(item, { source: 'athlete' })}>
                  {t("Approve athlete's goal")}
                </button>
                <button type="button" className="g-btn g-btn-sm" disabled={isBusy} onClick={() => setEditing(item.eventId)}>{t('Change')}</button>
                {forecast ? (
                  <button type="button" className="g-btn g-btn-sm" onClick={() => setDetail(item)}>{t('Full details')}</button>
                ) : null}
              </div>
            )}

            {error?.id === item.eventId ? <p className="g-small text-partial m-0" role="alert">{error.message}</p> : null}
          </article>
        );
      })}

      <RaceForecastDetailSheet
        clubId={clubId}
        item={detail}
        onOpenChange={(open) => !open && setDetail(null)}
        onApproved={(updated) => {
          approved(updated);
          setDetail(null);
        }}
        onAll={() => navigate(RACE_FORECASTS_PATH)}
      />
    </section>
  );
}
