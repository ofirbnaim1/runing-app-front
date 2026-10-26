import { useEffect, useState } from 'react';
import { BottomSheet } from '../glass';
import { GenderField } from './GenderField';
import { fetchMyProfile, updateMyProfile } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import type { Gender } from '../../api/contracts';
import { markGenderAsked, shouldAskGender, wasGenderAsked } from '../../utils/me';
import { useSession } from '../../session-provider';
import { t } from '../../i18n/i18n.ts';

// One check per person per page load: the shell mounts on every route, the profile is read once.
let checkedFor = '';

// The notifications prompt waits for this one, so two sheets never open together.
let settledFor = '';
const settleListeners = new Set<() => void>();
function settle(userKey: string) {
  settledFor = userKey;
  settleListeners.forEach((listener) => listener());
}

/** Calls `listener` once the gender question is answered, skipped or not needed for this person. */
export function whenGenderPromptSettled(userKey: string, listener: () => void): () => void {
  if (settledFor === userKey) {
    listener();
    return () => undefined;
  }
  const wrapped = () => { if (settledFor === userKey) listener(); };
  settleListeners.add(wrapped);
  return () => { settleListeners.delete(wrapped); };
}

/**
 * The one optional question a new athlete is asked: gender, so the app can word things for them ("אני כרץ" / "אני כרצה").
 * It appears once, after the forced screens, only when the server supports the field and has no answer. Skipping is normal.
 */
export function GenderPrompt() {
  const { authContext } = useSession();
  const userKey = authContext?.user?.email?.trim().toLowerCase() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<Gender>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAthlete || !userKey || checkedFor === userKey) return undefined;
    // Cheap exit before any request: already asked on this device.
    if (wasGenderAsked(userKey)) {
      settle(userKey);
      return undefined;
    }
    checkedFor = userKey;
    let alive = true;
    fetchMyProfile()
      .then((profile) => {
        if (alive && shouldAskGender(profile, undefined, userKey)) setOpen(true);
        else settle(userKey);
      })
      .catch(() => { settle(userKey); /* the question is optional: stay quiet */ });
    return () => { alive = false; };
  }, [isAthlete, userKey]);

  const finish = () => {
    markGenderAsked(userKey);
    setOpen(false);
    settle(userKey);
  };

  const save = async () => {
    if (!value) {
      finish();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateMyProfile({ gender: value });
      finish();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  if (!isAthlete) return null;
  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!next && !saving) finish(); }}
      size="sm"
      title={t('One quick question')}
      description={t('How should the app address you? It only changes the wording, and you can change it later in You.')}
      data-testid="gender-prompt"
      footer={(
        <>
          <button type="button" className="g-btn" disabled={saving} onClick={finish}>{t('Skip')}</button>
          <button type="button" className="g-btn g-btn-accent" disabled={saving || !value} onClick={() => void save()}>{saving ? t('Saving...') : t('Save')}</button>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <GenderField value={value} onChange={setValue} disabled={saving} />
        {error ? <p role="alert" className="g-small m-0 text-[var(--g-negative)]">{error}</p> : null}
      </div>
    </BottomSheet>
  );
}
