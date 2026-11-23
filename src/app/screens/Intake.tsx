import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { AthleteIntakeResponseDto } from '../api/contracts';
import { PageHeader } from '../components/glass';
import { ClubBrand } from '../components/brand/ClubBrand';
import { IntakeFlow } from '../components/intake/IntakeFlow';
import { IntakeFinish } from '../components/intake/IntakeFinish';
import { useSession } from '../session-provider';
import { t } from '../i18n/i18n.ts';

/** The intake questionnaire from the Home card, when the coach asked for an update. */
export function Intake() {
  const navigate = useNavigate();
  const { refresh, markIntakeSent } = useSession();
  const [sent, setSent] = useState<AthleteIntakeResponseDto | null>(null);
  const [leaving, setLeaving] = useState(false);

  const submitted = (response: AthleteIntakeResponseDto) => {
    setSent(response);
    // The Home card is gone however the athlete leaves this page (the menu, back), not only by the
    // finish button (2026-11-23: it stayed on Home after sending).
    markIntakeSent();
  };

  const home = async () => {
    setLeaving(true);
    // auth/me carries the card's state: refreshed so the Home card is gone.
    await refresh().catch(() => undefined);
    navigate('/', { replace: true });
  };

  return (
    // The page ends exactly at the docked footer's stuck line, so the footer never rises at the end of the scroll.
    <div className={`g-page-stack flex w-full min-w-0 flex-col px-4 pt-safe lg:px-0 lg:pb-0 lg:pt-0 ${sent ? 'pb-24' : 'g-intake-page'}`} data-testid="intake-screen">
      {/* The finish card carries the club and the ✓ itself: no page title or club row above it (2026-11-23). */}
      {sent ? null : <ClubBrand className="max-w-[720px]" />}
      {sent ? null : <PageHeader title={t('Intake questionnaire')} />}
      {sent ? (
        <IntakeFinish firstRun={false} coachName={sent.coachName} weekSent={sent.weekSent} onHome={() => void home()} busy={leaving} />
      ) : (
        <IntakeFlow mode="standalone" onExit={() => navigate(-1)} onSubmitted={submitted} />
      )}
    </div>
  );
}
