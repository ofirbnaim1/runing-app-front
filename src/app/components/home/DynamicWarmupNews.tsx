import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { BottomSheet, useIsDesktopDialog } from '../ui/bottom-sheet';
import { withBackNavigation } from '../../navigation/backNavigation';
import { t } from '../../i18n/i18n.ts';
import { getAthletePlannedWorkoutDetail } from '../../api/coach';
import type { AthleteWorkoutListItemDto } from '../../api/contracts';
import { readFlag, writeFlag } from '../../utils/appMove.ts';
import { toTodayKey } from '../../utils/homeToday';
import { NEWS_DRILL, NEWS_KEY, upcomingPlannedIds } from '../../utils/dynamicWarmupNews.ts';
import { DRILLS, hasDynamicWarmup } from '../planning/dynamic-warmup.ts';
import { DrillStage, landOnDrills } from '../planning/DynamicWarmup';

type Props = { athleteEmail: string; clubId: string; workouts: ReadonlyArray<AthleteWorkoutListItemDto> };

/**
 * One time only: the new drills, on Home. It shows once the nearest coming workout with a warm-up block is known, and
 * the only way out is that workout, which opens on the drills chapter. Nothing shows when no coming workout warms up.
 */
export function DynamicWarmupNews({ athleteEmail, clubId, workouts }: Props) {
  const navigate = useNavigate();
  const desktop = useIsDesktopDialog();
  const [target, setTarget] = useState<string | null>(null);
  const [done, setDone] = useState(() => readFlag(NEWS_KEY));
  // Every athlete, once per device (2026-11-26: opened to all after the owner checked it on his phone).
  const wanted = !done && Boolean(clubId) && Boolean(athleteEmail);
  const candidates = wanted ? upcomingPlannedIds(workouts, toTodayKey(new Date())).join(',') : '';

  useEffect(() => {
    setTarget(null);
    if (!candidates) return undefined;
    let cancelled = false;
    void (async () => {
      for (const id of candidates.split(',')) {
        const detail = await getAthletePlannedWorkoutDetail(id, { clubId, athleteEmail }).catch(() => null);
        if (cancelled) return;
        if (hasDynamicWarmup(detail?.resolvedSteps)) { setTarget(id); return; }
      }
    })();
    return () => { cancelled = true; };
  }, [athleteEmail, candidates, clubId]);

  if (!wanted || !target) return null;
  const go = () => {
    writeFlag(NEWS_KEY);
    setDone(true);
    landOnDrills();
    navigate(`/workouts/scheduled/${target}`, { state: withBackNavigation({}, { to: '/', label: t('Home') }) });
  };
  return (
    <BottomSheet
      open
      onOpenChange={() => {}}
      dismissible={false}
      size="xl"
      focusDialog
      className="dw-news"
      data-testid="dynamic-warmup-news"
      title={<><span className="dw-news-tag">{t('New drills tag')}</span><span className="dw-news-name">{t('Dynamic warm-up')}</span></>}
      description={t('Dynamic warm-up news text')}
      footer={<button type="button" className="g-btn g-btn-accent g-btn-block" onClick={go}>{t('See it in the coming workout')}</button>}
    >
      {/* The same figure as in the drill player: it moves, and a finger or the mouse turns it all the way round. */}
      <div className="dw-news-stage"><DrillStage id={NEWS_DRILL} name={t(DRILLS.find((drill) => drill.id === NEWS_DRILL)!.name)} desktop={desktop} /></div>
    </BottomSheet>
  );
}
