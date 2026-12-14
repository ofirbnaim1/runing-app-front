import { ChevronLeft, History } from 'lucide-react';
import { useNavigate } from 'react-router';
import { t } from '../../i18n/i18n.ts';
import { withBackNavigation } from '../../navigation/backNavigation';
import { PAST_RUNS_PATH, isPastRunsCardShown } from '../../utils/historyImport';
import { cn } from '../ui/utils';
import { usePastRunsStatus } from './usePastRunsStatus';

/**
 * Home card that opens the past-runs screen: the whole card is the button. It stays until the athlete's
 * past runs are in (imported by them or by the coach), and shows only where the athlete side is open.
 */
export function PastRunsHomeCard({ enabled, className }: { enabled: boolean; className?: string }) {
  const navigate = useNavigate();
  const { status } = usePastRunsStatus(enabled);
  if (!enabled || !isPastRunsCardShown(status)) return null;

  return (
    <button
      type="button"
      className={cn('st-home g-milky', className)}
      onClick={() => navigate(PAST_RUNS_PATH, { state: withBackNavigation({}, { to: '/', label: 'Home' }) })}
      data-testid="past-runs-home-card"
    >
      <span className="st-home-ic"><History aria-hidden="true" /></span>
      <span className="st-home-body">
        <b>{t('Your past runs')}</b>
        <span>{status?.requestedAt ? t('When the file reaches your email, choose it here') : t('So I can fit your plan from day one')}</span>
      </span>
      <ChevronLeft className="st-home-go" aria-hidden="true" />
    </button>
  );
}
