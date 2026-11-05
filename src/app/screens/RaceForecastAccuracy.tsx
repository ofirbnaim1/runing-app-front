import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { getRaceForecastAccuracy, type RaceForecastAccuracy as Accuracy, type RaceForecastItem } from '../api/race-forecasts';
import { toApiError } from '../api/client';
import { t } from '../i18n/i18n.ts';
import { getPlanningSession } from '../planning-session';
import { BottomSheet, GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState, PageHeader, StatTile } from '../components/glass';
import { useIsDesktopDialog } from '../components/ui/bottom-sheet';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { ConfidenceBadge, RaceForecastExplainer } from '../components/coach/race-forecast/RaceForecastParts';
import { formatDuration } from '../components/coach-board/race-plan.ts';
import {
  DISTANCE_FILTERS,
  comparableResultSeconds,
  distanceFilterLabel,
  filterByDistance,
  formatPercent,
  raceDayText,
  raceDistanceLabel,
  resultGapWords,
  shortCourseNote,
  type DistanceFilter,
} from '../utils/raceForecast.ts';

type State = { status: 'loading' } | { status: 'ready'; data: Accuracy } | { status: 'error'; message: string };

const time = (seconds?: number | null) => (seconds ? formatDuration(seconds) : '—');

function whoIsCloser(data: Accuracy): string {
  if (!data.comparedCount || data.systemMeanGapPercent == null || data.approvedMeanGapPercent == null) {
    return t('Who is more accurate, the system or the coach? Fills in after the first race that also has an approved goal.');
  }
  const system = Math.abs(data.systemMeanGapPercent);
  const coach = Math.abs(data.approvedMeanGapPercent);
  const params = { count: String(data.comparedCount), system: formatPercent(system), coach: formatPercent(coach) };
  if (Math.abs(system - coach) < 0.05) return t('In {count} races the system and the approved goal were equally close ({system}).', params);
  return system < coach
    ? t('In {count} races the system was closer: {system} against {coach} for the approved goal.', params)
    : t('In {count} races the approved goal was closer: {coach} against {system} for the system.', params);
}

function resultText(item: RaceForecastItem) {
  // No result yet is a muted note, not a time.
  if (!item.actualSeconds) return <span className="g-small g-muted font-normal">{item.forecastFrozen ? t('No result found') : t('After the race')}</span>;
  const note = shortCourseNote(item);
  return (
    <>
      <bdi dir="ltr">{time(comparableResultSeconds(item))}</bdi>
      {note ? <span className="g-small g-muted block font-normal">{note}</span> : null}
    </>
  );
}

function gapText(item: RaceForecastItem) {
  if (!item.actualSeconds || !item.forecast) return '';
  const words = resultGapWords(item.forecast.forecastSeconds, comparableResultSeconds(item)!);
  return item.withinRange ? `${words} · ${t('within the range')}` : words;
}

/**
 * "דיוק החיזוי" (coach sub-screen of Today, no nav tab): every athlete race with the forecast locked the
 * day before, the approved goal and the result. The i button explains the method: a bottom sheet on the
 * phone, a panel beside the table on desktop.
 */
