import { useCallback, useEffect, useState } from 'react';
import { Check, Hammer, RotateCw, Rocket, X } from 'lucide-react';
import {
  decideBuildChange,
  getProposalBuild,
  markProposalBuildHandled,
  releaseProposalBuild,
  retryProposalBuild,
  type NotesSuggestionDecision,
  type ProposalBuildChange,
  type ProposalBuildResponse,
  type ProposalBuildRun,
} from '../../../api/proposal-review.ts';
import { ltr, t, tn } from '../../../i18n/i18n.ts';
import { BottomSheet, CardChevron } from '../../glass';
import { weekRangeText } from './proposal-review.ts';
import { isolateLatin } from './notes-report.ts';
import { approvedChanges, buildStateText, builtChanges, canRelease, changeLineDay, isWorking, type ChangeLineRun } from './build-run.ts';

/** While the computer works, the run is read again every 20 seconds. */
const POLL_MS = 20_000;

/**
 * The suggestions the coach approved in the notes report are built by his own computer (backend
 * tools/proposal-auto-build): a branch, tests and a live check of the coming week for each. The run shows on Today
 * under "לטיפול"; he approves or rejects every change and presses "לייצור".
 */
function useBuildRun() {
  const [state, setState] = useState<ProposalBuildResponse | null>(null);
  const working = isWorking(state?.run);
  useEffect(() => {
    let cancelled = false;
    const load = () => getProposalBuild()
      .then((response) => { if (!cancelled) setState(response); })
      .catch(() => undefined);
    load();
    const timer = working ? window.setInterval(load, POLL_MS) : null;
    return () => {
      cancelled = true;
      if (timer != null) window.clearInterval(timer);
    };
  }, [working]);
  return [state, setState] as const;
}

/** Today, inside "לטיפול": one row while a run is open. The whole row opens it. */
export function ProposalBuildRunLead() {
  const [state, setState] = useBuildRun();
  const [open, setOpen] = useState(false);
  const run = state?.run;
  if (!run || (!state?.open && !open)) return null;
  return (
    <>
      {state?.open ? (
        <button type="button" className="g-cm-lead-row flex w-full min-w-0 items-start gap-3 text-start text-g-text" onClick={() => setOpen(true)}
          data-section="proposal-build-run" data-state={run.state}>
          <Hammer className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="t-body font-semibold">{t('Changes to approve')}</span>
            <span className="g-small g-muted">{buildStateText(run)}</span>
          </span>
          <CardChevron className="mt-0.5" />
        </button>
      ) : null}
      <ProposalBuildRunSheet
        run={open ? run : null}
        onOpenChange={setOpen}
        onChange={setState}
        onHandled={(response) => { setState(response); setOpen(false); }}
      />
    </>
  );
}

