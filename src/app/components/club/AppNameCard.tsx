import { useEffect, useState } from 'react';
import { Check, Loader2, RotateCcw } from 'lucide-react';
import { fetchClubBranding, saveClubAppName } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import { APP_NAME_MAX_LENGTH, DEFAULT_APP_NAME, setAppName } from '../../brand';
import { useAppName } from '../../useAppName';
import { CollapsibleCard } from '../glass';
import { BrandNameReveal } from '../brand/BrandNameReveal';
import { t } from '../../i18n/i18n.ts';

/** Club owner setting: the app's name, revealed under the stopwatch on the opening screen and shown in the title. */
/** `plain`: only the body, for the club branding sheet on "You". */
export function AppNameCard({ plain = false }: { plain?: boolean } = {}) {
  const current = useAppName();
  const [saved, setSaved] = useState(current);
  const [draft, setDraft] = useState(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    fetchClubBranding().then((branding) => {
      if (!alive) return;
      const name = branding.appName?.trim() || DEFAULT_APP_NAME;
      setSaved(name);
      setDraft(name);
    }).catch(() => { /* the cached name stays in the field */ });
    return () => { alive = false; };
  }, []);

  const trimmed = draft.replace(/\s+/g, ' ').trim();
  const preview = trimmed || DEFAULT_APP_NAME;
  const dirty = preview !== saved;

  const save = async (value: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const branding = await saveClubAppName(value === DEFAULT_APP_NAME ? '' : value);
      const name = branding.appName?.trim() || DEFAULT_APP_NAME;
      setAppName(branding.appName);
      setSaved(name);
      setDraft(name);
      setMessage({ kind: 'ok', text: t('The app name was updated.') });
    } catch (err) {
      setMessage({ kind: 'error', text: toApiError(err).message || t('Could not save the app name. Try again.') });
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <>
      <p className="g-small g-sub m-0 leading-relaxed">{t('Everyone in the club sees this name: it appears under the stopwatch on the opening screen, and it is the title of the app.')}</p>
      <div className="flex min-h-24 items-center justify-center rounded-g-md border border-g-hair px-3 py-4" data-testid="app-name-preview">
        <BrandNameReveal name={preview} loop className="w-full max-w-[16rem]" />
      </div>
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className="g-small g-muted">{t('Name')}</span>
        <input
          className="g-input text-[16px]"
          value={draft}
          maxLength={APP_NAME_MAX_LENGTH}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && dirty && !busy) void save(preview); }}
          data-testid="app-name-input"
        />
        <span className="g-small g-muted">{t('Up to {count} characters. Leave empty to use {name}.', { count: APP_NAME_MAX_LENGTH, name: DEFAULT_APP_NAME })}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={busy || !dirty} onClick={() => void save(preview)} data-testid="app-name-save">
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          {t('Save name')}
        </button>
        {saved !== DEFAULT_APP_NAME ? (
          <button type="button" className="g-btn g-btn-sm" disabled={busy} onClick={() => void save(DEFAULT_APP_NAME)}>
            <RotateCcw aria-hidden="true" />
            {t('Restore {name}', { name: DEFAULT_APP_NAME })}
          </button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className={`m-0 min-h-5 text-sm ${message?.kind === 'error' ? 'text-[var(--g-negative)]' : 'text-g-muted'}`}>{message?.text ?? ''}</p>
    </>
  );

  if (plain) {
    return (
      <section aria-label={t('App name')} className="flex min-w-0 flex-col gap-3" data-testid="settings-app-name">
        <h3 className="g-label m-0">{t('App name')}</h3>
        {body}
      </section>
    );
  }
  return (
    <CollapsibleCard cardId="settings-app-name" storageId="settings.appName" title={t('App name')} forceOpen={message?.kind === 'error'}>
      {body}
    </CollapsibleCard>
  );
}
