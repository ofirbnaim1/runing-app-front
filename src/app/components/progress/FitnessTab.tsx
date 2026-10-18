import { useEffect, useMemo, useState } from 'react';
import type { TrainingLoadResponseDto } from '../../api/contracts';
import { fetchMyTrainingLoad, fetchMyWeeklySummary } from '../../api/runcompare';
import { useSession } from '../../session-provider';
import { AthleteFitnessSection } from '../fitness/AthleteFitnessSection';
import { GlassCard, GlassEmptyState, HrZoneBar } from '../glass';
import { computeZoneShares } from '../glass/glass-utils.ts';
import { readZoneMinutes } from '../../utils/weeklyInsight';
import { TrainingLoadCard } from './TrainingLoadCard';
import { t } from '../../i18n/i18n.ts';

/** The zone with the most time this week, as one sentence; null without data. */
export function describeZones(minutes: number[] | null): string | null {
  if (!minutes) return null;
  const { totalMinutes, zones } = computeZoneShares(minutes);
  if (totalMinutes <= 0) return null;
  const top = zones.reduce((best, zone) => (zone.minutes > best.minutes ? zone : best), zones[0]);
  return t('Most of this week, {percent}%, was in zone {zone} ({name}).', { percent: top.percent, zone: top.zone, name: t(top.name) });
}

/** Fitness tab: fitness and form, training load (TRIMP) and heart-rate zones, each with one sentence of meaning. */
export function FitnessTab() {
  const { authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const [load, setLoad] = useState<TrainingLoadResponseDto | null>(null);
  const [zones, setZones] = useState<number[] | null>(null);

  useEffect(() => {
    if (!isAthlete) return;
    let cancelled = false;
    fetchMyTrainingLoad(7).then((response) => { if (!cancelled) setLoad(response); }).catch(() => { if (!cancelled) setLoad(null); });
    fetchMyWeeklySummary().then((summary) => { if (!cancelled) setZones(readZoneMinutes(summary.zoneMinutes)); }).catch(() => { if (!cancelled) setZones(null); });
    return () => { cancelled = true; };
  }, [isAthlete]);

  const zoneSentence = useMemo(() => describeZones(zones), [zones]);

  if (!isAthlete) {
    return <GlassEmptyState title={t('Fitness is personal')} description={t('Fitness, training load and heart-rate zones are shown on the athlete account.')} />;
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-5" data-screen="progress-fitness">
      <div className="min-w-0 lg:col-span-2"><AthleteFitnessSection /></div>
      {load ? <TrainingLoadCard load={load} /> : null}
      {zones ? (
        <GlassCard as="section" aria-labelledby="progress-zones-title" className="flex min-w-0 flex-col gap-3">
          <h2 id="progress-zones-title" className="g-label m-0">{t('Time in heart-rate zones')}</h2>
          <HrZoneBar minutes={zones} />
          {zoneSentence ? <p className="g-small g-sub m-0" data-testid="zones-sentence">{zoneSentence}</p> : null}
        </GlassCard>
      ) : null}
    </div>
  );
}
