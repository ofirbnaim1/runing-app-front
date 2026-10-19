// S10-02: coach roster chip: valid / certificate to review / sent back / expired / not filled in. Text plus tone, never colour alone.
import type { HealthDeclarationStatus } from '../../api/health-declaration';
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

export function HealthDeclarationChip({ status, className }: { status: HealthDeclarationStatus | string | null | undefined; className?: string }) {
  const known = normalizeStatus(status);
  return (
    <ToneBadge tone={STATUS_TONE[known]} className={className} title={statusLabel(known)}>
      <span data-testid="health-declaration-chip" data-status={known}>{statusLabel(known)}</span>
    </ToneBadge>
  );
}
