// Saved-accounts switcher per athlete. Only the global owner sees this card and can turn it on;
// everyone else gets nothing (the switcher is off by default for every user).
import { useEffect, useState } from 'react';
import { fetchAccountSwitch, saveAccountSwitch, type AccountSwitchDto } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { GlassCard } from '../../glass/GlassCard';
import { SegmentedControl } from '../../glass/SegmentedControl';

type Choice = 'off' | 'on';

export function AccountSwitchCard({ athleteId, bare = false }: { athleteId: string; bare?: boolean }) {
  const [state, setState] = useState<AccountSwitchDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setState(null);
    setError('');
    fetchAccountSwitch(athleteId)
      .then((next) => { if (active) setState(next); })
      .catch(() => { if (active) setState(null); });
    return () => { active = false; };
  }, [athleteId]);

  if (!state?.canManage) return null;

  const change = async (choice: Choice) => {
    const enabled = choice === 'on';
    if (enabled === state.enabled || saving) return;
    setSaving(true);
    setError('');
    try {
      setState(await saveAccountSwitch(athleteId, enabled));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const Shell = bare ? 'div' : GlassCard;
  return (
    <Shell {...(bare ? {} : { as: 'section', 'aria-labelledby': 'account-switch-heading' })} className="flex min-w-0 flex-col gap-3" data-testid="account-switch-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h3 id="account-switch-heading" className={bare ? 'g-label m-0' : 'g-h3 m-0'}>{t('Account switching')}</h3>
        {state.hasAccount ? (
          <SegmentedControl<Choice>
            ariaLabel={t('Account switching')}
            value={state.enabled ? 'on' : 'off'}
            onChange={(choice) => void change(choice)}
            options={[
              { value: 'off', label: t('Off'), disabled: saving },
              { value: 'on', label: t('On'), disabled: saving },
            ]}
          />
        ) : null}
      </div>
      <p className="g-small g-muted m-0">
        {state.hasAccount
          ? t('Lets this athlete keep several accounts on one device and switch between them without a password.')
          : t('The athlete has not signed in yet, so there is nothing to turn on.')}
      </p>
      {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
    </Shell>
  );
}
