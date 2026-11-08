import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import { approveRaceGoal, getRaceForecastDetail, type RaceForecastItem } from '../../../api/race-forecasts';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { BottomSheet, GlassLoadingState, SegmentedControl } from '../../glass';
import { useIsDesktopDialog } from '../../ui/bottom-sheet';
import { formatDuration } from '../../coach-board/race-plan.ts';
import { daysUntilText, raceDayText, raceDistanceLabel, racePace, readinessPercent } from '../../../utils/raceForecast.ts';
import {
  CalibrationLine,
  ApprovedSplits,
  ConfidenceBadge,
  ForecastBreakdown,
  GoalAdjuster,
  PastRacesTable,
  RangeTiles,
  rangeTileSeconds,
  type RangeTileKey,
  ReadinessLine,
  VdotChart,
} from './RaceForecastParts';

type Props = {
  clubId: string;
  item: RaceForecastItem | null;
  onOpenChange: (open: boolean) => void;
  onApproved: (item: RaceForecastItem) => void;
  onAll: () => void;
};

type WidePanel = 'breakdown' | 'past' | 'splits';

/**
 * "פירוט": the whole explanation of one suggestion. Phone: one scrolling page. Computer: a wide dialog that never
 * scrolls, like the athlete forecast: the summary on one side, the breakdown / earlier races / pace table on the
 * other (each scrolls inside its own panel), and the goal approval in the footer.
 */
