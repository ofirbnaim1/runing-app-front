// S10-02 (v2): the athlete's health declaration. Part A is a medical questionnaire; any "yes" asks for a medical
// certificate (the coach approves it, the athlete keeps using the app meanwhile); part B is the declaration;
// the last step takes the details and the drawn signature. Reached through the ProtectedRoute gate when
// auth/me says it is required, and from "You" / the renewal reminder when it is not (then it also shows the
// current declaration). Phone first: 16px text, one column.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Camera, CheckCircle2, ChevronRight, Download, FileSignature, FileText, Loader2, LogOut, Paperclip, RefreshCw, Trash2 } from 'lucide-react';
import {
  fetchHealthDeclarationText,
  fetchMyHealthDeclaration,
  fetchMyHealthDeclarationDocument,
  signHealthDeclaration,
  type HealthDeclarationTextDto,
  type MyHealthDeclarationDto,
  type SignHealthDeclarationResponseDto,
} from '../api/health-declaration';
import { toApiError } from '../api/client';
import { GlassCard, GlassErrorState, GlassLoadingState, PageHeader, ToneBadge } from '../components/glass';
import { cn } from '../components/ui/utils';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { SignaturePad } from '../components/health/SignaturePad';
import { AuthStepper } from '../components/auth/AuthStepper';
import {
  declarationSteps,
  firstStepWithProblem,
  problemsForStep,
  progressPosition,
  progressSteps,
  type DeclarationStepId,
} from '../utils/healthDeclarationSteps.ts';
import { t, tk, tn } from '../i18n/i18n.ts';
import { useSession } from '../session-provider';
import { saveBlob } from '../utils/download';
import { formatAppDate } from '../utils/formatters';
import { readCertificateFile } from '../utils/medicalCertificateFile.ts';
import {
  CERTIFICATE_MAX_BYTES,
  athleteStatusLabel,
  buildDeclarationRequest,
  certificateDateError,
  declarationProblems,
  emptyDeclarationForm,
  getDeviceId,
  healthDeclarationErrorMessage,
  isHealthDeclarationRequired,
  localIsoDay,
  nationalIdError,
  newClientRequestId,
  normalizeNationalId,
  normalizeStatus,
  oldestCertificateDate,
  readHealthDeclarationErrorCode,
  yesQuestions,
  type CertificateDateError,
  type DeclarationForm,
  type DeclarationProblem,
} from '../utils/healthDeclaration.ts';

const STEP_LABEL: Record<DeclarationStepId, string> = {
  questions: tk('Step A'),
  certificate: tk('Medical certificate'),
  declaration: tk('Step B'),
  sign: tk('Step C'),
};

const CERTIFICATE_DATE_TEXT: Record<CertificateDateError, () => string> = {
  required: () => t('Enter the date of the certificate.'),
  invalid: () => t('Enter a valid date.'),
  future: () => t('The date of the certificate cannot be in the future.'),
  too_old: () => t('The certificate must be from the last 3 months.'),
};

function nationalIdText(value: string): string {
  return nationalIdError(value) === 'required' ? t('Type your ID number.') : t('The ID number is not valid. Check the digits.');
}

const PROBLEM_TEXT: Record<DeclarationProblem, (form: DeclarationForm) => string> = {
  answers: () => t('Answer every question.'),
  certificate: () => t('Attach the medical certificate to continue.'),
  certificateDate: (form) => CERTIFICATE_DATE_TEXT[certificateDateError(form.certificate.issuedOn) ?? 'required'](),
  consent: () => t('Tick the box to confirm you read the declaration.'),
  name: () => t('Type your full name.'),
  nationalId: (form) => nationalIdText(form.nationalId),
  signature: () => t('Sign in the box.'),
  guardian: () => t('Fill in the parent or guardian details and signature.'),
};

