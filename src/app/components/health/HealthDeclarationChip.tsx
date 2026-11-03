// S10-02: coach roster chip: valid / certificate to review / sent back / expired / not filled in. Text plus tone, never colour alone.
// The heart icon says what the status is about; withLabel adds "Health declaration" where no heading around it does (the peek).
import { HeartPulse } from 'lucide-react';
import type { HealthDeclarationStatus } from '../../api/health-declaration';
import { t } from '../../i18n/i18n.ts';
import { normalizeStatus, statusLabel } from '../../utils/healthDeclaration.ts';
import { ToneBadge } from '../glass/StatusBadge';
import type { GlassTone } from '../glass/glass-utils.ts';

const STATUS_TONE: Record<HealthDeclarationStatus, GlassTone> = {
  valid: 'good',
  // A certificate waits for the coach, or was sent back to the athlete: amber, not an alarm.
  pending_review: 'partial',
  rejected: 'partial',
  expired: 'bad',
  missing: 'neutral',
};

export function HealthDeclarationChip({ status, className, withLabel = false }: { status: HealthDeclarationStatus | string | null | undefined; className?: string; withLabel?: boolean }) {
  const known = normalizeStatus(status);
  const full = t('Health declaration · {status}', { status: statusLabel(known) });
  return (
    <ToneBadge tone={STATUS_TONE[known]} className={className} title={full}>
      <HeartPulse className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span data-testid="health-declaration-chip" data-status={known} aria-label={full}>{withLabel ? full : statusLabel(known)}</span>
    </ToneBadge>
  );
}
