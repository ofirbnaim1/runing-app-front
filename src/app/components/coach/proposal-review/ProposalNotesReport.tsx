import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, Sparkles, X } from 'lucide-react';
import {
  decideNotesSuggestion,
  getProposalNotesReport,
  markProposalNotesReportHandled,
  type NotesSuggestionDecision,
  type ProposalNotesReport,
  type ProposalNotesReportResponse,
} from '../../../api/proposal-review.ts';
import { ltr, t, tn } from '../../../i18n/i18n.ts';
import { BottomSheet, CardChevron } from '../../glass';
import { PROPOSAL_REVIEW_PATH, weekRangeText } from './proposal-review.ts';
import { isolateLatin, notesByAthlete, reportTimeText, undecidedCount } from './notes-report.ts';

/**
 * Claude reads the coach's new debrief notes once a day (backend tools/proposal-notes-daily) and writes what they
 * mean for the week-proposal engine. The report waits on Today under "לטיפול" until the coach marks it handled; the
 * proposal review screen opens the latest one at any time.
 */
function useNotesReport() {
  const [state, setState] = useState<ProposalNotesReportResponse | null>(null);
  useEffect(() => {
    let cancelled = false;
    getProposalNotesReport()
      .then((response) => { if (!cancelled) setState(response); })
      .catch(() => { if (!cancelled) setState(null); });
    return () => { cancelled = true; };
  }, []);
  return [state, setState] as const;
}

/** Today, inside "לטיפול": one row while a report waits. The whole row opens the report. */
export function ProposalNotesReportLead() {
  const [state, setState] = useNotesReport();
  const [open, setOpen] = useState(false);
  const report = state?.report;
  // The sheet stays open after the last decision closes the report; the row goes when it closes.
  if (!report || (!state?.open && !open)) return null;
  const waiting = undecidedCount(report);
  return (
    <>
      {state?.open ? (
        <button type="button" className="g-cm-lead-row flex w-full min-w-0 items-start gap-3 text-start text-g-text" onClick={() => setOpen(true)} data-section="proposal-notes-report">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="t-body font-semibold">{t('Analysis of your review notes')}</span>
            <span className="g-small g-muted">
              {[
                tn(report.noteCount, '{count} new note', '{count} new notes'),
                waiting ? tn(waiting, '{count} suggestions to decide', '{count} suggestions to decide') : '',
                reportTimeText(report.createdAt),
              ].filter(Boolean).join(' · ')}
            </span>
            <span className="g-small text-g-text-2 g-notes-report-clamp">{isolateLatin(report.summary)}</span>
          </span>
          <CardChevron className="mt-0.5" />
        </button>
      ) : null}
      <ProposalNotesReportSheet
        report={open ? report : null}
        canMarkHandled={Boolean(state?.open)}
        onOpenChange={setOpen}
        onChange={setState}
        onHandled={(response) => { setState(response); setOpen(false); }}
      />
    </>
  );
}

/** Proposal review header: the latest report, also after it was marked handled. */
export function ProposalNotesReportButton() {
  const [state, setState] = useNotesReport();
  const [open, setOpen] = useState(false);
  const report = state?.report;
  if (!report) return null;
  return (
    <>
      <button type="button" className="g-btn g-btn-sm" onClick={() => setOpen(true)} data-testid="proposal-notes-report-open">
        <Sparkles aria-hidden="true" />
        {t('Notes analysis')}
      </button>
      <ProposalNotesReportSheet
        report={open ? report : null}
        canMarkHandled={state.open}
        onOpenChange={setOpen}
        onChange={setState}
        onHandled={(response) => { setState(response); setOpen(false); }}
        inReview
      />
    </>
  );
}