function ProposalBuildRunSheet({ run, onOpenChange, onChange, onHandled }: {
  run: ProposalBuildRun | null;
  onOpenChange: (open: boolean) => void;
  onChange: (response: ProposalBuildResponse) => void;
  onHandled: (response: ProposalBuildResponse) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [error, setError] = useState('');

  // The same button again undoes the decision.
  const decide = useCallback((id: string, current: NotesSuggestionDecision | null | undefined, next: NotesSuggestionDecision) => {
    setDeciding(id);
    setError('');
    decideBuildChange(id, current === next ? null : next)
      .then(onChange)
      .catch(() => setError(t('The decision was not saved. Try again')))
      .finally(() => setDeciding(null));
  }, [onChange]);

  const act = useCallback((call: () => Promise<ProposalBuildResponse>, done: (response: ProposalBuildResponse) => void) => {
    setBusy(true);
    setError('');
    call()
      .then(done)
      .catch(() => setError(t('The request was not sent. Try again')))
      .finally(() => setBusy(false));
  }, []);

  const nothingBuilt = run != null && run.state === 'review' && builtChanges(run).length === 0;
  const footer = run ? (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      {error ? <p className="g-small text-partial m-0 me-auto" role="alert">{error}</p> : null}
      {run.state === 'failed' ? (
        <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={busy} onClick={() => act(retryProposalBuild, onChange)} data-testid="proposal-build-retry">
          <RotateCw aria-hidden="true" />
          {t('Another try')}
        </button>
      ) : null}
      {run.state === 'failed' || run.state === 'released' || nothingBuilt ? (
        <button type="button" className={`g-btn g-btn-sm${run.state === 'failed' ? '' : ' g-btn-accent'}`} disabled={busy} onClick={() => act(markProposalBuildHandled, onHandled)} data-testid="proposal-build-handled">
          <Check aria-hidden="true" />
          {t('Mark handled')}
        </button>
      ) : null}
      {run.state === 'review' && !nothingBuilt ? (
        <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={busy || !canRelease(run)} onClick={() => act(releaseProposalBuild, onChange)} data-testid="proposal-build-release">
          <Rocket aria-hidden="true" />
          {approvedChanges(run) > 0 || !canRelease(run) ? t('To production') : t('Close without changes')}
        </button>
      ) : null}
    </div>
  ) : undefined;

  const liveCheck = run?.liveCheckWeekStart
    ? t('Live check: week {range} · {count} athletes', { range: ltr(weekRangeText(run.liveCheckWeekStart)), count: run.liveCheckAthletes })
    : '';

  return (
    <BottomSheet
      open={run != null}
      onOpenChange={onOpenChange}
      side
      size="lg"
      dismissible={!busy}
      title={t('Changes to approve')}
      description={run ? [buildStateText(run), liveCheck].filter(Boolean).join(' · ') : undefined}
      footer={footer}
      data-testid="proposal-build-run"
    >
      {run ? (
        <div className="flex min-w-0 flex-col gap-4" data-state={run.state}>
          {run.message ? <p className="t-body m-0 text-g-text" data-testid="proposal-build-message">{isolateLatin(run.message)}</p> : null}
          {run.state === 'review' && !nothingBuilt ? (
            <p className="g-small g-muted m-0">{t('Nothing goes to production until you press "To production"')}</p>
          ) : null}

          {run.changes.length > 0 ? (
            <ol className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
              {run.changes.map((change) => (
                <BuildChangeCard key={change.id} change={change} canDecide={run.state === 'review'} deciding={deciding === change.id} onDecide={decide} />
              ))}
            </ol>
          ) : (
            // Before the build is done: what the computer is building.
            <ol className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
              {run.suggestions.map((item) => (
                <li key={item.key} className="g-glass g-card flex min-w-0 flex-col gap-1" style={{ padding: 12 }}>
                  <span className="t-body font-semibold text-g-text">{isolateLatin(item.title)}</span>
                  {item.detail ? <span className="g-small text-g-text-2">{isolateLatin(item.detail)}</span> : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}

/** A day of the live check: the day, then what was proposed before and what is proposed with the change. */
function ChangeLine({ line }: { line: string }) {
  const day = changeLineDay(line);
  if (!day) return <span className="g-small text-g-text-2 g-build-line">{isolateLatin(line)}</span>;
  const side = (runs: ChangeLineRun[]) => runs.map((run, index) => (
    <span key={index}>
      {index > 0 ? ' + ' : ''}
      {run.code ? <>{ltr(run.code)} · </> : null}
      {run.rest}
    </span>
  ));
  return (
    <div className="g-build-day g-small" data-testid="build-change-day">
      <span className="g-muted">{ltr(day.day)}</span>
      <span className="g-muted">{t('Before')}</span>
      <span className="g-build-line g-muted">{side(day.before)}</span>
      <span className="g-muted">{t('After')}</span>
      <span className="g-build-line text-g-text">{side(day.after)}</span>
    </div>
  );
}

function BuildChangeCard({ change, canDecide, deciding, onDecide }: {
  change: ProposalBuildChange;
  canDecide: boolean;
  deciding: boolean;
  onDecide: (id: string, current: NotesSuggestionDecision | null | undefined, next: NotesSuggestionDecision) => void;
}) {
  const prs = [change.frontPr, change.backPr].filter((value): value is number => value != null);
  return (
    <li className="g-glass g-card flex min-w-0 flex-col gap-2.5" style={{ padding: 12 }} data-testid={`build-change-${change.id}`} data-decision={change.decision ?? 'none'}>
      <span className="t-body font-semibold text-g-text">{isolateLatin(change.title)}</span>
      {change.notBuilt ? (
        <>
          <span className="g-chip g-chip-sm g-glass self-start">{t('Not built')}</span>
          <span className="g-small text-g-text-2">{isolateLatin(change.notBuilt)}</span>
        </>
      ) : (
        <>
          <span className="g-small text-g-text-2">{isolateLatin(change.summary)}</span>

          <div className="g-build-check flex min-w-0 flex-col gap-2">
            <span className="g-small g-muted">
              {[
                change.changed.length > 0
                  ? tn(change.changed.length, 'Changed for {count} athletes', 'Changed for {count} athletes')
                  : t('No week changed'),
                change.unchangedCount > 0 ? t('{count} unchanged', { count: change.unchangedCount }) : '',
              ].filter(Boolean).join(' · ')}
            </span>
            {change.changed.map((athlete) => (
              <div key={athlete.name} className="flex min-w-0 flex-col gap-0.5">
                <span className="g-small font-semibold text-g-text">{athlete.name}</span>
                {athlete.lines.map((line) => <ChangeLine key={line} line={line} />)}
              </div>
            ))}
            {change.watch.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-0.5" data-testid="build-change-watch">
                <span className="g-small font-semibold text-partial">{t('Important to check')}</span>
                {change.watch.map((line) => <span key={line} className="g-small text-g-text-2">{isolateLatin(line)}</span>)}
              </div>
            ) : null}
          </div>

          <span className="g-small g-muted">
            {[
              change.tests ? `${t('Tests')}: ${isolateLatin(change.tests)}` : '',
              ...prs.map((pr) => ltr(`PR #${pr}`)),
            ].filter(Boolean).join(' · ')}
          </span>

          {canDecide ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('Decision')}>
              <button type="button" className="g-chip g-chip-sm g-glass g-notes-decision" data-tone="approved" aria-pressed={change.decision === 'approved'}
                disabled={deciding} onClick={() => onDecide(change.id, change.decision, 'approved')}>
                <Check aria-hidden="true" />{t('Approve')}
              </button>
              <button type="button" className="g-chip g-chip-sm g-glass g-notes-decision" data-tone="rejected" aria-pressed={change.decision === 'rejected'}
                disabled={deciding} onClick={() => onDecide(change.id, change.decision, 'rejected')}>
                <X aria-hidden="true" />{t('Reject')}
              </button>
            </div>
          ) : change.decision ? (
            <span className="g-chip g-chip-sm g-glass self-start">{change.decision === 'approved' ? t('Change approved') : t('Change rejected')}</span>
          ) : null}
        </>
      )}
    </li>
  );
}
