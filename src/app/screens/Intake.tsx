import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { AthleteIntakeResponseDto } from '../api/contracts';
import { PageHeader } from '../components/glass';
import { ClubBrand } from '../components/brand/ClubBrand';
import { IntakeFlow } from '../components/intake/IntakeFlow';
import { IntakeFinish } from '../components/intake/IntakeFinish';
import { useSession } from '../session-provider';
import { t } from '../i18n/i18n.ts';

/** The intake questionnaire from the Home card: athletes from before it, and a coach's update request. */
export function Intake() {
  const navigate = useNavigate();
  const { refresh } = useSession();
  const [sent, setSent] = useState<AthleteIntakeResponseDto | null>(null);
  const [leaving, setLeaving] = useState(false);

  const home = async () => {
    setLeaving(true);
    // auth/me carries the card's state: refreshed so the Home card is gone.
    await refresh().catch(() => undefined);
    navigate('/', { replace: true });
  };

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-24 pt-safe lg:px-0 lg:pb-0 lg:pt-0" data-testid="intake-screen">
      <ClubBrand className="max-w-[720px]" />
      <PageHeader title={t('Intake questionnaire')} />
      {sent ? (
        <IntakeFinish firstRun={false} coachName={sent.coachName} firstWeekBy={sent.firstWeekBy} weekSent={sent.weekSent} onHome={() => void home()} busy={leaving} />
      ) : (
        <IntakeFlow mode="standalone" onExit={() => navigate(-1)} onSubmitted={(response) => setSent(response)} />
      )}
    </div>
  );
}
