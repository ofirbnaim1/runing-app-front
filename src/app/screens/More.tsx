import { Link, Navigate } from 'react-router';
import { ChevronLeft, Dumbbell, Lightbulb } from 'lucide-react';
import { PageHeader } from '../components/glass';
import { GlassAvatar } from '../components/glass/GlassAvatar';
import { STRENGTH_WORKOUTS } from '../components/strength/strength-workouts.ts';
import { TIPS } from '../components/tips/tips-content.ts';
import { withBackNavigation } from '../navigation/backNavigation';
import { useSession } from '../session-provider';
import { isTipsAudience } from '../utils/tipsAccess.ts';
import { isStrengthAudience } from '../utils/strengthAccess.ts';

/**
 * The page behind the last tab of the phone dock, built as the leading apps build it: the account on top
 * (the "אני" screen, which left the dock), then one menu list with a row per destination. A new capability
 * is one more row here, not one more card on Home.
 */
export function More() {
  const { authContext, athleteEmail } = useSession();
  // Every athlete has "עוד" (2026-12-22); the tips row only for the tips audience until they are released.
  if (!isStrengthAudience(athleteEmail)) return <Navigate to="/" replace />;
  const showTips = isTipsAudience(athleteEmail);
  const name = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
  const email = authContext?.user?.email?.trim() || '';
  const row = { textDecoration: 'none' } as const;
  const from = withBackNavigation({}, { to: '/more', label: 'עוד' });
  return (
    <div className="g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="more-page">
      <PageHeader title="עוד" />
      <div className="flex min-w-0 flex-col gap-4 lg:max-w-[820px]">
        <div className="tp-acc-card g-milky">
          <Link to="/me" className="tp-acc-row" style={row} data-testid="more-me">
            <GlassAvatar name={name} email={email} imageUrl={authContext?.user?.profileImageUrl?.trim() || ''} size="md" />
            <span className="tp-acc-body"><b>אני</b><span><bdi>{name}</bdi> · פרופיל, יעדים והגדרות</span></span>
            <ChevronLeft className="tp-acc-go" aria-hidden="true" />
          </Link>
        </div>
        <div className="tp-acc-card g-milky">
          {showTips ? (
            <div className="tp-acc-item">
              <Link to="/tips" state={from} className="tp-acc-row" style={row} data-testid="more-tips">
                <span className="tp-ic" data-topic="race"><Lightbulb aria-hidden="true" /></span>
                <span className="tp-acc-body"><b>טיפים</b><span>{TIPS.length} טיפים קצרים ממני</span></span>
                <ChevronLeft className="tp-acc-go" aria-hidden="true" />
              </Link>
            </div>
          ) : null}
          <div className="tp-acc-item">
            <Link to="/strength" state={from} className="tp-acc-row" style={row} data-testid="more-strength">
              <span className="tp-ic"><Dumbbell aria-hidden="true" /></span>
              <span className="tp-acc-body"><b>אימוני כוח</b><span>{STRENGTH_WORKOUTS.length} אימונים לרצים</span></span>
              <ChevronLeft className="tp-acc-go" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
