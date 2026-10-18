// S10-02: coach roster chip: signed / expired / missing. Text plus tone, never colour alone.
import type { HealthDeclarationStatus } from '../../api/health-declaration';
import { statusLabel } from '../../utils/healthDeclaration.ts';
import { ToneBadge } from '../glass/StatusBadge';
import type { GlassTone } from '../glass/glass-utils.ts';

const STATUS_TONE: Record<HealthDeclarationStatus, GlassTone> = {
  valid: 'good',
  expired: 'partial',
  missing: 'bad',
};

export function HealthDeclarationChip({ status, className }: { status: HealthDeclarationStatus | string | null | undefined; className?: string }) {
  const known = status === 'valid' || status === 'expired' || status === 'missing' ? status : 'missing';
  return (
    <ToneBadge tone={STATUS_TONE[known]} className={className} title={statusLabel(known)}>
      <span data-testid="health-declaration-chip" data-status={known}>{statusLabel(known)}</span>
    </ToneBadge>
  );
}