export function RaceForecastAccuracy() {
  const { clubId } = getPlanningSession();
  const desktop = useIsDesktopDialog();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [filter, setFilter] = useState<DistanceFilter>('all');
  const [explain, setExplain] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    getRaceForecastAccuracy(clubId)
      .then((data) => !cancelled && setState({ status: 'ready', data }))
      .catch((error) => !cancelled && setState({ status: 'error', message: toApiError(error).message || t('Could not load the forecast accuracy.') }));
    return () => {
      cancelled = true;
    };
  }, [clubId, reloadKey]);

  const infoButton = (
    <button type="button" className="g-btn g-btn-sm" aria-pressed={explain} aria-label={t('How the forecast is computed')}
      onClick={() => setExplain((open) => !open)}>
      <Info size={16} aria-hidden="true" />
    </button>
  );

  const items = state.status === 'ready' ? filterByDistance(state.data.items, filter) : [];
  const asidePanel = desktop && explain;

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        // Back and ⓘ share one row: the coach top bar shows the title, so a separate actions row would stay empty.
        leading={(
          <div className="flex min-w-0 items-center justify-between gap-3">
            <PageBackNavigation fallback={{ to: '/planning', label: t('Today') }} allowedOrigins={[{ to: '/me', label: t('You') }]} />
            {infoButton}
          </div>
        )}
        title={t('Forecast accuracy')}
      />

      {state.status === 'loading' ? (
        <GlassLoadingState label={t('Loading the forecast accuracy...')} />
      ) : state.status === 'error' ? (
        <GlassErrorState title={t('Could not load the forecast accuracy.')} description={state.message} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : (
        <div className="g-rf-layout" data-aside={asidePanel || undefined}>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">
              <StatTile label={t('Races checked')} value={String(state.data.checkedCount)} />
              <StatTile label={t('Waiting for a result')} value={String(state.data.pendingCount)} />
              <StatTile label={t('Average gap')} value={formatPercent(state.data.meanGapPercent)} />
              <StatTile label={t('Within the range')} value={state.data.withinRangePercent == null ? '—' : `${Math.round(state.data.withinRangePercent)}%`} />
            </div>
            <p className="g-small g-muted m-0">{whoIsCloser(state.data)}</p>

            <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={t('Distance')}>
              {DISTANCE_FILTERS.map((option) => (
                <button key={option} type="button" className="g-chip g-chip-sm" aria-pressed={filter === option} onClick={() => setFilter(option)}>
                  {distanceFilterLabel(option)}
                </button>
              ))}
            </div>

            {items.length === 0 ? (
              <GlassEmptyState title={t('No races yet')}
                description={t('Every athlete race gets a forecast up to 14 days before it. The result is added after the race.')} />
            ) : desktop ? (
              <GlassCard>
                <div className="g-table-scroll">
                  <table className="g-table g-rf-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('Athlete')}</th>
                        <th scope="col">{t('Race')}</th>
                        <th scope="col">{t('Confidence')}</th>
                        <th scope="col">{t('Forecast')}</th>
                        <th scope="col">{t('Range')}</th>
                        <th scope="col">{t("Athlete's goal")}</th>
                        <th scope="col">{t('Approved goal')}</th>
                        <th scope="col">{t('Actual')}</th>
                        <th scope="col">{t('Gap')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.eventId}>
                          <td>{item.athleteName}</td>
                          <td>{raceDistanceLabel(item.distanceKm)} · {raceDayText(item.date)}</td>
                          <td>{item.forecast ? <ConfidenceBadge confidence={item.forecast.confidence} /> : '—'}</td>
                          <td className="g-num"><bdi dir="ltr">{time(item.forecast?.forecastSeconds)}</bdi></td>
                          <td className="g-num"><bdi dir="ltr">{item.forecast ? `${time(item.forecast.ambitiousSeconds)}–${time(item.forecast.conservativeSeconds)}` : '—'}</bdi></td>
                          <td className="g-num"><bdi dir="ltr">{time(item.athleteGoalSeconds)}</bdi></td>
                          <td className="g-num"><bdi dir="ltr">{time(item.approvedGoalSeconds)}</bdi></td>
                          <td className="g-num">{resultText(item)}</td>
                          <td>{gapText(item) || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </GlassCard>
            ) : (
              <div className="flex min-w-0 flex-col gap-3">
                {items.map((item) => (
                  <GlassCard key={item.eventId} as="article">
                    <div className="flex min-w-0 flex-col gap-3">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col">
                          <span className="t-body font-semibold text-g-text">{item.athleteName}</span>
                          <span className="g-small g-muted">{raceDistanceLabel(item.distanceKm)} · {raceDayText(item.date)}</span>
                        </div>
                        {item.forecast ? <ConfidenceBadge confidence={item.forecast.confidence} /> : null}
                      </div>
                      <div className="g-rf-compare">
                        <div className="flex min-w-0 flex-col"><span className="g-label">{t('Forecast')}</span><span className="g-rf-time g-num"><bdi dir="ltr">{time(item.forecast?.forecastSeconds)}</bdi></span></div>
                        <div className="flex min-w-0 flex-col"><span className="g-label">{t('Approved goal')}</span><span className="g-rf-time g-num"><bdi dir="ltr">{time(item.approvedGoalSeconds)}</bdi></span></div>
                        <div className="flex min-w-0 flex-col"><span className="g-label">{t('Actual')}</span><span className="g-rf-time g-num">{resultText(item)}</span></div>
                      </div>
                      <span className="g-small g-muted">
                        {item.forecast ? <>{t('Range')} <span dir="ltr">{time(item.forecast.ambitiousSeconds)}–{time(item.forecast.conservativeSeconds)}</span></> : null}
                        {item.athleteGoalSeconds && item.athleteGoalSeconds !== item.approvedGoalSeconds ? <> · {t("Athlete's goal")} <span dir="ltr">{time(item.athleteGoalSeconds)}</span></> : null}
                        {gapText(item) ? <> · {gapText(item)}</> : null}
                      </span>
                    </div>
                  </GlassCard>
                ))}
              </div>
            )}
          </div>

          {asidePanel ? (
            <GlassCard as="aside" aria-label={t('How the forecast is computed')}>
              <div className="flex min-w-0 flex-col gap-4">
                <RaceForecastExplainer />
                <button type="button" className="g-btn g-btn-sm self-start" onClick={() => setExplain(false)}>{t('Close')}</button>
              </div>
            </GlassCard>
          ) : null}
        </div>
      )}

      {!desktop ? (
        <BottomSheet open={explain} onOpenChange={setExplain} size="lg" title={t('How the forecast is computed')}
          footer={<button type="button" className="g-btn" onClick={() => setExplain(false)}>{t('Close')}</button>}>
          <RaceForecastExplainer />
        </BottomSheet>
      ) : null}
    </div>
  );
}
