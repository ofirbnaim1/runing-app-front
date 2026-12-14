import { useNavigate } from 'react-router';
import { ChevronLeft, Lightbulb } from 'lucide-react';
import { cn } from '../ui/utils';
import { withBackNavigation } from '../../navigation/backNavigation';
import { TIPS, TIP_TOPICS } from '../tips/tips-content.ts';

/** The way into the tips corner: always there, one small card on Home beside the strength one. */
export function TipsHomeCard({ className }: { className?: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={cn('st-home tp-home g-milky', className)}
      onClick={() => navigate('/tips', { state: withBackNavigation({}, { to: '/', label: 'Home' }) })}
      data-testid="tips-home-card"
    >
      <span className="st-home-ic"><Lightbulb aria-hidden="true" /></span>
      <span className="st-home-body">
        <b>טיפים</b>
        <span>{TIPS.length} טיפים קצרים ממני · {TIP_TOPICS.length} נושאים</span>
      </span>
      <ChevronLeft className="st-home-go" aria-hidden="true" />
    </button>
  );
}
