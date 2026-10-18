// S10-02: first-run health declaration. Reached through the ProtectedRoute gate when auth/me says it is
// required; there is no bottom nav here. The text is a draft until a lawyer-approved one replaces it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CheckCircle2, ChevronRight, FileSignature, Loader2, LogOut } from 'lucide-react';
import {
  fetchHealthDeclarationText,
  signHealthDeclaration,
  type HealthDeclarationTextDto,
} from '../api/health-declaration';
import { toApiError } from '../api/client';
import { GlassCard, GlassErrorState, GlassLoadingState, PageHeader, SegmentedControl, ToneBadge } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { SignaturePad } from '../components/health/SignaturePad';
import { AuthStepper } from '../components/auth/AuthStepper';
import { declarationSteps, firstStepWithProblem, problemsForStep, type DeclarationStepId } from '../utils/healthDeclarationSteps.ts';
import { t, tk } from '../i18n/i18n.ts';
import { useSession } from '../session-provider';
import {
  buildDeclarationRequest,
  declarationProblems,
  emptyDeclarationForm,
  getDeviceId,
  isHealthDeclarationRequired,
  newClientRequestId,
  type DeclarationForm,
  type DeclarationProblem,
} from '../utils/healthDeclaration.ts';

const STEP_LABEL: Record<DeclarationStepId, string> = {
  read: tk('Read'),
  questions: tk('Questions'),
  sign: tk('Sign'),
};

const PROBLEM_TEXT: Record<DeclarationProblem, () => string> = {
  answers: () => t('Answer every question.'),
  name: () => t('Type your full name.'),
  signature: () => t('Sign in the box, or choose to type your name instead.'),
  consent: () => t('Tick the box to confirm you read the declaration.'),
  guardian: () => t('Fill in the parent or guardian details and signature.'),
};

function YesNo({ value, onChange, label, disabled }: { value: boolean | undefined; onChange: (value: boolean) => void; label: string; disabled: boolean }) {
  return (
    <SegmentedControl<'yes' | 'no'>
      ariaLabel={label}
      className="shrink-0"
      value={value === undefined ? ('' as 'yes') : value ? 'yes' : 'no'}
      onChange={(next) => !disabled && onChange(next === 'yes')}
      options={[
        { value: 'yes', label: t('Yes') },
        { value: 'no', label: t('No') },
      ]}
    />
  );
}

