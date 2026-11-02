// Coach "Health declarations": every active athlete of the club with the status of the declaration. Rows that
// need the coach come first (a medical certificate to check, who has not filled in, who expired). A row opens
// to the answers, the medical certificate with "Approved" / "Ask for another", and the signing details.
// Desktop: a table; phone: one card per athlete. ?athleteId= opens that row. Coaches who may not open an
// athlete's details (not their athlete) see the status and the dates only.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { ChevronDown, Download, FileCheck2, Paperclip, RefreshCw } from 'lucide-react';
import {
  fetchAthleteHealthDeclaration,
  fetchAthleteHealthDeclarationDocument,
  fetchAthleteMedicalCertificate,
  fetchCoachHealthDeclarations,
  reviewHealthDeclaration,
  type CoachHealthDeclarationDetailDto,
  type CoachHealthDeclarationListDto,
  type CoachHealthDeclarationRowDto,
  type HealthDeclarationAnswerDto,
  type HealthDeclarationStatus,
} from '../api/health-declaration';
import { toApiError } from '../api/client';
import { GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState } from '../components/glass';
import { HealthDeclarationChip } from '../components/health/HealthDeclarationChip';
import { cn } from '../components/ui/utils';
import { t, tn } from '../i18n/i18n.ts';
import { healthDeclarationErrorMessage } from '../utils/healthDeclaration.ts';
import { saveBlob } from '../utils/download';
import { formatAppDate, formatAppDateTime } from '../utils/formatters';
import {
  HEALTH_FILTERS,
  countByHealthFilter,
  maskNationalId,
  matchesHealthFilter,
  normalizeStatus,
  sortHealthRows,
  type HealthFilter,
} from '../utils/healthDeclaration.ts';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: CoachHealthDeclarationListDto }
  | { kind: 'error'; message: string };

const FILTER_LABEL: Record<HealthFilter, () => string> = {
  all: () => t('All'),
  valid: () => t('Valid'),
  review: () => t('Medical certificate to review'),
  missing: () => t('Did not fill in'),
  expired: () => t('Expired'),
};

/** The "yes" answers first (highlighted), then the "no" ones, each group in the asked order. */
function orderAnswers(answers: ReadonlyArray<HealthDeclarationAnswerDto>): HealthDeclarationAnswerDto[] {
  return [...answers.filter((answer) => answer.answer), ...answers.filter((answer) => !answer.answer)];
}

function yesCountOf(row: CoachHealthDeclarationRowDto): number | null {
  if (typeof row.yesCount === 'number') return row.yesCount;
  return row.answers ? row.answers.filter((answer) => answer.answer).length : null;
}

function yesCountText(count: number | null): string {
  if (count === null) return '—';
  return count > 0 ? `${count} ⚠` : t('None');
}