export function RaceForecastDetailSheet({ clubId, item, onOpenChange, onApproved, onAll }: Props) {
  const [past, setPast] = useState<RaceForecastItem[] | null>(null);
  const [race, setRace] = useState<RaceForecastItem | null>(item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tile, setTile] = useState<RangeTileKey>('goal');
  const [customGoal, setCustomGoal] = useState(false);
  const [panel, setPanel] = useState<WidePanel>('breakdown');
  const wide = useIsDesktopDialog();

  useEffect(() => {
    setRace(item);
    setPast(null);
    setError('');
    setTile('goal');
    setCustomGoal(false);
    setPanel('breakdown');
    if (!item) return;
    let cancelled = false;
    getRaceForecastDetail(clubId, item.eventId)
      .then((detail) => {
        if (cancelled) return;
        setRace(detail.race);
        setPast(detail.pastRaces);
      })
      .catch(() => {
        if (!cancelled) setPast([]);
      });
    return () => {
      cancelled = true;
    };
  }, [clubId, item]);

  const approve = (goalSeconds: number) => {
    if (!race) return;
    setBusy(true);
    setError('');
    approveRaceGoal(clubId, race.eventId, { source: 'coach', goalSeconds })
      .then((updated) => {
        setRace(updated);
        setCustomGoal(false);
        onApproved(updated);
      })
      .catch((reason) => setError(toApiError(reason).message || t('Could not approve the goal.')))
      .finally(() => setBusy(false));
  };

  const forecast = race?.forecast ?? null;
  const canApprove = Boolean(race && forecast && !race.forecastFrozen);
  const pastRaces = past == null ? <GlassLoadingState label={t('Loading earlier races...')} /> : <PastRacesTable races={past} onAll={onAll} />;
  const splits = race ? <ApprovedSplits distanceKm={race.distanceKm} approvedSeconds={race.approvedGoalSeconds} /> : null;

  // Computer footer: approve the chosen tile in one row, "זמן אחר" opens the time field in the summary column.
  const footer = wide && race && forecast && canApprove && !customGoal ? (
    <div className="g-rf-wide-footer">
      <button type="button" className="g-btn g-btn-accent justify-center" disabled={busy} onClick={() => approve(rangeTileSeconds(forecast, tile))}>
        <Target className="h-4 w-4" aria-hidden="true" />
        {t('Set {time} as the goal for {race}', { time: formatDuration(rangeTileSeconds(forecast, tile)), race: race.title })}
      </button>
      <button type="button" className="g-btn" disabled={busy} onClick={() => setCustomGoal(true)}>{t('Other time')}</button>
      {error ? <p className="g-small text-partial m-0" role="alert">{error}</p> : null}
      <span className="g-small g-muted g-rf-wide-footer-note">
        {race.approvedGoalSeconds
          ? t('Approved goal today {time} · the athlete sees the new goal and the race pace table', { time: formatDuration(race.approvedGoalSeconds) })
          : t('The athlete sees the new goal and the race pace table')}
      </span>
    </div>
  ) : undefined;

  const headline = race && forecast ? (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="g-label">{t('Suggested goal time')}</span>
        <ConfidenceBadge confidence={forecast.confidence} />
      </div>
      <div className="flex min-w-0 items-baseline gap-3">
        <span className="g-rf-forecast g-num" dir="ltr">{formatDuration(forecast.forecastSeconds)}</span>
        <span className="g-small g-muted">{t('Pace {pace} per km', { pace: racePace(rangeTileSeconds(forecast, tile), race.distanceKm) })}</span>
      </div>
      <span className="g-small g-muted">
        {t('Based on 12 weeks · {runs} steady runs · {blocks} key blocks · readiness {percent}%', {
          runs: String(forecast.steadyRuns),
          blocks: String(forecast.blocks.length),
          percent: String(readinessPercent(forecast)),
        })}
      </span>
    </div>
  ) : null;

  return (
    <BottomSheet
      open={item != null}
      onOpenChange={onOpenChange}
      size={wide ? 'wide' : 'xl'}
      dismissible={!busy}
      title={race ? `${race.athleteName} · ${raceDistanceLabel(race.distanceKm)}` : ''}
      description={race ? `${raceDayText(race.date)} · ${daysUntilText(race.daysUntil)}` : undefined}
      footer={footer}
      data-testid="race-forecast-detail"
    >
      {race && forecast && wide ? (
        <div className="g-rf-wide">
          <div className="g-rf-wide-summary">
            {headline}
            <CalibrationLine forecast={forecast} />
            <RangeTiles forecast={forecast} selected={tile} onSelect={setTile} />
            {customGoal && canApprove ? (
              <section className="flex min-w-0 flex-col gap-2" data-testid="forecast-custom-goal">
                <h3 className="g-label m-0">{race.approvedGoalSeconds ? t('Change the approved goal') : t('Approve a goal')}</h3>
                <GoalAdjuster
                  initialSeconds={race.approvedGoalSeconds ?? rangeTileSeconds(forecast, tile)}
                  distanceKm={race.distanceKm}
                  busy={busy}
                  onApprove={approve}
                  onCancel={() => setCustomGoal(false)}
                />
                {error ? <p className="g-small text-partial m-0" role="alert">{error}</p> : null}
              </section>
            ) : (
              <section className="flex min-w-0 flex-col gap-2">
                <h3 className="g-label m-0">{t('VDOT over 12 weeks')}</h3>
                <VdotChart forecast={forecast} />
              </section>
            )}
          </div>
          <section className="g-rf-wide-ladder" aria-label={t('Breakdown')}>
            <SegmentedControl<WidePanel>
              ariaLabel={t('Breakdown')}
              value={panel}
              onChange={setPanel}
              className="self-start"
              options={[
                { value: 'breakdown', label: t('Breakdown') },
                { value: 'past', label: t('Earlier races') },
                { value: 'splits', label: t('Pace table') },
              ]}
            />
            {panel === 'breakdown' ? (
              <ForecastBreakdown forecast={forecast} split />
            ) : (
              <div className="g-rf-wide-panel" data-testid={`race-forecast-panel-${panel}`}>
                {panel === 'past' ? pastRaces : splits}
              </div>
            )}
          </section>
        </div>
      ) : race && forecast ? (
        <div className="flex min-w-0 flex-col gap-5">
          {headline}
          <CalibrationLine forecast={forecast} />
          <RangeTiles forecast={forecast} selected={tile} onSelect={setTile} />
          <ReadinessLine forecast={forecast} />

          <section className="flex min-w-0 flex-col gap-2">
            <h3 className="g-label m-0">{t('VDOT over 12 weeks')}</h3>
            <VdotChart forecast={forecast} />
          </section>

          <section className="flex min-w-0 flex-col gap-2">
            <h3 className="g-label m-0">{t('Breakdown')}</h3>
            <ForecastBreakdown forecast={forecast} />
          </section>

          {pastRaces}
          {splits}

          {canApprove ? (
            <section className="flex min-w-0 flex-col gap-2">
              <h3 className="g-label m-0">{race.approvedGoalSeconds ? t('Change the approved goal') : t('Approve a goal')}</h3>
              <GoalAdjuster initialSeconds={race.approvedGoalSeconds ?? forecast.forecastSeconds} distanceKm={race.distanceKm} busy={busy} onApprove={approve} />
              {error ? <p className="g-small text-partial m-0" role="alert">{error}</p> : null}
            </section>
          ) : null}
        </div>
      ) : race ? (
        <p className="t-body g-muted m-0">{t('Not enough runs from the last 12 weeks for a forecast.')}</p>
      ) : null}
    </BottomSheet>
  );
}
