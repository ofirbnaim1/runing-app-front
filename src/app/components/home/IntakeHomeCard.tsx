import { ClipboardList } from 'lucide-react';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';

/**
 * Home card for an athlete who has not filled the intake questionnaire yet (an athlete from before the
 * questionnaire) or whose coach asked for an update. Gone once the questionnaire is sent.
 */
export function IntakeHomeCard({ onOpen }: { onOpen: () => void }) {
  return (
    <GlassCard
      padding="sm"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      role="region"
      aria-label={t('Intake questionnaire')}
      data-testid="intake-home-card"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="g-intake-icon !h-10 !w-10 !rounded-[12px]" aria-hidden="true"><ClipboardList /></span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="g-h3 m-0">{t('Intake questionnaire')}</h2>
          <p className="g-small g-sub m-0">{t('Your coach would like to know you a little better. 6 short screens, about 4 minutes.')}</p>
        </div>
      </div>
      <button type="button" onClick={onOpen} className="g-btn g-btn-sm g-btn-accent shrink-0">
        {t('Fill in the questionnaire')}
      </button>
    </GlassCard>
  );
}
