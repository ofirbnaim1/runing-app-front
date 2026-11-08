import { useEffect, useState } from 'react';
import { approveRaceGoal, getRaceForecastDetail, type RaceForecastItem } from '../../../api/race-forecasts';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { BottomSheet, GlassLoadingState } from '../../glass';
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

/** "פירוט": the whole explanation of one suggestion, one scrolling page on the phone and a wide dialog on desktop. */
export function RaceForecastDetailSheet({ clubId, item, onOpenChange, onApproved, onAll }: Props) {
  const [past, setPast] = useState<RaceForecastItem[] | null>(null);
  const [race, setRace] = useState<RaceForecastItem | null>(item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tile, setTile] = useState<RangeTileKey>('goal');
  const desktop = useIsDesktopDialog();

  useEffect(() => {
    setRace(item);
    setPast(null);
    setError('');
    setTile('goal');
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
        onApproved(updated);
      })
      .catch((reason) => setError(toApiError(reason).message || t('Could not approve the goal.')))
      .finally(() => setBusy(false));
  };

  const forecast = race?.forecast ?? null;
  return (
    <BottomSheet
      open={item != null}
      onOpenChange={onOpenChange}
      size="xl"
      dismissible={!busy}
      title={race ? `${race.athleteName} · ${raceDistanceLabel(race.distanceKm)}` : ''}
      description={race ? `${raceDayText(race.date)} · ${daysUntilText(race.daysUntil)}` : undefined}
    >
      {race && forecast ? (
        <div className="flex min-w-0 flex-col gap-5">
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

          <CalibrationLine forecast={forecast} />
            <RangeTiles forecast={forecast} selected={tile} onSelect={setTile} />
          <ReadinessLine forecast={forecast} />

          <section className="flex min-w-0 flex-col gap-2">
            <h3 className="g-label m-0">{t('VDOT over 12 weeks')}</h3>
            <VdotChart forecast={forecast} />
          </section>

          <section className="flex min-w-0 flex-col gap-2">
            <h3 className="g-label m-0">{t('Breakdown')}</h3>
            <ForecastBreakdown forecast={forecast} split={desktop} />
          </section>

          {past == null ? <GlassLoadingState label={t('Loading earlier races...')} /> : <PastRacesTable races={past} onAll={onAll} />}

          <ApprovedSplits distanceKm={race.distanceKm} approvedSeconds={race.approvedGoalSeconds} />

          {!race.forecastFrozen ? (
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
