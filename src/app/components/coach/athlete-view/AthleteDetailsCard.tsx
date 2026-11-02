import type { ReactNode } from 'react';
import type { Athlete, AthleteGroup } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { HealthDeclarationCard } from '../../health/HealthDeclarationCard';
import { PaymentPlanCard } from '../../payments/PaymentPlanCard';
import { GlassCard } from '../../glass';
import { AccountSwitchCard } from './AccountSwitchCard';
import { describeAthleteGender } from './AthleteBasicsCard';

function Row({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-4 px-4 py-3" data-testid={testId}>
      <span className="g-small g-sub shrink-0">{label}</span>
      <span className="t-body min-w-0 text-end text-g-text">{children}</span>
    </div>
  );
}

/** A block of the list that hosts an existing card's content (health, payment, account) between hairlines. */
function Block({ children }: { children: ReactNode }) {
  return <div className="min-w-0 px-4 py-3.5 empty:hidden">{children}</div>;
}

/**
 * "Details and payment": one milky grouped list instead of five cards. Rows for the email, the group and the
 * gender; then the health declaration, the monthly subscription and (for the owner) account switching,
 * each with the same logic and actions as before.
 */
export function AthleteDetailsCard({ athlete, groups }: { athlete: Athlete; groups: ReadonlyArray<AthleteGroup> }) {
  const memberGroups = groups.filter((group) => group.memberAthleteIds.includes(athlete.athleteId));
  const gender = describeAthleteGender(athlete.gender);
  const email = athlete.email?.trim();
  return (
    <GlassCard as="section" padding="none" aria-labelledby="athlete-details-title" className="g-milky flex min-w-0 flex-col divide-y divide-[var(--g-hair-soft)] overflow-hidden" data-testid="athlete-details-card">
      <h2 className="g-label m-0 px-4 pb-1 pt-4" id="athlete-details-title">{t('Details and payment')}</h2>
      <Row label={t('Email')} testId="details-email">
        {email ? <bdi dir="ltr" className="g-num break-all">{email}</bdi> : <span className="g-muted">{t('Not set')}</span>}
      </Row>
      <Row label={t('Group')} testId="details-group">
        {memberGroups.length > 0 ? memberGroups.map((group) => group.name || t('Unnamed group')).join(' · ') : <span className="g-muted">{t('No group')}</span>}
      </Row>
      {gender ? <Row label={t('Gender')}>{gender}</Row> : null}
      <Block><HealthDeclarationCard athleteId={athlete.athleteId} bare /></Block>
      <Block><PaymentPlanCard athleteId={athlete.athleteId} bare /></Block>
      <AccountBlock athleteId={athlete.athleteId} />
    </GlassCard>
  );
}

// The account row only exists for the owner: the card renders nothing for everyone else, and so must its block.
function AccountBlock({ athleteId }: { athleteId: string }) {
  return (
    <div className="min-w-0 px-4 py-3.5 empty:hidden" data-testid="details-account">
      <AccountSwitchCard athleteId={athleteId} bare />
    </div>
  );
}