function Detail({
  row,
  onReviewed,
}: {
  row: CoachHealthDeclarationRowDto;
  onReviewed: (athleteId: string, status: HealthDeclarationStatus) => void;
}) {
  const status = normalizeStatus(row.status);
  const [detail, setDetail] = useState<CoachHealthDeclarationDetailDto | null>(null);
  const [loading, setLoading] = useState(row.canViewDetails && status !== 'missing');
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [askingAnother, setAskingAnother] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [preview, setPreview] = useState<{ url: string; image: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!row.canViewDetails || normalizeStatus(row.status) === 'missing') return;
    setLoading(true);
    setError('');
    try {
      setDetail(await fetchAthleteHealthDeclaration(row.athleteId));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [row.athleteId, row.canViewDetails, row.status]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  const answers = orderAnswers(detail?.answers ?? row.answers ?? []);
  const declarationId = detail?.declarationId || row.declarationId || '';
  const review = detail?.review ?? row.review ?? null;
  const certificate = detail?.medicalCertificate ?? null;
  const certificateDate = certificate?.issuedOn || row.medicalCertificateIssuedOn || '';
  const hasCertificate = Boolean(certificate) || Boolean(row.hasMedicalCertificate);
  const canReview = status === 'pending_review' && Boolean(declarationId);

  const openCertificate = async () => {
    try {
      setBusy('certificate');
      setActionError('');
      const blob = await fetchAthleteMedicalCertificate(row.athleteId);
      const url = URL.createObjectURL(blob);
      if (blob.type.startsWith('image/')) {
        setPreview({ url, image: true });
      } else {
        // A PDF opens in its own tab; a blocked tab falls back to a download.
        const opened = window.open(url, '_blank', 'noopener');
        if (!opened) saveBlob(blob, `medical-certificate-${row.athleteId}.pdf`);
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (err) {
      setActionError(toApiError(err).message);
    } finally {
      setBusy('');
    }
  };

  const downloadDocument = async () => {
    try {
      setBusy('document');
      setActionError('');
      const blob = await fetchAthleteHealthDeclarationDocument(row.athleteId);
      saveBlob(blob, `health-declaration-${row.athleteId}.${blob.type.includes('pdf') ? 'pdf' : 'html'}`);
    } catch (err) {
      setActionError(toApiError(err).message);
    } finally {
      setBusy('');
    }
  };

  const decide = async (decision: 'approved' | 'rejected') => {
    if (!declarationId) return;
    try {
      setReviewing(true);
      setActionError('');
      const result = await reviewHealthDeclaration(row.athleteId, {
        declarationId,
        decision,
        ...(decision === 'rejected' && note.trim() ? { note: note.trim() } : {}),
      });
      onReviewed(row.athleteId, normalizeStatus(result.status ?? (decision === 'approved' ? 'valid' : 'rejected')));
      setAskingAnother(false);
      setNote('');
    } catch (err) {
      setActionError(healthDeclarationErrorMessage(err) ?? toApiError(err).message);
    } finally {
      setReviewing(false);
    }
  };

  if (!row.canViewDetails) {
    return (
      <p className="m-0 text-[15px] text-g-text-2" data-testid="health-detail-limited">
        {t('Only the assigned coach and the club owner can open the answers, the certificate and the signed document.')}
      </p>
    );
  }
  if (status === 'missing') {
    return <p className="m-0 text-[15px] text-g-text-2">{t('The athlete has not signed yet. They fill it in the next time they sign in.')}</p>;
  }
  if (loading && !detail) return <p className="m-0 text-[15px] text-g-muted">{t('Loading…')}</p>;
  if (error && !detail) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="m-0 text-[15px] text-missed">{error}</p>
        <button type="button" className="g-btn g-btn-sm" onClick={() => void load()}>{t('Retry')}</button>
      </div>
    );
  }

  const fullName = detail?.fullName || row.fullName || '';
  const idLast4 = detail?.nationalIdLast4 || row.nationalIdLast4 || '';
  const signedAt = detail?.signedAtUtc || row.signedAtUtc || '';

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3" data-testid="health-detail">
      <div className="g-tile flex min-w-0 flex-col gap-1">
        <h3 className="g-h3 m-0 mb-1">{t('Questionnaire answers')}</h3>
        {answers.length === 0 ? <p className="m-0 text-[15px] text-g-muted">—</p> : (
          <ul className="m-0 flex list-none flex-col p-0">
            {answers.map((answer) => (
              <li key={answer.id} className="flex min-w-0 items-start justify-between gap-3 border-b border-[var(--g-hair-soft)] py-1.5 text-[15px] last:border-b-0" data-answer={answer.answer ? 'yes' : 'no'}>
                <span className={cn('min-w-0 break-words', answer.answer ? 'text-g-text' : 'text-g-text-2')}>{answer.textHe || answer.id}</span>
                <span className={cn('shrink-0 font-bold', answer.answer ? 'text-[var(--g-partial)]' : 'text-g-muted')}>{answer.answer ? t('Yes') : t('No')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="g-tile flex min-w-0 flex-col gap-2.5">
        <h3 className="g-h3 m-0">{t('Medical certificate')}</h3>
        {hasCertificate ? (
          <>
            {certificateDate ? <p className="m-0 text-[15px] text-g-text-2">{t('Date of the certificate')}: <span className="g-num" dir="ltr">{formatAppDate(certificateDate)}</span></p> : null}
            <button type="button" className="g-link self-start text-start" onClick={() => void openCertificate()} disabled={busy === 'certificate'} data-testid="view-certificate">
              <Paperclip aria-hidden="true" className="me-1 inline h-4 w-4" />
              {busy === 'certificate' ? t('Preparing…') : t('View the certificate')}
            </button>
            {preview?.image ? (
              <a href={preview.url} target="_blank" rel="noopener noreferrer" className="block">
                <img src={preview.url} alt={t('Preview of the certificate')} className="max-h-64 w-full rounded-[10px] object-contain" />
              </a>
            ) : null}
          </>
        ) : (
          <p className="m-0 text-[15px] text-g-muted">{t('No medical certificate attached.')}</p>
        )}
        {review ? (
          <p className="m-0 text-[15px] text-g-text-2" data-testid="health-review-result">
            {review.decision === 'approved' ? t('Approved on {date}', { date: formatAppDate(review.reviewedAtUtc) }) : t('Asked for another certificate on {date}', { date: formatAppDate(review.reviewedAtUtc) })}
            {review.note ? ` · ${review.note}` : ''}
          </p>
        ) : null}
        {canReview ? (
          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="g-btn g-btn-accent min-h-11" onClick={() => void decide('approved')} disabled={reviewing} data-testid="approve-certificate">
                <FileCheck2 aria-hidden="true" />
                {t('I approved')}
              </button>
              <button type="button" className="g-btn min-h-11" onClick={() => setAskingAnother((value) => !value)} disabled={reviewing} aria-expanded={askingAnother} data-testid="ask-another-certificate">
                {t('Ask for another certificate')}
              </button>
            </div>
            {askingAnother ? (
              <div className="flex min-w-0 flex-col gap-2">
                <label className="text-[15px] text-g-text-2" htmlFor={`hd-note-${row.athleteId}`}>{t('A note for the athlete (optional)')}</label>
                <textarea
                  id={`hd-note-${row.athleteId}`}
                  className="g-input !text-[16px]"
                  rows={3}
                  maxLength={500}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
                <button type="button" className="g-btn g-btn-accent min-h-11 self-start" onClick={() => void decide('rejected')} disabled={reviewing}>
                  {reviewing ? t('Sending…') : t('Send the request')}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="g-tile flex min-w-0 flex-col gap-2.5">
        <h3 className="g-h3 m-0">{t('Signing details')}</h3>
        {fullName || idLast4 ? (
          <p className="m-0 text-[15px] text-g-text-2">
            {fullName}
            {idLast4 ? <> {fullName ? '· ' : ''}{t('ID number')} <span className="g-num" dir="ltr">{maskNationalId(idLast4)}</span></> : null}
          </p>
        ) : null}
        {signedAt ? <p className="m-0 text-[15px] text-g-text-2">{t('Signed on')} <span className="g-num" dir="ltr">{formatAppDateTime(signedAt)}</span></p> : null}
        <button type="button" className="g-link self-start text-start" onClick={() => void downloadDocument()} disabled={busy === 'document'} data-testid="download-signed-document">
          <Download aria-hidden="true" className="me-1 inline h-4 w-4" />
          {busy === 'document' ? t('Preparing…') : t('The signed document (PDF)')}
        </button>
      </div>
      {actionError ? <p role="alert" className="m-0 text-[15px] text-missed md:col-span-2 xl:col-span-3">{actionError}</p> : null}
    </div>
  );
}

/** The old page is now the "הצהרות" tab of the Athletes screen; links (Me, push, inbox) keep working through this redirect. */
export function PlanningHealthDeclarations() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('tab', 'health');
  return <Navigate to={`/planning/athletes?${params.toString()}`} state={location.state} replace />;
}

/** The health declarations of the club: a panel of the Athletes screen (phone cards, computer table). */
export function PlanningHealthDeclarationsPanel() {
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get('athleteId') ?? '';
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [filter, setFilter] = useState<HealthFilter>('all');
  const [openId, setOpenId] = useState(focusId);
  // Statuses the coach changed here, shown at once (the review call answers with the new one).
  const [statusOverrides, setStatusOverrides] = useState<Record<string, HealthDeclarationStatus>>({});

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setState({ kind: 'loading' });
    try {
      const data = await fetchCoachHealthDeclarations();
      setState({ kind: 'ready', data: { ...data, items: Array.isArray(data.items) ? data.items : [] } });
      setStatusOverrides({});
    } catch (err) {
      setState({ kind: 'error', message: toApiError(err).message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A link with ?athleteId= opens that row (and clears a filter that would hide it).
  useEffect(() => {
    if (!focusId) return;
    setOpenId(focusId);
    setFilter('all');
  }, [focusId]);

  const rows = useMemo(() => {
    if (state.kind !== 'ready') return [];
    return sortHealthRows(state.data.items.map((row) => (statusOverrides[row.athleteId] ? { ...row, status: statusOverrides[row.athleteId] } : row)));
  }, [state, statusOverrides]);
  const counts = useMemo(() => countByHealthFilter(rows), [rows]);
  const visible = useMemo(() => rows.filter((row) => matchesHealthFilter(row.status, filter)), [rows, filter]);

  // Scroll the focused row into view once the list is there.
  useEffect(() => {
    if (!focusId || state.kind !== 'ready') return;
    document.getElementById(`hd-row-${focusId}`)?.scrollIntoView?.({ block: 'center' });
  }, [focusId, state.kind]);

  const onReviewed = (athleteId: string, status: HealthDeclarationStatus) => {
    setStatusOverrides((current) => ({ ...current, [athleteId]: status }));
  };
  const toggle = (athleteId: string) => setOpenId((current) => (current === athleteId ? '' : athleteId));

  const validMonths = state.kind === 'ready' ? state.data.validMonths : undefined;
  const version = state.kind === 'ready' ? state.data.textVersion : undefined;
  const subtitle = [
    version ? t('Text version {version}', { version }) : '',
    validMonths ? tn(validMonths, 'Valid for {count} month', 'Valid for {count} months') : '',
  ].filter(Boolean).join(' · ');

  const dateCell = (value: string | null | undefined) => (value ? <span className="g-num" dir="ltr">{formatAppDate(value)}</span> : <span className="text-g-muted">—</span>);

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-5" data-testid="health-declarations-screen">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p className="g-small g-muted m-0 min-w-0">{subtitle || t('Health declarations')}</p>
        {/* The phone gets the round button the Athletes screen uses; the computer keeps the labelled one. */}
        <button type="button" className="g-icon-btn shrink-0 lg:hidden" onClick={() => void load()} disabled={state.kind === 'loading'} aria-label={t('Refresh')} title={t('Refresh')}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className="g-btn g-btn-sm hidden lg:inline-flex" onClick={() => void load()} disabled={state.kind === 'loading'}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t('Refresh')}
        </button>
      </div>

      {state.kind === 'loading' ? <GlassLoadingState label={t('Loading health declarations')} /> : null}
      {state.kind === 'error' ? <GlassErrorState title={t('Could not load the health declarations')} description={state.message} onRetry={() => void load()} /> : null}

      {state.kind === 'ready' ? (
        rows.length === 0 ? (
          <GlassEmptyState title={t('No athletes yet')} description={t('Active athletes of the club appear here with their health declaration.')} />
        ) : (
          <>
            <div role="group" aria-label={t('Filter by status')} className="flex flex-wrap gap-2" data-testid="health-filters">
              {HEALTH_FILTERS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="g-chip g-chip-sm g-filter-chip"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  data-filter={key}
                >
                  <b className="g-num">{counts[key]}</b>
                  {FILTER_LABEL[key]()}
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <GlassEmptyState title={t('No athletes in this filter')} />
            ) : (
              <>
                {/* Desktop: a table. */}
                <GlassCard padding="none" className="hidden min-w-0 overflow-hidden lg:block">
                  <div className="g-table-scroll">
                    <table className="g-table" data-testid="health-table">
                      <thead>
                        <tr>
                          <th>{t('Athlete')}</th>
                          <th>{t('Status')}</th>
                          <th>{t('Date signed')}</th>
                          <th>{t('Valid until')}</th>
                          <th>{t('"Yes" answers')}</th>
                          <th><span className="sr-only">{t('Open')}</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((row) => {
                          const open = openId === row.athleteId;
                          const yes = yesCountOf(row);
                          return (
                            <Fragment key={row.athleteId}>
                              <tr id={`hd-row-${row.athleteId}`} className={cn(open && 'bg-[rgba(227,160,255,0.06)]')} data-athlete={row.athleteId} data-status={normalizeStatus(row.status)}>
                                <td className="t-body font-semibold text-g-text">{row.athleteName}</td>
                                <td><HealthDeclarationChip status={row.status} /></td>
                                {normalizeStatus(row.status) === 'missing' ? (
                                  <td colSpan={2} className="text-[14px] text-g-muted" data-testid="health-missing-hint">{t('They fill it in the next time they sign in')}</td>
                                ) : (
                                  <>
                                    <td>{dateCell(row.signedAtUtc)}</td>
                                    <td>{dateCell(row.validUntil)}</td>
                                  </>
                                )}
                                <td className={cn('g-num', yes ? 'font-bold text-[var(--g-partial)]' : 'text-g-text-2')}>{yesCountText(yes)}</td>
                                <td className="text-end">
                                  <button type="button" className="g-link inline-flex min-h-11 items-center gap-1" aria-expanded={open} onClick={() => toggle(row.athleteId)}>
                                    {open ? t('Close') : t('Open')}
                                    <ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
                                  </button>
                                </td>
                              </tr>
                              {open ? (
                                <tr className="bg-[rgba(227,160,255,0.06)]">
                                  <td colSpan={6} className="!pt-2"><Detail row={row} onReviewed={onReviewed} /></td>
                                </tr>
                              ) : null}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </GlassCard>

                {/* Phone: a card per athlete. */}
                <ul className="m-0 flex list-none flex-col gap-3 p-0 lg:hidden" data-testid="health-cards">
                  {visible.map((row) => {
                    const open = openId === row.athleteId;
                    const yes = yesCountOf(row);
                    const status = normalizeStatus(row.status);
                    return (
                      <li key={row.athleteId} id={`hd-row-m-${row.athleteId}`}>
                        <GlassCard padding="sm" className="flex min-w-0 flex-col gap-2.5" data-athlete={row.athleteId} data-status={status}>
                          <div className="flex min-w-0 items-start justify-between gap-3">
                            <h2 className="g-h3 m-0 min-w-0 break-words">{row.athleteName}</h2>
                            <button type="button" className="g-link inline-flex min-h-11 shrink-0 items-center gap-1" aria-expanded={open} onClick={() => toggle(row.athleteId)}>
                              {open ? t('Close') : t('Open')}
                              <ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
                            </button>
                          </div>
                          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                            <HealthDeclarationChip status={row.status} />
                            <span className="text-[14px] text-g-muted">
                              {status === 'missing'
                                ? t('They fill it in the next time they sign in')
                                : [
                                  row.signedAtUtc ? t('Signed {date}', { date: formatAppDate(row.signedAtUtc) }) : '',
                                  row.validUntil ? t('Until {date}', { date: formatAppDate(row.validUntil) }) : '',
                                  yes ? tn(yes, '{count} "yes" answer', '{count} "yes" answers') : '',
                                ].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                          {open ? <Detail row={row} onReviewed={onReviewed} /> : null}
                        </GlassCard>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )
      ) : null}

    </div>
  );
}
