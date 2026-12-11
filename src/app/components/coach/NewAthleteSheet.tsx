import { useState, type ReactNode } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { t, tFor, type ViewerGender } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { AppSelect, BottomSheet } from '../glass';
import { buildInviteMessage, splitInviteBold } from '../../utils/athletesScreen.ts';

export type NewAthleteStep = 0 | 1 | 2;

export type CreatedAthleteSummary = {
  name: string;
  email: string;
  temporaryPassword: string;
  /** The gender the coach chose, so the invite reads שלח / שלחי; '' = neutral. */
  gender?: ViewerGender;
  /** Set when the athlete exists but joining the chosen group failed. */
  groupWarning?: string;
};

export type NewAthleteSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  step: NewAthleteStep;
  /** Step 1: the details form (identity, gender, running details). */
  details: ReactNode;
  groupOptions: ReadonlyArray<{ value: string; label: string }>;
  groupId: string;
  onGroupChange: (groupId: string) => void;
  saving: boolean;
  error: string;
  created: CreatedAthleteSummary | null;
  onNext: () => void;
  onBack: () => void;
  onCreate: () => void;
  /** Where the athlete signs in; defaults to this app's sign-in page. */
  signInLink?: string;
};

const STEP_LABELS = [() => t('Details'), () => t('Group'), () => t('Invite')];

function Stepper({ step }: { step: NewAthleteStep }) {
  return (
    <ol className="m-0 flex list-none items-center gap-2 p-0" aria-label={t('Steps')}>
      {STEP_LABELS.map((label, index) => (
        <li key={index} className="flex min-w-0 flex-1 flex-col gap-1.5" aria-current={index === step ? 'step' : undefined}>
          <span className={cn('h-1 rounded-full', index <= step ? 'bg-[var(--g-accent-strong)]' : 'bg-white/10')} />
          <span className={cn('t-caption', index === step ? 'font-semibold text-g-text' : 'text-g-muted')}>
            {index + 1}. {label()}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * "New athlete" as three steps in one sheet: details (with the optional gender), group, invite by link.
 * The athlete is created at the end of step 2; step 3 shows what to send. Presentational: the screen owns
 * the form state and the create call.
 */
export function NewAthleteSheet(props: NewAthleteSheetProps) {
  const { open, onOpenChange, step, details, groupOptions, groupId, onGroupChange, saving, error, created, onNext, onBack, onCreate } = props;
  const [copied, setCopied] = useState(false);
  const link = props.signInLink ?? (typeof window !== 'undefined' ? `${window.location.origin}/login` : '');
  const message = created ? buildInviteMessage({ link, email: created.email, temporaryPassword: created.temporaryPassword, name: created.name, gender: created.gender }) : '';
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text: message });
    } catch {
      // The coach closed the share sheet: nothing to do.
    }
  };

  const footer = step === 0 ? (
    <>
      <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>{t('Cancel')}</button>
      <button type="button" className="g-btn g-btn-accent" onClick={onNext}>{t('Next')}</button>
    </>
  ) : step === 1 ? (
    <>
      <button type="button" className="g-btn" onClick={onBack} disabled={saving}>{t('Back')}</button>
      <button type="button" className="g-btn g-btn-accent" onClick={onCreate} disabled={saving}>
        {saving ? t('Saving...') : t('Create athlete')}
      </button>
    </>
  ) : (
    <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)}>{t('Finish')}</button>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={step === 2 ? tFor(created?.gender, 'Athlete added') : t('New athlete')}
      description={step === 0 ? t("Add the athlete's details. They sign in with this email.") : undefined}
      size="lg"
      className="lg:max-w-[640px]"
      footer={footer}
      data-testid="new-athlete-sheet"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <Stepper step={step} />

        {step === 0 ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="g-small g-muted m-0">
              <span aria-hidden="true" className="text-[var(--g-negative,#ff6b6b)]">*</span> {t('Required field')}
            </p>
            {details}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="flex min-w-0 flex-col gap-3">
            <label className="g-field">
              <span className="g-field-label">{t('Group')}</span>
              <AppSelect aria-label={t('Group')} value={groupId} onChange={onGroupChange} options={groupOptions} />
            </label>
            <p className="g-small g-muted m-0">{t('Optional. An athlete is in one active group at a time. You can change it later.')}</p>
          </div>
        ) : null}

        {step === 2 && created ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="g-body m-0">{tFor(created.gender, '{name} was added. Send the link so they can sign in.', { name: created.name })}</p>
            <div className="g-tile flex min-w-0 flex-col gap-2 p-3">
              <div className="flex min-w-0 flex-col">
                <span className="g-caption g-muted">{t('Sign-in link')}</span>
                <span className="g-small break-all" dir="ltr">{link}</span>
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="g-caption g-muted">{t('Email')}</span>
                <span className="g-small break-all" dir="ltr">{created.email}</span>
              </div>
              {created.temporaryPassword ? (
                <div className="flex min-w-0 flex-col">
                  <span className="g-caption g-muted">{t('Temporary password')}</span>
                  <span className="g-small g-num" dir="ltr" data-testid="temporary-password">{created.temporaryPassword}</span>
                </div>
              ) : (
                <p className="g-small g-muted m-0">{t('This email already has a password, so no new temporary password was issued.')}</p>
              )}
            </div>
            <div className="flex min-w-0 flex-wrap gap-2">
              <button type="button" className="g-btn" onClick={() => void copy()}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? t('Copied') : t('Copy invitation')}
              </button>
              {canShare ? (
                <button type="button" className="g-btn" onClick={() => void share()}>
                  <Share2 aria-hidden="true" />
                  {t('Share')}
                </button>
              ) : null}
            </div>
            <section className="g-tile flex min-w-0 flex-col gap-2 p-3" aria-label={t('The message that will be sent')} data-testid="invite-preview">
              <span className="g-caption g-muted">{t('The message that will be sent')}</span>
              <div className="g-small min-w-0 whitespace-pre-wrap break-words leading-relaxed" dir="auto">
                {message.split('\n').map((line, index) => (
                  <div key={index} className={line ? undefined : 'h-2'}>
                    {splitInviteBold(line).map((part, partIndex) => (part.bold ? <strong key={partIndex}>{part.text}</strong> : <span key={partIndex}>{part.text}</span>))}
                  </div>
                ))}
              </div>
            </section>
            {created.groupWarning ? <p className="g-small m-0 text-missed" role="alert">{created.groupWarning}</p> : null}
          </div>
        ) : null}

        {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}
      </div>
    </BottomSheet>
  );
}
