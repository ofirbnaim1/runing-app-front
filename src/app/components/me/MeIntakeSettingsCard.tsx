import { useEffect, useState } from 'react';
import { ChevronDown, ClipboardList, Loader2 } from 'lucide-react';
import { fetchIntakeSettings, saveIntakeSettings, type CoachIntakeSettingsDto } from '../../api/coach';
import { toApiError } from '../../api/client';
import { ChoiceChips, GlassCard, GroupedInputRow } from '../glass';
import { t } from '../../i18n/i18n.ts';

const FIRST_WEEK_DAYS = ['2', '3', '5', '7'] as const;

/**
 * Coach "אני": what the new athlete sees in the intake — the welcome line on the intro, the coach's name, and by when
 * the first week arrives (finish screen). Folded to one row until opened.
 */
export function MeIntakeSettingsCard({ rowClass }: { rowClass: string }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<CoachIntakeSettingsDto | null>(null);
  const [saved, setSaved] = useState<CoachIntakeSettingsDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!open || settings) return;
    fetchIntakeSettings()
      .then((data) => {
        setSettings(data);
        setSaved(data);
      })
      .catch((error) => setMessage({ tone: 'error', text: toApiError(error).message }));
  }, [open, settings]);

  const dirty = settings && saved && JSON.stringify(settings) !== JSON.stringify(saved);

  const save = async () => {
    if (!settings) return;
    setBusy(true);
    setMessage(null);
    try {
      const data = await saveIntakeSettings({ ...settings, welcomeText: settings.welcomeText.trim(), coachDisplayName: settings.coachDisplayName.trim() });
      setSettings(data);
      setSaved(data);
      setMessage({ tone: 'ok', text: t('Saved') });
    } catch (error) {
      setMessage({ tone: 'error', text: toApiError(error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard as="section" padding="sm" className="flex min-w-0 flex-col" data-testid="me-intake-settings">
      <button type="button" className={`${rowClass} cursor-pointer border-0 bg-transparent p-0 text-start text-g-text hover:text-g-accent`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <ClipboardList className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">{t('Intake questionnaire')}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-g-muted transition-transform${open ? ' rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open ? (
        <div className="flex min-w-0 flex-col gap-3 pt-2">
          {!settings && !message ? <Loader2 aria-hidden="true" className="mx-auto h-5 w-5 animate-spin text-g-muted" /> : null}
          {settings ? (
            <>
              <section className="g-glist-sec min-w-0">
                <h3 className="g-glist-title">{t('Welcome line for a new athlete')}</h3>
                <div className="g-milky g-intake-q">
                  <textarea
                    className="g-glist-textarea"
                    dir="auto"
                    rows={3}
                    maxLength={300}
                    aria-label={t('Welcome line for a new athlete')}
                    placeholder={t('For example: Glad you joined. Answer freely, there are no wrong answers.')}
                    value={settings.welcomeText}
                    onChange={(event) => setSettings({ ...settings, welcomeText: event.target.value })}
                  />
                </div>
                <p className="g-glist-note">{t('Shown on the first screen of the questionnaire, with your name.')}</p>
              </section>
              <div className="g-milky g-glist">
                <GroupedInputRow
                  label={t('Your name as athletes see it')}
                  value={settings.coachDisplayName}
                  onChange={(value) => setSettings({ ...settings, coachDisplayName: value })}
                  className="g-glist-input-wide"
                  dir="auto"
                  maxLength={40}
                />
              </div>
              <section className="g-glist-sec min-w-0">
                <h3 className="g-glist-title">{t('The first week arrives within (days)')}</h3>
                <div className="g-milky g-intake-q">
                  <ChoiceChips
                    ariaLabel={t('The first week arrives within (days)')}
                    value={String(settings.firstWeekDays)}
                    onChange={(value) => setSettings({ ...settings, firstWeekDays: Number(value) })}
                    options={FIRST_WEEK_DAYS.map((value) => ({ value, label: value }))}
                  />
                </div>
              </section>
              <div className="flex items-center justify-end gap-3">
                {message ? <span role="status" className={`g-small ${message.tone === 'ok' ? 'text-actual' : 'text-missed'}`}>{message.text}</span> : null}
                <button type="button" className="g-btn g-btn-accent g-btn-sm" disabled={!dirty || busy} onClick={() => void save()} data-testid="me-intake-save">
                  {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
                  {t('Save')}
                </button>
              </div>
            </>
          ) : message ? (
            <p role="alert" className="g-small m-0 text-missed">{message.text}</p>
          ) : null}
        </div>
      ) : null}
    </GlassCard>
  );
}
