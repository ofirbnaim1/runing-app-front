// Before the first strength workout the athlete reads the coach's note and signs the declaration, once per
// text version. Until then neither the library nor a workout opens. Same signing as the health declaration:
// full name, ID number, today's date and a drawn signature, kept on the server.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FileSignature, Loader2 } from 'lucide-react';
import { fetchStrengthWaiver, signStrengthWaiver, type StrengthWaiverDto } from '../../api/strength-waiver';
import { toApiError } from '../../api/client';
import { GlassCard, GlassErrorState, GlassLoadingState, PageHeader } from '../glass';
import { PageBackNavigation } from '../PageBackNavigation';
import { SignaturePad } from '../health/SignaturePad';
import { t } from '../../i18n/i18n.ts';
import { useSession } from '../../session-provider';
import { formatAppDate } from '../../utils/formatters';
import { getDeviceId, healthDeclarationErrorMessage, nationalIdError, newClientRequestId, normalizeNationalId } from '../../utils/healthDeclaration.ts';
import { isWaiverKnownSigned, rememberWaiverSigned, waiverProblems, type WaiverForm, type WaiverProblem } from '../../utils/strengthWaiver.ts';
import { cn } from '../ui/utils';
import { scrollPageTo } from '../../navigation/pageScroll.ts';

const HOME = { to: '/', label: 'Home' };

function nationalIdText(value: string): string {
  return nationalIdError(value) === 'required' ? t('Type your ID number.') : t('The ID number is not valid. Check the digits.');
}

const PROBLEM_TEXT: Record<WaiverProblem, (form: WaiverForm) => string> = {
  name: () => t('Type your full name.'),
  nationalId: (form) => nationalIdText(form.nationalId),
  signature: () => t('Sign in the box.'),
};

