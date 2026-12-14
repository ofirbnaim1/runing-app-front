import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronLeft, Flag } from 'lucide-react';
import { cn } from '../ui/utils';
import { withBackNavigation } from '../../navigation/backNavigation';
import { fetchMyGoals } from '../../api/goals';
import { pickNearestGoal } from '../../utils/goalsTimeline.ts';
import { daysBeforeLabel } from '../tips/tips-content.ts';
import { type RaceRoad } from '../tips/tips-road.ts';
import { roadFor } from '../tips/tipsDemo.ts';

/**
 * The visible door to the tips: on Home only in the week before a race, under the goal card (which already
 * says the race and the days left, so this card does not repeat them). It opens the tip of the current step.
 */
export function TipsRoadHomeCard({ email, className }: { email: string | null | undefined; className?: string }) {
  const navigate = useNavigate();
  const [road, setRoad] = useState<RaceRoad | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchMyGoals()
      .then((data) => { if (!cancelled) setRoad(roadFor(pickNearestGoal(data.items ?? []), email)); })
      .catch(() => { if (!cancelled) setRoad(roadFor(null, email)); });
    return () => { cancelled = true; };
  }, [email]);
  const now = road?.steps.find((step) => step.state === 'now') ?? null;
  if (!road || !now) return null;
  return (
    <button
      type="button"
      className={cn('tp-hroad g-milky', className)}
      onClick={() => navigate(`/tips?tip=${now.tip.id}`, { state: withBackNavigation({}, { to: '/', label: 'Home' }) })}
      data-testid="tips-road-home-card"
    >
      <span className="tp-hroad-top">
        <span className="tp-road-eyebrow"><Flag aria-hidden="true" />הדרך למירוץ</span>
        <ChevronLeft className="tp-hroad-go" aria-hidden="true" />
      </span>
      <span className="tp-hroad-dots" aria-hidden="true">
        {road.steps.map((step) => <i key={step.tip.id} data-state={step.state} />)}
      </span>
      <span className="tp-hroad-now">
        <em>הטיפ של עכשיו · {daysBeforeLabel(now.days)}</em>
        <b>{now.tip.title}</b>
      </span>
    </button>
  );
}
