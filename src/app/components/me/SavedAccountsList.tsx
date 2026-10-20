import { Check, ChevronRight, Plus } from 'lucide-react';
import { GlassAvatar, ToneBadge } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { formatUserRole } from '../../utils/formatters';
import type { SavedAccount } from '../../saved-accounts';
import { meRowClass } from './GarminSettingsCard';

type SavedAccountsListProps = {
  accounts: SavedAccount[];
  /** The account this device is signed into now, if any. */
  currentEmail?: string;
  onPick: (account: SavedAccount) => void;
  onAdd?: () => void;
};

/** Accounts signed in on this device: one tap opens another one, with no password while its sign-in lasts. */
export function SavedAccountsList({ accounts, currentEmail, onPick, onAdd }: SavedAccountsListProps) {
  const current = (currentEmail ?? '').trim().toLowerCase();
  return (
    <ul className="g-list m-0 flex min-w-0 list-none flex-col p-0" data-testid="saved-accounts">
      {accounts.map((account) => {
        const isCurrent = account.email === current;
        const label = account.name || account.email;
        return (
          <li key={account.email} className="min-w-0">
            <button
              type="button"
              disabled={isCurrent}
              aria-current={isCurrent || undefined}
              aria-label={isCurrent ? undefined : t('Switch to {name}', { name: label })}
              onClick={() => onPick(account)}
              className={`${meRowClass} w-full cursor-pointer border-0 bg-transparent text-start text-g-text hover:text-g-accent disabled:cursor-default disabled:hover:text-g-text`}
            >
              <GlassAvatar name={account.name} email={account.email} imageUrl={account.imageUrl} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold">{label}</span>
                {account.name ? <span className="g-small g-sub truncate" dir="ltr">{account.email}</span> : null}
              </span>
              <ToneBadge tone={account.role === 'athlete' ? 'actual' : 'neutral'}>{formatUserRole(account.role === 'owner' ? 'global_owner' : account.role)}</ToneBadge>
              {isCurrent ? (
                <Check className="h-4 w-4 shrink-0 text-g-accent" aria-label={t('Current account')} />
              ) : account.token ? (
                <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
              ) : (
                <span className="g-small g-sub shrink-0">{t('Needs password')}</span>
              )}
            </button>
          </li>
        );
      })}
      {onAdd ? (
        <li className="min-w-0">
          <button type="button" onClick={onAdd} className={`${meRowClass} w-full cursor-pointer border-0 bg-transparent text-start text-g-accent`}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Add account')}</span>
          </button>
        </li>
      ) : null}
    </ul>
  );
}