export function StrengthWaiverGate({ children }: { children: ReactNode }) {
  const [signed, setSigned] = useState(isWaiverKnownSigned);
  const [text, setText] = useState<StrengthWaiverDto | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // The form is long and the sign button sits at its bottom: once signed, the screen behind it opens at its title.
  const [justSigned, setJustSigned] = useState(false);
  useEffect(() => {
    if (justSigned) scrollPageTo(0);
  }, [justSigned]);

  useEffect(() => {
    if (signed) return;
    let cancelled = false;
    setLoadError('');
    fetchStrengthWaiver()
      .then((next) => {
        if (cancelled) return;
        if (next.signed) {
          rememberWaiverSigned(next.version);
          setSigned(true);
        } else {
          setText(next);
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(toApiError(err).message);
      });
    return () => {
      cancelled = true;
    };
  }, [signed, attempt]);

  if (signed) return <>{children}</>;
  return (
    <div className="st-page g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="strength-waiver">
      <PageHeader
        leading={<PageBackNavigation fallback={HOME} allowedOrigins={[HOME, { to: '/more', label: 'עוד' }]} />}
        eyebrow="אימוני כוח"
        title={text?.titleHe ?? 'לפני שמתחילים'}
      />
      {loadError ? (
        <GlassErrorState title="לא הצלחתי לטעון את ההצהרה" description={loadError} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !text ? (
        <GlassLoadingState label={t('Loading the declaration')} />
      ) : (
        <WaiverForm text={text} onSigned={(version) => { rememberWaiverSigned(version); setSigned(true); setJustSigned(true); }} />
      )}
    </div>
  );
}

function WaiverForm({ text, onSigned }: { text: StrengthWaiverDto; onSigned: (version: string) => void }) {
  const { authContext } = useSession();
  const known = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
  const [form, setForm] = useState<WaiverForm>({ fullName: known, nationalId: '', signaturePng: '' });
  const [showProblems, setShowProblems] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  // One id per form: a retry after a lost answer is the same signature, not a second one.
  const requestId = useRef(newClientRequestId());
  const patch = (next: Partial<WaiverForm>) => setForm((current) => ({ ...current, ...next }));

  const problems = waiverProblems(form);
  const visibleProblems = showProblems ? problems : [];
  const idProblem = (form.nationalId || showProblems) && nationalIdError(form.nationalId) ? nationalIdText(form.nationalId) : '';
  const inputClass = 'min-h-12 !text-[16px]';

  async function submit() {
    setShowProblems(true);
    if (problems.length > 0 || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await signStrengthWaiver({
        version: text.version,
        fullName: form.fullName.trim(),
        nationalId: normalizeNationalId(form.nationalId),
        signaturePng: form.signaturePng,
        clientRequestId: requestId.current,
        deviceId: getDeviceId(),
        clientTimeIso: new Date().toISOString(),
      });
      onSigned(result.version);
    } catch (err) {
      setSubmitError(healthDeclarationErrorMessage(err) ?? toApiError(err).message);
      setSubmitting(false);
    }
  }

  return (
    <form
      className="st-waiver flex w-full max-w-[720px] min-w-0 flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <GlassCard as="section" aria-label="מהמאמן" className="g-milky flex min-w-0 flex-col gap-3" data-testid="strength-waiver-intro">
        {text.introHe.map((line) => <p key={line} className="m-0 text-[16px] leading-relaxed text-g-text">{line}</p>)}
      </GlassCard>

      <GlassCard as="section" aria-labelledby="sw-clauses-heading" className="g-milky flex min-w-0 flex-col gap-3">
        <h2 id="sw-clauses-heading" className="g-h3 m-0">{text.leadHe}</h2>
        <ol className="m-0 flex list-decimal flex-col gap-2.5 ps-5 text-[16px] leading-relaxed text-g-text" data-testid="strength-waiver-clauses">
          {text.clausesHe.map((clause) => <li key={clause}>{clause}</li>)}
        </ol>
      </GlassCard>

      <GlassCard as="section" aria-labelledby="sw-sign-heading" className="g-milky flex min-w-0 flex-col gap-4">
        <h2 id="sw-sign-heading" className="g-h3 m-0">{t('Details and signature')}</h2>
        <div className="g-field">
          <label htmlFor="sw-full-name" className="!text-[15px]">{t('Full name')}</label>
          <input id="sw-full-name" type="text" autoComplete="name" className={inputClass} value={form.fullName} disabled={submitting} onChange={(event) => patch({ fullName: event.target.value })} />
        </div>
        <div className="g-field">
          <label htmlFor="sw-national-id" className="!text-[15px]">{t('ID number')}</label>
          <input
            id="sw-national-id"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            maxLength={9}
            className={cn(inputClass, 'text-start tracking-wider')}
            value={form.nationalId}
            disabled={submitting}
            aria-invalid={idProblem ? true : undefined}
            aria-describedby={idProblem ? 'sw-national-id-error' : 'sw-national-id-hint'}
            onChange={(event) => patch({ nationalId: normalizeNationalId(event.target.value).slice(0, 9) })}
          />
          {idProblem
            ? <p id="sw-national-id-error" role="alert" className="m-0 text-[15px] text-missed">{idProblem}</p>
            : <span id="sw-national-id-hint" className="text-[14px] text-g-muted">{t('9 digits, including the check digit')}</span>}
        </div>
        <div className="g-field">
          <span className="g-field-label !text-[15px]">{t('Date')}</span>
          <div className="g-num flex min-h-12 items-center rounded-[var(--g-r-sm)] border border-[var(--g-hair)] bg-[var(--g-well)] px-3.5 text-[16px] text-g-text" dir="ltr" style={{ justifyContent: 'flex-start' }}>
            {formatAppDate(new Date())}
          </div>
          <span className="text-[14px] text-g-muted">{t('Set automatically')}</span>
        </div>
        <div className="g-field">
          <span className="g-field-label !text-[15px]">{t('Signature')}</span>
          <SignaturePad label={t('Signature box')} disabled={submitting} onChange={(signaturePng) => patch({ signaturePng })} />
        </div>
      </GlassCard>

      {visibleProblems.length > 0 ? (
        <ul role="alert" className="m-0 flex list-none flex-col gap-1 p-0 text-[15px] text-missed" data-testid="strength-waiver-problems">
          {visibleProblems.map((problem) => <li key={problem}>{PROBLEM_TEXT[problem](form)}</li>)}
        </ul>
      ) : null}
      {submitError ? <p role="alert" className="m-0 text-[15px] text-missed">{submitError}</p> : null}

      <button type="submit" className="g-btn g-btn-accent ms-auto min-h-12" disabled={submitting} data-testid="strength-waiver-sign">
        {submitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <FileSignature aria-hidden="true" />}
        {submitting ? t('Signing…') : 'אישור'}
      </button>
    </form>
  );
}