function YesNoChoice({ value, onChange, label, disabled }: { value: boolean | undefined; onChange: (value: boolean) => void; label: string; disabled: boolean }) {
  const options = [
    { answer: true, label: t('Yes') },
    { answer: false, label: t('No') },
  ];
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-2" data-testid="yes-no-choice">
      {options.map((option) => {
        const checked = value === option.answer;
        return (
          <button
            key={String(option.answer)}
            type="button"
            aria-pressed={checked}
            disabled={disabled}
            onClick={() => onChange(option.answer)}
            data-answer={option.answer ? 'yes' : 'no'}
            className={cn(
              'min-h-11 rounded-[12px] border px-4 text-[16px] font-semibold transition-colors motion-reduce:transition-none',
              checked
                ? option.answer
                  ? 'border-[var(--g-partial)] bg-[rgba(245,199,107,0.14)] text-[var(--g-partial)]'
                  : 'border-[var(--g-good)] bg-[rgba(95,212,154,0.14)] text-[var(--g-good)]'
                : 'border-[var(--g-hair)] bg-transparent text-g-text-2 hover:text-g-text',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function FieldError({ children, id }: { children: string; id?: string }) {
  return <p id={id} role="alert" className="m-0 text-[15px] text-missed">{children}</p>;
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The current declaration: status, dates, the signed copy and "sign again". */
function MyDeclarationView({ mine, onSignAgain }: { mine: MyHealthDeclarationDto; onSignAgain: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = normalizeStatus(mine.status);
  const download = async () => {
    try {
      setBusy(true);
      setError('');
      const blob = await fetchMyHealthDeclarationDocument();
      saveBlob(blob, `health-declaration.${blob.type.includes('pdf') ? 'pdf' : 'html'}`);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <GlassCard as="section" aria-labelledby="hd-mine-heading" className="flex w-full max-w-[720px] min-w-0 flex-col gap-4" data-testid="health-declaration-view">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 id="hd-mine-heading" className="g-h3 m-0">{t('Your health declaration')}</h2>
        <ToneBadge tone={status === 'valid' ? 'good' : status === 'pending_review' ? 'partial' : 'bad'}>
          <span data-testid="health-declaration-status">{athleteStatusLabel(status)}</span>
        </ToneBadge>
      </div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[16px]">
        <dt className="g-muted">{t('Signed on')}</dt>
        <dd className="g-num m-0" dir="ltr" style={{ textAlign: 'start' }}>{formatAppDate(mine.signedAtUtc)}</dd>
        <dt className="g-muted">{t('Valid until')}</dt>
        <dd className="g-num m-0" dir="ltr" style={{ textAlign: 'start' }}>{formatAppDate(mine.validUntil)}</dd>
      </dl>
      {status === 'pending_review' ? (
        <p className="m-0 text-[16px] text-g-text-2">{t('Your medical certificate was sent to your coach for approval. You can keep using the app.')}</p>
      ) : null}
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className="g-btn min-h-11" onClick={() => void download()} disabled={busy}>
          <Download aria-hidden="true" />
          {busy ? t('Preparing…') : t('Download the signed document')}
        </button>
        <button type="button" className="g-btn g-btn-accent min-h-11" onClick={onSignAgain} data-testid="health-declaration-sign-again">
          <RefreshCw aria-hidden="true" />
          {t('Sign again')}
        </button>
      </div>
      {error ? <p role="alert" className="m-0 text-[15px] text-missed">{error}</p> : null}
    </GlassCard>
  );
}

export function HealthDeclaration() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { authContext, refresh, logout } = useSession();
  const required = isHealthDeclarationRequired(authContext);
  const gate = authContext?.healthDeclaration;
  const certificateRejected = gate?.reason === 'certificate_rejected' || gate?.status === 'rejected';
  const clubName = authContext?.club?.clubName?.trim() || authContext?.activeClub?.clubName?.trim() || '';

  const [text, setText] = useState<HealthDeclarationTextDto | null>(null);
  const [loadError, setLoadError] = useState('');
  // undefined: not loaded yet. Only read when the page is open by choice (not forced), to show the current one.
  const [mine, setMine] = useState<MyHealthDeclarationDto | null | undefined>(required ? null : undefined);
  const [signAgain, setSignAgain] = useState(searchParams.get('renew') === '1');
  const [form, setForm] = useState<DeclarationForm>(() => emptyDeclarationForm());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [showProblems, setShowProblems] = useState(false);
  const [fileError, setFileError] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const [done, setDone] = useState<{ receipt: SignHealthDeclarationResponseDto; pending: boolean } | null>(null);
  const requestIdRef = useRef(newClientRequestId());
  // The server takes one signed submission, so the steps are client-side state only.
  const [stepId, setStepId] = useState<DeclarationStepId>('questions');
  const stepperRef = useRef<HTMLDivElement>(null);
  const nameDefaulted = useRef(false);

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

  useEffect(() => {
    if (required) return undefined;
    let cancelled = false;
    fetchMyHealthDeclaration()
      .then((next) => {
        if (!cancelled) setMine(next);
      })
      .catch(() => {
        // No view of the current one: the form still works.
        if (!cancelled) setMine(null);
      });
    return () => {
      cancelled = true;
    };
  }, [required]);

  // The name comes from the profile; the athlete may edit it.
  useEffect(() => {
    if (nameDefaulted.current) return;
    const known = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
    if (!known) return;
    nameDefaulted.current = true;
    setForm((current) => (current.fullName ? current : { ...current, fullName: known }));
  }, [authContext?.user?.fullName, authContext?.user?.displayName]);

  const today = localIsoDay();
  const problems = useMemo(() => (text ? declarationProblems(text, form, today) : []), [text, form, today]);

  const yesList = useMemo(() => (text ? yesQuestions(text.questions, form.answers) : []), [text, form.answers]);
  const needsCertificate = yesList.length > 0;
  const steps = useMemo(() => (text ? declarationSteps(text, needsCertificate) : (['declaration', 'sign'] as DeclarationStepId[])), [text, needsCertificate]);
  const stepIndex = Math.max(0, steps.indexOf(stepId));
  const isLastStep = stepIndex === steps.length - 1;

  const goToStep = (next: DeclarationStepId) => {
    setStepId(next);
    setShowProblems(false);
    // Each step starts at its top, under the page title.
    stepperRef.current?.scrollIntoView?.({ block: 'start' });
  };
  // A step may be left only when its own questions are settled; the message shows on that step.
  const stepBlocked = (step: DeclarationStepId) => {
    if (problemsForStep(step, problems).length === 0) return false;
    setShowProblems(true);
    return true;
  };
  const goNext = () => {
    if (stepBlocked(stepId)) return;
    setSubmitError('');
    goToStep(steps[Math.min(stepIndex + 1, steps.length - 1)]);
  };
  const goBack = () => {
    setSubmitError('');
    goToStep(steps[Math.max(stepIndex - 1, 0)]);
  };

  const patch = (next: Partial<DeclarationForm>) => setForm((current) => ({ ...current, ...next }));
  const patchGuardian = (next: Partial<DeclarationForm['guardian']>) => setForm((current) => ({ ...current, guardian: { ...current.guardian, ...next } }));
  const patchCertificate = (next: Partial<DeclarationForm['certificate']>) => setForm((current) => ({ ...current, certificate: { ...current.certificate, ...next } }));

  const pickFile = async (file: File | undefined | null) => {
    if (!file) return;
    setFileError('');
    setReadingFile(true);
    try {
      const result = await readCertificateFile(file);
      if ('error' in result) {
        setFileError(result.error === 'size' ? t('The file is larger than 4 MB. Choose a smaller one or take a new photo.') : t('Attach a photo (JPEG or PNG) or a PDF.'));
        return;
      }
      patchCertificate({ file: result.file });
    } catch {
      setFileError(t('The certificate file could not be read. Attach a photo or a PDF of up to 4 MB.'));
    } finally {
      setReadingFile(false);
    }
  };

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
      const receipt = await signHealthDeclaration(buildDeclarationRequest(text, form, { deviceId: getDeviceId(), clientRequestId: requestIdRef.current }));
      requestIdRef.current = newClientRequestId();
      setDone({ receipt, pending: receipt.status === 'pending_review' || needsCertificate });
      stepperRef.current?.scrollIntoView?.({ block: 'start' });
      // Refreshing the session closes the gate; the done screen stays until the athlete continues.
      try {
        await refresh();
      } catch {
        // The next screen loads the session again.
      }
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      // A rejected request will never succeed as-is, so the next attempt is a new one. A dropped connection retries the same one.
      if (status && status >= 400 && status < 500) requestIdRef.current = newClientRequestId();
      const code = readHealthDeclarationErrorCode(err);
      if (code.includes('national_id') || code === 'full_name_required' || code === 'invalid_signature' || code === 'guardian_required') setStepId('sign');
      else if (code.includes('medical_certificate')) setStepId('certificate');
      setSubmitError(healthDeclarationErrorMessage(err) ?? toApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const leave = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const visibleProblems = showProblems ? problemsForStep(stepId, problems) : [];
  const certificateDateProblem = form.certificate.issuedOn || showProblems ? certificateDateError(form.certificate.issuedOn, today) : null;
  const idProblem = (form.nationalId || (showProblems && stepId === 'sign')) && nationalIdError(form.nationalId) ? nationalIdText(form.nationalId) : '';
  const oldest = oldestCertificateDate(today) ?? undefined;
  const showView = !required && !signAgain && !done && mine;
  const waitingForMine = !required && !signAgain && !done && mine === undefined;

  const introParagraphs = (text?.questionsIntroHe ?? []).filter(Boolean);
  const clauses = (text?.clausesHe ?? []).filter(Boolean);

  const inputClass = 'min-h-12 !text-[16px]';

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe pt-6 lg:px-0 lg:pb-0 lg:pt-0" data-testid="health-declaration-screen">
      <PageHeader
        leading={!required ? <PageBackNavigation fallback={{ to: '/me', label: t('You') }} /> : null}
        eyebrow={clubName || undefined}
        title={t('Health declaration')}
        subtitle={required ? t('Before you start, please read and sign the declaration.') : undefined}
      />

      {done ? (
        <GlassCard as="section" className="flex w-full max-w-[720px] min-w-0 flex-col items-center gap-3 py-8 text-center" data-testid="health-declaration-done">
          <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-[var(--g-good)] bg-[rgba(95,212,154,0.16)] text-[var(--g-good)]">
            <CheckCircle2 aria-hidden="true" className="h-8 w-8" />
          </span>
          <h2 className="g-h2 m-0">{t('The declaration was signed')}</h2>
          {done.pending ? (
            <p className="m-0 max-w-[34ch] text-[16px] text-g-text-2" data-testid="health-declaration-done-pending">
              {t('Sent to your coach for approval. You can keep using the app in the meantime.')}
            </p>
          ) : null}
          <p className="m-0 max-w-[34ch] text-[16px] text-g-text-2">
            {t('Valid until {date}. A signed copy is kept under "You".', { date: formatAppDate(done.receipt.validUntil) })}
          </p>
          <button type="button" className="g-btn g-btn-accent mt-2 min-h-12 w-full max-w-xs" onClick={() => navigate('/', { replace: true })}>
            {t('Enter the app')}
          </button>
        </GlassCard>
      ) : loadError ? (
        <GlassErrorState title={t('Could not load the declaration')} description={loadError} onRetry={() => window.location.reload()} />
      ) : !text || waitingForMine ? (
        <GlassLoadingState label={t('Loading the declaration')} />
      ) : showView ? (
        <MyDeclarationView mine={mine as MyHealthDeclarationDto} onSignAgain={() => setSignAgain(true)} />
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
          {certificateRejected ? (
            <p className="m-0 rounded-[14px] border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.1)] p-3 text-[16px] text-g-text" role="status" data-testid="certificate-rejected-note">
              {t('Your coach asked for another medical certificate. Answer the questionnaire again, attach a new certificate and sign.')}
            </p>
          ) : null}

          <div ref={stepperRef} className="scroll-mt-4">
            <AuthStepper
              steps={progressSteps(text).map((id) => t(STEP_LABEL[id]))}
              current={progressPosition(stepId, text)}
              numbered={false}
            />
          </div>

          {stepId === 'questions' ? (
            <GlassCard as="section" aria-labelledby="hd-questions-heading" className="flex min-w-0 flex-col gap-3.5">
              <h2 id="hd-questions-heading" className="g-h2 m-0">{text.questionsTitleHe || t('Part A – Medical questionnaire')}</h2>
              {introParagraphs.length > 0 ? (
                <ol className="m-0 flex list-decimal flex-col gap-2 rounded-[14px] border border-[rgba(143,200,255,0.28)] bg-[rgba(143,200,255,0.09)] py-3 pe-3 ps-8 text-[16px] leading-relaxed text-g-text" data-testid="questions-intro">
                  {introParagraphs.map((paragraph) => <li key={paragraph}>{paragraph}</li>)}
                </ol>
              ) : null}
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {text.questions.map((question) => (
                  <li key={question.id} className="g-tile flex min-w-0 flex-col gap-2.5 p-3.5" data-question={question.id}>
                    <span className="min-w-0 text-[16px] leading-relaxed text-g-text">{question.textHe}</span>
                    {question.hintHe ? <span className="text-[14px] text-g-muted">{question.hintHe}</span> : null}
                    <YesNoChoice
                      label={question.textHe}
                      value={form.answers[question.id]}
                      disabled={submitting}
                      onChange={(answer) => setForm((current) => ({ ...current, answers: { ...current.answers, [question.id]: answer } }))}
                    />
                  </li>
                ))}
              </ul>
            </GlassCard>
          ) : null}

          {stepId === 'certificate' ? (
            <GlassCard as="section" aria-labelledby="hd-cert-heading" className="flex min-w-0 flex-col gap-3.5" data-testid="certificate-step">
              <h2 id="hd-cert-heading" className="g-h2 m-0">{t('A medical certificate is required')}</h2>
              <div className="flex flex-col gap-1.5 rounded-[14px] border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.1)] p-3 text-[16px] leading-relaxed text-g-text">
                <p className="m-0">{tn(yesList.length, 'You answered "yes" to one question:', 'You answered "yes" to {count} questions:')}</p>
                <ul className="m-0 flex list-disc flex-col gap-1 ps-5">
                  {yesList.map((question) => <li key={question.id}>{question.textHe}</li>)}
                </ul>
                <p className="m-0">{t('To continue, attach a certificate from a doctor that there is no medical objection to taking part in running training.')}</p>
              </div>

              <div className="flex min-w-0 flex-col gap-2.5">
                {form.certificate.file ? (
                  <div className="g-tile flex min-w-0 flex-col gap-2.5" data-testid="certificate-file">
                    {form.certificate.file.contentType.startsWith('image/') ? (
                      <img
                        src={`data:${form.certificate.file.contentType};base64,${form.certificate.file.contentBase64}`}
                        alt={t('Preview of the certificate')}
                        className="max-h-48 w-full rounded-[10px] object-contain"
                      />
                    ) : (
                      <span className="flex items-center gap-2 text-[16px] text-g-text"><FileText aria-hidden="true" className="h-5 w-5 shrink-0" />PDF</span>
                    )}
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 break-all text-[15px] text-g-text-2" dir="auto">{form.certificate.file.fileName} · <span className="g-num" dir="ltr">{formatSize(form.certificate.file.sizeBytes)}</span></span>
                      <button type="button" className="g-btn g-btn-sm min-h-11" onClick={() => patchCertificate({ file: null })} disabled={submitting}>
                        <Trash2 aria-hidden="true" />
                        {t('Remove')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
                    <label className="g-btn min-h-12 cursor-pointer justify-center" data-testid="certificate-camera">
                      <Camera aria-hidden="true" />
                      {readingFile ? t('Preparing…') : t('Take a photo')}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="sr-only"
                        disabled={submitting || readingFile}
                        onChange={(event) => { void pickFile(event.target.files?.[0]); event.target.value = ''; }}
                      />
                    </label>
                    <label className="g-btn min-h-12 cursor-pointer justify-center" data-testid="certificate-upload">
                      <Paperclip aria-hidden="true" />
                      {readingFile ? t('Preparing…') : t('Choose a photo or PDF')}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/*,application/pdf"
                        className="sr-only"
                        disabled={submitting || readingFile}
                        onChange={(event) => { void pickFile(event.target.files?.[0]); event.target.value = ''; }}
                      />
                    </label>
                  </div>
                )}
                <p className="m-0 text-[14px] text-g-muted">{t('A photo or a PDF, up to {size} MB.', { size: CERTIFICATE_MAX_BYTES / (1024 * 1024) })}</p>
                {fileError ? <FieldError>{fileError}</FieldError> : null}
                {showProblems && !form.certificate.file && !fileError ? <FieldError>{t('Attach the medical certificate to continue.')}</FieldError> : null}
              </div>

              <div className="g-field">
                <label htmlFor="hd-cert-date" className="!text-[15px]">{t('Date of the certificate')}</label>
                <input
                  id="hd-cert-date"
                  type="date"
                  dir="ltr"
                  className={cn(inputClass, 'text-start')}
                  value={form.certificate.issuedOn}
                  min={oldest}
                  max={today}
                  disabled={submitting}
                  aria-invalid={certificateDateProblem ? true : undefined}
                  aria-describedby={certificateDateProblem ? 'hd-cert-date-error' : undefined}
                  onChange={(event) => patchCertificate({ issuedOn: event.target.value })}
                />
                {certificateDateProblem ? <FieldError id="hd-cert-date-error">{CERTIFICATE_DATE_TEXT[certificateDateProblem]()}</FieldError> : null}
              </div>
              <p className="m-0 text-[14px] text-g-muted">{t('The certificate must be from the last 3 months. Your coach gets a notice to approve it.')}</p>
            </GlassCard>
          ) : null}

          {stepId === 'declaration' ? (
            <GlassCard as="section" aria-labelledby="hd-text-heading" className="flex min-w-0 flex-col gap-3.5" data-testid="declaration-step">
              <h2 id="hd-text-heading" className="g-h2 m-0">{text.declarationTitleHe || t('Part B – Health declaration')}</h2>
              {clauses.length > 0 ? (
                <>
                  {text.declarationLeadHe ? <p className="m-0 text-[16px] text-g-text-2">{text.declarationLeadHe}</p> : null}
                  <ol className="m-0 flex list-decimal flex-col gap-2.5 ps-5 text-[16px] leading-relaxed text-g-text" data-testid="declaration-clauses">
                    {clauses.map((clause) => <li key={clause}>{clause}</li>)}
                  </ol>
                </>
              ) : (
                <div className="whitespace-pre-wrap break-words text-[16px] leading-relaxed text-g-text-2" data-testid="declaration-text">{text.textHe}</div>
              )}
              {text.validMonths ? (
                <p className="m-0 flex items-center gap-1.5 text-[14px] text-g-muted">
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                  {t('The declaration is valid for {months} months.', { months: text.validMonths })}
                </p>
              ) : null}
              <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[16px] text-g-text">
                <input
                  type="checkbox"
                  className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--g-accent)]"
                  checked={form.consent}
                  disabled={submitting}
                  onChange={(event) => patch({ consent: event.target.checked })}
                />
                <span>{t('I read the declaration and I confirm all of its clauses')}</span>
              </label>
            </GlassCard>
          ) : null}

          {stepId === 'sign' ? (
            <>
              <GlassCard as="section" aria-labelledby="hd-sign-heading" className="flex min-w-0 flex-col gap-4">
                <h2 id="hd-sign-heading" className="g-h2 m-0">{t('Details and signature')}</h2>
                <div className="g-field">
                  <label htmlFor="hd-full-name" className="!text-[15px]">{t('Full name')}</label>
                  <input
                    id="hd-full-name"
                    type="text"
                    autoComplete="name"
                    className={inputClass}
                    value={form.fullName}
                    disabled={submitting}
                    onChange={(event) => patch({ fullName: event.target.value })}
                  />
                </div>
                <div className="g-field">
                  <label htmlFor="hd-national-id" className="!text-[15px]">{t('ID number')}</label>
                  <input
                    id="hd-national-id"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    dir="ltr"
                    maxLength={9}
                    className={cn(inputClass, 'text-start tracking-wider')}
                    value={form.nationalId}
                    disabled={submitting}
                    aria-invalid={idProblem ? true : undefined}
                    aria-describedby={idProblem ? 'hd-national-id-error' : 'hd-national-id-hint'}
                    onChange={(event) => patch({ nationalId: normalizeNationalId(event.target.value).slice(0, 9) })}
                  />
                  {idProblem ? <FieldError id="hd-national-id-error">{idProblem}</FieldError> : <span id="hd-national-id-hint" className="text-[14px] text-g-muted">{t('9 digits, including the check digit')}</span>}
                </div>
                <div className="g-field">
                  <span className="g-field-label !text-[15px]">{t('Date')}</span>
                  <div className="g-num flex min-h-12 items-center rounded-[var(--g-r-sm)] border border-[var(--g-hair)] bg-[var(--g-well)] px-3.5 text-[16px] text-g-text" dir="ltr" style={{ justifyContent: 'flex-start' }} data-testid="declaration-date">
                    {formatAppDate(new Date())}
                  </div>
                  <span className="text-[14px] text-g-muted">{t('Set automatically')}</span>
                </div>
                <div className="g-field">
                  <span className="g-field-label !text-[15px]">{t('Signature')}</span>
                  <SignaturePad label={t('Signature box')} disabled={submitting} onChange={(signaturePng) => patch({ signaturePng })} />
                </div>
              </GlassCard>

              {text.isMinor ? (
                <GlassCard as="section" aria-labelledby="hd-guardian-heading" className="flex min-w-0 flex-col gap-4" data-testid="guardian-step">
                  <h2 id="hd-guardian-heading" className="g-h2 m-0">{t('Parent or guardian')}</h2>
                  <p className="m-0 text-[16px] text-g-text-2">{t('Because you are under 18, a parent or guardian must also sign.')}</p>
                  {text.guardianTextHe ? <p className="m-0 text-[16px] leading-relaxed text-g-text">{text.guardianTextHe}</p> : null}
                  <div className="g-field">
                    <label htmlFor="hd-guardian-name" className="!text-[15px]">{t('Parent or guardian name')}</label>
                    <input id="hd-guardian-name" type="text" className={inputClass} value={form.guardian.name} disabled={submitting} onChange={(event) => patchGuardian({ name: event.target.value })} />
                  </div>
                  <div className="g-field">
                    <label htmlFor="hd-guardian-phone" className="!text-[15px]">{t('Phone')}</label>
                    <input id="hd-guardian-phone" type="tel" inputMode="tel" dir="ltr" className={cn(inputClass, 'text-start')} value={form.guardian.phone} disabled={submitting} onChange={(event) => patchGuardian({ phone: event.target.value })} />
                  </div>
                  <div className="g-field">
                    <label htmlFor="hd-guardian-relation" className="!text-[15px]">{t('Relation to the athlete')}</label>
                    <input id="hd-guardian-relation" type="text" className={inputClass} value={form.guardian.relation} disabled={submitting} onChange={(event) => patchGuardian({ relation: event.target.value })} />
                  </div>
                  <SignaturePad label={t('Parent or guardian signature box')} disabled={submitting} onChange={(signaturePng) => patchGuardian({ signaturePng })} />
                </GlassCard>
              ) : null}
            </>
          ) : null}

          {visibleProblems.length > 0 ? (
            <ul role="alert" className="m-0 flex list-none flex-col gap-1 p-0 text-[15px] text-missed" data-testid="declaration-problems">
              {visibleProblems.map((problem) => <li key={problem}>{PROBLEM_TEXT[problem](form)}</li>)}
            </ul>
          ) : null}
          {submitError ? <p role="alert" className="m-0 text-[15px] text-missed">{submitError}</p> : null}

          {/* Secondary action first, primary last: the primary button sits at the end edge (left in Hebrew). */}
          <div className="flex flex-wrap items-center gap-2.5">
            {stepIndex > 0 ? (
              <button type="button" className="g-btn min-h-12" onClick={goBack} disabled={submitting}>
                {stepId === 'certificate' ? t('Back to the questionnaire') : t('Back')}
              </button>
            ) : required ? (
              <button type="button" className="g-btn min-h-12" onClick={() => void leave()} disabled={submitting}>
                <LogOut aria-hidden="true" />
                {t('Sign out')}
              </button>
            ) : null}
            {isLastStep ? (
              <button type="submit" className="g-btn g-btn-accent ms-auto min-h-12" disabled={submitting}>
                {submitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <FileSignature aria-hidden="true" />}
                {submitting ? t('Signing…') : t('Sign and continue')}
              </button>
            ) : (
              <button type="submit" className="g-btn g-btn-accent ms-auto min-h-12">
                {stepId === 'certificate' ? t('Continue') : t('Next')}
                <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