function ProposalNotesReportSheet({ report, canMarkHandled, onOpenChange, onChange, onHandled, inReview = false }: {
  report: ProposalNotesReport | null;
  canMarkHandled: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (response: ProposalNotesReportResponse) => void;
  onHandled: (response: ProposalNotesReportResponse) => void;
  inReview?: boolean;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [error, setError] = useState('');

  // The same button again undoes the decision.
  const decide = useCallback((id: string, current: NotesSuggestionDecision | null | undefined, next: NotesSuggestionDecision) => {
    setDeciding(id);
    setError('');
    decideNotesSuggestion(id, current === next ? null : next)
      .then(onChange)
      .catch(() => setError(t('The decision was not saved. Try again')))
      .finally(() => setDeciding(null));
  }, [onChange]);

  const markHandled = useCallback(() => {
    setBusy(true);
    setError('');
    markProposalNotesReportHandled()
      .then(onHandled)
      .catch(() => setError(t('Could not mark it handled. Try again')))
      .finally(() => setBusy(false));
  }, [onHandled]);

  const footer = report ? (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      {error ? <p className="g-small text-partial m-0 me-auto" role="alert">{error}</p> : null}
      {inReview ? null : (
        <button type="button" className="g-btn g-btn-sm" onClick={() => navigate(PROPOSAL_REVIEW_PATH)}>{t('Proposal review')}</button>
      )}
      {canMarkHandled ? (
        <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={busy} onClick={markHandled} data-testid="proposal-notes-report-handled">
          <Check aria-hidden="true" />
          {t('Mark handled')}
        </button>
      ) : null}
    </div>
  ) : undefined;

  return (
    <BottomSheet
      open={report != null}
      onOpenChange={onOpenChange}
      side
      size="lg"
      dismissible={!busy}
      title={t('Analysis of your review notes')}
      description={report ? `${t('Written {time}', { time: reportTimeText(report.createdAt) })} · ${tn(report.noteCount, '{count} new note', '{count} new notes')}` : undefined}
      footer={footer}
      data-testid="proposal-notes-report"
    >
      {report ? (
        <div className="flex min-w-0 flex-col gap-5">
          <section className="flex min-w-0 flex-col gap-2">
            <h3 className="g-label m-0">{t('What your notes say')}</h3>
            <p className="t-body m-0 text-g-text">{isolateLatin(report.summary)}</p>
          </section>

          {report.suggestions.length > 0 ? (
            <section className="flex min-w-0 flex-col gap-2">
              <h3 className="g-label m-0">{t('Suggested engine changes')}</h3>
              <p className="g-small g-muted m-0">{t('Nothing changes in the engine without your approval')}</p>
              <ol className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
                {report.suggestions.map((item, index) => (
                  <li key={item.id || index} className="g-glass g-card flex min-w-0 flex-col gap-2" style={{ padding: 12 }} data-testid={`notes-suggestion-${item.id}`} data-decision={item.decision ?? 'none'}>
                    <span className="t-body font-semibold text-g-text">{isolateLatin(item.title)}</span>
                    {item.detail ? <span className="g-small text-g-text-2">{isolateLatin(item.detail)}</span> : null}
                    {item.id ? (
                      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('Decision')}>
                        <button type="button" className="g-chip g-chip-sm g-glass g-notes-decision" data-tone="approved" aria-pressed={item.decision === 'approved'}
                          disabled={deciding === item.id} onClick={() => decide(item.id, item.decision, 'approved')}>
                          <Check aria-hidden="true" />{t('Approve')}
                        </button>
                        <button type="button" className="g-chip g-chip-sm g-glass g-notes-decision" data-tone="rejected" aria-pressed={item.decision === 'rejected'}
                          disabled={deciding === item.id} onClick={() => decide(item.id, item.decision, 'rejected')}>
                          <X aria-hidden="true" />{t('Reject')}
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section className="flex min-w-0 flex-col gap-3">
            <h3 className="g-label m-0">{t('Notes by athlete')}</h3>
            {notesByAthlete(report.notes).map((group) => (
              <article key={group.athleteId} className="g-glass g-card flex min-w-0 flex-col gap-3" style={{ padding: 12 }}>
                <span className="t-body font-semibold text-g-text">{group.name}</span>
                {group.notes.map((note) => (
                  <div key={`${note.weekStart}|${note.itemKey}`} className="g-notes-report-note flex min-w-0 flex-col gap-1.5">
                    <span className="g-small g-muted">
                      {t('Week {range}', { range: ltr(weekRangeText(note.weekStart)) })}
                      {note.session ? <> · {isolateLatin(note.session)}</> : null}
                    </span>
                    <span className="g-small g-muted">{t('Your note')}</span>
                    <p className="g-cm-quote">{isolateLatin(note.text)}</p>
                    {note.reading ? (
                      <>
                        <span className="g-small g-muted">{t('What it means for the engine')}</span>
                        <p className="g-small m-0 text-g-text">{isolateLatin(note.reading)}</p>
                      </>
                    ) : null}
                  </div>
                ))}
              </article>
            ))}
          </section>
        </div>
      ) : null}
    </BottomSheet>
  );
}
