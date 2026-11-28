import { useNavigate } from 'react-router';
import { ChevronLeft, Dumbbell } from 'lucide-react';
import { cn } from '../ui/utils';
import { withBackNavigation } from '../../navigation/backNavigation';
import { STRENGTH_WORKOUTS, TOTAL_EXERCISES } from '../strength/strength-workouts.ts';

/** The way into the strength workouts: always there, one small card on Home. */
export function StrengthHomeCard({ className }: { className?: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={cn('st-home g-milky', className)}
      onClick={() => navigate('/strength', { state: withBackNavigation({}, { to: '/', label: 'Home' }) })}
      data-testid="strength-home-card"
    >
      <span className="st-home-ic"><Dumbbell aria-hidden="true" /></span>
      <span className="st-home-body">
        <b>אימוני כוח</b>
        <span>{STRENGTH_WORKOUTS.length} אימונים לרצים · {TOTAL_EXERCISES} תרגילים עם דמות</span>
      </span>
      <ChevronLeft className="st-home-go" aria-hidden="true" />
    </button>
  );
}