export function HealthDeclaration() {
  const navigate = useNavigate();
  const { authContext, refresh, logout } = useSession();
  const required = isHealthDeclarationRequired(authContext);
  const clubName = authContext?.club?.clubName?.trim() || authContext?.activeClub?.clubName?.trim() || '';

  const [text, setText] = useState<HealthDeclarationTextDto | null>(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<DeclarationForm>(() => emptyDeclarationForm());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [showProblems, setShowProblems] = useState(false);
  const requestIdRef = useRef(newClientRequestId());
  // The server takes one signed submission, so the steps are client-side state only.
  const [stepId, setStepId] = useState<DeclarationStepId>('read');
  const stepperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    fetchHealthDeclarationText()
      .then((next) => {
        if (!cancelled) setText(next);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(toApiError(err).message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const problems = useMemo(() => (text ? declarationProblems(text, form) : []), [text, form]);

  const steps = useMemo(() => (text ? declarationSteps(text) : (['read'] as DeclarationStepId[])), [text]);
  const stepIndex = Math.max(0, steps.indexOf(stepId));
  const isLastStep = stepIndex === steps.length - 1;

  const goToStep = (next: DeclarationStepId) => {
    setStepId(next);
    setShowProblems(false);
    // Each step starts at its top, under the page title.
    stepperRef.current?.scrollIntoView?.({ block: 'start' });
  };
  const goNext = () => {
    if (showProblemsFor(stepId)) return;
    goToStep(steps[Math.min(stepIndex + 1, steps.length - 1)]);
  };
  const goBack = () => goToStep(steps[Math.max(stepIndex - 1, 0)]);
  // A step may be left only when its own questions are settled; the message shows on that step.
  const showProblemsFor = (step: DeclarationStepId) => {
    if (problemsForStep(step, problems).length === 0) return false;
    setShowProblems(true);
    return true;
  };

  const patch = (next: Partial<DeclarationForm>) => setForm((current) => ({ ...current, ...next }));
  const patchGuardian = (next: Partial<DeclarationForm['guardian']>) => setForm((current) => ({ ...current, guardian: { ...current.guardian, ...next } }));

  const submit = async () => {
    if (!text) return;
    if (problems.length > 0) {
      const target = firstStepWithProblem(steps, problems);
      if (target && target !== stepId) {
        setStepId(target);
        stepperRef.current?.scrollIntoView?.({ block: 'start' });
      }
      setShowProblems(true);
      return;
    }
    try {
      setSubmitting(true);
      setSubmitError('');
      await signHealthDeclaration(buildDeclarationRequest(text, form, { deviceId: getDeviceId(), clientRequestId: requestIdRef.current }));
      requestIdRef.current = newClientRequestId();
      // Refreshing the session closes the gate; this screen unmounts while it loads.
      await refresh();
      navigate('/', { replace: true });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      // A rejected request will never succeed as-is, so the next attempt is a new one. A dropped connection retries the same one.
      if (status && status >= 400 && status < 500) requestIdRef.current = newClientRequestId();
      setSubmitError(toApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const leave = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const visibleProblems = showProblems ? problemsForStep(stepId, problems) : [];

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe pt-6 lg:px-0 lg:pb-0 lg:pt-0" data-testid="health-declaration-screen">
      <PageHeader
        leading={!required ? <PageBackNavigation fallback={{ to: '/settings', label: t('You') }} /> : null}
        eyebrow={clubName || undefined}
        title={t('Health declaration')}
        subtitle={t('Before you start, please read and sign the declaration.')}
      />

      {loadError ? (
        <GlassErrorState title={t('Could not load the declaration')} description={loadError} onRetry={() => window.location.reload()} />
      ) : !text ? (
        <GlassLoadingState label={t('Loading the declaration')} />
      ) : (
        <form
          className="flex w-full max-w-[720px] min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (isLastStep) void submit();
            else goNext();
          }}
          noValidate
        >
          <div ref={stepperRef} className="scroll-mt-4">
            <AuthStepper steps={steps.map((id) => t(STEP_LABEL[id]))} current={stepIndex + 1} />
          </div>

          {stepId === 'read' ? (
            <GlassCard as="section" aria-labelledby="hd-text-heading" className="flex min-w-0 flex-col gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <h2 id="hd-text-heading" className="g-h3 m-0">{t('Declaration text')}</h2>
                {text.draft ? <span data-testid="draft-badge"><ToneBadge tone="partial" plain>{t('Draft')}</ToneBadge></span> : null}
                <span className="g-small g-muted ms-auto">{t('Version {version}', { version: text.version })}</span>
              </div>
              {text.draft ? <p className="g-small g-muted m-0">{t('This is a temporary text. The final text will be provided by an attorney.')}</p> : null}
              <div
                role="region"
                aria-label={t('Declaration text')}
                tabIndex={0}
                className="g-tile t-body max-h-[min(24rem,52dvh)] min-w-0 overflow-y-auto whitespace-pre-wrap break-words p-3.5 leading-relaxed text-g-text-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--g-accent)]"
                data-testid="declaration-text"
              >
                {text.textHe}
              </div>
              {text.validMonths ? (
                <p className="g-small g-muted m-0 flex items-center gap-1.5">
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  {t('The declaration is valid for {months} months.', { months: text.validMonths })}
                </p>
              ) : null}
            </GlassCard>
          ) : null}

          {stepId === 'questions' ? (
            <GlassCard as="section" aria-labelledby="hd-questions-heading" className="flex min-w-0 flex-col gap-3">
              <h2 id="hd-questions-heading" className="g-h3 m-0">{t('Short questionnaire')}</h2>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {text.questions.map((question) => (
                  <li key={question.id} className="g-tile flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 p-3">
                    <span className="t-body min-w-0 flex-1 basis-56 text-g-text">{question.textHe}</span>
                    <YesNo
                      label={question.textHe}
                      value={form.answers[question.id]}
                      disabled={submitting}
                      onChange={(answer) => patch({ answers: { ...form.answers, [question.id]: answer } })}
                    />
                  </li>
                ))}
              </ul>
            </GlassCard>
          ) : null}

          {stepId === 'sign' ? (
            <>
              <GlassCard as="section" aria-labelledby="hd-sign-heading" className="flex min-w-0 flex-col gap-3.5">
                <h2 id="hd-sign-heading" className="g-h3 m-0">{t('Signature')}</h2>
                <div className="g-field">
                  <label htmlFor="hd-full-name">{t('Full name')}</label>
                  <input
                    id="hd-full-name"
                    type="text"
                    autoComplete="name"
                    value={form.fullName}
                    disabled={submitting}
                    onChange={(event) => patch({ fullName: event.target.value })}
                  />
                </div>
                <SegmentedControl<'drawn' | 'typed'>
                  ariaLabel={t('How to sign')}
                  value={form.signatureKind}
                  onChange={(signatureKind) => patch({ signatureKind })}
                  options={[
                    { value: 'drawn', label: t('Draw a signature') },
                    { value: 'typed', label: t('Type my name') },
                  ]}
                />
                {form.signatureKind === 'drawn' ? (
                  <SignaturePad label={t('Signature box')} disabled={submitting} onChange={(signaturePng) => patch({ signaturePng })} />
                ) : (
                  <p className="g-small g-muted m-0">{t('Your typed full name counts as your signature.')}</p>
                )}
                <label className="t-body flex min-h-11 cursor-pointer items-start gap-3 text-g-text">
                  <input
                    type="checkbox"
                    className="mt-1 h-5 w-5 shrink-0 accent-[var(--g-accent)]"
                    checked={form.consent}
                    disabled={submitting}
                    onChange={(event) => patch({ consent: event.target.checked })}
                  />
                  <span>{t('I read and understood the declaration and I sign it.')}</span>
                </label>
              </GlassCard>

              {text.isMinor ? (
                <GlassCard as="section" aria-labelledby="hd-guardian-heading" className="flex min-w-0 flex-col gap-3.5" data-testid="guardian-step">
                  <h2 id="hd-guardian-heading" className="g-h3 m-0">{t('Parent or guardian')}</h2>
                  <p className="g-small g-muted m-0">{t('Because you are under 18, a parent or guardian must also sign.')}</p>
                  <div className="g-field">
                    <label htmlFor="hd-guardian-name">{t('Parent or guardian name')}</label>
                    <input id="hd-guardian-name" type="text" value={form.guardian.name} disabled={submitting} onChange={(event) => patchGuardian({ name: event.target.value })} />
                  </div>
                  <div className="g-field">
                    <label htmlFor="hd-guardian-phone">{t('Phone')}</label>
                    <input id="hd-guardian-phone" type="tel" inputMode="tel" dir="ltr" className="text-start" value={form.guardian.phone} disabled={submitting} onChange={(event) => patchGuardian({ phone: event.target.value })} />
                  </div>
                  <div className="g-field">
                    <label htmlFor="hd-guardian-relation">{t('Relation to the athlete')}</label>
                    <input id="hd-guardian-relation" type="text" value={form.guardian.relation} disabled={submitting} onChange={(event) => patchGuardian({ relation: event.target.value })} />
                  </div>
                  <SignaturePad label={t('Parent or guardian signature box')} disabled={submitting} onChange={(signaturePng) => patchGuardian({ signaturePng })} />
                </GlassCard>
              ) : null}
            </>
          ) : null}

          {visibleProblems.length > 0 ? (
            <ul role="alert" className="g-small m-0 flex list-none flex-col gap-1 p-0 text-missed" data-testid="declaration-problems">
              {visibleProblems.map((problem) => <li key={problem}>{PROBLEM_TEXT[problem]()}</li>)}
            </ul>
          ) : null}
          {submitError ? <p role="alert" className="g-small m-0 text-missed">{submitError}</p> : null}

          {/* Secondary action first, primary last: the primary button sits at the end edge (left in Hebrew). */}
          <div className="flex flex-wrap items-center gap-2.5">
            {stepIndex > 0 ? (
              <button type="button" className="g-btn min-h-11" onClick={goBack} disabled={submitting}>
                {t('Back')}
              </button>
            ) : required ? (
              <button type="button" className="g-btn min-h-11" onClick={() => void leave()} disabled={submitting}>
                <LogOut aria-hidden="true" />
                {t('Sign out')}
              </button>
            ) : null}
            {isLastStep ? (
              <button type="submit" className="g-btn g-btn-accent ms-auto min-h-11" disabled={submitting}>
                {submitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <FileSignature aria-hidden="true" />}
                {submitting ? t('Signing…') : t('Sign and continue')}
              </button>
            ) : (
              <button type="submit" className="g-btn g-btn-accent ms-auto min-h-11">
                {t('Next')}
                <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
